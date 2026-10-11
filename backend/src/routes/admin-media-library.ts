import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensureAdminActionPermission, getAdminAuthorizationContext } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { buildMediaLibraryAssetVisibilityScope, deleteAssetAndStorage, isMediaLibraryPublicDomain, isPublicMediaObjectKey, listOssObjects, syncAssetToOss } from '../services/media-library-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { runMediaUploadSessionCleanup } from '../services/media-upload-session-worker.js'
import { nanoid } from 'nanoid'
import { retryMediaPromotionJob } from '../services/media-promotion-service.js'

const promotionSelect = { id: true, ownerType: true, ownerId: true, status: true, attempts: true, nextAttemptAt: true, leaseUntil: true, createdAt: true, updatedAt: true } as const

export async function registerAdminMediaLibraryRoutes(app: FastifyInstance) {
  app.get('/v1/media-library/promotions', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    if (!auth.roles.some(role => role.code === 'pc_admin')) return reply.status(403).send({ code: 403, message: '只有平台管理员可以查看媒体处理任务', data: null })
    const query = z.object({ status: z.enum(['pending', 'processing', 'failed', 'completed']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([
      app.prisma.mediaPromotionJob.findMany({ where, select: promotionSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.mediaPromotionJob.count({ where })
    ])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/media-library/promotions/:id/retry', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    if (!auth.roles.some(role => role.code === 'pc_admin')) return reply.status(403).send({ code: 403, message: '只有平台管理员可以重试媒体处理任务', data: null })
    const { id } = z.object({ id: z.string().min(1).max(120) }).parse(request.params)
    const { reason } = z.object({ reason: z.string().trim().min(2).max(300) }).strict().parse(request.body)
    await retryMediaPromotionJob(app.prisma, { jobId: id, actorId: request.user.sub, actorPhone: request.user.phone, reason })
    return success(await app.prisma.mediaPromotionJob.findUniqueOrThrow({ where: { id }, select: promotionSelect }))
  })

  app.get('/v1/media-library/folders', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    return success(await app.prisma.mediaAssetFolder.findMany({ orderBy: [{ name: 'asc' }, { id: 'asc' }] }))
  })

  app.post('/v1/media-library/folders', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const body = z.object({ name: z.string().trim().min(1).max(80) }).strict().parse(request.body)
    const existing = await app.prisma.mediaAssetFolder.findUnique({ where: { name: body.name } })
    if (existing) return reply.status(409).send({ code: 409, message: '文件夹已存在', data: null })
    return reply.send(success(await app.prisma.mediaAssetFolder.create({ data: { id: `media_folder_${Date.now()}`, name: body.name } })))
  })

  app.get('/v1/media-library/assets', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    const ossConfig = await resolveOssConfig(app.prisma)
    const query = z.object({ kind: z.string().trim().max(80).optional(), folderId: z.string().trim().max(80).optional(), domain: z.string().trim().max(60).optional(), entityId: z.string().trim().max(120).optional(), purpose: z.string().trim().max(60).optional(), visibility: z.enum(['public', 'private']).optional(), ownerType: z.string().trim().max(60).optional(), ownerId: z.string().trim().max(120).optional(), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    if (query.visibility === 'private' && !canViewPrivate) return reply.status(403).send({ code: 403, message: '无权查看私有媒体元数据', data: null })
    if (!canViewPrivate && query.domain && !isMediaLibraryPublicDomain(query.domain)) return reply.status(403).send({ code: 403, message: '无权查看该业务域媒体元数据', data: null })
    if ((query.entityId || query.purpose) && !query.domain) return reply.status(400).send({ code: 400, message: '按实体或用途筛选时必须提供业务域', data: null })
    const hasObjectScope = Boolean(query.visibility || query.domain || query.entityId || query.purpose)
    const visibilityValues = query.visibility ? [query.visibility] : canViewPrivate ? ['public', 'private'] : ['public']
    const objectPrefixes = hasObjectScope
      ? visibilityValues.map(visibility => [ossConfig.pathPrefix, visibility, query.domain, query.entityId, query.purpose].filter(Boolean).join('/') + '/')
      : []
    const andFilters = [] as Array<Record<string, unknown>>
    const objectKeyScope = objectPrefixes.length === 1
      ? { objectKey: { startsWith: objectPrefixes[0] } }
      : objectPrefixes.length > 1
        ? (andFilters.push({ OR: objectPrefixes.map(prefix => ({ objectKey: { startsWith: prefix } })) }), {})
        : buildMediaLibraryAssetVisibilityScope({ canViewPrivate, pathPrefix: ossConfig.pathPrefix })
    if (query.keyword) andFilters.push({ OR: [{ filename: { contains: query.keyword } }, { path: { contains: query.keyword } }, { relativePath: { contains: query.keyword } }] })
    const where = { ...(query.kind ? { kind: query.kind } : {}), ...(query.folderId ? { folderId: query.folderId } : {}), ...objectKeyScope, ...(query.ownerType || query.ownerId ? { references: { some: { ...(query.ownerType ? { ownerType: query.ownerType } : {}), ...(query.ownerId ? { ownerId: query.ownerId } : {}) } } } : {}), ...(andFilters.length ? { AND: andFilters } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.fileAsset.findMany({ where, include: { references: { orderBy: [{ ownerType: 'asc' }, { ownerId: 'asc' }, { sort: 'asc' }] } }, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.fileAsset.count({ where })
    ])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.get('/v1/media-library/assets/:id/references', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { id: true, objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权查看私有媒体引用', data: null })
    return success(await app.prisma.fileAssetReference.findMany({ where: { assetId: id }, orderBy: [{ ownerType: 'asc' }, { ownerId: 'asc' }, { sort: 'asc' }] }))
  })

  app.patch('/v1/media-library/assets/:id/folder', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ folderId: z.string().trim().min(1).nullable() }).strict().parse(request.body)
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { id: true, objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权修改私有媒体', data: null })
    if (body.folderId) {
      const folder = await app.prisma.mediaAssetFolder.findUnique({ where: { id: body.folderId }, select: { id: true } })
      if (!folder) return { code: 404, message: '文件夹不存在', data: null }
    }
    return success(await app.prisma.fileAsset.update({ where: { id }, data: { folderId: body.folderId } }))
  })

  app.get('/v1/media-library/directories', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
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
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const uploaded = await persistMultipartUpload(app, request, 'media-library', { mediaOnly: true, maxBytes: 50 * 1024 * 1024, mediaDescriptor: { domain: 'media-library', entityId: `upload-${nanoid(12)}`, purpose: 'gallery', visibility: 'public' } })
    return reply.send(success(uploaded))
  })

  app.get('/v1/media-library/oss/objects', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    const query = z.object({ prefix: z.string().trim().max(240).default(''), limit: z.coerce.number().int().min(1).max(200).default(100) }).parse(request.query)
    try {
      return success(await listOssObjects(query.prefix, query.limit, await resolveOssConfig(app.prisma), { allowPrivate: canViewPrivate }))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'OSS 前缀无效'
      const statusCode = message.startsWith('无权') ? 403 : 400
      return reply.status(statusCode).send({ code: statusCode, message, data: null })
    }
  })

  app.post('/v1/media-library/oss/test-connection', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const config = await resolveOssConfig(app.prisma)
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) return { code: 409, message: 'OSS 配置不完整，请先保存 endpoint、地域、Bucket 和访问密钥', data: null }
    try {
      await client.list({ prefix: config.pathPrefix ? `${config.pathPrefix}/` : '', 'max-keys': 1 }, {})
      return success({ connected: true, bucket: config.bucket, endpoint: config.endpoint })
    } catch (error) {
      return { code: 502, message: error instanceof Error ? `OSS 连接失败：${error.message}` : 'OSS 连接失败', data: null }
    }
  })

  app.post('/v1/media-library/assets/:id/sync', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { objectKey: true } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权同步私有媒体', data: null })
    try {
      return reply.send(success(await syncAssetToOss(app.prisma, id)))
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '媒体同步失败', data: null })
    }
  })

  app.post('/v1/media-library/assets/:id/references', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    return reply.status(410).send({ code: 410, message: '通用媒体引用写入已移除，请在具体业务保存事务中绑定媒体', data: null })
  })

  app.post('/v1/media-library/cleanup', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const body = z.object({ dryRun: z.boolean().default(true), limit: z.number().int().min(1).max(500).default(100) }).strict().parse(request.body ?? {})
    const canManagePrivate = auth.roles.some(role => role.code === 'pc_admin')
    if (!canManagePrivate) return reply.status(403).send({ code: 403, message: '只有平台管理员可以检查或执行媒体清理', data: null })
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
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    if (!auth.roles.some(role => role.code === 'pc_admin')) return reply.status(403).send({ code: 403, message: '只有平台管理员可以查看媒体清理审计', data: null })
    const query = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    return success(await app.prisma.adminAuditLog.findMany({
      where: { module: 'media', action: 'media.upload_session.cleanup' },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      select: { id: true, actorId: true, actorName: true, reason: true, after: true, createdAt: true }
    }))
  })

  app.delete('/v1/media-library/assets/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    const auth = await getAdminAuthorizationContext(app, request, 'content.page_decoration.manage')
    const canViewPrivate = auth.roles.some(role => role.code === 'pc_admin')
    if (!canViewPrivate && !isPublicMediaObjectKey(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)) return reply.status(403).send({ code: 403, message: '无权删除私有媒体', data: null })
    try {
      await deleteAssetAndStorage(app.prisma, id)
    } catch (error) {
      const message = error instanceof Error ? error.message : '媒体资产删除失败'
      if (message.includes('不能删除') || message.includes('引用')) return reply.status(409).send({ code: 409, message, data: null })
      if (message.includes('OSS') || message.includes('对象')) return reply.status(502).send({ code: 502, message: `OSS 对象删除失败：${message}`, data: null })
      if (message === '媒体资产不存在') return reply.status(404).send({ code: 404, message, data: null })
      throw error
    }
    return success({ deleted: true })
  })
}
