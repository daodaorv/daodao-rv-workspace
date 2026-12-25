import { buildMediaObjectKey } from '../lib/media-key.js'
import type { MediaDescriptor, MediaVisibility } from '../lib/media-contract.js'
import { getMediaSessionBytesError, getMediaSessionQuota } from '../lib/media-session-quota.js'
import { randomUUID } from 'node:crypto'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from './oss-config-service.js'

export interface OssMediaStorage {
  put(key: string, buffer: Buffer, options: { mime: string; headers: Record<string, string> }): Promise<void>
  delete(key: string): Promise<void>
}

export interface OssMediaReader {
  get(key: string): Promise<{ content?: Buffer | Uint8Array | string }>
}

export interface OssMediaMover {
  move(sourceKey: string, targetKey: string, options?: { mime: string; visibility: MediaVisibility }): Promise<void>
  delete?(key: string): Promise<void>
}

export function createOssMoveJournal(storage: Pick<OssMediaMover, 'move'>) {
  const entries: Array<{ sourceKey: string; targetKey: string; options?: { mime: string; visibility: MediaVisibility } }> = []
  return {
    storage: {
      move: async (sourceKey: string, targetKey: string, options?: { mime: string; visibility: MediaVisibility }) => {
        await storage.move(sourceKey, targetKey, options)
        const compensated = entries.findIndex(entry => entry.sourceKey === targetKey && entry.targetKey === sourceKey)
        if (compensated >= 0) entries.splice(compensated, 1)
        else entries.push({ sourceKey, targetKey, options })
      }
    } satisfies Pick<OssMediaMover, 'move'>,
    rollback: async () => {
      const rollbackErrors: unknown[] = []
      for (const entry of [...entries].reverse()) {
        try {
          await storage.move(entry.targetKey, entry.sourceKey, entry.options)
          entries.splice(entries.indexOf(entry), 1)
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      if (rollbackErrors.length) throw new AggregateError(rollbackErrors, 'OSS 事务补偿失败，可重试')
    }
  }
}

export class MediaUploadSessionError extends Error {
  readonly statusCode: number

  constructor(statusCode: number, message: string) {
    super(message)
    this.name = 'MediaUploadSessionError'
    this.statusCode = statusCode
  }
}

class MediaUploadPromotionInFlight extends Error {
  constructor() {
    super('上传会话正在绑定')
    this.name = 'MediaUploadPromotionInFlight'
  }
}

type MediaSessionAsset = {
  id: string
  filename: string
  mimeType: string
  size: number
  uploadedBy?: string | null
  storageProvider: string
  objectKey?: string | null
  path: string
  url: string
  uploadSessionId?: string | null
  references?: Array<{ id: string }>
}

type MediaSession = {
  id: string
  domain: string
  purpose: string
  visibility: string
  createdBy: string
  ownerType?: string | null
  ownerId?: string | null
  status: string
  expiresAt: Date
  boundAt?: Date | null
  updatedAt?: Date | null
  assets?: MediaSessionAsset[]
}

const PROMOTION_LEASE_MS = 15 * 60 * 1000

const MEDIA_ENTITY_DOMAINS: Record<string, string> = {
  value_fee: 'value-fees',
  rating: 'ratings',
  vehicle_model: 'vehicle-models',
  vehicle: 'vehicles',
  campsite: 'campsites',
  tour: 'tours',
  store: 'stores',
  content_page: 'content-pages',
  help_article: 'help',
  rental_rule: 'rental-rules',
  special_offer: 'special-offers',
  media_asset: 'media-library',
  hosting_owner_car_application: 'hosting'
}

function ensureEntityDomain(domain: string, ownerType: string) {
  const expectedDomain = MEDIA_ENTITY_DOMAINS[ownerType]
  if (!expectedDomain || expectedDomain !== domain) throw new MediaUploadSessionError(400, '业务域与实体类型不匹配')
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function isMissingStorageObject(error: unknown) {
  const candidate = error as { code?: unknown; status?: unknown; statusCode?: unknown } | null
  return candidate?.code === 'NoSuchKey' || candidate?.status === 404 || candidate?.statusCode === 404
}

type OssObjectClient = {
  get(key: string): Promise<{ content?: Buffer | Uint8Array | string }>
  put(key: string, content: Buffer, options: { mime?: string; headers?: Record<string, string> }): Promise<unknown>
  delete(key: string): Promise<unknown>
}

function objectContentBuffer(content: Buffer | Uint8Array | string | undefined, key: string) {
  if (content === undefined) throw new Error(`OSS 对象 ${key} 缺少内容`)
  return Buffer.isBuffer(content) ? content : Buffer.from(content)
}

/**
 * Move an OSS object while treating lost PUT/DELETE responses as retry-safe.
 * The target is only accepted after a lost PUT response when its bytes match
 * the source. A lost source-delete response is accepted only after a 404
 * probe, so a retry cannot duplicate or silently discard the object.
 */
export async function moveOssObject(
  client: OssObjectClient,
  sourceKey: string,
  targetKey: string,
  options?: { mime?: string; visibility?: MediaVisibility }
) {
  let source: { content?: Buffer | Uint8Array | string }
  try {
    source = await client.get(sourceKey)
  } catch (error) {
    if (!isMissingStorageObject(error)) throw error
    try {
      await client.get(targetKey)
      return
    } catch {
      throw error
    }
  }

  const sourceContent = objectContentBuffer(source.content, sourceKey)
  try {
    await client.put(targetKey, sourceContent, {
      mime: options?.mime,
      headers: options?.visibility === 'private' ? { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } : { 'x-oss-forbid-overwrite': 'true' }
    })
  } catch (error) {
    let target: { content?: Buffer | Uint8Array | string }
    try {
      target = await client.get(targetKey)
    } catch (probeError) {
      if (isMissingStorageObject(probeError)) throw error
      throw new AggregateError([error, probeError], `OSS 目标对象写入状态未知：${targetKey}`)
    }
    const targetContent = objectContentBuffer(target.content, targetKey)
    if (!targetContent.equals(sourceContent)) {
      try { await client.delete(targetKey) } catch (cleanupError) { throw new AggregateError([error, cleanupError], `OSS 目标对象内容不一致且清理失败：${targetKey}`) }
      throw error
    }
  }

  try {
    await client.delete(sourceKey)
  } catch (error) {
    try {
      await client.get(sourceKey)
    } catch (probeError) {
      if (isMissingStorageObject(probeError)) return
      try { await client.delete(targetKey) } catch (cleanupError) { throw new AggregateError([error, probeError, cleanupError], `OSS 源对象删除状态未知且目标清理失败：${sourceKey}`) }
      throw new AggregateError([error, probeError], `OSS 源对象删除状态未知：${sourceKey}`)
    }
    try { await client.delete(targetKey) } catch (cleanupError) { throw new AggregateError([error, cleanupError], `OSS 草稿对象删除失败，目标对象 ${targetKey} 需要清理`) }
    throw error
  }
}

export function getStableObjectKey(sourceKey: string, descriptor: MediaDescriptor, filename: string, sessionId: string) {
  const marker = `${descriptor.visibility}/draft/${sessionId}/`
  const nestedMarkerIndex = sourceKey.lastIndexOf(`/${marker}`)
  const markerIndex = sourceKey.startsWith(marker) ? 0 : nestedMarkerIndex < 0 ? -1 : nestedMarkerIndex + 1
  if (markerIndex < 0) throw new MediaUploadSessionError(409, '草稿媒体对象目录无效')
  const prefix = sourceKey.slice(0, markerIndex).replace(/\/$/u, '')
  const prefixSegments = prefix ? prefix.split('/') : []
  if (prefixSegments.some(segment => !segment || segment === '.' || segment === '..' || segment.includes('\\'))) throw new MediaUploadSessionError(409, '草稿媒体对象目录无效')
  // Persisted draft objects receive a generated prefix before the original
  // filename. Keep that source leaf when it is available so two uploads named
  // `photo.jpg` cannot collapse onto the same entity key during promotion.
  const sourceLeaf = sourceKey.slice(sourceKey.lastIndexOf('/') + 1)
  const stableFilename = sourceLeaf || filename
  const stableKey = buildMediaObjectKey({ ...descriptor, draftSessionId: undefined }, stableFilename)
  return [prefix, stableKey].filter(Boolean).join('/')
}

function replaceObjectKeyInUrl(url: string, sourceKey: string, targetKey: string) {
  if (!url) return ''
  const position = url.lastIndexOf(sourceKey)
  return position < 0 ? url : `${url.slice(0, position)}${targetKey}`
}

async function runTransaction<T>(db: any, callback: (tx: any) => Promise<T>) {
  return db.$transaction ? db.$transaction(callback) : callback(db)
}

async function waitForBoundPromotion(input: PromoteDraftAssetsInput, attempts = 100) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const latest = await input.prisma.mediaUploadSession.findUnique({ where: { id: input.sessionId }, include: { assets: true } }) as MediaSession | null
    if (!latest || latest.createdBy !== input.actorId) return null
    if (latest.status === 'bound' && latest.ownerType === input.ownerType && latest.ownerId === input.ownerId) {
      return { sessionId: latest.id, status: latest.status, assetIds: (latest.assets ?? []).map((asset: MediaSessionAsset) => asset.id), ownerType: latest.ownerType, ownerId: latest.ownerId }
    }
    if (latest.status !== 'promoting') return null
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  return null
}

export interface PromoteDraftAssetsInput {
  archiveModelId?: string
  archiveFolder?: { id: string; name: string }
  prisma: any
  sessionId: string
  actorId: string
  ownerType: string
  ownerId: string
  field: string
  purpose?: string
  visibility?: MediaVisibility
  assetIds?: readonly string[]
  storage: Pick<OssMediaMover, 'move'>
}

export async function promoteDraftAssets(input: PromoteDraftAssetsInput) {
  if (input.ownerType === 'community_post') throw new MediaUploadSessionError(403, '社区图片必须通过发帖事务归档')
  const session = await input.prisma.mediaUploadSession.findUnique({
    where: { id: input.sessionId },
    include: { assets: true }
  }) as MediaSession | null
  if (!session || session.createdBy !== input.actorId) throw new MediaUploadSessionError(404, '上传会话不存在')
  if (session.status === 'bound') {
    if (session.ownerType !== input.ownerType || session.ownerId !== input.ownerId) throw new MediaUploadSessionError(409, '上传会话已绑定其他业务实体')
    return { sessionId: session.id, status: session.status, assetIds: (session.assets ?? []).map((asset: MediaSessionAsset) => asset.id), ownerType: session.ownerType, ownerId: session.ownerId }
  }
  if (session.status === 'promoting' && session.ownerType === input.ownerType && session.ownerId === input.ownerId) {
    const completed = await waitForBoundPromotion(input)
    if (completed) return completed
    throw new MediaUploadSessionError(409, '上传会话已被其他请求处理')
  }
  if (session.status !== 'draft') throw new MediaUploadSessionError(409, '上传会话状态不允许绑定')
  if (session.expiresAt.getTime() <= Date.now()) throw new MediaUploadSessionError(410, '上传会话已过期')
  ensureEntityDomain(session.domain, input.ownerType)
  if (session.ownerType && session.ownerType !== input.ownerType) throw new MediaUploadSessionError(409, '上传会话业务实体类型不一致')
  if (session.ownerId && session.ownerId !== input.ownerId) throw new MediaUploadSessionError(409, '上传会话业务实体不一致')
  const purpose = input.purpose ?? session.purpose
  const visibility = input.visibility ?? session.visibility as MediaVisibility
  if (purpose !== session.purpose || visibility !== session.visibility) throw new MediaUploadSessionError(400, '上传会话用途或可见性不一致')
  const quota = getMediaSessionQuota({ domain: session.domain, purpose })
  const requestedIds = input.assetIds ? [...new Set(input.assetIds)] : (session.assets ?? []).map((asset: MediaSessionAsset) => asset.id)
  if (!requestedIds.length) throw new MediaUploadSessionError(400, '上传会话没有可绑定的媒体资产')
  if (requestedIds.length > quota.maxAssets) throw new MediaUploadSessionError(413, quota.assetCountMessage)
  const sessionAssets = new Map<string, MediaSessionAsset>((session.assets ?? []).map((asset: MediaSessionAsset) => [asset.id, asset]))
  if (input.assetIds) {
    const allAssetIds = [...sessionAssets.keys()]
    if (requestedIds.length !== allAssetIds.length || requestedIds.some(assetId => !sessionAssets.has(assetId))) {
      throw new MediaUploadSessionError(400, '必须完整绑定上传会话中的全部媒体资产')
    }
  }
  const assets = requestedIds.map((assetId: string) => {
    const asset = sessionAssets.get(assetId)
    if (!asset || asset.uploadSessionId !== session.id || asset.uploadedBy !== input.actorId) throw new MediaUploadSessionError(403, '媒体资产不属于当前上传会话')
    if (asset.storageProvider !== 'oss' || !asset.objectKey) throw new MediaUploadSessionError(409, '媒体资产尚未进入 OSS')
    return asset
  })
  const totalBytesError = getMediaSessionBytesError(assets.reduce((total: number, asset: MediaSessionAsset) => total + asset.size, 0), quota)
  if (totalBytesError) throw new MediaUploadSessionError(413, totalBytesError)

  const plans = assets.map((asset: MediaSessionAsset) => {
    const sourceKey = asset.objectKey as string
    const targetKey = getStableObjectKey(sourceKey, { domain: input.archiveModelId ? 'vehicle-models' : session.domain as MediaDescriptor['domain'], entityId: input.archiveModelId ?? input.ownerId, archiveFolderName: input.archiveFolder?.name, purpose: purpose as MediaDescriptor['purpose'], visibility }, asset.filename, session.id)
    return { asset, sourceKey, targetKey }
  })
  const moved: Array<{ sourceKey: string; targetKey: string; mimeType: string }> = []
  let promotionClaimed = false
  try {
    // Claim the session before touching OSS. Cleanup locks and re-reads the
    // same row, so a preselected expired draft cannot delete objects while a
    // promotion is in flight.
    await runTransaction(input.prisma, async tx => {
      if (typeof tx.$queryRaw === 'function') await tx.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${input.sessionId} FOR UPDATE`
      const latest = await tx.mediaUploadSession.findUnique({ where: { id: input.sessionId } })
      if (!latest || latest.createdBy !== input.actorId || latest.expiresAt.getTime() <= Date.now()) throw new MediaUploadSessionError(409, '上传会话已被其他请求处理')
      if (latest.status === 'promoting' && latest.ownerType === input.ownerType && latest.ownerId === input.ownerId) throw new MediaUploadPromotionInFlight()
      if (latest.status !== 'draft') throw new MediaUploadSessionError(409, '上传会话已被其他请求处理')
      if ((latest.ownerType && latest.ownerType !== input.ownerType) || (latest.ownerId && latest.ownerId !== input.ownerId)) throw new MediaUploadSessionError(409, '上传会话业务实体已被其他请求占用')
      if (typeof tx.mediaUploadSession.update !== 'function') throw new MediaUploadSessionError(503, '上传会话存储不可用')
      await tx.mediaUploadSession.update({ where: { id: input.sessionId }, data: { status: 'promoting', ownerType: input.ownerType, ownerId: input.ownerId } })
      promotionClaimed = true
    })
    for (const plan of plans) {
      await input.storage.move(plan.sourceKey, plan.targetKey, { mime: plan.asset.mimeType, visibility })
      moved.push({ sourceKey: plan.sourceKey, targetKey: plan.targetKey, mimeType: plan.asset.mimeType })
    }
    const result = await runTransaction(input.prisma, async tx => {
      if (typeof tx.$queryRaw === 'function') await tx.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${input.sessionId} FOR UPDATE`
      const latest = await tx.mediaUploadSession.findUnique({ where: { id: input.sessionId }, include: { assets: true } })
      if (!latest || latest.createdBy !== input.actorId || latest.status !== 'promoting') throw new MediaUploadSessionError(409, '上传会话已被其他请求处理')
      if ((latest.ownerType && latest.ownerType !== input.ownerType) || (latest.ownerId && latest.ownerId !== input.ownerId)) throw new MediaUploadSessionError(409, '上传会话业务实体已被其他请求占用')
      const now = new Date()
      for (const plan of plans) {
        await tx.fileAsset.update({ where: { id: plan.asset.id }, data: {
          ...(input.archiveFolder ? { folderId: input.archiveFolder.id } : {}),
          objectKey: plan.targetKey,
          path: plan.targetKey,
          url: replaceObjectKeyInUrl(plan.asset.url, plan.sourceKey, plan.targetKey),
          uploadSessionId: input.sessionId
        } })
      }
      await tx.fileAssetReference.createMany({ data: plans.map((plan: { asset: MediaSessionAsset; sourceKey: string; targetKey: string }, sort: number) => ({ assetId: plan.asset.id, ownerType: input.ownerType, ownerId: input.ownerId, field: input.field, purpose, sort, visibility })), skipDuplicates: true })
      await tx.mediaUploadSession.update({ where: { id: input.sessionId }, data: { ownerType: input.ownerType, ownerId: input.ownerId, status: 'bound', boundAt: now } })
      return { sessionId: input.sessionId, status: 'bound', assetIds: plans.map((plan: { asset: MediaSessionAsset }) => plan.asset.id), ownerType: input.ownerType, ownerId: input.ownerId }
    })
    return result
  } catch (error) {
    let failure: unknown = error
    if (error instanceof MediaUploadPromotionInFlight) {
      const completed = await waitForBoundPromotion(input)
      if (completed) return completed
      throw new MediaUploadSessionError(409, '上传会话已被其他请求处理')
    }
    const rollbackErrors: unknown[] = []
    for (const plan of moved.reverse()) {
      try { await input.storage.move(plan.targetKey, plan.sourceKey, { mime: plan.mimeType, visibility }) } catch (rollbackError) { rollbackErrors.push(rollbackError) }
    }
    if (rollbackErrors.length) {
      failure = new AggregateError([failure, ...rollbackErrors], '媒体对象迁移失败且补偿回滚失败，可重试')
    } else if (promotionClaimed) {
      try {
        await runTransaction(input.prisma, async tx => {
          if (typeof tx.$queryRaw === 'function') await tx.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${input.sessionId} FOR UPDATE`
          const latest = await tx.mediaUploadSession.findUnique({ where: { id: input.sessionId } })
          if (latest?.status === 'promoting') await tx.mediaUploadSession.update({ where: { id: input.sessionId }, data: { status: 'draft', ownerType: null, ownerId: null } })
        })
      } catch (resetError) {
        failure = new AggregateError([failure, resetError], '上传会话状态恢复失败，可重试')
      }
    }
    throw failure
  }
}

// Keep the business-facing names explicit: a caller binds a draft session as
// part of saving its entity, while the implementation promotes draft keys.
export const bindDraftAssets = promoteDraftAssets
export const bindMediaUploadSession = promoteDraftAssets

export async function createOssAssetMover(prisma: unknown): Promise<Required<OssMediaMover>> {
  const config = await resolveOssConfig(prisma as any)
  const client = createOssClient(config)
  if (!client || !isOssConfigUsable(config)) throw new MediaUploadSessionError(503, 'OSS 当前不可用，媒体迁移失败')
  return {
    move: async (sourceKey, targetKey, options) => moveOssObject(client, sourceKey, targetKey, options),
    delete: async key => { await client.delete(key) }
  }
}

export interface MediaSessionCleanupResult {
  inspected: number
  cleanedAssets: number
  cleanedSessions: number
  retryable: number
  dryRun: boolean
  failed: Array<{ sessionId: string; assetId: string; error: string }>
}

export async function cleanupExpiredMediaUploadSessions(
  prisma: any,
  input: { storage: Pick<Required<OssMediaMover>, 'delete'>; now?: Date; dryRun?: boolean; limit?: number }
): Promise<MediaSessionCleanupResult> {
  const now = input.now ?? new Date()
  const dryRun = input.dryRun ?? false
  const sessions = await prisma.mediaUploadSession.findMany({ where: { status: { in: ['draft', 'promoting'] }, expiresAt: { lte: now } }, orderBy: { expiresAt: 'asc' }, take: input.limit ?? 100 })
  const result: MediaSessionCleanupResult = { inspected: sessions.length, cleanedAssets: 0, cleanedSessions: 0, retryable: 0, dryRun, failed: [] }
  for (const session of sessions) {
    const cleanSession = async (db: any) => {
      if (typeof db.$queryRaw === 'function') await db.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${session.id} FOR UPDATE`
      const latest = typeof db.mediaUploadSession.findUnique === 'function'
        ? await db.mediaUploadSession.findUnique({ where: { id: session.id } })
        : session
      if (!latest || !['draft', 'promoting'].includes(latest.status) || new Date(latest.expiresAt).getTime() > now.getTime()) return
      const promoting = latest.status === 'promoting'
      if (promoting) {
        const updatedAt = latest.updatedAt ? new Date(latest.updatedAt).getTime() : Number.NaN
        if (!Number.isFinite(updatedAt) || now.getTime() - updatedAt < PROMOTION_LEASE_MS) return
        if (typeof db.mediaPromotionJob?.findMany === 'function' && latest.ownerType && latest.ownerId) {
          const activeJobs = await db.mediaPromotionJob.findMany({
            where: { status: { in: ['pending', 'processing'] }, ownerType: latest.ownerType, ownerId: latest.ownerId },
            select: { plan: true }
          })
          if (activeJobs.some((job: { plan?: unknown }) => Array.isArray(job.plan) && job.plan.some((plan: { sessionId?: unknown }) => plan.sessionId === latest.id))) return
        }
      }
      if (typeof db.$queryRaw === 'function') await db.$queryRaw`SELECT \`id\` FROM \`FileAsset\` WHERE \`uploadSessionId\` = ${session.id} FOR UPDATE`
      const assets = await db.fileAsset.findMany({ where: { uploadSessionId: session.id }, select: { id: true, objectKey: true, filename: true } })
      let sessionFailed = false
      let hasReferencedAssets = false
      for (const asset of assets) {
        const references = await db.fileAssetReference.findMany({ where: { assetId: asset.id }, select: { id: true } })
        if (references.length > 0) { hasReferencedAssets = true; continue }
        if (dryRun) continue
        try {
          const objectKeys = new Set<string>()
          if (asset.objectKey) objectKeys.add(asset.objectKey)
          if (promoting && latest.ownerType && latest.ownerId && asset.objectKey) {
            objectKeys.add(getStableObjectKey(asset.objectKey, {
              domain: latest.domain as MediaDescriptor['domain'],
              entityId: latest.ownerId,
              purpose: latest.purpose as MediaDescriptor['purpose'],
              visibility: latest.visibility as MediaVisibility
            }, asset.filename, latest.id))
          }
          for (const objectKey of objectKeys) {
            try { await input.storage.delete(objectKey) } catch (error) { if (!isMissingStorageObject(error)) throw error }
          }
          await db.fileAsset.delete({ where: { id: asset.id } })
          result.cleanedAssets++
        } catch (error) {
          sessionFailed = true
          result.retryable++
          result.failed.push({ sessionId: session.id, assetId: asset.id, error: errorMessage(error) })
        }
      }
      if (!dryRun && !sessionFailed && !hasReferencedAssets) {
        await db.mediaUploadSession.update({ where: { id: session.id }, data: { status: 'expired' } })
        result.cleanedSessions++
      }
    }
    if (typeof prisma.$transaction === 'function') await prisma.$transaction((tx: any) => cleanSession(tx))
    else await cleanSession(prisma)
  }
  return result
}

export interface MediaAssetCreateData {
  kind: string
  url: string
  path: string
  objectKey: string
  filename: string
  mimeType: string
  size: number
  storageProvider: 'oss'
  mirrorStatus: 'synced'
  uploadedBy?: string
  uploadSessionId?: string
}

export interface MediaAssetDatabase {
  create(data: MediaAssetCreateData): Promise<MediaAssetRecord>
}

export interface MediaAssetRecord extends MediaAssetCreateData {
  id: string
}

export async function persistOssAsset(input: {
  descriptor: MediaDescriptor
  filename: string
  mimeType: string
  buffer: Buffer
  kind: string
  mediaBaseUrl: string
  pathPrefix?: string
  uploadedBy?: string
  storage: OssMediaStorage
  database: MediaAssetDatabase
}) {
  if(input.descriptor.domain==='community' && input.descriptor.visibility!=='private') throw new MediaUploadSessionError(403,'社区图片必须私有存储')
  const suffix = buildMediaObjectKey(input.descriptor, `${randomUUID()}-${input.filename.replaceAll('\\', '/').split('/').pop()}`)
  const prefix = (input.pathPrefix ?? '').replace(/^\/+|\/+$/g, '')
  if (prefix.split('/').some(segment => segment === '..' || segment === '.') || prefix.includes('\\')) throw new Error('媒体目录前缀无效')
  const objectKey = [prefix, suffix].filter(Boolean).join('/')
  const url = input.descriptor.visibility === 'private' ? '' : `${input.mediaBaseUrl.replace(/\/$/u, '')}/${objectKey}`
  await input.storage.put(objectKey, input.buffer, {
    mime: input.mimeType,
    headers: {
      ...(input.descriptor.visibility === 'private' ? { 'x-oss-object-acl': 'private' } : {}),
      'x-oss-forbid-overwrite': 'true'
    }
  })
  try {
    return await input.database.create({
      kind: input.kind,
      url,
      path: objectKey,
      objectKey,
      filename: input.filename,
      mimeType: input.mimeType,
      size: input.buffer.length,
      storageProvider: 'oss',
      mirrorStatus: 'synced',
      uploadedBy: input.uploadedBy
      ,uploadSessionId: input.descriptor.draftSessionId
    })
  } catch (error) {
    try { await input.storage.delete(objectKey) } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `OSS 补偿删除失败，对象 ${objectKey} 需要清理`)
    }
    throw error
  }
}

export async function readOssAssetContent(input: { objectKey: string; storage: OssMediaReader }) {
  const result = await input.storage.get(input.objectKey)
  if (result.content === undefined) throw new Error('OSS 对象内容为空')
  return Buffer.isBuffer(result.content) ? result.content : Buffer.from(result.content)
}
