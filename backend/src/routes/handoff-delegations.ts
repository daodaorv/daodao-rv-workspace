import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { acceptancePhotoContent } from '../services/acceptance-media.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { bindFulfillmentPrivateAssets } from '../services/fulfillment-service.js'
import { createHttpError, ensurePlatformStaffPermission, hasPlatformStaffPermission } from './admin-helpers.js'

const requestPermission = 'rental.handoff.delegation.request'
const reviewPermission = 'rental.handoff.delegation.review'
const submission = z.object({ onsitePerson: z.string().trim().min(1).max(120), reason: z.string().trim().min(1).max(1000), assetIds: z.array(z.string().trim().min(1)).min(1).max(30) }).strict()

async function handoffContext(tx: Prisma.TransactionClient, id: string) {
  const task = await tx.fulfillmentTask.findUnique({ where: { id }, select: { taskType: true, status: true, cooperationServiceId: true, order: { select: { id: true, pickupStoreId: true, returnStoreId: true, vehicleId: true } } } })
  if (!task?.order || task.cooperationServiceId || !['pickup', 'return'].includes(task.taskType)) throw createHttpError(404, '未找到租赁取还车任务')
  if (!['pending', 'accepted', 'in_progress'].includes(task.status)) throw createHttpError(409, '该任务已结束')
  return { orderId: task.order.id, vehicleId: task.order.vehicleId, storeId: task.taskType === 'pickup' ? task.order.pickupStoreId : task.order.returnStoreId, taskType: task.taskType }
}

function matchesContext(metadata: Prisma.JsonValue, context: Awaited<ReturnType<typeof handoffContext>>) {
  return metadata && typeof metadata === 'object' && !Array.isArray(metadata) &&
    Object.entries(context).every(([key, value]) => metadata[key] === value)
}

async function lostSigningAccess(db: Prisma.TransactionClient, applicant: string | null) {
  return !applicant || !await hasPlatformStaffPermission(db, applicant, requestPermission)
}

export async function checkApprovedHandoffDelegation(tx: Prisma.TransactionClient, taskId: string, id: string, operatorId: string) {
  const record = await tx.fulfillmentTaskLog.findFirst({ where: { id, taskId, operatorId, action: 'delegation_requested', status: 'approved' } })
  if (!record || await lostSigningAccess(tx, operatorId)) throw createHttpError(403, '请使用本人已获复核通过的代办申请')
  const context = await handoffContext(tx, taskId)
  if (!matchesContext(record.metadata, context)) throw createHttpError(409, '订单、车辆或门店已变更，请重新申请代办')
}

export async function consumeHandoffDelegation(tx: Prisma.TransactionClient, taskId: string, id: string, operatorId: string) {
  await checkApprovedHandoffDelegation(tx, taskId, id, operatorId)
  await tx.fulfillmentTaskLog.update({ where: { id }, data: { status: 'executed' } })
}

export function registerHandoffDelegations(app: FastifyInstance) {
  const base = '/v1/handoff-delegations/:taskId'
  app.get(base + '/mine', { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, requestPermission)
    const { taskId } = request.params as { taskId: string }
    const where = { taskId, operatorId: request.user.sub, action: 'delegation_requested' }
    const select = { id: true, status: true } as const
    const approved = await app.prisma.fulfillmentTaskLog.findFirst({ where: { ...where, status: 'approved' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select })
    return success(approved ?? await app.prisma.fulfillmentTaskLog.findFirst({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select }))
  })
  app.get('/v1/handoff-delegations', { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, reviewPermission)
    const rows = await app.prisma.fulfillmentTaskLog.findMany({ where: { action: 'delegation_requested', status: { in: ['pending_review', 'approved'] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, status: true, operatorId: true, taskId: true, task: { select: { taskType: true, order: { select: { orderNo: true } } } } } })
    const eligible = new Map<string | null, boolean>()
    for (const row of rows) {
      if (row.status === 'approved' && !eligible.has(row.operatorId)) eligible.set(row.operatorId, await lostSigningAccess(app.prisma, row.operatorId))
    }
    return success(rows.filter(row => row.status === 'pending_review' || eligible.get(row.operatorId)).map(row => ({ id: row.id, taskId: row.taskId, taskType: row.task.taskType, orderNo: row.task.order?.orderNo })))
  })
  app.get(base + '/:id/evidence/:assetId', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensurePlatformStaffPermission(app, request, reviewPermission)
    const { taskId, id, assetId } = request.params as { taskId: string; id: string; assetId: string }
    const reference = await app.prisma.fileAssetReference.findFirst({ where: { assetId, ownerType: 'fulfillment_task', ownerId: taskId, field: 'delegation-' + id, purpose: 'evidence', visibility: 'private' }, include: { asset: true } })
    if (!reference) throw createHttpError(404, '未找到本申请的原始凭证')
    const data = await acceptancePhotoContent(app, reference.asset, true)
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff').type(reference.asset.mimeType).send(data)
  })
  app.get(base + '/pending', { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, reviewPermission)
    const { taskId } = request.params as { taskId: string }
    const pending = await app.prisma.fulfillmentTaskLog.findFirst({ where: { taskId, action: 'delegation_requested', status: { in: ['pending_review', 'approved'] } } })
    if (!pending || (pending.status === 'approved' && !await lostSigningAccess(app.prisma, pending.operatorId))) return success(null)
    const { onsitePerson, reason, assetIds } = submission.strip().parse(pending.metadata)
    const applicant = pending.operatorId && await app.prisma.account.findUnique({ where: { id: pending.operatorId }, select: { nickname: true } })
    return success({ id: pending.id, onsitePerson, reason, assetIds, revokeOnly: pending.status === 'approved', applicantName: applicant ? applicant.nickname : '原申请人已不可用', requestedAt: pending.createdAt, canReview: pending.operatorId !== request.user.sub })
  })
  app.post(base + '/evidence', { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, requestPermission)
    const { taskId } = request.params as { taskId: string }
    await handoffContext(app.prisma, taskId)
    return success(await persistMultipartUpload(app, request, 'fulfillment-evidence', { mediaOnly: true, maxBytes: 50 * 1024 * 1024, mediaDescriptor: { domain: 'fulfillment', entityId: taskId, purpose: 'evidence', visibility: 'private' } }))
  })
  app.post(base, { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, requestPermission)
    const { taskId } = request.params as { taskId: string }
    const body = submission.parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM FulfillmentTask WHERE id = ${taskId} FOR UPDATE`
      const context = await handoffContext(tx, taskId)
      const active = await tx.fulfillmentTaskLog.findFirst({ where: { taskId, action: 'delegation_requested', status: { in: ['pending_review', 'approved'] } } })
      if (active && matchesContext(active.metadata, context)) throw createHttpError(409, active.status === 'approved' ? '该任务已有待签署代办申请' : '该任务已有待复核代办申请')
      if (active) await tx.fulfillmentTaskLog.update({ where: { id: active.id }, data: { status: 'expired' } })
      const record = await tx.fulfillmentTaskLog.create({ data: { taskId, action: 'delegation_requested', status: 'pending_review', operatorId: request.user.sub, sensitiveOverride: true, note: body.reason, metadata: { ...body, ...context } }, select: { id: true, status: true } })
      await bindFulfillmentPrivateAssets(tx, taskId, request.user.sub, body.assetIds, 'delegation-' + record.id)
      return record
    }))
  })
  app.post(base + '/:id/review', { preHandler: [app.authenticate] }, async request => {
    await ensurePlatformStaffPermission(app, request, reviewPermission)
    const { taskId, id } = request.params as { taskId: string; id: string }
    const { decision, note } = z.object({ decision: z.enum(['approved', 'rejected', 'revoke']), note: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM FulfillmentTask WHERE id = ${taskId} FOR UPDATE`
      const record = await tx.fulfillmentTaskLog.findFirst({ where: { id, taskId, action: 'delegation_requested' } })
      if (!record) throw createHttpError(404, '代办申请不存在')
      if (record.operatorId === request.user.sub) throw createHttpError(403, '代办申请须由另一名授权员工复核')
      if (decision === 'revoke') {
        const audit = { taskId, action: 'delegation_revoked', operatorId: request.user.sub }
        const select = { id: true, status: true } as const
        if (record.status === 'expired') {
          const previous = await tx.fulfillmentTaskLog.findFirst({ where: { ...audit, metadata: { path: '$.requestId', equals: id } }, select })
          if (previous) return previous
        }
        if (record.status !== 'approved' || !await lostSigningAccess(tx, record.operatorId)) throw createHttpError(409, '仅可作废已失去签署权限的获批申请')
        await tx.fulfillmentTaskLog.update({ where: { id }, data: { status: 'expired' } })
        return tx.fulfillmentTaskLog.create({ data: { ...audit, status: 'expired', sensitiveOverride: true, note, metadata: { requestId: id, applicantId: record.operatorId } }, select })
      }
      if (record.status !== 'pending_review') throw createHttpError(409, '代办申请已经复核')
      if (decision === 'approved') {
        const context = await handoffContext(tx, taskId)
        if (!matchesContext(record.metadata, context)) throw createHttpError(409, '车辆、门店或订单节点已变化，请退回申请后重新登记')
      }
      await tx.fulfillmentTaskLog.update({ where: { id }, data: { status: decision } })
      return tx.fulfillmentTaskLog.create({ data: { taskId, action: 'delegation_reviewed', status: decision, operatorId: request.user.sub, sensitiveOverride: true, note, metadata: { requestId: id } }, select: { id: true, status: true } })
    }))
  })
}
