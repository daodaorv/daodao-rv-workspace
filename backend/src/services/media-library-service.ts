import { readFile, unlink } from 'node:fs/promises'
import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { MEDIA_DOMAINS } from '../lib/media-contract.js'
import { createOssClient, type OssRuntimeConfig, ossObjectKey, resolveOssConfig } from './oss-config-service.js'

const MEDIA_LIBRARY_PUBLIC_DOMAINS = new Set([
  'media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'community', 'ratings',
  'content-pages', 'help', 'rental-rules', 'stores', 'crowdfunding', 'special-offers', 'mall'
])

const PUBLIC_SYNC_KINDS = new Set([
  'media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'community', 'ratings',
  'content-pages', 'help', 'rental-rules', 'stores', 'crowdfunding', 'special-offers'
])

export function isMediaLibraryPublicDomain(domain: string) {
  return MEDIA_LIBRARY_PUBLIC_DOMAINS.has(domain)
}

export function isPublicMediaObjectKey(objectKey: string | null | undefined, pathPrefix = '') {
  const prefix = pathPrefix ? `${pathPrefix.replace(/^\/+|\/+$/g, '')}/public/` : 'public/'
  return typeof objectKey === 'string' && objectKey.startsWith(prefix)
}

/**
 * Restrict an unscoped media-library query for operators who cannot inspect
 * private media. Platform administrators intentionally retain the unrestricted
 * view; all other roles must receive only objects in the public namespace.
 */
export function buildMediaLibraryAssetVisibilityScope(input: { canViewPrivate: boolean; pathPrefix?: string }) {
  if (input.canViewPrivate) return {}
  const prefix = input.pathPrefix ? `${input.pathPrefix.replace(/^\/+|\/+$/g, '')}/public/` : 'public/'
  return { objectKey: { startsWith: prefix } }
}

function isPublicSyncKind(kind: string) {
  return [...PUBLIC_SYNC_KINDS].some(prefix => kind === prefix || kind.startsWith(`${prefix}-`))
}

export function ossConfigured(config?: OssRuntimeConfig) {
  return Boolean(config?.endpoint ?? env.OSS_ENDPOINT) && Boolean(config?.accessKeyId ?? env.OSS_ACCESS_KEY_ID) && Boolean(config?.accessKeySecret ?? env.OSS_ACCESS_KEY_SECRET) && Boolean(config?.bucket ?? env.OSS_BUCKET)
}

/**
 * Normalize an OSS listing prefix before it reaches the bucket API.
 *
 * An empty prefix intentionally means public business media only. Private
 * media requires a platform-admin scope and an explicit private/domain prefix.
 */
export function normalizeOssListPrefix(prefix: string, allowPrivate: boolean) {
  const normalized = prefix.trim().replace(/^\/+|\/+$/g, '')
  if (!normalized) return 'public/'
  if (normalized.includes('\\') || normalized.includes('..') || normalized.includes('%')) {
    throw new Error('媒体前缀无效')
  }
  const [visibility, domain] = normalized.split('/')
  if (visibility !== 'public' && visibility !== 'private') throw new Error('媒体前缀无效')
  if (!domain || !MEDIA_DOMAINS.includes(domain as typeof MEDIA_DOMAINS[number])) throw new Error('媒体前缀无效')
  if (visibility === 'private' && !allowPrivate) throw new Error('无权枚举私有媒体')
  if (!allowPrivate && !isMediaLibraryPublicDomain(domain)) throw new Error('无权枚举该业务域媒体')
  return `${normalized}/`
}

export async function listOssObjects(prefix = '', limit = 100, suppliedConfig?: OssRuntimeConfig, options?: { allowPrivate?: boolean }) {
  const scopedPrefix = normalizeOssListPrefix(prefix, options?.allowPrivate === true)
  const config = suppliedConfig ?? await resolveOssConfig()
  const client = createOssClient(config)
  if (!client) return { configured: false, items: [] as Array<{ key: string; size: number; lastModified?: string }> }
  const result = await client.list({ prefix: ossObjectKey(config, scopedPrefix), 'max-keys': limit }, {})
  return { configured: true, items: (result.objects ?? []).map(item => ({ key: item.name, size: Number(item.size ?? 0), lastModified: item.lastModified })) }
}

export async function syncAssetToOss(db: PrismaClient, assetId: string) {
  const asset = await db.fileAsset.findUnique({ where: { id: assetId } })
  if (!asset) throw new Error('媒体资产不存在')
  const config = await resolveOssConfig(db)
  if (asset.objectKey && !isPublicMediaObjectKey(asset.objectKey, config.pathPrefix)) throw new Error('私有媒体禁止同步为公开媒体')
  if (asset.mirrorStatus === 'synced' && asset.storageProvider === 'oss') return asset
  if (!isPublicSyncKind(asset.kind)) throw new Error('媒体资产可见性未知，禁止同步为公开媒体')
  const client = createOssClient(config)
  if (!client) return db.fileAsset.update({ where: { id: assetId }, data: { mirrorStatus: 'not_configured' } })
  const indexedPath = asset.relativePath || asset.filename
  const relativeDirectory = indexedPath.includes('/') ? indexedPath.slice(0, indexedPath.lastIndexOf('/')) : ''
  const keySuffix = relativeDirectory ? `${asset.kind}/${relativeDirectory}/${asset.id}-${asset.filename}` : `${asset.kind}/${asset.id}-${asset.filename}`
  const key = asset.objectKey ?? ossObjectKey(config, `public/${keySuffix}`)
  const buffer = await readFile(asset.path)
  await client.put(key, buffer, { mime: asset.mimeType })
  return db.fileAsset.update({ where: { id: assetId }, data: { objectKey: key, storageProvider: 'oss', mirrorStatus: 'synced', path: key, url: `${config.mediaBaseUrl}/${key}` } })
}

type MediaReferenceDb = Pick<PrismaClient, 'fileAssetReference' | 'supplierSettlementRecovery' | 'supplierSettlement' | 'settlementBatch' | 'transferProof' | 'commissionSettlementBatch' | 'cooperationBillRequest' | 'cooperationSupplierProduct' | 'vehicleAcceptancePaper' | 'orderIncidentResolutionLedger' | 'orderIncidentExpenseReview' | 'orderIncidentVendorSettlementLedger' | 'vehicleSaleApplication' | 'salesTransactionFinancialEvent'>

function containsAssetId(value: unknown, assetId: string): boolean {
  if (value === assetId) return true
  if (Array.isArray(value)) return value.some(item => containsAssetId(item, assetId))
  if (value && typeof value === 'object') return Object.values(value).some(item => containsAssetId(item, assetId))
  return false
}

async function findStructuredReference(db: MediaReferenceDb, assetId: string) {
  const scalar = await db.supplierSettlementRecovery.findFirst({ where: { proofAssetId: assetId }, select: { id: true } })
  if (scalar) return `财务凭证引用 supplierSettlementRecovery:${scalar.id}`

  const collections: Array<{ model: keyof MediaReferenceDb; fields: string[]; label: string }> = [
    { model: 'supplierSettlement', fields: ['proofAssetIds', 'paymentProofAssetIds'], label: '供应商结算' },
    { model: 'settlementBatch', fields: ['paymentProofAssetIds'], label: '供应商结算批次' },
    { model: 'transferProof', fields: ['assetIds'], label: '转账凭证' },
    { model: 'commissionSettlementBatch', fields: ['paymentProofAssetIds'], label: '分润结算批次' },
    { model: 'cooperationBillRequest', fields: ['assetIds'], label: '合作财务凭证' },
    { model: 'cooperationSupplierProduct', fields: ['assetIds'], label: '供应商产品凭证' },
    { model: 'vehicleAcceptancePaper', fields: ['assetIds'], label: '验收纸质凭证' },
    { model: 'orderIncidentResolutionLedger', fields: ['attachments'], label: '售后结算附件' },
    { model: 'orderIncidentExpenseReview', fields: ['attachments', 'taxValidationAttachments'], label: '售后费用凭证' },
    { model: 'orderIncidentVendorSettlementLedger', fields: ['attachments', 'paymentProofAttachments'], label: '供应商付款凭证' },
    { model: 'vehicleSaleApplication', fields: ['imageAssetIds'], label: '卖车申请媒体' },
    { model: 'salesTransactionFinancialEvent', fields: ['evidence'], label: '交易财务凭证' }
  ]

  for (const collection of collections) {
    const model = db[collection.model] as unknown as { findMany?: (args: { select: Record<string, boolean> }) => Promise<Array<Record<string, unknown>>> }
    if (!model?.findMany) continue
    const select = Object.fromEntries(['id', ...collection.fields].map(field => [field, true]))
    const rows = await model.findMany({ select })
    const row = rows.find(item => collection.fields.some(field => containsAssetId(item[field], assetId)))
    if (row) return `财务凭证引用 ${collection.label}:${String(row.id)}`
  }
  return null
}

export async function assertAssetDeletable(db: PrismaClient | MediaReferenceDb, assetId: string) {
  const reference = await db.fileAssetReference.findFirst({ where: { assetId }, select: { ownerType: true, ownerId: true, field: true } })
  if (reference) throw new Error(`媒体资产已被${reference.ownerType} ${reference.ownerId} 的 ${reference.field} 引用，不能删除`)
  const structuredReference = await findStructuredReference(db as MediaReferenceDb, assetId)
  if (structuredReference) throw new Error(`${structuredReference}，媒体资产不能删除`)
}

export async function deleteAssetStorage(db: PrismaClient, assetId: string) {
  const asset = await db.fileAsset.findUnique({ where: { id: assetId } })
  if (!asset) throw new Error('媒体资产不存在')

  if (asset.storageProvider === 'oss' || asset.objectKey) {
    const config = await resolveOssConfig(db)
    const client = createOssClient(config)
    if (!client || !asset.objectKey) throw new Error('OSS 配置不完整，无法删除对象')
    await client.delete(asset.objectKey)
    return
  }

  const uploadRoot = path.resolve(env.UPLOAD_BASE_DIR)
  const assetPath = path.resolve(asset.path)
  const relative = path.relative(uploadRoot, assetPath)
  const isWithinUploadRoot = relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  if (isWithinUploadRoot) {
    await unlink(asset.path).catch(error => {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      if (code !== 'ENOENT') throw error
    })
  }
}

/**
 * Lock the asset row while checking references and deleting storage/DB state.
 * InnoDB foreign-key inserts acquire a shared record lock, so a concurrent
 * business transaction cannot create a new reference after this lock is taken.
 */
export async function deleteAssetAndStorage(db: PrismaClient, assetId: string) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT \`id\` FROM \`FileAsset\` WHERE \`id\` = ${assetId} FOR UPDATE`
    const asset = await tx.fileAsset.findUnique({ where: { id: assetId } })
    if (!asset) throw new Error('媒体资产不存在')
    await assertAssetDeletable(tx as unknown as PrismaClient, assetId)
    await deleteAssetStorage(tx as unknown as PrismaClient, assetId)
    await tx.fileAsset.delete({ where: { id: assetId } })
    return { deleted: true }
  })
}
