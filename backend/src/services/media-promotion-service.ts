import { randomUUID } from 'node:crypto'
import type { MediaDescriptor, MediaVisibility } from '../lib/media-contract.js'
import { getStableObjectKey, moveOssObject, type OssMediaMover } from './media-asset-service.js'
import { createBusinessHttpError } from '../lib/http-error.js'

const PROMOTION_LEASE_MS = 2 * 60 * 1000
const MAX_PROMOTION_ATTEMPTS = 8

type PromotionAssetPlan = {
  assetId: string
  filename: string
  mimeType: string
  sourceKey: string
  targetKey: string
  sourceUrl: string
  sort: number
}

export type MediaPromotionPlan = {
  sessionId: string
  ownerType: string
  ownerId: string
  field: string
  purpose: string
  visibility: MediaVisibility
  assets: PromotionAssetPlan[]
}

type PromotionSessionInput = {
  sessionId: string
  field: string
  purpose?: string
  visibility?: MediaVisibility
  assetIds: string[]
}

type PromotionSession = {
  id: string
  domain: string
  purpose: string
  visibility: string
  createdBy: string
  ownerType?: string | null
  ownerId?: string | null
  status: string
  expiresAt: Date
  assets: Array<{
    id: string
    filename: string
    mimeType: string
    size: number
    uploadedBy?: string | null
    storageProvider: string
    objectKey?: string | null
    url: string
    uploadSessionId?: string | null
  }>
}

function promotionError(message: string) {
  const error = new Error(message)
  error.name = 'MediaPromotionError'
  return error
}

function ensureDomain(domain: string, ownerType: string) {
  const expected = ownerType === 'hosting_owner_car_application' ? 'hosting' : ownerType === 'community_post' ? 'community' : null
  if (!expected || expected !== domain) throw promotionError('业务域与实体类型不匹配')
}

async function lockSession(tx: any, id: string) {
  if (typeof tx.$queryRaw === 'function') await tx.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${id} FOR UPDATE`
}

async function buildSessionPlan(
  tx: any,
  input: PromotionSessionInput,
  actorId: string,
  ownerType: string,
  ownerId: string
): Promise<MediaPromotionPlan> {
  await lockSession(tx, input.sessionId)
  const session = await tx.mediaUploadSession.findUnique({ where: { id: input.sessionId }, include: { assets: true } }) as PromotionSession | null
  if (!session || session.createdBy !== actorId) throw promotionError('媒体上传会话不存在或无权使用')
  if (session.status !== 'draft' || session.expiresAt.getTime() <= Date.now()) throw promotionError('媒体上传会话已过期或已绑定')
  ensureDomain(session.domain, ownerType)
  const purpose = input.purpose ?? session.purpose
  const visibility = (input.visibility ?? session.visibility) as MediaVisibility
  if (purpose !== session.purpose || visibility !== session.visibility) throw promotionError('上传会话用途或可见性不一致')
  const requestedIds = [...new Set(input.assetIds)]
  const sessionIds = session.assets.map((asset) => asset.id)
  if (ownerType==='community_post' && (visibility!=='private'||purpose!=='gallery'||!requestedIds.length)) throw promotionError('社区仅允许私有图片')
  if (ownerType==='community_post' && requestedIds.length<sessionIds.length) {
    // Deleted previews and successful siblings of a failed upload remain private until the normal cleanup worker removes them.
    const discarded=await tx.mediaUploadSession.create({data:{domain:'community',purpose:'gallery',visibility:'private',createdBy:actorId,expiresAt:new Date()}})
    await tx.fileAsset.updateMany({where:{uploadSessionId:session.id,id:{notIn:requestedIds}},data:{uploadSessionId:discarded.id}})
  }
  if ((ownerType!=='community_post' && requestedIds.length !== sessionIds.length) || requestedIds.some((id) => !sessionIds.includes(id))) {
    throw promotionError('必须完整绑定上传会话中的全部媒体资产')
  }
  const assets = requestedIds.map((assetId, sort) => {
    const asset = session.assets.find((item) => item.id === assetId)
    if (!asset || asset.uploadSessionId !== session.id || asset.uploadedBy !== actorId) throw promotionError('媒体资产不属于当前上传会话')
    if (asset.storageProvider !== 'oss' || !asset.objectKey) throw promotionError('媒体资产尚未进入 OSS')
    const targetKey = getStableObjectKey(asset.objectKey, {
      domain: session.domain as MediaDescriptor['domain'],
      entityId: ownerId,
      purpose: purpose as MediaDescriptor['purpose'],
      visibility
    }, asset.filename, session.id)
    return {
      assetId: asset.id,
      filename: asset.filename,
      mimeType: asset.mimeType,
      sourceKey: asset.objectKey,
      targetKey,
      sourceUrl: asset.url,
      sort
    }
  })
  return { sessionId: session.id, ownerType, ownerId, field: input.field, purpose, visibility, assets }
}

export async function enqueueMediaPromotionJob(input: {
  tx: any
  operationKey: string
  actorId: string
  requestHash?: string
  ownerType: string
  ownerId: string
  promotions: PromotionSessionInput[]
}) {
  if (!input.promotions.length) throw promotionError('媒体晋升计划不能为空')
  const existing = await input.tx.mediaPromotionJob.findUnique({ where: { operationKey: input.operationKey } })
  if (existing) {
    if (existing.ownerType !== input.ownerType || existing.ownerId !== input.ownerId) throw promotionError('媒体晋升操作键已绑定其他业务实体')
    if (existing.actorId !== input.actorId) throw promotionError('媒体晋升操作键已绑定不同的操作人')
    if ((existing.requestHash ?? null) !== (input.requestHash ?? null)) throw promotionError('媒体晋升操作键已绑定不同的请求参数')
    const storedPromotions = Array.isArray(existing.plan)
      ? (existing.plan as Array<{ sessionId?: string; field?: string; purpose?: string; visibility?: string; assets?: Array<{ assetId?: string }> }>)
      : []
    const samePlan = storedPromotions.length === input.promotions.length && input.promotions.every((promotion) => {
      const stored = storedPromotions.find((candidate) => candidate.sessionId === promotion.sessionId)
      if (!stored || stored.field !== promotion.field || (promotion.purpose ?? undefined) !== (stored.purpose ?? undefined) || (promotion.visibility ?? undefined) !== (stored.visibility ?? undefined)) return false
      const storedAssetIds = (stored.assets ?? []).map((asset) => asset.assetId).filter((id): id is string => typeof id === 'string')
      return JSON.stringify(storedAssetIds) === JSON.stringify([...new Set(promotion.assetIds)])
    })
    if (!samePlan) throw promotionError('媒体晋升操作键已绑定不同的媒体参数')
    return { jobId: existing.id, operationKey: existing.operationKey, status: existing.status }
  }
  const plans: MediaPromotionPlan[] = []
  for (const promotion of input.promotions) {
    const plan = await buildSessionPlan(input.tx, promotion, input.actorId, input.ownerType, input.ownerId)
    await input.tx.mediaUploadSession.update({ where: { id: plan.sessionId }, data: { status: 'promoting', ownerType: input.ownerType, ownerId: input.ownerId } })
    plans.push(plan)
  }
  const job = await input.tx.mediaPromotionJob.create({
    data: {
      id: `mpj_${randomUUID().replaceAll('-', '')}`,
      operationKey: input.operationKey,
      ownerType: input.ownerType,
      ownerId: input.ownerId,
      actorId: input.actorId,
      requestHash: input.requestHash ?? null,
      plan: plans,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date()
    }
  })
  return { jobId: job.id, operationKey: job.operationKey, status: job.status }
}

function nextAttempt(attempt: number) {
  return new Date(Date.now() + Math.min(Math.max(attempt, 1) * 15_000, 5 * 60_000))
}

function parsePlans(value: unknown): MediaPromotionPlan[] {
  if (!Array.isArray(value)) throw promotionError('媒体晋升计划无效')
  return value as MediaPromotionPlan[]
}

/** Requeue only an intact failed job; never recreate assets already reclaimed by cleanup. */
export async function retryMediaPromotionJob(prisma: any, input: {
  jobId: string; actorId: string; actorPhone: string; reason: string
}) {
  return prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT \`id\` FROM \`MediaPromotionJob\` WHERE \`id\` = ${input.jobId} FOR UPDATE`
    const job = await tx.mediaPromotionJob.findUnique({ where: { id: input.jobId } })
    if (!job) throw createBusinessHttpError(404, '媒体处理任务不存在')
    if (job.status !== 'failed') throw createBusinessHttpError(409, '只有失败的媒体处理任务可以人工重试')
    if (job.ownerType === 'hosting_owner_car_application') {
      await tx.$queryRaw`SELECT \`id\` FROM \`HostingOwnerCarApplication\` WHERE \`id\` = ${job.ownerId} FOR UPDATE`
    } else if (job.ownerType === 'community_post') {
      await tx.$queryRaw`SELECT \`id\` FROM \`CommunityPost\` WHERE \`id\` = ${job.ownerId} FOR UPDATE`
    }
    const owner = job.ownerType === 'hosting_owner_car_application'
      ? await tx.hostingOwnerCarApplication.findUnique({ where: { id: job.ownerId } })
      : job.ownerType === 'community_post'
        ? await tx.communityPost.findUnique({ where: { id: job.ownerId } }) : null
    const expectedStatus = job.ownerType === 'hosting_owner_car_application' ? 'pending' : 'PENDING'
    const ownerActor = job.ownerType === 'hosting_owner_car_application' ? owner?.accountId : owner?.authorId
    if (!owner || owner.mediaStatus !== 'failed' || owner.status !== expectedStatus || owner.mediaOperationKey !== job.operationKey || ownerActor !== job.actorId) {
      throw createBusinessHttpError(409, '业务记录已变更，不能重试媒体处理')
    }
    const plans = parsePlans(job.plan)
    if(job.ownerType==='community_post' && plans.some(plan=>plan.visibility!=='private')) throw createBusinessHttpError(409,'旧社区公开图片不得重试')
    if (!plans.length) throw createBusinessHttpError(409, '媒体处理计划为空，不能重试')
    for (const plan of plans) {
      await lockSession(tx, plan.sessionId)
      const session = await tx.mediaUploadSession.findUnique({ where: { id: plan.sessionId }, include: { assets: true } })
      if (!session || session.status !== 'promoting' || session.expiresAt.getTime() <= Date.now() || session.ownerType !== job.ownerType || session.ownerId !== job.ownerId || session.createdBy !== job.actorId) {
        throw createBusinessHttpError(409, '上传会话已回收或归属已变更，请重新上传')
      }
      if (plan.ownerType !== job.ownerType || plan.ownerId !== job.ownerId || plan.assets.length !== session.assets.length || !plan.assets.length) {
        throw createBusinessHttpError(409, '媒体处理计划与上传会话不一致')
      }
      for (const asset of plan.assets) {
        await tx.$queryRaw`SELECT \`id\` FROM \`FileAsset\` WHERE \`id\` = ${asset.assetId} FOR UPDATE`
        const existing = await tx.fileAsset.findUnique({ where: { id: asset.assetId }, include: { references: true } })
        if (!existing || existing.uploadSessionId !== plan.sessionId || existing.uploadedBy !== job.actorId || existing.storageProvider !== 'oss' || existing.references.length || ![asset.sourceKey, asset.targetKey].includes(existing.objectKey)) {
          throw createBusinessHttpError(409, '媒体资产已回收、引用或归属已变更，请重新上传')
        }
      }
    }
    const updated = await tx.mediaPromotionJob.update({ where: { id: job.id }, data: {
      status: 'pending', attempts: 0, nextAttemptAt: new Date(), leaseUntil: null, leaseToken: null, lastError: null
    } })
    const ownerModel = job.ownerType === 'hosting_owner_car_application' ? tx.hostingOwnerCarApplication : tx.communityPost
    await ownerModel.update({ where: { id: job.ownerId }, data: { mediaStatus: 'pending' } })
    await tx.adminAuditLog.create({ data: {
      module: 'media', action: 'media.promotion.retry', actorId: input.actorId,
      actorPhone: input.actorPhone, actorName: input.actorPhone,
      targetType: 'media_promotion_job', targetId: job.id, reason: input.reason,
      before: { status: job.status, attempts: job.attempts }, after: { status: updated.status, attempts: updated.attempts }
    } })
    return updated
  })
}

async function updateRetryableFailure(prisma: any, jobId: string, error: unknown, attempts: number, leaseToken: string) {
  const message = error instanceof Error ? error.message : String(error)
  const failed = attempts >= MAX_PROMOTION_ATTEMPTS
  const result = await prisma.mediaPromotionJob.updateMany({
    where: { id: jobId, status: 'processing', leaseToken },
    data: {
      status: failed ? 'failed' : 'pending',
      leaseUntil: null,
      leaseToken: null,
      nextAttemptAt: failed ? new Date() : nextAttempt(attempts),
      lastError: message
    }
  })
  if (!result.count) return message
  if (failed) {
    const job = await prisma.mediaPromotionJob.findUnique({ where: { id: jobId } })
    if (job?.ownerType === 'hosting_owner_car_application') {
      await prisma.hostingOwnerCarApplication.updateMany({ where: { id: job.ownerId, mediaStatus: 'pending' }, data: { mediaStatus: 'failed' } })
    }
    if (job?.ownerType === 'community_post' && typeof prisma.communityPost?.updateMany === 'function') {
      await prisma.communityPost.updateMany({ where: { id: job.ownerId, mediaStatus: 'pending' }, data: { mediaStatus: 'failed' } })
    }
  }
  return message
}

export async function processMediaPromotionJob(
  prisma: any,
  storage: Pick<OssMediaMover, 'move'>,
  jobId: string,
  options?: { leaseMs?: number; now?: Date }
) {
  const now = options?.now ?? new Date()
  const current = await prisma.mediaPromotionJob.findUnique({ where: { id: jobId } })
  if (!current || ['completed', 'failed'].includes(current.status)) return current
  if (current.nextAttemptAt && new Date(current.nextAttemptAt).getTime() > now.getTime()) return current
  if (current.status === 'processing' && current.leaseUntil && new Date(current.leaseUntil).getTime() >= now.getTime()) return current
  const leaseToken = randomUUID()
  const claimed = await prisma.mediaPromotionJob.updateMany({
    where: { id: jobId, OR: [
      { status: 'pending', nextAttemptAt: { lte: now } },
      { status: 'processing', leaseUntil: { lt: now } }
    ] },
    data: { status: 'processing', attempts: { increment: 1 }, leaseUntil: new Date(now.getTime() + (options?.leaseMs ?? PROMOTION_LEASE_MS)), leaseToken }
  })
  if (!claimed.count) return prisma.mediaPromotionJob.findUnique({ where: { id: jobId } })
  const claimedJob = await prisma.mediaPromotionJob.findUnique({ where: { id: jobId } })
  if (!claimedJob) throw promotionError('媒体晋升任务不存在')
  const plans = parsePlans(claimedJob.plan)
  if(claimedJob.ownerType==='community_post' && plans.some(plan=>plan.visibility!=='private')) return prisma.mediaPromotionJob.update({where:{id:jobId,leaseToken},data:{status:'failed',lastError:'旧社区公开媒体任务已停止',leaseToken:null,leaseUntil:null}})
  try {
    for (const plan of plans) {
      for (const asset of plan.assets) {
        await storage.move(asset.sourceKey, asset.targetKey, { mime: asset.mimeType, visibility: plan.visibility })
      }
    }
    const finalized = await (typeof prisma.$transaction === 'function' ? prisma.$transaction(async (tx: any) => {
      const latest = await tx.mediaPromotionJob.findUnique({ where: { id: jobId } })
      if (!latest || latest.status !== 'processing' || latest.leaseToken !== leaseToken) throw promotionError('媒体晋升任务租约已失效')
      for (const plan of plans) {
        for (const asset of plan.assets) {
          await tx.fileAsset.update({ where: { id: asset.assetId }, data: { objectKey: asset.targetKey, path: asset.targetKey, url: plan.visibility === 'private' ? '' : asset.sourceUrl ? asset.sourceUrl.replace(asset.sourceKey, asset.targetKey) : asset.targetKey } })
        }
        await tx.fileAssetReference.createMany({ data: plan.assets.map((asset) => ({ assetId: asset.assetId, ownerType: plan.ownerType, ownerId: plan.ownerId, field: plan.field, purpose: plan.purpose, sort: asset.sort, visibility: plan.visibility })), skipDuplicates: true })
        await tx.mediaUploadSession.update({ where: { id: plan.sessionId }, data: { status: 'bound', boundAt: new Date(), ownerType: plan.ownerType, ownerId: plan.ownerId } })
      }
      if (latest.ownerType === 'hosting_owner_car_application') {
        await tx.hostingOwnerCarApplication.updateMany({ where: { id: latest.ownerId, mediaStatus: 'pending' }, data: { mediaStatus: 'ready' } })
      }
      if (latest.ownerType === 'community_post' && typeof tx.communityPost?.updateMany === 'function') {
        const imagePlan = plans.find((plan) => plan.ownerType === 'community_post' && plan.field === 'images')
        if (imagePlan) {
          const finalImages = [...imagePlan.assets]
            .sort((left, right) => left.sort - right.sort)
            .map((asset) => asset.assetId)
          await tx.communityPost.updateMany({ where: { id: latest.ownerId, mediaStatus: 'pending' }, data: { images: finalImages, mediaStatus: 'ready' } })
        }
      }
      return tx.mediaPromotionJob.update({ where: { id: jobId }, data: { status: 'completed', leaseUntil: null, leaseToken: null, lastError: null } })
    }) : null)
    return finalized ?? prisma.mediaPromotionJob.findUnique({ where: { id: jobId } })
  } catch (error) {
    await updateRetryableFailure(prisma, jobId, error, Number(claimedJob.attempts ?? 1), leaseToken)
    throw error
  }
}

export async function runMediaPromotionCycle(
  prisma: any,
  storage: Pick<OssMediaMover, 'move'>,
  options?: { now?: Date; limit?: number }
) {
  const now = options?.now ?? new Date()
  const jobs = await prisma.mediaPromotionJob.findMany({
    where: { OR: [
      { status: 'pending', nextAttemptAt: { lte: now } },
      { status: 'processing', leaseUntil: { lt: now } }
    ] },
    orderBy: { createdAt: 'asc' },
    take: options?.limit ?? 5
  })
  const result = { inspected: jobs.length, completed: 0, retryable: 0, failed: 0 }
  for (const job of jobs) {
    try {
      const current = await processMediaPromotionJob(prisma, storage, job.id, options)
      if (current?.status === 'completed') result.completed++
      if (current?.status === 'failed') result.failed++
    } catch {
      result.retryable++
    }
  }
  return result
}

export { moveOssObject }
