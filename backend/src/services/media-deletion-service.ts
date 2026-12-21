import { createHash } from 'node:crypto'
import path from 'node:path'
import { unlink } from 'node:fs/promises'
import { Prisma, type PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { env } from '../config/env.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { findMediaLocations, findSharedMediaFiles, type MediaLocation } from './media-reference-locations.js'
import { createOssClient, resolveOssConfig } from './oss-config-service.js'
import { isPublicMediaObjectKey } from './media-library-service.js'

const id = z.string().trim().min(1).max(191)
export const deletionSelection = z.union([
  z.object({ assetIds: z.array(id).min(1).max(1000) }).strict(),
  z.object({ folderId: id, previewToken: z.string().length(64).optional() }).strict()
])
type Selection = z.infer<typeof deletionSelection>
type ResultItem = { id: string; filename: string; mimeType: string; references: MediaLocation[]; status: 'ready' | 'blocked' | 'deleted' | 'failed'; error?: string }

export async function lockMediaAssets(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return
  await tx.$queryRaw`SELECT id FROM FileAsset FORCE INDEX (PRIMARY) WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`
}

// 共用文件扫描可能与批量素材锁交错。只重放已回滚的数据库事务，OSS 操作必须留在提交后。
export async function runMediaTransaction<T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { isolationLevel: Prisma.TransactionIsolationLevel; timeout?: number }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(work, options)
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error
      const deadlock = error.code === 'P2010' && String(error.meta?.code) === '1213'
      if (!deadlock && error.code !== 'P2034') throw error
      if (attempt === 3) throw createBusinessHttpError(409, '素材正在处理，请稍后重试')
      await new Promise(resolve => setTimeout(resolve, 20 * attempt))
    }
  }
}

export async function deleteMediaSelection(db: PrismaClient, selection: Selection, execute: boolean, platform: boolean) {
  const folderId = 'folderId' in selection ? selection.folderId : undefined
  const requested = 'assetIds' in selection ? [...new Set(selection.assetIds)].sort() : undefined
  const config = await resolveOssConfig(db)
  const result = await runMediaTransaction(db, async tx => {
    if (folderId) {
      const folder = await tx.$queryRaw<{id:string}[]>`SELECT id FROM MediaAssetFolder WHERE id=${folderId} FOR UPDATE`
      if (!folder.length) throw createBusinessHttpError(404, '目录不存在')
    }
    if (execute) {
      if (requested) await lockMediaAssets(tx, requested)
      else await tx.$queryRaw`SELECT id FROM FileAsset WHERE folderId=${folderId} ORDER BY id FOR UPDATE`
    }
    const where = requested ? { id: { in: requested } } : { folderId }
    const assets = await tx.fileAsset.findMany({ where, orderBy: { id: 'asc' } })
    const receipts = await tx.mediaDeletionObject.findMany({ where: requested ? where : { ...where, status: { not: 'deleted' } } })
    if (requested && assets.length + receipts.length !== requested.length) throw createBusinessHttpError(404, '选择的素材已变更，请刷新后重试')
    if (!platform && [...assets, ...receipts].some(asset => !isPublicMediaObjectKey(asset.objectKey, config.pathPrefix))) throw createBusinessHttpError(403, '无权删除私有媒体')
    // Serializable 下共用文件查询也会锁住其他素材。与送审统一先读 FileAsset，再读 TransferProof。
    const others = await findSharedMediaFiles(tx, assets)
    const locations = await findMediaLocations(tx, assets)
    if (others.length) {
      for (const asset of assets) for (const other of others) {
        if (asset.objectKey ? asset.objectKey === other.objectKey : !other.objectKey && asset.path === other.path) locations.get(asset.id)!.push({ ownerType: 'fileAsset', ownerId: other.id, field: 'objectKey', location: `媒体资源中心 → ${other.filename} → 共用同一存储文件` })
      }
    }
    const items: ResultItem[] = assets.map(asset => {
      const references = locations.get(asset.id)!
      return { id: asset.id, filename: asset.filename, mimeType: asset.mimeType, references, status: references.length ? 'blocked' : 'ready' }
    })
    for (const receipt of receipts) items.push({ id: receipt.id, filename: receipt.filename, mimeType: receipt.mimeType, references: [], status: receipt.status === 'deleted' ? 'deleted' : 'ready' })
    const previewToken = createHash('sha256').update(JSON.stringify([folderId, items.map(item => item.id).sort()])).digest('hex')
    const blocked = items.some(item => item.references.length > 0)
    if (execute && !blocked) {
      if ('folderId' in selection && selection.previewToken !== previewToken) throw createBusinessHttpError(409, '目录内容已变化，请重新检查并确认')
      if (folderId && receipts.length) await tx.mediaDeletionObject.updateMany({ where: { folderId, status: 'pending' }, data: { deleteFolder: true } })
      if (assets.length) {
        await tx.mediaDeletionObject.createMany({ data: assets.map(asset => ({ id: asset.id, filename: asset.filename, mimeType: asset.mimeType, folderId: asset.folderId, path: asset.path, objectKey: asset.objectKey, storageProvider: asset.storageProvider, url: asset.url, deleteFolder: Boolean(folderId), bucket: asset.objectKey ? config.bucket : null, endpoint: asset.objectKey ? config.endpoint : null })) })
        await tx.fileAsset.deleteMany({ where: { id: { in: assets.map(asset => asset.id) } } })
      }
    }
    return { blocked, items, previewToken, folderDeleted: false }
  }, { isolationLevel: execute ? 'Serializable' : 'RepeatableRead', timeout: 60000 })
  if (!execute || result.blocked) return result

  for (const item of result.items) {
    if (item.status === 'deleted') continue
    try {
      await finishDeletion(db, item.id)
      item.status = 'deleted'
    } catch (error) {
      item.status = 'failed'
      item.error = error instanceof Error && error.message.startsWith('无法删除') ? error.message : '文件删除未完成，请重新尝试'
      await db.mediaDeletionObject.updateMany({ where: { id: item.id, status: { not: 'deleted' } }, data: { error: item.error } })
    }
  }
  const folders = new Set<string>(folderId ? [folderId] : [])
  if (!folderId && requested) {
    const receipts = await db.mediaDeletionObject.findMany({ where: { id: { in: requested }, deleteFolder: true }, select: { folderId: true } })
    for (const receipt of receipts) if (receipt.folderId) folders.add(receipt.folderId)
  }
  for (const candidate of folders) {
    const removed = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM MediaAssetFolder WHERE id=${candidate} FOR UPDATE`
      if (await tx.fileAsset.count({ where: { folderId: candidate } }) || await tx.mediaDeletionObject.count({ where: { folderId: candidate, status: { not: 'deleted' } } })) return false
      return (await tx.mediaAssetFolder.deleteMany({ where: { id: candidate } })).count > 0
    })
    if (candidate === folderId) result.folderDeleted = removed
  }
  return result
}

async function finishDeletion(db: PrismaClient, id: string) {
  // Versioned OSS turns an ordinary DELETE into a delete marker. Pin the original
  // version in a committed receipt before deleting so retries cannot remove a replacement.
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM MediaDeletionObject WHERE id=${id} FOR UPDATE`
    const receipt = await tx.mediaDeletionObject.findUniqueOrThrow({ where: { id } })
    if (receipt.status === 'deleted' || !receipt.objectKey || receipt.objectVersion !== null) return
    const config = await resolveOssConfig(tx)
    const client = createOssClient(config)
    if (!client || receipt.bucket !== config.bucket || receipt.endpoint !== config.endpoint) throw new Error('无法删除对象，请核对原存储空间配置')
    try {
      const head = await client.head(receipt.objectKey)
      const headers = head.res.headers as Record<string, string> | undefined
      await tx.mediaDeletionObject.update({ where: { id }, data: { objectVersion: headers?.['x-oss-version-id'] || '' } })
    } catch (error) {
      const missing = error as { status?: number; code?: string }
      if (missing.status !== 404 && missing.code !== 'NoSuchKey') throw error
      await tx.mediaDeletionObject.update({ where: { id }, data: { status: 'deleted', error: null } })
    }
  }, { timeout: 60000 })
  // The receipt exists before external I/O. Both filesystem ENOENT and an OSS delete of
  // an absent key are idempotent, including a crash between removal and this commit.
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM MediaDeletionObject WHERE id=${id} FOR UPDATE`
    const receipt = await tx.mediaDeletionObject.findUniqueOrThrow({ where: { id } })
    if (receipt.status === 'deleted') return
    if (receipt.storageProvider === 'oss' || receipt.objectKey) {
      const config = await resolveOssConfig(tx)
      const client = createOssClient(config)
      if (!client || !receipt.objectKey || receipt.bucket !== config.bucket || receipt.endpoint !== config.endpoint) throw new Error('无法删除对象，请核对原存储空间配置')
      const options = { timeout: 45000, ...(receipt.objectVersion ? { versionId: receipt.objectVersion } : {}) }
      await client.delete(receipt.objectKey, options)
    } else {
      const relative = path.relative(path.resolve(env.UPLOAD_BASE_DIR), path.resolve(receipt.path))
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('无法删除上传目录以外的文件')
      await unlink(receipt.path).catch(error => { if (error.code !== 'ENOENT') throw error })
    }
    await tx.mediaDeletionObject.update({ where: { id }, data: { status: 'deleted', error: null } })
  }, { timeout: 60000 })
}

