import { authorizeOpsContent } from './ops-content-permissions.js'
import { createHttpError } from './admin-helpers.js'
import type { FastifyRequest } from 'fastify'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'

const querySchema = z.object({
  type: z.enum(['VEHICLE', 'CAMPSITE', 'TOUR']).optional(),
  status: z.enum(['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN']).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
})
const reviewSchema = z.object({ action: z.enum(['publish', 'hide', 'reject']) })
const replySchema = z.object({ replyContent: z.string().trim().min(1).max(500) })

export function registerAdminRatingRoutes(app: FastifyInstance) {
  registerRatingRoutes(app, request => authorizeOpsContent(app, request, 'content.ratings.review'))
}

export function registerOpsRatingRoutes(app: FastifyInstance) {
  registerRatingRoutes(app, request => authorizeOpsContent(app, request, 'content.ratings.review'))
}

function registerRatingRoutes(app: FastifyInstance, authorize: (request: FastifyRequest) => Promise<void>) {
  app.get('/v1/ratings', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const query = querySchema.parse(request.query)
    const where = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { OR: [{ targetName: { contains: query.keyword } }, { content: { contains: query.keyword } }] } : {})
    }
    const [total, items] = await Promise.all([
      app.prisma.ratingReview.count({ where }),
      app.prisma.ratingReview.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { account: { select: { nickname: true, phone: true } } }
      })
    ])
    return success({ items: items.map((item) => ({ ...item, account: item.account, createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString() })), total, page: query.page, pageSize: query.pageSize })
  })

  app.patch('/v1/ratings/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const params = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = reviewSchema.parse(request.body)
    const status = body.action === 'publish' ? 'PUBLISHED' : body.action === 'hide' ? 'HIDDEN' : 'REJECTED'
    const existing = await app.prisma.ratingReview.findUnique({ where: { id: params.id }, select: { status: true } })
    if (!existing) return reply.status(404).send({ code: 404, message: '评价不存在', data: null })
    return app.prisma.$transaction(async transaction => {
      const changed = await transaction.ratingReview.updateMany({ where: { id: params.id, status: existing.status }, data: { status } })
      if (!changed.count) throw createHttpError(409, '评价状态已更新，请刷新后重试')
      await transaction.adminAuditLog.create({ data: {
        module: 'content', action: 'content.ratings.review', actorId: request.user.sub, actorPhone: request.user.phone,
        targetType: 'rating_review', targetId: params.id, before: { status: existing.status }, after: { status }
      } })
      return success({ id: params.id, status })
    })
  })

  app.patch('/v1/ratings/:id/reply', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { replyContent } = replySchema.parse(request.body)
    return app.prisma.$transaction(async transaction => {
      const [existing] = await transaction.$queryRaw<Array<{ replyContent: string | null; replyCreatedAt: Date | null }>>`
        SELECT replyContent, replyCreatedAt FROM \`RatingReview\` WHERE id = ${id} FOR UPDATE
      `
      if (!existing) throw createHttpError(404, '评价不存在')
      const updated = await transaction.ratingReview.update({
        where: { id },
        data: { replyContent, replyCreatedAt: new Date() },
        select: { id: true, replyContent: true, replyCreatedAt: true }
      })
      await transaction.adminAuditLog.create({ data: {
        module: 'content', action: 'content.ratings.reply', actorId: request.user.sub, actorPhone: request.user.phone,
        targetType: 'rating_review', targetId: id,
        before: { replyContent: existing.replyContent, replyCreatedAt: existing.replyCreatedAt?.toISOString() ?? null },
        after: { replyContent, replyCreatedAt: updated.replyCreatedAt?.toISOString() ?? null }
      } })
      return success(updated)
    })
  })
}
