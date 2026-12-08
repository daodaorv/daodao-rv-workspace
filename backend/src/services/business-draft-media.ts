import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { businessMediaFolder } from './business-media-folder.js'
import { createOssAssetMover, createOssMoveJournal, promoteDraftAssets } from './media-asset-service.js'

const owners = { campsites: 'campsite', tours: 'tour', 'rental-rules': 'rental_rule' } as const
type Domain = keyof typeof owners
export interface DraftDestination { ownerId: string; title: string; urls: string[] }

export async function uploadBusinessDraft(app: FastifyInstance, request: FastifyRequest, domain: Domain, purpose: 'gallery' | 'video' = 'gallery') {
  const actor = request.user.sub
  const active = await app.prisma.mediaUploadSession.count({ where: { createdBy: actor, status: 'draft', expiresAt: { gt: new Date() } } })
  if (active >= 20) throw createBusinessHttpError(429, '上传草稿过多，请先保存或稍后再试')
  const session = await app.prisma.mediaUploadSession.create({ data: { domain, purpose, visibility: 'public', createdBy: actor, expiresAt: new Date(Date.now() + 3600000) } })
  try {
    const asset = await persistMultipartUpload(app, request, `draft-${session.id}`, {
      mediaOnly: true, imageOnly: purpose !== 'video', maxBytes: 50 * 1024 * 1024,
      ...(purpose === 'video' ? { allowedMimeTypes: ['video/mp4','video/quicktime'] } : {}),
      mediaDescriptor: { domain, purpose, visibility: 'public', entityId: session.id, draftSessionId: session.id }
    })
    return { assetId: asset.id, url: asset.url }
  } catch (error) {
    await app.prisma.mediaUploadSession.deleteMany({ where: { id: session.id, assets: { none: {} } } })
    throw error
  }
}

/** Promote only URLs belonging to a draft. Stable library selections retain their original key and folder. */
export async function saveBusinessMedia<T>(app: FastifyInstance, actorId: string, domain: Domain, groups: DraftDestination[], save: (tx: Prisma.TransactionClient, urls: ReadonlyMap<string,string>) => Promise<T>) {
  let journal: ReturnType<typeof createOssMoveJournal> | undefined
  try {
    return await app.prisma.$transaction(async tx => {
      const replacements = new Map<string,string>()
      for (const group of groups) {
        const urls = [...new Set(group.urls.filter(url => url.includes('/public/draft/') && !replacements.has(url)))].sort()
        if (!urls.length) continue
        const assets = await tx.fileAsset.findMany({ where: { url: { in: urls } }, include: { uploadSession: true }, orderBy: { id: 'asc' } })
        if (assets.length !== urls.length || assets.some(asset => asset.uploadSession?.domain !== domain || asset.uploadSession?.createdBy !== actorId)) throw createBusinessHttpError(400, '素材草稿不属于当前业务或已失效，请重新上传')
        const archiveFolder = await businessMediaFolder(tx, domain, group.ownerId, group.title)
        journal ??= createOssMoveJournal(await createOssAssetMover(app.prisma))
        for (const asset of assets) {
          const session = asset.uploadSession!
          await promoteDraftAssets({ prisma: tx, sessionId: session.id, actorId, ownerType: owners[domain], ownerId: group.ownerId, field: domain === 'rental-rules' ? 'sections' : 'images', purpose: session.purpose, archiveFolder, assetIds: [asset.id], storage: journal.storage })
          const saved = await tx.fileAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { url: true } })
          replacements.set(asset.url, saved.url)
        }
      }
      return save(tx, replacements)
    }, { timeout: 180000, maxWait: 10000 })
  } catch (error) {
    try { await journal?.rollback() } catch (rollbackError) { throw new AggregateError([error, rollbackError], '业务保存失败且媒体回滚失败，请重试') }
    throw error
  }
}
