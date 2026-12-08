import { resolveGalleryAssets } from './gallery-media-references.js'
import { publicLibraryPrefixes } from '../lib/media-library-selection.js'
import { resolveOssConfig } from './oss-config-service.js'
import { businessMediaFolder } from './business-media-folder.js'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import type { RichContentDocument } from '../lib/rich-content.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { promoteDraftAssets, createOssAssetMover, createOssMoveJournal } from './media-asset-service.js'

type VehicleRichContentOwner = 'vehicle' | 'vehicle_model' | 'value_fee' | 'help_article'

type DraftAsset = {
  id: string
  url: string
  filename: string
  mimeType: string
  size: number
  uploadedBy: string | null
  storageProvider: string
  objectKey: string | null
  uploadSessionId: string | null
}

const ownerDomains: Record<VehicleRichContentOwner, string> = {
  help_article: 'help',
  value_fee: 'value-fees',
  vehicle: 'vehicles',
  vehicle_model: 'vehicle-models'
}

function hasDraftMediaUrl(value: string) {
  let normalized = value.replace(/&#(x[\da-f]+|\d+);?/gi, (entity, code: string) => {
    const point = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity
  }).replace(/&sol;/gi, '/')
  try { normalized = decodeURIComponent(normalized) } catch { /* Invalid encoding remains literal. */ }
  return normalized.includes('/draft/')
}

function hasDraftHtmlMedia(html: string) {
  return [...html.matchAll(/\b(?:src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .some(match => hasDraftMediaUrl(match[1] ?? match[2] ?? match[3] ?? ''))
}

export function replaceRichContentMediaUrls(document: RichContentDocument, replacements: Map<string, { from: string; to: string }>) {
  const assets = document.assets.map(asset => {
    const replacement = replacements.get(asset.assetId)
    return replacement ? { ...asset, url: replacement.to } : asset
  })
  const nodes = document.nodes.map(node => {
    if (!('html' in node)) return node
    let html = node.html
    for (const replacement of replacements.values()) {
      if (replacement.from && replacement.from !== replacement.to) html = html.split(replacement.from).join(replacement.to)
    }
    return { ...node, html }
  })
  return { ...document, nodes, assets }
}

/** Save media bindings and business data in one transaction; compensate OSS on failure. */
export async function saveVehicleRichContentMedia<T>(input: {
  app: Pick<FastifyInstance, 'prisma'>
  actorId: string
  galleryUrls?: readonly string[]
  coverUrl?: string | null
  archiveModelId?: string | null
  archiveTitle?: string
  ownerType: VehicleRichContentOwner
  ownerId: string
  sessionIds?: readonly string[]
  richContent: RichContentDocument
  save: (tx: Prisma.TransactionClient, content: RichContentDocument, gallery: string[], cover: string | null | undefined) => Promise<T>
}): Promise<T> {
  const field = input.ownerType === 'value_fee' ? 'descriptionContent' : 'richContent'
  const articleDrafts = input.ownerType === 'help_article' && input.richContent.assets.length
    ? await input.app.prisma.fileAsset.findMany({ where: { id: { in: input.richContent.assets.map(asset => asset.assetId) }, uploadSession: { status: 'draft' } }, select: { uploadSessionId: true } })
    : []
  const draftUrls = [...(input.galleryUrls ?? []), ...(input.coverUrl ? [input.coverUrl] : [])].filter(hasDraftMediaUrl)
  const draftGallery = draftUrls.length ? await input.app.prisma.fileAsset.findMany({ where: { url: { in: draftUrls } }, select: { id: true, url: true, uploadSessionId: true } }) : []
  if (draftUrls.some(url => !draftGallery.some(asset => asset.url === url && asset.uploadSessionId))) throw createBusinessHttpError(400, '相册草稿图片不存在，请重新上传')
  const ids = [...new Set([...draftGallery.flatMap(asset => asset.uploadSessionId ? [asset.uploadSessionId] : []), ...(input.sessionIds ?? []), ...articleDrafts.flatMap(asset => asset.uploadSessionId ? [asset.uploadSessionId] : [])].map(id => id.trim()).filter(Boolean))].sort()
  if (ids.length > 4) throw createBusinessHttpError(400, '富文本详情媒体上传会话不能超过 4 个')
  let journal: ReturnType<typeof createOssMoveJournal> | undefined
  const rollback = async (error: unknown): Promise<never> => {
    try { await journal?.rollback() } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], '富文本详情保存失败且媒体回滚失败，请重试')
    }
    throw error
  }
  try {
    return await input.app.prisma.$transaction(async tx => {
      try {
        // Lock sessions in deterministic order until business save and OSS compensation finish.
        for (const id of ids) await tx.$queryRaw`SELECT \`id\` FROM \`MediaUploadSession\` WHERE \`id\` = ${id} FOR UPDATE`
        const sessions = await tx.mediaUploadSession.findMany({
          where: { id: { in: ids } },
          include: { assets: true }
        }) as Array<{
          id: string
          domain: string
          purpose: string
          visibility: string
          createdBy: string
          status: string
          expiresAt: Date
          ownerType: string | null
          ownerId: string | null
          assets: DraftAsset[]
        }>
        if (sessions.length !== ids.length) throw createBusinessHttpError(404, '富文本详情媒体上传会话不存在或已过期')

        const domain = ownerDomains[input.ownerType]
        for (const session of sessions) {
          if (session.createdBy !== input.actorId) throw createBusinessHttpError(403, '富文本详情媒体上传会话不属于当前管理员')
          if (session.domain !== domain || !(['detail', 'video'].includes(session.purpose) || ((input.galleryUrls || input.coverUrl) && session.purpose === 'gallery' && ['vehicle', 'vehicle_model'].includes(input.ownerType))) || session.visibility !== 'public') {
            throw createBusinessHttpError(400, '富文本详情媒体上传会话用途或业务域无效')
          }
          if (!session.assets.length) throw createBusinessHttpError(400, '富文本详情媒体上传会话没有可绑定的媒体')
          if (!['draft', 'bound'].includes(session.status) || (session.status === 'draft' && session.expiresAt.getTime() <= Date.now())) {
            throw createBusinessHttpError(409, '富文本详情媒体上传会话状态无效或已过期')
          }
          if ((session.ownerType && session.ownerType !== input.ownerType) || (session.ownerId && session.ownerId !== input.ownerId)) {
            throw createBusinessHttpError(409, '富文本详情媒体上传会话已绑定其他业务实体')
          }
          for (const asset of session.assets) {
            if (asset.uploadedBy !== input.actorId || asset.uploadSessionId !== session.id || asset.storageProvider !== 'oss' || !asset.objectKey) {
              throw createBusinessHttpError(403, '富文本详情媒体资产不属于当前上传会话或尚未上传完成')
            }
          }
        }
        // Reject missing session IDs before moving any object. Stable inherited media remains reusable.
        const assetIds = [...new Set(input.richContent.assets.map(asset => asset.assetId))]
        const assets = assetIds.length ? await tx.fileAsset.findMany({ where: { id: { in: assetIds } } }) : []
        if (assets.length !== assetIds.length) throw createBusinessHttpError(400, '富文本详情媒体资产不存在，请重新上传')
        for (const asset of assets) {
          if ((hasDraftMediaUrl(asset.objectKey ?? '') || hasDraftMediaUrl(asset.url)) && !ids.includes(asset.uploadSessionId ?? '')) {
            throw createBusinessHttpError(400, '富文本详情草稿媒体缺少上传会话，请重新上传后保存')
          }
          if (!asset.url || asset.objectKey?.startsWith('private/')) throw createBusinessHttpError(400, '富文本详情只支持公开媒体')
        }
        if (input.ownerType === 'value_fee') {
          const existing = await tx.fileAssetReference.findMany({
            where: { ownerType: input.ownerType, ownerId: input.ownerId, field, visibility: 'public' },
            select: { assetId: true }
          })
          const permitted = new Set([...existing.map(ref => ref.assetId), ...sessions.flatMap(session => session.assets.map(asset => asset.id))])
          const types = new Map(assets.map(asset => [asset.id, asset.mimeType]))
          const reused = assets.filter(asset => !permitted.has(asset.id))
          if (reused.length) {
            const prefixes = publicLibraryPrefixes((await resolveOssConfig(tx)).pathPrefix)
            if (reused.some(asset => !prefixes.some(prefix => asset.objectKey?.startsWith(prefix)) || !/^(image|video)\//.test(asset.mimeType))) {
              throw createBusinessHttpError(403, '费用说明只能引用公开素材库中的图片和视频')
            }
            await tx.fileAssetReference.createMany({ data: reused.map(asset => ({ assetId: asset.id, ownerType: input.ownerType, ownerId: input.ownerId, field, visibility: 'public', purpose: asset.mimeType.startsWith('video/') ? 'video' : 'detail', sort: assetIds.indexOf(asset.id) })), skipDuplicates: true })
          }
          for (const node of input.richContent.nodes) {
            if ((node.type === 'image' || node.type === 'video') && !types.get(node.assetId)?.startsWith(node.type + '/')) throw createBusinessHttpError(400, '费用说明的媒体类型不匹配')
            if (node.type === 'video' && node.posterAssetId && !types.get(node.posterAssetId)?.startsWith('image/')) throw createBusinessHttpError(400, '视频封面必须为图片')
          }
        }
        if (sessions.some(session => session.status === 'draft')) journal = createOssMoveJournal(await createOssAssetMover(input.app.prisma))
        for (const session of sessions) {
          await promoteDraftAssets({
            archiveFolder: input.archiveTitle && session.status === 'draft' ? await businessMediaFolder(tx, input.archiveModelId ? 'vehicle-models' : domain, input.archiveModelId ?? input.ownerId, input.archiveTitle) : undefined,
            archiveModelId: input.archiveModelId ?? undefined,
            prisma: tx,
            sessionId: session.id,
            actorId: input.actorId,
            ownerType: input.ownerType,
            ownerId: input.ownerId,
            field: session.purpose === 'gallery' ? 'images' : field,
            purpose: session.purpose,
            visibility: 'public',
            assetIds: session.assets.map(asset => asset.id),
            storage: journal?.storage ?? { move: async () => { throw new Error('媒体上传会话未准备好') } }
          })
        }

        const promoted = assetIds.length ? await tx.fileAsset.findMany({
          where: { id: { in: assetIds } },
          select: { id: true, url: true }
        }) : []
        if (promoted.length !== assetIds.length) throw createBusinessHttpError(409, '富文本详情媒体晋升后资产不完整，请重试')
        const urls = new Map(promoted.map(asset => [asset.id, asset.url]))
        const replacements = new Map<string, { from: string; to: string }>()
        for (const asset of input.richContent.assets) {
          const url = urls.get(asset.assetId)
          if (!url) throw createBusinessHttpError(409, '富文本详情媒体晋升后地址缺失，请重试')
          replacements.set(asset.assetId, { from: asset.url, to: url })
        }
        const content = replaceRichContentMediaUrls(input.richContent, replacements)
        if (content.assets.some(asset => hasDraftMediaUrl(asset.url)) || content.nodes.some(node => 'html' in node && hasDraftHtmlMedia(node.html))) {
          throw createBusinessHttpError(400, '富文本详情仍有未绑定的草稿媒体，请重新上传后保存')
        }
        const ownerTypes = input.ownerType === 'vehicle_model' ? ['vehicle_model', 'brand_model_profile'] : [input.ownerType]
        await tx.fileAssetReference.deleteMany({ where: { ownerType: { in: ownerTypes }, ownerId: input.ownerId, field, ...(assetIds.length ? { assetId: { notIn: assetIds } } : {}) } })
        const archivedGallery = draftGallery.length ? await tx.fileAsset.findMany({ where: { id: { in: draftGallery.map(asset => asset.id) } }, select: { id: true, url: true } }) : []
        const archivedUrls = new Map(archivedGallery.map(asset => [asset.id, asset.url]))
        const archiveUrl = (url: string) => {
          if (!hasDraftMediaUrl(url)) return url
          const draft = draftGallery.find(asset => asset.url === url)
          const saved = draft && archivedUrls.get(draft.id)
          if (!saved || hasDraftMediaUrl(saved)) throw createBusinessHttpError(409, '相册图片尚未归档，请重试')
          return saved
        }
        const gallery = (input.galleryUrls ?? []).map(archiveUrl)
        const cover = input.coverUrl ? archiveUrl(input.coverUrl) : input.coverUrl
        if (input.galleryUrls) {
          const galleryAssets = await resolveGalleryAssets(tx, gallery)
          const purposes = input.ownerType === 'vehicle_model' ? ['gallery', 'cover'] : ['gallery']
          await tx.fileAssetReference.deleteMany({ where: { ownerType: { in: ownerTypes }, ownerId: input.ownerId, field: 'images', purpose: { in: purposes } } })
          if (galleryAssets.length) await tx.fileAssetReference.createMany({ data: galleryAssets.map(asset => ({ assetId: asset.id, ownerType: input.ownerType, ownerId: input.ownerId, field: 'images', purpose: 'gallery', visibility: 'public', sort: gallery.indexOf(asset.url) })), skipDuplicates: true })
        }
        if (input.coverUrl !== undefined) {
          const assets = await resolveGalleryAssets(tx, cover ? [cover] : [])
          await tx.fileAssetReference.deleteMany({ where: { ownerType: input.ownerType, ownerId: input.ownerId, purpose: 'cover', field: { in: ['image', 'images'] } } })
          if (assets.length) await tx.fileAssetReference.create({ data: { assetId: assets[0].id, ownerType: input.ownerType, ownerId: input.ownerId, field: 'image', purpose: 'cover', visibility: 'public' } })
        }
        return await input.save(tx, content, gallery, cover)
      } catch (error) { return rollback(error) }
    }, { maxWait: 10000, timeout: 180000 })
  } catch (error) { return rollback(error) }
}
