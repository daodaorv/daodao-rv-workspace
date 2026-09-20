import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { applyCommissionRefundAdjustment, settleServiceWorkOrderCommission } from '../services/commission-settlement-service.js'

const createSchema = z.object({
  serviceType: z.enum(['cleaning', 'repair', 'maintenance', 'inspection']), vehicleId: z.string().trim().optional(), storeId: z.string().trim().optional(), sourceId: z.string().trim().optional(),
  publishedAmountCents: z.number().int().nonnegative().max(2147483647), executorAmountCents: z.number().int().nonnegative().max(2147483647), platformFeeCents: z.number().int().nonnegative().max(2147483647).default(0), materialAmountCents: z.number().int().nonnegative().max(2147483647).default(0),
  feeSnapshot: z.array(z.object({ id: z.string().trim().min(1), feeType: z.string().trim().min(1), name: z.string().trim().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean().default(false) }).strict()).max(50).optional(),
  requirementSnapshot: z.record(z.unknown()).default({})
}).strict()

async function platformOrStore(app: FastifyInstance, request: Parameters<typeof getAdminDataScope>[1]) {
  if (request.user.userType !== 'pc_admin') throw createHttpError(403, '仅管理端可以发布服务工单')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform' && !scope.storeId) throw createHttpError(403, '当前账号未绑定可管理门店')
  return scope
}

export async function registerAdminServiceWorkOrderRoutes(app: FastifyInstance) {
  app.get('/v1/service-work-orders', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const query = z.object({ status: z.string().trim().optional(), serviceType: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.ServiceWorkOrderWhereInput = { ...(query.status ? { status: query.status } : {}), ...(query.serviceType ? { serviceType: query.serviceType } : {}), ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) }
    const [items, total] = await Promise.all([app.prisma.serviceWorkOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.serviceWorkOrder.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/service-work-orders', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const body = createSchema.parse(request.body)
    const storeId = body.storeId || (scope.type !== 'platform' ? scope.storeId : undefined)
    if (scope.type !== 'platform' && storeId !== scope.storeId) throw createHttpError(403, '只能向所属门店发布工单')
    if (storeId && !await app.prisma.store.findUnique({ where: { id: storeId }, select: { id: true } })) throw createHttpError(400, '所选门店不存在')
    const workOrderNo = `SW-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`
    if (body.executorAmountCents + body.platformFeeCents + body.materialAmountCents > body.publishedAmountCents) throw createHttpError(400, '执行应付、平台服务费和材料费合计不能超过工单发布金额')
    const feeSnapshot = body.feeSnapshot ?? [{ id: `${workOrderNo}:platform_service_fee`, feeType: 'platform_service_fee', name: '平台服务费', amountCents: body.platformFeeCents, excludeFromCommission: false }]
    if (feeSnapshot.filter(item => item.feeType === 'platform_service_fee').reduce((sum, item) => sum + item.amountCents, 0) !== body.platformFeeCents) throw createHttpError(400, '平台服务费收费项快照与金额不一致')
    const row = await app.prisma.serviceWorkOrder.create({ data: { workOrderNo, ...body, feeSnapshot: feeSnapshot as Prisma.InputJsonValue, storeId, requirementSnapshot: body.requirementSnapshot as Prisma.InputJsonValue, createdById: request.user.sub } })
    return success(row)
  })

  app.post('/v1/service-work-orders/:id/approve', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(500).default('服务工单验收通过') }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (workOrder.status === 'completed') return workOrder
      if (workOrder.status !== 'pending_acceptance' || !workOrder.assigneeId) throw createHttpError(409, '工单尚未提交完成或没有执行人员')
      const updated = await tx.serviceWorkOrder.update({ where: { id }, data: { status: 'completed' } })
      await tx.supplierSettlement.upsert({
        where: { subjectId_sourceType_sourceId: { subjectId: workOrder.assigneeId, sourceType: workOrder.serviceType === 'repair' ? 'repair' : 'maintenance', sourceId: workOrder.id } },
        create: { subjectId: workOrder.assigneeId, subjectType: 'service_executor', sourceType: workOrder.serviceType === 'repair' ? 'repair' : 'maintenance', sourceId: workOrder.id, sourceNo: workOrder.workOrderNo, quotedCents: workOrder.executorAmountCents, approvedCents: workOrder.executorAmountCents, privateCostSnapshot: { workOrderNo: workOrder.workOrderNo, serviceType: workOrder.serviceType, executorAmountCents: workOrder.executorAmountCents, note: body.note }, createdById: request.user.sub },
        update: {}
      })
      await settleServiceWorkOrderCommission(tx, workOrder, new Date())
      return updated
    })
    return success(result)
  })

  app.post('/v1/service-work-orders/:id/return', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ note: z.string().trim().min(2).max(500) }).strict().parse(request.body)
    const workOrder = await app.prisma.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
    if (!workOrder) throw createHttpError(404, '服务工单不存在')
    if (workOrder.status === 'returned_for_rework') return success(workOrder)
    if (workOrder.status !== 'pending_acceptance') throw createHttpError(409, '只有待验收工单可以退回整改')
    const snapshot = { ...(workOrder.requirementSnapshot as Record<string, unknown>), lastReworkNote: body.note, returnedAt: new Date().toISOString() }
    const updated = await app.prisma.serviceWorkOrder.update({ where: { id }, data: { status: 'returned_for_rework', requirementSnapshot: snapshot as Prisma.InputJsonValue } })
    return success(updated)
  })

  app.post('/v1/service-work-orders/:id/commission-refund-adjustment', { preHandler: [app.authenticate] }, async request => {
    const scope = await platformOrStore(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({
      refundId: z.string().trim().min(1).max(120),
      refundCents: z.number().int().positive(),
      commissionableRefundCents: z.number().int().nonnegative().optional(),
      reason: z.string().trim().min(2).max(500)
    }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const workOrder = await tx.serviceWorkOrder.findFirst({ where: { id, ...(scope.type === 'store' && scope.storeId ? { storeId: scope.storeId } : {}) } })
      if (!workOrder) throw createHttpError(404, '服务工单不存在')
      if (workOrder.status !== 'completed') throw createHttpError(409, '只有已验收完成的服务工单可以冲减分润')
      const feeItems = Array.isArray(workOrder.feeSnapshot) ? workOrder.feeSnapshot as Array<{ amountCents?: number; excludeFromCommission?: boolean }> : []
      const commissionableTotal = feeItems.length > 0
        ? feeItems.filter(item => item.excludeFromCommission !== true).reduce((sum, item) => sum + Number(item.amountCents ?? 0), 0)
        : workOrder.platformFeeCents
      if (body.refundCents > workOrder.publishedAmountCents) throw createHttpError(400, '退款金额不能超过工单发布金额')
      const commissionableRefundCents = body.commissionableRefundCents ?? Math.min(body.refundCents, commissionableTotal)
      if (commissionableRefundCents > commissionableTotal) throw createHttpError(400, '退款可分润金额不能超过工单可分润收费项')
      const existing = await tx.commissionAdjustment.findFirst({ where: { orderId: workOrder.id, sourceReference: body.refundId } })
      if (existing) return { created: false, adjustmentId: existing.id }
      const allocations = await tx.commissionAllocation.count({ where: { orderId: workOrder.id } })
      if (allocations === 0) throw createHttpError(409, '该工单尚未生成分润分录')
      const applied = await applyCommissionRefundAdjustment(tx, workOrder.id, body.refundId, body.refundCents, request.user.sub, commissionableRefundCents)
      await tx.adminAuditLog.create({ data: { module: 'commission', action: 'service_work_order.refund_adjustment', actorId: request.user.sub, targetType: 'service_work_order', targetId: workOrder.id, reason: body.reason, after: { refundId: body.refundId, refundCents: body.refundCents, commissionableRefundCents, created: applied.created } } })
      return { created: applied.created > 0, adjustmentCount: applied.created }
    })
    return success(result)
  })
}
