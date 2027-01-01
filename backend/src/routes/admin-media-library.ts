import { publicLibraryPrefixes } from '../lib/media-library-selection.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, createPermissionDeniedAuditLog, getAdminAuthorizationContext } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { buildMediaLibraryAssetVisibilityScope, isMediaLibraryPublicDomain, isPublicMediaObjectKey, listOssObjects, syncAssetToOss } from '../services/media-library-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { runMediaUploadSessionCleanup } from '../services/media-upload-session-worker.js'
import { deleteMediaSelection, deletionSelection } from '../services/media-deletion-service.js'
import { findMediaLocations } from '../services/media-reference-locations.js'
import { nanoid } from 'nanoid'
import { retryMediaPromotionJob } from '../services/media-promotion-service.js'

const promotionSelect = { id: true, ownerType: true, ownerId: true, status: true, attempts: true, nextAttemptAt: true, leaseUntil: true, createdAt: true, updatedAt: true } as const
const mediaLibraryAction = 'content.page_decoration.manage'
const pickerPermissions = new Set([mediaLibraryAction, 'vehicles.manage', 'vehicles.profile.update', 'value-fees.create', 'value-fees.update', 'content.help_articles.manage', 'content.rental_rules', 'tour.resources.manage', 'campsite.resources.manage', 'stores.view', 'mall.listings.edit', 'hosting.operations.manage', 'special-offer.products.manage'])

function selectableAssetWhere(pathPrefix: string): Prisma.FileAssetWhereInput {
  return {
    AND: [
      { OR: publicLibraryPrefixes(pathPrefix).map(prefix => ({ objectKey: { startsWith: escapeObjectKeyPattern(prefix) } })) },
      { OR: [{ mimeType: { startsWith: 'image/' } }, { mimeType: { startsWith: 'video/' } }] },
      { url: { not: '' } }
    ]
  }
}

function escapeObjectKeyPattern(segment: string) {
  return segment.replace(/[\\%_]/g, '\\$&')
}

export async function registerAdminMediaLibraryRoutes(app: FastifyInstance, mobile = false) {
  async function authorize(request: FastifyRequest) {
    const auth = await getAdminAuthorizationContext(app, request, mediaLibraryAction)
    return auth.dataScope.type === 'platform' && auth.roles.some(role => role.code === 'pc_admin')
  }
  async function authorizePicker(request: FastifyRequest) {
    const { permissions, roles, dataScope } = await getAdminAuthorizationContext(app, request)
    if (permissions.some(permission => pickerPermissions.has(permission))) return

    await createPermissionDeniedAuditLog(app, request, {
      reason: 'admin action permission required',
      targetType: 'admin_action',
      targetId: mediaLibraryAction,
      metadata: {
        actionCode: mediaLibraryAction,
        permissions,
        roles: roles.map(role => role.code),
        dataScopeType: dataScope.type,
        allowedStoreId: dataScope.storeId,
        allowedOrganizationId: dataScope.organizationId
      }
    })
    throw createHttpError(403, '没有业务素材选择权限')
  }
  app.get('/v1/media-library/promotions', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    if (!isPlatform) return reply.status(403).send({ code: 403, message: '只有平台管理员可以查看媒体处理任务', data: null })
    const query = z.object({ status: z.enum(['pending', 'processing', 'failed', 'completed']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([
      app.prisma.mediaPromotionJob.findMany({ where, select: promotionSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.mediaPromotionJob.count({ where })
    ])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/media-library/promotions/:id/retry', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    if (!isPlatform) return reply.status(403).send({ code: 403, message: '只有平台管理员可以重试媒体处理任务', data: null })
    const { id } = z.object({ id: z.string().min(1).max(120) }).parse(request.params)
    const { reason } = z.object({ reason: z.string().trim().min(2).max(300) }).strict().parse(request.body)
    await retryMediaPromotionJob(app.prisma, { jobId: id, actorId: request.user.sub, actorPhone: request.user.phone, reason })
    return success(await app.prisma.mediaPromotionJob.findUniqueOrThrow({ where: { id }, select: promotionSelect }))
  })

  app.get('/v1/media-library/folders', { preHandler: [app.authenticate] }, async request => {
    const { selectable } = z.object({ selectable: z.enum(['true', 'false']).optional() }).parse(request.query)
    let where: Prisma.MediaAssetFolderWhereInput | undefined
    if (selectable === 'true') {
      await authorizePicker(request)
      const { pathPrefix } = await resolveOssConfig(app.prisma)
      where = { assets: { some: selectableAssetWhere(pathPrefix) } }
    } else {
      await authorize(request)
    }
    return success(await app.prisma.mediaAssetFolder.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }] }))
  })

  app.post('/v1/media-library/folders', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const body = z.object({ name: z.string().trim().min(1).max(80) }).strict().parse(request.body)
    const existing = await app.prisma.mediaAssetFolder.findUnique({ where: { name: body.name } })
    if (existing) return reply.status(409).send({ code: 409, message: '文件夹已存在', data: null })
    return reply.send(success(await app.prisma.mediaAssetFolder.create({ data: { id: `media_folder_${Date.now()}`, name: body.name } })))
  })

  app.get('/v1/media-library/assets', { preHandler: [app.authenticate] }, async (request, reply) => {
    const query = z.object({ selectable: z.enum(['true','false']).optional(), mediaType: z.enum(['image','video']).optional(), ungrouped: z.enum(['true','false']).optional(), kind: z.string().trim().max(80).optional(), folderId: z.string().trim().max(80).optional(), domain: z.string().trim().max(60).optional(), entityId: z.string().trim().max(120).optional(), purpose: z.string().trim().max(60).optional(), visibility: z.enum(['public', 'private']).optional(), ownerType: z.string().trim().max(60).optional(), ownerId: z.string().trim().max(120).optional(), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const picker = query.selectable === 'true'
    if (picker) await authorizePicker(request)
    const canViewPrivate = picker ? false : await authorize(request)
    const ossConfig = await resolveOssConfig(app.prisma)
    if (query.visibility === 'private' && !canViewPrivate) return reply.status(403).send({ code: 403, message: '无权查看私有媒体元数据', data: null })
    if (!canViewPrivate && query.domain && !isMediaLibraryPublicDomain(query.domain)) return reply.status(403).send({ code: 403, message: '无权查看该业务域媒体元数据', data: null })
    if ((query.entityId || query.purpose) && !query.domain) return reply.status(400).send({ code: 400, message: '按实体或用途筛选时必须提供业务域', data: null })
    const hasObjectScope = Boolean(query.visibility || query.domain || query.entityId || query.purpose)
    const visibilityValues = query.visibility ? [query.visibility] : canViewPrivate ? ['public', 'private'] : ['public']
    const objectPrefixes = hasObjectScope
      ? visibilityValues.map(visibility => [ossConfig.pathPrefix, visibility, query.domain, query.entityId].filter((segment): segment is string => Boolean(segment)).map(escapeObjectKeyPattern).join('/') + '/')
      : []
    const andFilters: Prisma.FileAssetWhereInput[] = []
    if (picker) andFilters.push(selectableAssetWhere(ossConfig.pathPrefix))
    const referenceOwner = { ownerType: query.ownerType, ownerId: query.ownerId }
    const hasReferenceOwner = Boolean(query.ownerType || query.ownerId)
    if (query.purpose) {
      const purpose = query.purpose
      andFilters.push({ OR: visibilityValues.map((visibility, index) => {
        const scope = { objectKey: { startsWith: objectPrefixes[index] } }
        const legacyPrefix = objectPrefixes[index] + (query.entityId ? '' : '%/') + escapeObjectKeyPattern(purpose) + '/'
        return {
          ...scope,
          OR: [
            { references: { some: { ...referenceOwner, purpose, visibility } } },
            ...(!hasReferenceOwner ? [
              { uploadSession: { is: { status: 'bound', purpose, visibility } } },
              // Archived keys use a folder in this position. Only infer purpose from older keys without metadata.
              { objectKey: { startsWith: legacyPrefix }, references: { none: {} }, uploadSessionId: null }
            ] : [])
          ]
        }
      }) })
    } else if (objectPrefixes.length) {
      andFilters.push({ OR: objectPrefixes.map(prefix => ({ objectKey: { startsWith: prefix } })) })
    } else if (!picker) {
      andFilters.push(buildMediaLibraryAssetVisibilityScope({ canViewPrivate, pathPrefix: ossConfig.pathPrefix }))
    }
    if (!query.purpose && hasReferenceOwner) {
      andFilters.push({ references: { some: referenceOwner } })
    }
    if (query.keyword) andFilters.push({ OR: [{ filename: { contains: query.keyword } }, { path: { contains: query.keyword } }, { relativePath: { contains: query.keyword } }] })
    const where = { ...(query.mediaType ? { mimeType: { startsWith: query.mediaType + '/' } } : {}), ...(query.ungrouped === 'true' ? { folderId: null } : {}), ...(query.kind ? { kind: query.kind } : {}), ...(query.folderId ? { folderId: query.folderId } : {}), AND: andFilters }
    const pageArgs = { where, orderBy: [{ createdAt: 'desc' as const }, { id: 'asc' as const }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }
    const rows = picker
      ? app.prisma.fileAsset.findMany({ ...pageArgs, select: { id: true, folderId: true, filename: true, mimeType: true, url: true } })
      : app.prisma.fileAsset.findMany({ ...pageArgs, include: { references: { orderBy: [{ ownerType: 'asc' }, { ownerId: 'asc' }, { sort: 'asc' }] } } })
    const [items, total] = await Promise.all([rows, app.prisma.fileAsset.count({ where })])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.get('/v1/media-library/assets/:id/references', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    const canViewPrivate = isPlatform
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { id: true, url: true, objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    const publicAsset = isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)
    if (!canViewPrivate && !publicAsset) return reply.status(403).send({ code: 403, message: '无权查看私有媒体引用', data: null })
    const refs = (await findMediaLocations(app.prisma, [asset])).get(id) ?? []
    return success(refs.map((ref, index) => ({ ...ref, id: ref.referenceId || `${id}:${index}`, assetId: id, sort: ref.sort ?? index, purpose: ref.purpose ?? ref.field, visibility: ref.visibility ?? (publicAsset ? 'public' : 'private') })))
  })

  app.patch('/v1/media-library/assets/:id/folder', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ folderId: z.string().trim().min(1).nullable() }).strict().parse(request.body)
    const canViewPrivate = isPlatform
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { id: true, url: true, objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权修改私有媒体', data: null })
    if (body.folderId) {
      const folder = await app.prisma.mediaAssetFolder.findUnique({ where: { id: body.folderId }, select: { id: true } })
      if (!folder) return reply.status(404).send({ code: 404, message: '文件夹不存在', data: null })
    }
    return success(await app.prisma.fileAsset.update({ where: { id }, data: { folderId: body.folderId } }))
  })

  app.get('/v1/media-library/directories', { preHandler: [app.authenticate] }, async request => {
    const isPlatform = await authorize(request)
    const canViewPrivate = isPlatform
    const ossConfig = await resolveOssConfig(app.prisma)
    const query = z.object({ prefix: z.string().trim().max(240).default(''), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(50) }).parse(request.query)
    const prefix = query.prefix ? `${query.prefix.replace(/^\/+|\/+$/g, '')}/` : ''
    const where = {
      ...(canViewPrivate ? {} : { objectKey: { startsWith: ossConfig.pathPrefix ? `${ossConfig.pathPrefix}/public/` : 'public/' } }),
      ...(query.keyword ? { OR: [{ filename: { contains: query.keyword } }, { path: { contains: query.keyword } }, { relativePath: { contains: query.keyword } }] } : {}),
      ...(prefix ? { relativePath: { startsWith: prefix } } : {})
    }
    const assets = await app.prisma.fileAsset.findMany({ where, orderBy: { createdAt: 'desc' } })
    const folderMap = new Map<string, { name: string; path: string; count: number }>()
    const directAssets = assets.filter(asset => {
      const relativePath = asset.relativePath || asset.filename
      if (!relativePath.startsWith(prefix)) return !prefix
      const rest = relativePath.slice(prefix.length)
      const separator = rest.indexOf('/')
      if (separator < 0) return true
      const name = rest.slice(0, separator)
      const path = `${prefix}${name}/`
      const existing = folderMap.get(path)
      folderMap.set(path, existing ? { ...existing, count: existing.count + 1 } : { name, path, count: 1 })
      return false
    })
    const total = directAssets.length
    const start = (query.page - 1) * query.pageSize
    return success({ prefix, folders: [...folderMap.values()].sort((a, b) => a.name.localeCompare(b.name)), items: directAssets.slice(start, start + query.pageSize), pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/media-library/assets/upload', { preHandler: [app.authenticate], config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    await authorize(request)
    const uploaded = await persistMultipartUpload(app, request, 'media-library', { mediaOnly: true, maxBytes: 50 * 1024 * 1024, mediaDescriptor: { domain: 'media-library', entityId: `upload-${nanoid(12)}`, purpose: 'gallery', visibility: 'public' } })
    return reply.send(success(uploaded))
  })

  app.get('/v1/media-library/oss/objects', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    const canViewPrivate = isPlatform
    const query = z.object({ prefix: z.string().trim().max(240).default(''), limit: z.coerce.number().int().min(1).max(200).default(100) }).parse(request.query)
    try {
      return success(await listOssObjects(query.prefix, query.limit, await resolveOssConfig(app.prisma), { allowPrivate: canViewPrivate }))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'OSS 前缀无效'
      const statusCode = message.startsWith('无权') ? 403 : 400
      return reply.status(statusCode).send({ code: statusCode, message, data: null })
    }
  })

  app.post('/v1/media-library/oss/test-connection', { preHandler: [app.authenticate], logLevel: 'info' }, async (request, reply) => {
    await getAdminAuthorizationContext(app, request, 'system.settings.manage')
    const traceId = nanoid()
    function result(status: number, code: string, message: string) {
      const data = { ok: status === 200, code, traceId }
      if (data.ok) request.log.info(data, '对象存储连接测试')
      else request.log.warn(data, '对象存储连接测试')
      return reply.status(status).send(data.ok ? success(data, message) : { code: status, message, data })
    }
    try {
      const config = await resolveOssConfig(app.prisma)
      const client = createOssClient(config)
      if (!client || !isOssConfigUsable(config)) return result(409, 'OSS_NOT_CONFIGURED', '存储配置不可用，请检查系统设置')
      await client.list({ prefix: config.pathPrefix ? `${config.pathPrefix}/` : '', 'max-keys': 1 }, {})
      return result(200, 'OSS_CONNECTED', '连接成功')
    } catch {
      return result(502, 'OSS_CONNECTION_FAILED', '连接失败，请稍后重试')
    }
  })

  app.post('/v1/media-library/assets/:id/sync', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const isPlatform = await authorize(request)
    const canViewPrivate = isPlatform
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权同步私有媒体', data: null })
    try {
      return reply.send(success(await syncAssetToOss(app.prisma, id)))
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '媒体同步失败', data: null })
    }
  })

  app.post('/v1/media-library/cleanup', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    const body = z.object({ dryRun: z.boolean().default(true), limit: z.number().int().min(1).max(500).default(100) }).strict().parse(request.body ?? {})
    if (!isPlatform) return reply.status(403).send({ code: 403, message: '只有平台管理员可以检查或执行媒体清理', data: null })
    if (mobile && !body.dryRun) throw createHttpError(403, '请在电脑管理端执行过期草稿清理')
    const result = await runMediaUploadSessionCleanup(app, body)
    if (!body.dryRun) {
      await app.prisma.adminAuditLog.create({
        data: {
          module: 'media',
          action: 'media.upload_session.cleanup',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'media_upload_session_cleanup',
          reason: '管理员执行过期草稿媒体清理',
          after: result as unknown as Prisma.InputJsonValue
        }
      })
    }
    return reply.send(success(result))
  })

  app.get('/v1/media-library/cleanup/audit', { preHandler: [app.authenticate] }, async (request, reply) => {
    const isPlatform = await authorize(request)
    if (!isPlatform) return reply.status(403).send({ code: 403, message: '只有平台管理员可以查看媒体清理审计', data: null })
    const query = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    return success(await app.prisma.adminAuditLog.findMany({
      where: { module: 'media', action: 'media.upload_session.cleanup' },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      select: { id: true, actorId: true, actorName: true, reason: true, after: true, createdAt: true }
    }))
  })

  for (const action of ['preview', 'execute'] as const) {
    app.post(`/v1/media-library/deletions/${action}`, { preHandler: [app.authenticate] }, async request => {
      const platform = await authorize(request)
      if (mobile) throw createHttpError(403, '请在 PC 管理端管理素材删除')
      return success(await deleteMediaSelection(app.prisma, deletionSelection.parse(request.body), action === 'execute', platform))
    })
  }

  app.get('/v1/media-library/deletions/pending', { preHandler: [app.authenticate] }, async request => {
    const platform = await authorize(request)
    if (mobile) throw createHttpError(403, '请在 PC 管理端管理素材删除')
    const config = await resolveOssConfig(app.prisma)
    const entries = await app.prisma.mediaDeletionObject.findMany({
      where: { status: 'pending', ...buildMediaLibraryAssetVisibilityScope({ canViewPrivate: platform, pathPrefix: config.pathPrefix }) },
      select: { id: true, filename: true, mimeType: true, folderId: true, error: true }, orderBy: { createdAt: 'asc' }
    })
    return success(entries.map(entry => ({ ...entry, status: 'failed', error: entry.error || '等待继续删除' })))
  })

  app.delete('/v1/media-library/assets/:id', { preHandler: [app.authenticate] }, async request => {
    const platform = await authorize(request)
    if (mobile) throw createHttpError(403, '请在电脑管理端删除素材')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id } })
    if (!asset) throw createHttpError(404, '媒体资产不存在')
    if (!platform && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) throw createHttpError(403, '无权删除私有媒体')
    const result = await deleteMediaSelection(app.prisma, { assetIds: [id] }, true, platform)
    if (result.blocked) throw createHttpError(409, '媒体资产不能删除，已被以下位置引用：' + result.items[0].references.map(ref => ref.location).join('、'))
    if (result.items[0].status === 'failed') throw createHttpError(502, result.items[0].error || '文件删除失败')
    return success({ deleted: true })
  })
}
