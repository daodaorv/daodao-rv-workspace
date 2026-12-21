import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { lockRentalOrder, progressRentalPayment } from '../services/rental-payment-progression-service.js'
import { cancelOpenPickupTasksForOrder } from '../services/order-fulfillment-service.js'

import { getAdminAuthorizationContext, ensureAdminStoreScope } from './admin-helpers.js'

const reviewPaymentSchema = z.object({
  orderNo: z.string().trim().min(1),
  paymentNo: z.string().trim().min(1).optional(),
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

export async function registerAdminPaymentReviewRoutes(app: FastifyInstance, mobile = false) {
  if (mobile) app.get('/v1/payments/review', { preHandler: app.authenticate }, async request => {
    const { dataScope } = await getAdminAuthorizationContext(app, request, 'payment.review')
    const { page, status, orderNo } = z.object({
      page: z.coerce.number().int().positive().default(1),
      status: z.enum(['pending', 'approved', 'rejected']).optional(),
      orderNo: z.string().trim().max(120).optional()
    }).parse(request.query)
    const where = { NOT: { orderNo: { startsWith: 'enterprise:' } }, reviewStatus: status, orderNo: orderNo ? { contains: orderNo } : undefined,
      ...(dataScope.type === 'platform' ? {} : { payment: { order: { pickupStoreId: dataScope.storeId!, pickupStore: { cityId: dataScope.organizationId ?? undefined } } } }) }
    const [total, proofs] = await Promise.all([
      app.prisma.transferProof.count({ where }),
      app.prisma.transferProof.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 20,
        include: { payment: { select: { paymentNo: true, amount: true, status: true } } } })
    ])
    return success({ proofs, total })
  })
  app.post('/v1/payments/review', { preHandler: [app.authenticate] }, async request => {
    const { dataScope } = await getAdminAuthorizationContext(app, request, 'payment.review')
    const body = reviewPaymentSchema.parse(request.body)
    const target = await prisma.order.findUnique({ where: { orderNo: body.orderNo } })
    if (!target) throw createBusinessHttpError(404, '订单不存在')
    const reviewedAt = new Date()
    const result = await prisma.$transaction(async tx => {
      const order = await lockRentalOrder(tx, target.id)
      const store = await tx.store.findUnique({ where: { id: order.pickupStoreId }, select: { cityId: true } })
      await ensureAdminStoreScope(app, request, dataScope, { actionCode: 'payment.review', targetType: 'order', targetId: order.id, storeId: order.pickupStoreId, organizationId: store?.cityId })
      if (!['pending', 'paid', 'confirmed', 'ready'].includes(order.status) || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus)) throw createBusinessHttpError(409, '当前订单状态不可审核转账凭证')
      const payment = await tx.payment.findFirst({ where: { orderId: order.id, paymentMethod: 'bank_transfer' }, orderBy: { createdAt: 'desc' } })
      if (!payment || payment.status !== 'pending') throw createBusinessHttpError(409, '没有待审核的转账凭证')
      if (mobile && body.paymentNo !== payment.paymentNo) throw createBusinessHttpError(409, '付款单已变化，请刷新后重新核对凭证')
      const proofs = await tx.transferProof.count({ where: { paymentId: payment.id, reviewStatus: 'pending' } })
      if (!proofs) throw createBusinessHttpError(409, '没有待审核的转账凭证')
      if (body.action === 'reject' && order.status === 'ready') throw createBusinessHttpError(409, '待取车订单不可驳回付款凭证')
      const saved = await tx.payment.update({ where: { id: payment.id }, data: { status: body.action === 'approve' ? 'success' : 'failed', paidAt: body.action === 'approve' ? reviewedAt : null } })
      await tx.transferProof.updateMany({ where: { paymentId: payment.id, reviewStatus: 'pending' }, data: { reviewStatus: body.action === 'approve' ? 'approved' : 'rejected', reviewRemark: body.remark ?? null, reviewedAt, reviewedById: request.user.sub } })
      const progression = body.action === 'approve' ? await progressRentalPayment(tx, order.id, request.user.sub) : null
      const cancelledTasks = body.action === 'reject' ? await cancelOpenPickupTasksForOrder(tx, { orderId: order.id, operatorId: request.user.sub, note: body.remark ?? '转账凭证审核驳回' }) : { count: 0 }
      const currentOrder = progression?.order ?? (body.action === 'reject' && !(await tx.payment.count({ where: { orderId: order.id, status: 'success' } })) ? await tx.order.update({ where: { id: order.id }, data: { status: 'pending' } }) : order)
      await tx.orderStatusLog.create({ data: { orderId: order.id, status: currentOrder.status, message: body.action === 'approve' ? '转账凭证审核通过，资金已确认' : '转账凭证审核驳回，请重新提交' } })
      return { payment: saved, order: currentOrder, proofs, pickupTask: progression?.pickupTask, pickupTaskCreated: progression?.pickupTaskCreated ?? false, cancelledTasks: cancelledTasks.count }
    })
    return success({
      orderNo: result.order.orderNo, action: body.action, paymentNo: result.payment.paymentNo,
      paymentStatus: result.payment.status, orderStatus: result.order.status, reviewedAt: reviewedAt.toISOString(),
      reviewedProofCount: result.proofs, fulfillmentTaskCreated: result.pickupTaskCreated,
      fulfillmentTaskId: result.pickupTask?.id ?? null, fulfillmentTaskNo: result.pickupTask?.taskNo ?? null,
      cancelledFulfillmentTaskCount: result.cancelledTasks
    })
  })
}
