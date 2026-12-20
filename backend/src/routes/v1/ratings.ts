import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { prisma } from '../../lib/prisma.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { createBusinessHttpError } from '../../lib/http-error.js'

const ratingTypeSchema = z.enum(['VEHICLE', 'CAMPSITE', 'TOUR'])
const ratingStatusSchema = z.enum(['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN'])

const createRatingSchema = z.object({
  orderId: z.string().trim().min(1),
  type: ratingTypeSchema,
  targetId: z.string().trim().min(1),
  targetName: z.string().trim().min(1).optional(),
  rating: z.coerce.number().int().min(1).max(5),
  content: z.string().trim().min(10).max(500),
  images: z.array(z.string()).max(9).optional().default([]),
  imageAssetIds: z.array(z.string().trim().min(1)).max(9).optional().default([]),
  tags: z.array(z.string()).max(10).optional().default([])
})

const updateRatingSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  content: z.string().trim().min(10).max(500).optional(),
  images: z.array(z.string()).max(9).optional(),
  imageAssetIds: z.array(z.string().trim().min(1)).max(9).optional(),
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
  account: { nickname: string; avatarAsset?: { url: string } | null }
}) {
  return {
    id: item.id,
    userId: item.accountId,
    userName: item.account.nickname,
    userAvatar: item.account.avatarAsset?.url ?? '',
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
    const uploaded = await persistMultipartUpload(app, request, 'ratings', {
      mediaOnly: true,
      imageOnly: true,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: { domain: 'ratings', entityId: request.user.sub, purpose: 'gallery', visibility: 'public' }
    })
    return success({
      assetId: uploaded.id,
      url: uploaded.url,
      thumbnail: uploaded.url
    })
  })

  app.post('/v1/ratings', { preHandler: [app.authenticate] }, async (request) => {
    const body = createRatingSchema.parse(request.body)
    if (body.imageAssetIds.length !== body.images.length) throw createBusinessHttpError(400, '评价图片必须同时提交媒体资产和预览图')
    const assetIds = body.imageAssetIds
    const created = await prisma.$transaction(async (tx) => {
      if (body.type === 'VEHICLE') {
        const [order] = await tx.$queryRaw<Array<{ status: string; vehicleId: string }>>`
          SELECT status, vehicleId FROM \`Order\` WHERE id = ${body.orderId}
          AND accountId = ${request.user.sub} FOR UPDATE
        `
        if (!order) throw createBusinessHttpError(404, '租赁订单不存在')
        if (order.status !== 'completed') throw createBusinessHttpError(409, '租赁订单完成后才可评价')
        if (order.vehicleId !== body.targetId) throw createBusinessHttpError(400, '评价车辆与订单不一致')
        const existing = await tx.ratingReview.findFirst({
          where: { orderId: body.orderId, accountId: request.user.sub, type: 'VEHICLE' },
          select: { id: true }
        })
        if (existing) throw createBusinessHttpError(409, '该租赁订单已评价')
      }
      if (assetIds.length) {
        const owned = await tx.fileAsset.count({ where: { id: { in: assetIds }, uploadedBy: request.user.sub, storageProvider: 'oss' } })
        if (owned !== new Set(assetIds).size) throw new Error('评价图片资源不存在或无权引用')
      }
      const rating = await tx.ratingReview.create({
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
            avatarAsset: { select: { url: true } }
          }
        }
      }
      })
      if (assetIds.length) await tx.fileAssetReference.createMany({ data: assetIds.map((assetId, sort) => ({ assetId, ownerType: 'rating', ownerId: rating.id, field: 'images', purpose: 'gallery', sort, visibility: 'public' })), skipDuplicates: true })
      return rating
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
            avatarAsset: { select: { url: true } }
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
    const [rating, images] = await prisma.$transaction([
      prisma.ratingReview.findFirst({
        where: { id: params.id, accountId: request.user.sub },
        include: { account: { select: { nickname: true, avatarAsset: { select: { url: true } } } } }
      }),
      prisma.fileAssetReference.findMany({
        where: { ownerType: 'rating', ownerId: params.id, field: 'images' },
        orderBy: { sort: 'asc' },
        select: { assetId: true }
      })
    ], { isolationLevel: 'RepeatableRead' })
    if (!rating) return reply.status(404).send({ code: 404, message: '评价不存在', data: null })
    return success({ ...toRatingPayload(rating), imageAssetIds: images.map(image => image.assetId) })
  })

  app.put('/v1/ratings/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = updateRatingSchema.parse(request.body)
    const existing = await prisma.ratingReview.findFirst({ where: { id: params.id, accountId: request.user.sub } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'rating not found', data: null })
    }

    if ((body.images !== undefined) !== (body.imageAssetIds !== undefined)) {
      throw createBusinessHttpError(400, '评价图片必须同时提交媒体资产和预览图')
    }
    if (body.images && body.imageAssetIds && body.imageAssetIds.length !== body.images.length) {
      throw createBusinessHttpError(400, '评价图片必须同时提交媒体资产和预览图')
    }

    const updated = await prisma.$transaction(async (tx) => {
      const assetIds = body.imageAssetIds ?? []
      if (assetIds.length) {
        const owned = await tx.fileAsset.count({
          where: { id: { in: assetIds }, uploadedBy: request.user.sub, storageProvider: 'oss' }
        })
        if (owned !== new Set(assetIds).size) {
          throw createBusinessHttpError(403, '评价图片资源不存在或无权引用')
        }
      }

      const expected = new Date(body.expectedUpdatedAt)
      const changed = await tx.ratingReview.updateMany({
        where: { id: params.id, accountId: request.user.sub, updatedAt: expected },
        data: {
          updatedAt: new Date(Math.max(Date.now(), expected.getTime() + 1)),
          ...(typeof body.rating === 'number' ? { rating: body.rating } : {}),
          ...(typeof body.content === 'string' ? { content: body.content } : {}),
          ...(body.images ? { images: body.images } : {}),
          ...(body.tags ? { tags: body.tags } : {})
        }
      })
      if (changed.count !== 1) throw createBusinessHttpError(409, '评价已更新，请重新打开后再修改')
      const updatedRating = await tx.ratingReview.findUniqueOrThrow({
        where: { id: params.id },
        include: { account: { select: { nickname: true, avatarAsset: { select: { url: true } } } } }
      })

      if (body.images && body.imageAssetIds) {
        await tx.fileAssetReference.deleteMany({
          where: { ownerType: 'rating', ownerId: params.id, field: 'images' }
        })
        if (assetIds.length) {
          await tx.fileAssetReference.createMany({
            data: assetIds.map((assetId, sort) => ({
              assetId,
              ownerType: 'rating',
              ownerId: params.id,
              field: 'images',
              purpose: 'gallery',
              sort,
              visibility: 'public'
            })),
            skipDuplicates: true
          })
        }
      }

      return updatedRating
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
