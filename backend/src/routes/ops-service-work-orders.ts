import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

type ExecutorUser = { userType: string; roles?: unknown }

function roleCodes(roles: unknown): Set<string> {
  if (!Array.isArray(roles)) return new Set()
  return new Set(roles.map((role) => typeof role === 'string' ? role : (role && typeof role === 'object' && 'code' in role ? String((role as { code?: unknown }).code ?? '') : '')).filter(Boolean))
}

function executorScope(request: { user: ExecutorUser }) {
  const codes = roleCodes(request.user.roles)
  if (!['mobile_admin', 'pc_admin'].includes(request.user.userType) && !codes.has('service_cleaning_executor') && !codes.has('service_repair_executor')) throw createHttpError(403, '当前账号不能执行服务工单')
  if (codes.has('service_cleaning_executor') && codes.has('service_repair_executor')) return undefined
  if (codes.has('service_repair_executor')) return ['repair']
  if (codes.has('service_cleaning_executor')) return ['cleaning', 'maintenance', 'inspection']
  return undefined
}

function publicWorkOrder(row: { id: string; workOrderNo: string; serviceType: string; vehicleId: string | null; storeId: string | null; status: string; assigneeId: string | null; executorAmountCents: number; requirementSnapshot: unknown; evidence: unknown; acceptedAt: Date | null; completedAt: Date | null }) {
  return { ...row, executorAmountCents: row.executorAmountCents, requirementSnapshot: row.requirementSnapshot, evidence: row.evidence, acceptedAt: row.acceptedAt, completedAt: row.completedAt }
}

export async function registerOpsServiceWorkOrderRoutes(app: FastifyInstance) {
  app.get('/v1/service-work-orders/mine', { preHandler: [app.authenticate] }, async request => {
    const allowedTypes = executorScope(request)
    const query = z.object({ status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { adminStoreId: true } })
    const unassignedScope: Prisma.ServiceWorkOrderWhereInput = account?.adminStoreId
      ? { storeId: account.adminStoreId }
      : {}
    const where: Prisma.ServiceWorkOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(allowedTypes ? { serviceType: { in: allowedTypes } } : {}),
      OR: [{ assigneeId: request.user.sub }, { assigneeId: null, status: 'published', ...unassignedScope }]
    }
    const [items, total] = await Promise.all([app.prisma.serviceWorkOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize, select: { id: true, workOrderNo: true, serviceType: true, vehicleId: true, storeId: true, status: true, assigneeId: true, executorAmountCents: true, requirementSnapshot: true, evidence: true, acceptedAt: true, completedAt: true } }), app.prisma.serviceWorkOrder.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/service-work-orders/:id/accept', { preHandler: [app.authenticate] }, async request => {
    const allowedTypes = executorScope(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { adminStoreId: true } })
    const row = await app.prisma.serviceWorkOrder.updateMany({ where: { id, status: { in: ['published', 'returned_for_rework'] }, OR: [{ assigneeId: null, status: 'published', ...(account?.adminStoreId ? { storeId: account.adminStoreId } : {}) }, { assigneeId: request.user.sub }], ...(allowedTypes ? { serviceType: { in: allowedTypes } } : {}) }, data: { status: 'accepted', assigneeId: request.user.sub, acceptedAt: new Date(), acceptedById: request.user.sub } })
    if (row.count !== 1) throw createHttpError(409, '工单已被其他人员接单或不再可接')
    return success(publicWorkOrder(await app.prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id }, select: { id: true, workOrderNo: true, serviceType: true, vehicleId: true, storeId: true, status: true, assigneeId: true, executorAmountCents: true, requirementSnapshot: true, evidence: true, acceptedAt: true, completedAt: true } })))
  })

  app.post('/v1/service-work-orders/:id/evidence/upload', { preHandler: [app.authenticate] }, async request => {
    executorScope(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const workOrder = await app.prisma.serviceWorkOrder.findUnique({ where: { id }, select: { assigneeId: true, status: true, serviceType: true } })
    if (!workOrder) throw createHttpError(404, '服务工单不存在')
    if (workOrder.assigneeId !== request.user.sub) throw createHttpError(403, '只能上传本人已接单工单的证据')
    if (workOrder.status !== 'accepted') throw createHttpError(409, '只有已接单工单可以上传证据')
    return success(await persistMultipartUpload(app, request, 'service-work-order-evidence'))
  })

  app.post('/v1/service-work-orders/:id/complete', { preHandler: [app.authenticate] }, async request => {
    const allowedTypes = executorScope(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ evidence: z.array(z.string().trim().min(1)).min(1).max(30) }).strict().parse(request.body)
    const row = await app.prisma.serviceWorkOrder.updateMany({ where: { id, assigneeId: request.user.sub, status: 'accepted', ...(allowedTypes ? { serviceType: { in: allowedTypes } } : {}) }, data: { status: 'pending_acceptance', evidence: body.evidence, completedAt: new Date() } })
    if (row.count !== 1) throw createHttpError(409, '只有已接单工单可以提交完成')
    return success(publicWorkOrder(await app.prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id }, select: { id: true, workOrderNo: true, serviceType: true, vehicleId: true, storeId: true, status: true, assigneeId: true, executorAmountCents: true, requirementSnapshot: true, evidence: true, acceptedAt: true, completedAt: true } })))
  })
}
