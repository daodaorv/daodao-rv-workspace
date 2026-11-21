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

export async function registerAdminRatingRoutes(app: FastifyInstance) {
  app.get('/v1/ratings', { preHandler: [app.authenticate] }, async (request) => {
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
    const params = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = reviewSchema.parse(request.body)
    const status = body.action === 'publish' ? 'PUBLISHED' : body.action === 'hide' ? 'HIDDEN' : 'REJECTED'
    const existing = await app.prisma.ratingReview.findUnique({ where: { id: params.id }, select: { id: true } })
    if (!existing) return reply.status(404).send({ code: 404, message: '评价不存在', data: null })
    const updated = await app.prisma.ratingReview.update({ where: { id: params.id }, data: { status } })
    return success({ id: updated.id, status: updated.status })
  })
}
