import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

export async function registerOpsMallRoutes(app: FastifyInstance) {
  async function staff(accountId: string) {
    const account = await app.prisma.account.findUnique({ where: { id: accountId }, select: { status: true, userType: true, adminStoreId: true } })
    if (!account || account.status !== 'active' || !['mobile_admin','pc_admin'].includes(account.userType) || !account.adminStoreId) throw createHttpError(403, '请配置有效现场人员及所属门店')
    return account
  }
  const publicTask = (item: { id: string; listingId: string; status: string; startsAt: Date; endsAt: Date; updatedAt: Date }) => ({ id: item.id, listingId: item.listingId, status: item.status, startsAt: item.startsAt, endsAt: item.endsAt, updatedAt: item.updatedAt })
  const deliveryView = (item: { id: string; orderId: string; storeId: string; assigneeId: string | null; status: string; evidence: unknown; expectedVersion: Date; updatedAt: Date }) => ({ id: item.id, orderId: item.orderId, storeId: item.storeId, assigneeId: item.assigneeId, status: item.status, evidence: item.evidence, expectedVersion: item.expectedVersion, updatedAt: item.updatedAt })
  app.get('/v1/mall/deliveries', { preHandler: [app.authenticate] }, async request => {
    const account = await staff(request.user.sub)
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { storeId: account.adminStoreId!, ...(account.userType === 'mobile_admin' ? { assigneeId: request.user.sub } : {}) }
    const [items, total] = await Promise.all([app.prisma.mallDeliveryTask.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.mallDeliveryTask.count({ where })])
    return success({ items: items.map(deliveryView), total, page: query.page, pageSize: query.pageSize })
  })
  app.post('/v1/mall/deliveries/:id/complete', { preHandler: [app.authenticate] }, async request => {
    const account = await staff(request.user.sub)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ expectedVersion: z.coerce.date(), evidenceAssetId: z.string().min(1), receiver: z.string().trim().min(1).max(80), note: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const task = await tx.mallDeliveryTask.findFirst({ where: { id, storeId: account.adminStoreId!, ...(account.userType === 'mobile_admin' ? { assigneeId: request.user.sub } : {}) }, include: { order: true } })
      if (!task) throw createHttpError(404, '交付任务不存在或未分配给当前人员')
      if (task.expectedVersion.getTime() !== body.expectedVersion.getTime()) throw createHttpError(409, '任务已变化，请刷新后重试')
      if (!['paid', 'delivered'].includes(task.order.status) || !['pending', 'in_progress'].includes(task.status)) throw createHttpError(409, '销售订单或交付任务当前不可完成')
      const asset = await tx.fileAsset.findFirst({ where: { id: body.evidenceAssetId, kind: `mall-transfer-${task.orderId}`, uploadedBy: request.user.sub, references: { some: { ownerType: 'mall_delivery_task', ownerId: id, field: 'evidence', purpose: 'attachment', visibility: 'private' } } }, select: { id: true } })
      if (!asset) throw createHttpError(403, '交付凭证不存在、未受控或不属于当前任务')
      const changed = await tx.mallDeliveryTask.updateMany({ where: { id, storeId: task.storeId, assigneeId: task.assigneeId, status: task.status, expectedVersion: body.expectedVersion }, data: { status: 'completed', evidence: { evidenceAssetId: asset.id, receiver: body.receiver, note: body.note, recordedById: request.user.sub, recordedAt: new Date().toISOString() }, expectedVersion: new Date() } })
      if (changed.count !== 1) throw createHttpError(409, '任务已变化，请刷新后重试')
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.delivery.complete', actorId: request.user.sub, targetType: 'mall_delivery_task', targetId: id, reason: body.note, after: { status: 'completed', orderId: task.orderId } } })
      return tx.mallDeliveryTask.findUniqueOrThrow({ where: { id } })
    })
    return success(deliveryView(result))
  })
  app.post('/v1/mall/deliveries/:id/evidence/upload', { preHandler: [app.authenticate] }, async request => {
    const account = await staff(request.user.sub)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const task = await app.prisma.mallDeliveryTask.findFirst({ where: { id, storeId: account.adminStoreId!, ...(account.userType === 'mobile_admin' ? { assigneeId: request.user.sub } : {}) }, select: { orderId: true } })
    if (!task) throw createHttpError(404, '交付任务不存在或未分配给当前人员')
    const uploaded = await persistMultipartUpload(app, request, `mall-transfer-${task.orderId}`, { mediaOnly: false, maxBytes: 15 * 1024 * 1024, mediaDescriptor: { domain: 'mall', entityId: task.orderId, purpose: 'attachment', visibility: 'private' } })
    await app.prisma.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'mall_delivery_task', ownerId: id, field: 'evidence', purpose: 'attachment', visibility: 'private' } })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })
  app.get('/v1/mall/appointments', { preHandler: [app.authenticate] }, async request => {
    const account = await staff(request.user.sub)
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { storeId: account.adminStoreId!, lead: { assigneeId: request.user.sub } }
    const [items,total] = await Promise.all([app.prisma.vehicleViewingAppointment.findMany({ where, orderBy: [{ startsAt: 'desc' },{ id: 'asc' }], skip: (query.page-1)*query.pageSize, take: query.pageSize }), app.prisma.vehicleViewingAppointment.count({ where })])
    return success({ items: items.map(publicTask), total, page: query.page, pageSize: query.pageSize })
  })
  app.post('/v1/mall/appointments/:id/result', { preHandler: [app.authenticate] }, async request => {
    const account = await staff(request.user.sub)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsed = z.object({ status: z.enum(['completed','no_show']), expectedVersion: z.coerce.date(), reason: z.string().trim().min(1).max(300) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请填写到店结果与核验说明')
    const body = parsed.data
    const result = await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, `mall-viewing:${account.adminStoreId}`)
      await tx.$queryRaw`SELECT \`id\` FROM \`VehicleViewingAppointment\` WHERE \`id\` = ${id} FOR UPDATE`
      const appointment = await tx.vehicleViewingAppointment.findFirst({ where: { id, storeId: account.adminStoreId!, lead: { assigneeId: request.user.sub } } })
      if (!appointment) throw createHttpError(404, '本人看车任务不存在')
      if (appointment.updatedAt.getTime() !== body.expectedVersion.getTime()) throw createHttpError(409, '任务已变化，请刷新后重试')
      if (appointment.status !== 'confirmed' || appointment.startsAt > new Date() || (body.status === 'no_show' && appointment.endsAt > new Date())) throw createHttpError(409, '当前任务状态或时间不允许登记该结果')
      const updated = await tx.vehicleViewingAppointment.update({ where: { id }, data: { status: body.status } })
      await tx.adminAuditLog.create({ data: { module: 'mall', action: 'mall.appointment.ops-result', actorId: request.user.sub, targetType: 'viewing_appointment', targetId: id, reason: body.reason, before: { status: appointment.status }, after: { status: updated.status } } })
      return updated
    })
    return success(publicTask(result))
  })
}
