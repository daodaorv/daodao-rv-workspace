import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { type RenewalWithRelations, toCustomerSummary, toVehicleSummary, toStoreSummary, toOrderSummary, renewalInclude } from './shared.js'

const listRenewalsQuerySchema = z.object({
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewRenewalSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(200).optional()
})

function toRenewalPayload(renewal: RenewalWithRelations) {
  return {
    id: renewal.id,
    extensionNo: renewal.extensionNo,
    orderId: renewal.orderId,
    orderNo: renewal.order.orderNo,
    requestedDays: renewal.requestedDays,
    originalReturnTime: renewal.originalReturnTime.toISOString(),
    newReturnTime: renewal.newReturnTime.toISOString(),
    dailyPrice: centsToYuan(renewal.dailyPrice),
    totalAmount: centsToYuan(renewal.totalAmount),
    status: renewal.status,
    customer: toCustomerSummary(renewal.order),
    vehicle: toVehicleSummary(renewal.order),
    pickupStore: toStoreSummary(renewal.order.pickupStore),
    returnStore: toStoreSummary(renewal.order.returnStore),
    order: toOrderSummary(renewal.order),
    createdAt: renewal.createdAt.toISOString(),
    updatedAt: renewal.updatedAt.toISOString()
  }
}

async function findRenewalOrThrow(app: FastifyInstance, id: string) {
  const renewal = await app.prisma.orderExtensionRequest.findUnique({
    where: { id },
    include: renewalInclude
  })

  if (!renewal) {
    throw createHttpError(404, 'renewal not found')
  }

  return renewal
}

export function registerAftersaleGetV1OrdersRenewalsRoute(app: FastifyInstance) {

  app.get('/v1/orders/renewals', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listRenewalsQuerySchema.parse(request.query)
    const where: Prisma.OrderExtensionRequestWhereInput = query.status ? { status: query.status } : {}
    const skip = (query.page - 1) * query.pageSize

    const [total, renewals] = await Promise.all([
      app.prisma.orderExtensionRequest.count({ where }),
      app.prisma.orderExtensionRequest.findMany({
        where,
        include: renewalInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      renewals: renewals.map(toRenewalPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerAftersalePostV1OrdersRenewalsByIdReviewRoute(app: FastifyInstance) {


  app.post('/v1/orders/renewals/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = reviewRenewalSchema.parse(request.body)
    const renewal = await findRenewalOrThrow(app, id)
    const nextStatus = body.action === 'approve' ? 'pending_payment' : 'rejected'

    if (!['pending', 'submitted'].includes(renewal.status)) {
      throw createHttpError(409, 'renewal is not reviewable')
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${renewal.orderId} FOR UPDATE`
      const currentOrder = await tx.order.findUnique({ where: { id: renewal.orderId }, select: { id: true, status: true, vehicleId: true, returnTime: true, orderNo: true } })
      if (!currentOrder || !['ready', 'in_use'].includes(currentOrder.status) || currentOrder.returnTime.getTime() !== renewal.originalReturnTime.getTime()) {
        throw createHttpError(409, '订单状态或还车时间已变化，请重新核对续租申请')
      }
      const overlapping = await tx.order.findFirst({
        where: {
          vehicleId: currentOrder.vehicleId,
          id: { not: renewal.orderId },
          status: { notIn: ['cancelled', 'refunded', 'completed'] },
          pickupTime: { lt: renewal.newReturnTime },
          returnTime: { gt: renewal.originalReturnTime }
        },
        select: { id: true }
      })
      if (overlapping) throw createHttpError(409, '续租区间与后续订单冲突，无法确认')
      const updatedRenewal = await tx.orderExtensionRequest.update({
        where: { id },
        data: { status: nextStatus },
        include: renewalInclude
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: renewal.orderId,
          status: renewal.order.status,
          message:
            body.action === 'approve'
              ? `续租申请 ${renewal.extensionNo} 已确认，等待用户在30分钟内支付${body.remark ? `：${body.remark}` : ''}`
              : `续租申请 ${renewal.extensionNo} 已驳回${body.remark ? `：${body.remark}` : ''}`
        }
      })

      return updatedRenewal
    })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.renewal.review',
      actorId: request.user.sub,
      targetType: 'order_extension_request',
      targetId: id,
      reason: body.remark,
      before: {
        status: renewal.status,
        orderReturnTime: renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      after: {
        status: updated.status,
        orderReturnTime: renewal.order.returnTime.toISOString()
      } as Prisma.InputJsonValue,
      metadata: {
        action: body.action,
        extensionNo: renewal.extensionNo,
        orderId: renewal.orderId,
        orderNo: renewal.order.orderNo
      } as Prisma.InputJsonValue
    })

    return success({
      ...toRenewalPayload(updated),
      action: body.action,
      remark: body.remark ?? null
    })
  })
}
