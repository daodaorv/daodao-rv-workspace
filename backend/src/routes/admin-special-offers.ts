import { requireListedHostingForRental } from '../services/hosting-rental-admission.js'
import type { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, ensurePlatformStaffPermission } from './admin-helpers.js'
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

const returnStoreIdsSchema = z.array(z.string().trim().min(1)).min(1).max(50)
  .refine(ids => new Set(ids).size === ids.length, '还车门店不能重复')

const updateSpecialOfferSchema = z
  .object({
    routeKey: z.string().trim().min(1).max(40).optional(),
    routeFrom: z.string().trim().min(1).max(40).optional(),
    routeTo: z.string().trim().min(1).max(40).optional(),
    vehicleId: z.string().trim().min(1).optional(),
    pickupStoreId: z.string().trim().min(1).optional(),
    returnStoreIds: returnStoreIdsSchema.optional(),
    packagePrice: z.coerce.number().int().min(1).optional(),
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
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: '至少填写一项套餐配置'
  })

const createSpecialOfferSchema = updateSpecialOfferSchema.innerType().extend({
  routeKey: z.string().trim().min(1).max(40), routeFrom: z.string().trim().min(1).max(40), routeTo: z.string().trim().min(1).max(40),
  vehicleId: z.string().trim().min(1), pickupStoreId: z.string().trim().min(1), returnStoreIds: returnStoreIdsSchema,
  packagePrice: z.coerce.number().int().min(1), originalPrice: z.coerce.number().int().min(0), rentalDays: z.coerce.number().int().min(1).max(30),
  totalQuota: z.coerce.number().int().min(0), availableStartDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/), availableEndDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  announcement: z.string().trim().min(1).max(200),
  packageIncludes: z.array(packageIncludeSchema).max(20).default([]),
  bookingNotices: z.array(z.string().trim().min(1).max(120)).max(20).default([])
})

async function ensureSpecialOfferReferences(db: Prisma.TransactionClient, body: { vehicleId: string; pickupStoreId: string; returnStoreIds: string[]; availableStartDate: string; availableEndDate: string; active: boolean }) {
  await db.$queryRaw`SELECT id FROM Vehicle WHERE id = ${body.vehicleId} FOR UPDATE`
  if (body.active) await requireListedHostingForRental(db, body.vehicleId)
  const [vehicle, pickupStore, returnStores] = await Promise.all([
    db.vehicle.findUnique({ where: { id: body.vehicleId }, select: { storeId: true, status: true, businessForms: true } }),
    db.store.findUnique({ where: { id: body.pickupStoreId }, select: { cityId: true, status: true } }),
    db.store.findMany({ where: { id: { in: body.returnStoreIds } }, select: { status: true, cityId: true, supportsCrossStoreReturn: true } })
  ])

  if (!vehicle || !pickupStore || returnStores.length !== body.returnStoreIds.length) {
    throw createHttpError(400, '车辆或取还车门店不存在')
  }
  const validDate = (value: string) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
  }
  if (!validDate(body.availableStartDate) || !validDate(body.availableEndDate) || body.availableStartDate > body.availableEndDate) {
    throw createHttpError(400, '套餐可取车日期范围无效')
  }
  if (body.active && (vehicle.storeId !== body.pickupStoreId || vehicle.status === 'retired' || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental') || pickupStore.status !== 'active' || returnStores.some(store => store.status !== 'active' || (store.cityId !== pickupStore.cityId && !store.supportsCrossStoreReturn)))) {
    throw createHttpError(409, '请核对车辆当前取车门店与租赁状态，以及各还车门店的服务能力')
  }
}

function toSpecialOfferUpdateData(body: z.infer<typeof updateSpecialOfferSchema>): Prisma.SpecialOfferProductUpdateInput {
  const data: Prisma.SpecialOfferProductUpdateInput = {}

  if (typeof body.routeKey === 'string') data.routeKey = body.routeKey.toLowerCase()
  if (typeof body.routeFrom === 'string') data.routeFrom = body.routeFrom
  if (typeof body.routeTo === 'string') data.routeTo = body.routeTo
  if (typeof body.vehicleId === 'string') data.vehicle = { connect: { id: body.vehicleId } }
  if (typeof body.pickupStoreId === 'string') data.pickupStore = { connect: { id: body.pickupStoreId } }
  if (body.returnStoreIds) data.returnStores = { deleteMany: {}, create: body.returnStoreIds.map(storeId => ({ store: { connect: { id: storeId } } })) }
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

  return data
}

export async function registerAdminSpecialOfferRoutes(app: FastifyInstance, mobile = false) {
  async function authorize(request: FastifyRequest) {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'special-offer.products.manage')
    else ensurePcAdminUser(request)
  }

  if (mobile) app.get('/v1/special-offers/resources', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { keyword, kind, page } = z.object({ keyword: z.string().trim().max(80).default(''), kind: z.enum(['vehicles','stores']), page: z.coerce.number().int().min(1).max(10000).default(1) }).parse(request.query)
    const pageArgs = { take: 31, skip: (page - 1) * 30, orderBy: { id: 'asc' as const } }
    const options = kind === 'stores' ? await app.prisma.store.findMany({ ...pageArgs, where: { status: 'active', name: { contains: keyword } }, select: { id: true, name: true } }) : await app.prisma.vehicle.findMany({ ...pageArgs, where: { businessForms: { array_contains: 'rental' }, status: { not: 'retired' }, OR: [{ name: { contains: keyword } }, { licensePlate: { contains: keyword } }] }, select: { id: true, name: true, licensePlate: true, storeId: true, store: { select: { name: true } } } })
    return success({ items: options.slice(0, 30), more: options.length > 30 })
  })
  app.get('/v1/special-offers/:id/assets', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const refs = await app.prisma.fileAssetReference.findMany({ where: { ownerType: 'special_offer', ownerId: id, field: 'media' }, select: { assetId: true, purpose: true, asset: { select: { url: true, filename: true } } }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] })
    return success(refs.map(ref => ({ assetId: ref.assetId, purpose: ref.purpose, ...ref.asset })))
  })
  app.delete('/v1/special-offers/:id/assets/:assetId', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id, assetId } = z.object({ id: z.string().min(1), assetId: z.string().min(1) }).parse(request.params)
    const { purpose } = z.object({ purpose: z.enum(['cover', 'gallery', 'detail', 'video']) }).parse(request.query)
    await app.prisma.fileAssetReference.deleteMany({ where: { ownerType: 'special_offer', ownerId: id, field: 'media', assetId, purpose } })
    return success({ removed: true })
  })

  app.post('/v1/special-offers/:id/assets/upload', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery') }).parse(request.query).purpose
    const offer = await app.prisma.specialOfferProduct.findUnique({ where: { id }, select: { routeKey: true } })
    if (!offer) return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `special-offer-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: 'special-offers', ownerId: id, title: offer.routeKey },
      mediaOnly: true,
      imageOnly: purpose !== 'video',
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'special-offers', entityId: id, purpose, visibility: 'public' }
    })
    try {
      if (purpose === 'video' && !uploaded.mimeType.startsWith('video/')) throw createHttpError(400, '该位置只支持视频')
      await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM SpecialOfferProduct WHERE id = ${id} FOR UPDATE`
        const binding = { assetId: uploaded.id, ownerType: 'special_offer', ownerId: id, field: 'media', purpose }
        if (purpose === 'cover') await tx.fileAssetReference.deleteMany({ where: { ownerType: binding.ownerType, ownerId: id, field: binding.field, purpose, assetId: { not: binding.assetId } } })
        await tx.fileAssetReference.upsert({ where: { assetId_ownerType_ownerId_field_purpose: binding }, create: { ...binding, sort: 0, visibility: 'public' }, update: {} })
      })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '特惠媒体绑定失败且 OSS 补偿清理失败') }
      throw error
    }
    return success({ assetId: uploaded.id, url: uploaded.url, purpose })
  })

  app.get('/v1/special-offers', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
    await authorize(request)
    const { id } = request.params as { id: string }
    const offer = await findAdminSpecialOfferById(app.prisma, id)

    if (!offer) {
      return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    }

    const bookedCount = await countSpecialOfferOrders(app.prisma, id)
    return success(toAdminSpecialOfferPayload(offer, bookedCount))
  })

  app.post('/v1/special-offers', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const body = createSpecialOfferSchema.parse(request.body)
    const created = await app.prisma.$transaction(async tx => {
      await ensureSpecialOfferReferences(tx, { ...body, active: body.active ?? true })
      return tx.specialOfferProduct.create({
        data: { id: `offer_${randomUUID()}`, ...toSpecialOfferUpdateData(body), returnStores: { create: body.returnStoreIds.map(storeId => ({ store: { connect: { id: storeId } } })) } } as Prisma.SpecialOfferProductCreateInput,
        include: { vehicle: { include: { store: { include: { city: true } } } }, pickupStore: true, returnStores: { include: { store: true } } }
      })
    })
    return success(toAdminSpecialOfferPayload(created, 0))
  })

  app.patch('/v1/special-offers/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = updateSpecialOfferSchema.parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM SpecialOfferProduct WHERE id = ${id} FOR UPDATE`
      const existing = await findAdminSpecialOfferById(tx, id)
      if (!existing) return null

      await ensureSpecialOfferReferences(tx, {
        ...existing, ...body, returnStoreIds: body.returnStoreIds ?? existing.returnStores.map(({ storeId }) => storeId)
      })
      return tx.specialOfferProduct.update({
        where: { id },
        data: toSpecialOfferUpdateData(body),
        include: {
          vehicle: { include: { store: { include: { city: true } } } },
          pickupStore: true,
          returnStores: { include: { store: true } }
        }
      })
    })
    if (!updated) return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })

    const bookedCount = await countSpecialOfferOrders(app.prisma, id)
    return success(toAdminSpecialOfferPayload(updated, bookedCount))
  })
}
