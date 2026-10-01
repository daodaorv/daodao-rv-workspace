import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensureAdminActionPermission } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { assertAssetDeletable, deleteAssetStorage, listOssObjects, syncAssetToOss } from '../services/media-library-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'

export async function registerAdminMediaLibraryRoutes(app: FastifyInstance) {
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

  app.get('/v1/media-library/assets', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const query = z.object({ kind: z.string().trim().max(80).optional(), folderId: z.string().trim().max(80).optional(), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.kind ? { kind: query.kind } : {}), ...(query.folderId ? { folderId: query.folderId } : {}), ...(query.keyword ? { OR: [{ filename: { contains: query.keyword } }, { path: { contains: query.keyword } }, { relativePath: { contains: query.keyword } }] } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.fileAsset.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.fileAsset.count({ where })
    ])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.patch('/v1/media-library/assets/:id/folder', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ folderId: z.string().trim().min(1).nullable() }).strict().parse(request.body)
    if (body.folderId) {
      const folder = await app.prisma.mediaAssetFolder.findUnique({ where: { id: body.folderId }, select: { id: true } })
      if (!folder) return { code: 404, message: '文件夹不存在', data: null }
    }
    return success(await app.prisma.fileAsset.update({ where: { id }, data: { folderId: body.folderId } }))
  })

  app.get('/v1/media-library/directories', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const query = z.object({ prefix: z.string().trim().max(240).default(''), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(50) }).parse(request.query)
    const prefix = query.prefix ? `${query.prefix.replace(/^\/+|\/+$/g, '')}/` : ''
    const where = {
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
    const uploaded = await persistMultipartUpload(app, request, 'media-library', { mediaOnly: true, maxBytes: 50 * 1024 * 1024 })
    return reply.send(success(uploaded))
  })

  app.get('/v1/media-library/oss/objects', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const query = z.object({ prefix: z.string().trim().max(240).default(''), limit: z.coerce.number().int().min(1).max(200).default(100) }).parse(request.query)
    return success(await listOssObjects(query.prefix, query.limit, await resolveOssConfig(app.prisma)))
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
    try {
      return reply.send(success(await syncAssetToOss(app.prisma, id)))
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '媒体同步失败', data: null })
    }
  })

  app.post('/v1/media-library/assets/:id/references', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ ownerType: z.string().trim().min(1).max(60), ownerId: z.string().trim().min(1).max(120), field: z.string().trim().min(1).max(120) }).strict().parse(request.body)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, select: { id: true } })
    if (!asset) return { code: 404, message: '媒体资产不存在', data: null }
    return success(await app.prisma.fileAssetReference.upsert({ where: { assetId_ownerType_ownerId_field: { assetId: id, ...body } }, create: { assetId: id, ...body }, update: {} }))
  })

  app.delete('/v1/media-library/assets/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    try {
      await assertAssetDeletable(app.prisma, id)
    } catch (error) {
      return reply.status(409).send({ code: 409, message: error instanceof Error ? error.message : '媒体资产正在使用', data: null })
    }
    try {
      await deleteAssetStorage(app.prisma, id)
    } catch (error) {
      return reply.status(502).send({ code: 502, message: error instanceof Error ? `OSS 对象删除失败：${error.message}` : 'OSS 对象删除失败', data: null })
    }
    await app.prisma.fileAsset.delete({ where: { id } })
    return success({ deleted: true })
  })
}
