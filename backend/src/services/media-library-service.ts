import { readFile, unlink } from 'node:fs/promises'
import type { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'
import { createOssClient, type OssRuntimeConfig, ossObjectKey, resolveOssConfig } from './oss-config-service.js'

export function ossConfigured(config?: OssRuntimeConfig) {
  return Boolean(config?.endpoint ?? env.OSS_ENDPOINT) && Boolean(config?.accessKeyId ?? env.OSS_ACCESS_KEY_ID) && Boolean(config?.accessKeySecret ?? env.OSS_ACCESS_KEY_SECRET) && Boolean(config?.bucket ?? env.OSS_BUCKET)
}

export async function listOssObjects(prefix = '', limit = 100, suppliedConfig?: OssRuntimeConfig) {
  const config = suppliedConfig ?? await resolveOssConfig()
  const client = createOssClient(config)
  if (!client) return { configured: false, items: [] as Array<{ key: string; size: number; lastModified?: string }> }
  const result = await client.list({ prefix: prefix || (config.pathPrefix ? `${config.pathPrefix}/` : ''), 'max-keys': limit }, {})
  return { configured: true, items: (result.objects ?? []).map(item => ({ key: item.name, size: Number(item.size ?? 0), lastModified: item.lastModified })) }
}

export async function syncAssetToOss(db: PrismaClient, assetId: string) {
  const asset = await db.fileAsset.findUnique({ where: { id: assetId } })
  if (!asset) throw new Error('媒体资产不存在')
  if (asset.mirrorStatus === 'synced' && asset.storageProvider === 'oss') return asset
  const config = await resolveOssConfig(db)
  const client = createOssClient(config)
  if (!client) return db.fileAsset.update({ where: { id: assetId }, data: { mirrorStatus: 'not_configured' } })
  const indexedPath = asset.relativePath || asset.filename
  const relativeDirectory = indexedPath.includes('/') ? indexedPath.slice(0, indexedPath.lastIndexOf('/')) : ''
  const keySuffix = relativeDirectory ? `${asset.kind}/${relativeDirectory}/${asset.id}-${asset.filename}` : `${asset.kind}/${asset.id}-${asset.filename}`
  const key = asset.objectKey ?? ossObjectKey(config, keySuffix)
  const buffer = await readFile(asset.path)
  await client.put(key, buffer, { mime: asset.mimeType })
  return db.fileAsset.update({ where: { id: assetId }, data: { objectKey: key, storageProvider: 'oss', mirrorStatus: 'synced', path: key, url: `${config.mediaBaseUrl}/${key}` } })
}

export async function assertAssetDeletable(db: PrismaClient, assetId: string) {
  const reference = await db.fileAssetReference.findFirst({ where: { assetId }, select: { ownerType: true, ownerId: true, field: true } })
  if (reference) throw new Error(`媒体资产已被${reference.ownerType} ${reference.ownerId} 的 ${reference.field} 引用，不能删除`)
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

  if (asset.path.startsWith(env.UPLOAD_BASE_DIR)) {
    await unlink(asset.path).catch(error => {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      if (code !== 'ENOENT') throw error
    })
  }
}
