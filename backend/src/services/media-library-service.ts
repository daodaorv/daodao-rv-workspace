import { readFile } from 'node:fs/promises'
import type { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { MEDIA_DOMAINS } from '../lib/media-contract.js'
import { createOssClient, type OssRuntimeConfig, ossObjectKey, resolveOssConfig } from './oss-config-service.js'

const MEDIA_LIBRARY_PUBLIC_DOMAINS = new Set([
  'media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'community', 'ratings',
  'content-pages', 'help', 'rental-rules', 'value-fees', 'stores', 'special-offers', 'mall'
])

const PUBLIC_SYNC_KINDS = new Set([
  'media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'community', 'ratings',
  'content-pages', 'help', 'rental-rules', 'value-fees', 'stores', 'special-offers'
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
