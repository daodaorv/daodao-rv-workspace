import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { prisma } from '../../lib/prisma.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'

const ratingTypeSchema = z.enum(['VEHICLE', 'CAMPSITE', 'TOUR'])
const ratingStatusSchema = z.enum(['PENDING', 'PUBLISHED', 'REJECTED'])

const createRatingSchema = z.object({
  orderId: z.string().trim().min(1),
  type: ratingTypeSchema,
  targetId: z.string().trim().min(1),
  targetName: z.string().trim().min(1).optional(),
  rating: z.coerce.number().int().min(1).max(5),
  content: z.string().trim().min(10).max(500),
  images: z.array(z.string()).max(9).optional().default([]),
  tags: z.array(z.string()).max(10).optional().default([])
})

const updateRatingSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  content: z.string().trim().min(10).max(500).optional(),
  images: z.array(z.string()).max(9).optional(),
  tags: z.array(z.string()).max(10).optional()
})

const listRatingSchema = z.object({
  type: ratingTypeSchema.optional(),
  status: ratingStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10)
})

function toRatingPayload(item: {
  id: string
  accountId: string
  orderId: string
  type: string
  targetId: string
  targetName: string
  rating: number
  content: string
  images: unknown
  tags: unknown
  status: string
  rewardPoints: number
  replyContent: string | null
  replyCreatedAt: Date | null
  createdAt: Date
  updatedAt: Date
  account: { nickname: string; avatar: string }
}) {
  return {
    id: item.id,
    userId: item.accountId,
    userName: item.account.nickname,
    userAvatar: item.account.avatar,
    orderId: item.orderId,
    type: item.type,
    targetId: item.targetId,
    targetName: item.targetName,
    rating: item.rating,
    content: item.content,
    images: Array.isArray(item.images) ? item.images : [],
    tags: Array.isArray(item.tags) ? item.tags : [],
    status: item.status,
    rewardPoints: item.rewardPoints,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    reply: item.replyContent
      ? {
          id: `${item.id}-reply`,
          content: item.replyContent,
          createdAt: item.replyCreatedAt?.toISOString() ?? item.updatedAt.toISOString()
        }
      : undefined
  }
}

export async function registerRatingRoutes(app: FastifyInstance) {
  app.post('/v1/ratings/upload-image', { preHandler: [app.authenticate], config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request) => {
    const uploaded = await persistMultipartUpload(app, request, 'ratings')
    return success({
      url: uploaded.url,
      thumbnail: uploaded.url
    })
  })

  app.post('/v1/ratings', { preHandler: [app.authenticate] }, async (request) => {
    const body = createRatingSchema.parse(request.body)
    const created = await prisma.ratingReview.create({
      data: {
        accountId: request.user.sub,
        orderId: body.orderId,
        type: body.type,
        targetId: body.targetId,
        targetName: body.targetName ?? body.targetId,
        rating: body.rating,
        content: body.content,
        images: body.images,
        tags: body.tags,
        status: 'PUBLISHED',
        rewardPoints: body.images.length > 0 ? 1 : 0
      },
      include: {
        account: {
          select: {
            nickname: true,
            avatar: true
          }
        }
      }
    })

    return success(toRatingPayload(created))
  })

  app.get('/v1/ratings', { preHandler: [app.authenticate] }, async (request) => {
    const query = listRatingSchema.parse(request.query)
    const where = {
      accountId: request.user.sub,
      ...(query.type ? { type: query.type } : {}),
      ...(query.status ? { status: query.status } : {})
    }
    const total = await prisma.ratingReview.count({ where })
    const list = await prisma.ratingReview.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: {
        account: {
          select: {
            nickname: true,
            avatar: true
          }
        }
      }
    })

    return success({
      list: list.map(toRatingPayload),
      total,
      page: query.page,
      pageSize: query.pageSize,
      hasMore: query.page * query.pageSize < total
    })
  })

  app.get('/v1/ratings/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const rating = await prisma.ratingReview.findFirst({
      where: { id: params.id, accountId: request.user.sub },
      include: { account: { select: { nickname: true, avatar: true } } }
    })
    if (!rating) {
      return reply.status(404).send({ code: 404, message: 'rating not found', data: null })
    }
    return success(toRatingPayload(rating))
  })

  app.put('/v1/ratings/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = updateRatingSchema.parse(request.body)
    const existing = await prisma.ratingReview.findFirst({ where: { id: params.id, accountId: request.user.sub } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'rating not found', data: null })
    }

    const updated = await prisma.ratingReview.update({
      where: { id: params.id },
      data: {
        ...(typeof body.rating === 'number' ? { rating: body.rating } : {}),
        ...(typeof body.content === 'string' ? { content: body.content } : {}),
        ...(body.images ? { images: body.images } : {}),
        ...(body.tags ? { tags: body.tags } : {})
      },
      include: { account: { select: { nickname: true, avatar: true } } }
    })

    return success(toRatingPayload(updated))
  })

  app.delete('/v1/ratings/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const existing = await prisma.ratingReview.findFirst({ where: { id: params.id, accountId: request.user.sub } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'rating not found', data: null })
    }

    await prisma.ratingReview.delete({ where: { id: params.id } })
    return success({ success: true, id: params.id })
  })
}
