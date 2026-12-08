import { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { publicLibraryPrefixes } from '../lib/media-library-selection.js'
import { resolveOssConfig } from './oss-config-service.js'

// Public galleries also accept external product photos. A formerly managed URL must
// not become an external URL simply because a concurrent delete removed FileAsset.
export async function resolveGalleryAssets(db: Prisma.TransactionClient, urls: string[]) {
  const unique = [...new Set(urls.filter(Boolean))]
  if (!unique.length) return []
  const candidates = await db.fileAsset.findMany({ where: { url: { in: unique } }, select: { id: true } })
  const assets = candidates.length ? await db.$queryRaw<{ id: string; url: string; mimeType: string; objectKey: string | null }[]>`
    SELECT id, url, mimeType, objectKey FROM FileAsset WHERE id IN (${Prisma.join(candidates.map(asset => asset.id))}) ORDER BY id FOR SHARE` : []
  if (assets.length !== candidates.length) throw createBusinessHttpError(409, '所选图片已删除，请重新选择')
  const known = new Set(assets.map(asset => asset.url))
  const unknown = unique.filter(url => !known.has(url))
  if (unknown.length) {
    const deleted = await db.mediaDeletionObject.findFirst({ where: { url: { in: unknown } }, select: { id: true } })
    if (deleted) throw createBusinessHttpError(409, '所选图片已删除，请重新选择')
  }
  if (assets.length) {
    const config = await resolveOssConfig(db)
    const prefixes = publicLibraryPrefixes(config.pathPrefix)
    if (assets.some(asset => !asset.mimeType.startsWith('image/') || (asset.objectKey && !prefixes.some(prefix => asset.objectKey!.startsWith(prefix))))) {
      throw createBusinessHttpError(400, '相册只能使用公开业务图片')
    }
  }
  return assets
}
