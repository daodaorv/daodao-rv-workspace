import type { Prisma } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import {
  countSpecialOfferOrders,
  findAdminSpecialOfferById,
  listAdminSpecialOffers,
  toAdminSpecialOfferPayload
} from '../services/special-offer-service.js'

const listSpecialOffersQuerySchema = z.object({
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const packageIncludeSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(120)
})

const cancellationPolicySchema = z.object({
  condition: z.string().trim().min(1).max(80),
  result: z.string().trim().min(1).max(120)
})

const updateSpecialOfferSchema = z
  .object({
    routeKey: z.string().trim().min(1).max(40).optional(),
    routeFrom: z.string().trim().min(1).max(40).optional(),
    routeTo: z.string().trim().min(1).max(40).optional(),
    vehicleId: z.string().trim().min(1).optional(),
    pickupStoreId: z.string().trim().min(1).optional(),
    returnStoreId: z.string().trim().min(1).optional(),
    packagePrice: z.coerce.number().int().min(0).optional(),
    originalPrice: z.coerce.number().int().min(0).optional(),
    rentalDays: z.coerce.number().int().min(1).max(30).optional(),
    totalQuota: z.coerce.number().int().min(0).optional(),
    availableStartDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    availableEndDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    announcement: z.string().trim().min(1).max(200).optional(),
    packageIncludes: z.array(packageIncludeSchema).max(20).optional(),
    bookingNotices: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
    cancellationPolicy: z.array(cancellationPolicySchema).max(20).optional(),
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'at least one special offer field is required'
  })

const createSpecialOfferSchema = updateSpecialOfferSchema.innerType().extend({
  routeKey: z.string().trim().min(1).max(40), routeFrom: z.string().trim().min(1).max(40), routeTo: z.string().trim().min(1).max(40),
  vehicleId: z.string().trim().min(1), pickupStoreId: z.string().trim().min(1), returnStoreId: z.string().trim().min(1),
  packagePrice: z.coerce.number().int().min(0), originalPrice: z.coerce.number().int().min(0), rentalDays: z.coerce.number().int().min(1).max(30),
  totalQuota: z.coerce.number().int().min(0), availableStartDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/), availableEndDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  announcement: z.string().trim().min(1).max(200),
  packageIncludes: z.array(packageIncludeSchema).max(20).default([]),
  bookingNotices: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  cancellationPolicy: z.array(cancellationPolicySchema).max(20).default([])
})

async function ensureSpecialOfferReferences(app: FastifyInstance, body: z.infer<typeof updateSpecialOfferSchema>) {
  const [vehicle, pickupStore, returnStore] = await Promise.all([
    body.vehicleId ? app.prisma.vehicle.findUnique({ where: { id: body.vehicleId }, select: { id: true } }) : Promise.resolve(null),
    body.pickupStoreId ? app.prisma.store.findUnique({ where: { id: body.pickupStoreId }, select: { id: true } }) : Promise.resolve(null),
    body.returnStoreId ? app.prisma.store.findUnique({ where: { id: body.returnStoreId }, select: { id: true } }) : Promise.resolve(null)
  ])

  if (body.vehicleId && !vehicle) {
    throw createHttpError(400, 'special offer vehicle not found')
  }
  if (body.pickupStoreId && !pickupStore) {
    throw createHttpError(400, 'special offer pickup store not found')
  }
  if (body.returnStoreId && !returnStore) {
    throw createHttpError(400, 'special offer return store not found')
  }
}

function toSpecialOfferUpdateData(body: z.infer<typeof updateSpecialOfferSchema>): Prisma.SpecialOfferProductUpdateInput {
  const data: Prisma.SpecialOfferProductUpdateInput = {}

  if (typeof body.routeKey === 'string') data.routeKey = body.routeKey.toLowerCase()
  if (typeof body.routeFrom === 'string') data.routeFrom = body.routeFrom
  if (typeof body.routeTo === 'string') data.routeTo = body.routeTo
  if (typeof body.vehicleId === 'string') data.vehicle = { connect: { id: body.vehicleId } }
  if (typeof body.pickupStoreId === 'string') data.pickupStore = { connect: { id: body.pickupStoreId } }
  if (typeof body.returnStoreId === 'string') data.returnStore = { connect: { id: body.returnStoreId } }
  if (typeof body.packagePrice === 'number') data.packagePriceCents = body.packagePrice * 100
  if (typeof body.originalPrice === 'number') data.originalPriceCents = body.originalPrice * 100
  if (typeof body.rentalDays === 'number') data.rentalDays = body.rentalDays
  if (typeof body.totalQuota === 'number') data.totalQuota = body.totalQuota
  if (typeof body.availableStartDate === 'string') data.availableStartDate = body.availableStartDate
  if (typeof body.availableEndDate === 'string') data.availableEndDate = body.availableEndDate
  if (typeof body.announcement === 'string') data.announcement = body.announcement
  if (typeof body.active === 'boolean') data.active = body.active
  if (typeof body.sort === 'number') data.sort = body.sort
  if (body.packageIncludes) data.packageIncludes = body.packageIncludes as Prisma.InputJsonValue
  if (body.bookingNotices) data.bookingNotices = body.bookingNotices as Prisma.InputJsonValue
  if (body.cancellationPolicy) data.cancellationPolicy = body.cancellationPolicy as Prisma.InputJsonValue

  return data
}

export async function registerAdminSpecialOfferRoutes(app: FastifyInstance) {
  app.post('/v1/special-offers/:id/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery') }).parse(request.query).purpose
    const offer = await app.prisma.specialOfferProduct.findUnique({ where: { id }, select: { id: true } })
    if (!offer) return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `special-offer-${id}`, {
      mediaOnly: true,
      imageOnly: purpose !== 'video',
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'special-offers', entityId: id, purpose, visibility: 'public' }
    })
    try {
      await app.prisma.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'special_offer', ownerId: id, field: 'media', purpose, sort: 0, visibility: 'public' } })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '特惠媒体绑定失败且 OSS 补偿清理失败') }
      throw error
    }
    return success({ assetId: uploaded.id, url: uploaded.url, purpose })
  })

  app.get('/v1/special-offers', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listSpecialOffersQuerySchema.parse(request.query)
    const payload = await listAdminSpecialOffers(app.prisma, {
      status: query.status,
      keyword: query.keyword,
      page: query.page,
      pageSize: query.pageSize
    })

    return success(payload)
  })

  app.get('/v1/special-offers/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const offer = await findAdminSpecialOfferById(app.prisma, id)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const bookedCount = await countSpecialOfferOrders(app.prisma, id)
    return success(toAdminSpecialOfferPayload(offer, bookedCount))
  })

  app.post('/v1/special-offers', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const body = createSpecialOfferSchema.parse(request.body)
    await ensureSpecialOfferReferences(app, body)
    const created = await app.prisma.specialOfferProduct.create({
      data: { id: `offer_${randomUUID()}`, ...toSpecialOfferUpdateData(body) } as Prisma.SpecialOfferProductCreateInput,
      include: { vehicle: { include: { store: { include: { city: true } } } }, pickupStore: true, returnStore: true }
    })
    return success(toAdminSpecialOfferPayload(created, 0))
  })

  app.patch('/v1/special-offers/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateSpecialOfferSchema.parse(request.body)
    const existing = await findAdminSpecialOfferById(app.prisma, id)

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    await ensureSpecialOfferReferences(app, body)

    const updated = await app.prisma.specialOfferProduct.update({
      where: { id },
      data: toSpecialOfferUpdateData(body),
      include: {
        vehicle: {
          include: {
            store: {
              include: {
                city: true
              }
            }
          }
        },
        pickupStore: true,
        returnStore: true
      }
    })

    const bookedCount = await countSpecialOfferOrders(app.prisma, id)
    return success(toAdminSpecialOfferPayload(updated, bookedCount))
  })
}
