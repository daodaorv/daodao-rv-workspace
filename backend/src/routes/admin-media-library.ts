import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { ensureAdminActionPermission } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

export async function registerAdminMediaLibraryRoutes(app: FastifyInstance) {
  app.get('/v1/media-library/assets', { preHandler: [app.authenticate] }, async request => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const query = z.object({ kind: z.string().trim().max(80).optional(), keyword: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(request.query)
    const where = { ...(query.kind ? { kind: query.kind } : {}), ...(query.keyword ? { OR: [{ filename: { contains: query.keyword } }, { path: { contains: query.keyword } }] } : {}) }
    const [items, total] = await Promise.all([
      app.prisma.fileAsset.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.fileAsset.count({ where })
    ])
    return success({ items, pagination: { current: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/media-library/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    const uploaded = await persistMultipartUpload(app, request, 'media-library', { mediaOnly: true, maxBytes: 50 * 1024 * 1024 })
    return reply.send(success(uploaded))
  })
}
