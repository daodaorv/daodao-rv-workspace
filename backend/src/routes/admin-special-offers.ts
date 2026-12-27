import { currentTemplate, estimateSpecialOfferOriginalPrice, templateSchema, routeTerms } from '../services/special-offer-terms.js'
import { specialOfferSchedule } from '../services/special-offer-schedule.js'
import { hasSpecialOfferRentalWindow, rentalPickupVehicleFilter } from '../services/rental-inventory.js'
import { parsePickupDateTime, getDateString, specialOfferStoreHours } from '../services/special-offer-service.js'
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

const returnStoreIdsSchema = z.array(z.string().trim().min(1)).min(1).max(50)
  .refine(ids => new Set(ids).size === ids.length, '还车门店不能重复')

const specialOfferBaseSchema = z
  .object({
    vehicleId: z.string().trim().min(1).optional(),
    pickupStoreId: z.string().trim().min(1).optional(),
    returnStoreIds: returnStoreIdsSchema.optional(),
    packagePrice: z.coerce.number().int().min(1).optional(),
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
    active: z.boolean().optional(),
    sort: z.coerce.number().int().min(0).optional(),
    expectedUpdatedAt: z.string().datetime().optional()
  }).strict()

const updateSpecialOfferSchema = specialOfferBaseSchema.refine((data) => Object.keys(data).some(key => key !== 'expectedUpdatedAt'), {
    message: '至少填写一项套餐配置'
  })

const createSpecialOfferSchema = specialOfferBaseSchema.omit({ expectedUpdatedAt: true }).extend({
  vehicleId: z.string().trim().min(1), pickupStoreId: z.string().trim().min(1), returnStoreIds: returnStoreIdsSchema,
  packagePrice: z.coerce.number().int().min(1), rentalDays: z.coerce.number().int().min(1).max(30),
  totalQuota: z.coerce.number().int().min(0), availableStartDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/), availableEndDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
})

async function ensureSpecialOfferReferences(db: Prisma.TransactionClient, body: { vehicleId: string; pickupStoreId: string; returnStoreIds: string[]; availableStartDate: string; availableEndDate: string; totalQuota: number; active: boolean }) {
  await db.$queryRaw`SELECT id FROM Vehicle WHERE id = ${body.vehicleId} FOR UPDATE`
  if (body.active) await requireListedHostingForRental(db, body.vehicleId)
  const [vehicle, pickupStore, returnStores] = await Promise.all([
    db.vehicle.findUnique({ where: { id: body.vehicleId }, select: { status: true, businessForms: true } }),
    db.store.findUnique({ where: { id: body.pickupStoreId } }),
    db.store.findMany({ where: { id: { in: body.returnStoreIds } } })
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
  if (body.active && body.totalQuota < 1) throw createHttpError(409, '上架前请设置正数活动名额')
  if (body.active && body.availableEndDate < getDateString(new Date())) throw createHttpError(409, '可取车日期已过期')
  if (body.active && (['retired','offline','maintenance'].includes(vehicle.status) || !Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental') || pickupStore.status !== 'active' || returnStores.some(store => store.status !== 'active' || (store.cityId !== pickupStore.cityId && !store.supportsCrossStoreReturn)))) {
    throw createHttpError(409, '请核对车辆租赁状态和取还车门店的服务能力')
  }
  return { pickupStore, returnStores }
}

const estimateSchema = createSpecialOfferSchema.pick({ vehicleId: true, pickupStoreId: true, availableStartDate: true, availableEndDate: true, rentalDays: true })

async function publicationPrice(db: Prisma.TransactionClient, body: z.infer<typeof estimateSchema> & { active: boolean }, previous: number | null, recalculate: boolean) {
  if (!recalculate) return previous
  try {
    return (await estimateSpecialOfferOriginalPrice(db, body)).originalPriceCents
  } catch (error) {
    if (body.active || !(error instanceof Error) || !('statusCode' in error) || error.statusCode !== 409) throw error
    return null
  }
}

async function ensurePublicationWindow(db: Prisma.TransactionClient, body: z.infer<typeof estimateSchema>, stores: Awaited<ReturnType<typeof ensureSpecialOfferReferences>>) {
  const asWindow = (store: typeof stores.pickupStore) => ({ id: store.id, ...specialOfferStoreHours(store.businessHours) })
  const { turnaroundMinutes } = await currentTemplate(db)
  const available = await hasSpecialOfferRentalWindow(db, {
    vehicleId: body.vehicleId,
    pickupMidnight: parsePickupDateTime(body.availableStartDate, '00:00')!,
    lastPickupMidnight: parsePickupDateTime(body.availableEndDate, '00:00')!,
    rentalDays: body.rentalDays,
    pickup: asWindow(stores.pickupStore),
    destinations: stores.returnStores.map(asWindow),
    turnaroundMinutes
  })
  if (!available) throw createHttpError(409, '所选日期范围内没有可衔接的取还车档期，请调整门店、车辆或日期')
}

function toSpecialOfferUpdateData(body: z.infer<typeof updateSpecialOfferSchema>): Prisma.SpecialOfferProductUpdateInput {
  const data: Prisma.SpecialOfferProductUpdateInput = {}

  if (typeof body.vehicleId === 'string') data.vehicle = { connect: { id: body.vehicleId } }
  if (typeof body.pickupStoreId === 'string') data.pickupStore = { connect: { id: body.pickupStoreId } }
  if (body.returnStoreIds) data.returnStores = { deleteMany: {}, create: body.returnStoreIds.map(storeId => ({ store: { connect: { id: storeId } } })) }
  if (typeof body.packagePrice === 'number') data.packagePriceCents = body.packagePrice * 100
  if (typeof body.rentalDays === 'number') data.rentalDays = body.rentalDays
  if (typeof body.totalQuota === 'number') data.totalQuota = body.totalQuota
  if (typeof body.availableStartDate === 'string') data.availableStartDate = body.availableStartDate
  if (typeof body.availableEndDate === 'string') data.availableEndDate = body.availableEndDate
  if (typeof body.active === 'boolean') data.active = body.active
  if (typeof body.sort === 'number') data.sort = body.sort

  return data
}

export async function registerAdminSpecialOfferRoutes(app: FastifyInstance, mobile = false) {
  async function authorize(request: FastifyRequest) {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'special-offer.products.manage')
    else ensurePcAdminUser(request)
  }

  async function validatePublicationRoutes(body: { pickupStoreId: string; returnStoreIds: string[] }) {
    const pickup = await app.prisma.store.findUnique({ where: { id: body.pickupStoreId } })
    if (!pickup) throw createHttpError(400, '取车门店不存在')
    const destinations = await app.prisma.store.findMany({ where: { id: { in: body.returnStoreIds } } })
    for (const store of destinations) await routeTerms(app.prisma, pickup, store)
  }

  async function templateHistory() {
    const [latest, history] = await Promise.all([
      currentTemplate(app.prisma),
      app.prisma.specialOfferTemplate.findMany({ orderBy: { version: 'desc' }, take: 30 })
    ])
    return { ...latest, history: history.filter(t => t.version < latest.version).map(t => templateSchema.strip().parse(t)) }
  }
  app.get('/v1/special-offers/template', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    return success(await templateHistory())
  })
  if (!mobile) app.put('/v1/special-offers/template', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const data = templateSchema.parse(request.body)
    await app.prisma.$transaction(async tx => {
      const [latest] = await tx.$queryRaw<Array<{ version: number }>>`SELECT version FROM SpecialOfferTemplate ORDER BY version DESC LIMIT 1 FOR UPDATE`
      if (latest?.version !== data.version) throw createHttpError(409, '模板已更新，请刷新后再发布')
      await tx.specialOfferTemplate.create({ data: { ...data, version: data.version + 1, createdById: request.user.sub } })
    })
    return success(await templateHistory())
  })
  app.get('/v1/special-offers/:id/schedule', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await specialOfferSchedule(app.prisma, id))
  })
  app.post('/v1/special-offers/estimate', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const input = estimateSchema.parse(request.body)
    const { averageDailyPriceCents, originalPriceCents } = await estimateSpecialOfferOriginalPrice(app.prisma, input)
    return success({ averageDailyPrice: averageDailyPriceCents / 100, originalPrice: originalPriceCents / 100 })
  })

  app.get('/v1/special-offers/options', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { keyword, kind, pickupStoreId, page, pageSize } = z.object({
      keyword: z.string().trim().max(80).default(''),
      kind: z.enum(['vehicles', 'stores']),
      pickupStoreId: z.string().trim().min(1).optional(),
      page: z.coerce.number().int().min(1).max(10000).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(30)
    }).parse(request.query)
    const pageArgs = { take: pageSize, skip: (page - 1) * pageSize, orderBy: { id: 'asc' as const } }
    const paginated = (items: unknown[], total: number) => success({ items, pagination: { current: page, pageSize, total, pages: Math.ceil(total / pageSize) } })
    if (kind === 'stores') {
      const where = { status: 'active', name: { contains: keyword } }
      const [stores, total] = await Promise.all([
        app.prisma.store.findMany({ ...pageArgs, where, select: { id: true, name: true, cityId: true, city: { select: { name: true } }, supportsCrossStoreReturn: true } }),
        app.prisma.store.count({ where })
      ])
      return paginated(stores.map(({ city, ...store }) => ({ ...store, cityName: city.name })), total)
    }
    if (!pickupStoreId) throw createHttpError(400, '请先选择取车门店')
    const pickup = await app.prisma.store.findUnique({ where: { id: pickupStoreId }, select: { status: true } })
    if (pickup?.status !== 'active') throw createHttpError(409, '请选择营业中的取车门店')
    const where: Prisma.VehicleWhereInput = {
      AND: [rentalPickupVehicleFilter(pickupStoreId, new Date()), { OR: [{ name: { contains: keyword } }, { licensePlate: { contains: keyword } }] }]
    }
    const [vehicles, total] = await Promise.all([
      app.prisma.vehicle.findMany({ ...pageArgs, where, select: { id: true, name: true, licensePlate: true, storeId: true } }),
      app.prisma.vehicle.count({ where })
    ])
    return paginated(vehicles, total)
  })
  app.post('/v1/special-offers/:id/discard', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { expectedUpdatedAt, referenceIds } = z.object({
      expectedUpdatedAt: z.string().datetime(),
      referenceIds: z.array(z.string().min(1)).max(500)
    }).strict().parse(request.body)
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM SpecialOfferProduct WHERE id = ${id} FOR UPDATE`
      const offer = await tx.specialOfferProduct.findUnique({ where: { id } })
      if (!offer) throw createHttpError(404, '套餐不存在')
      const where = { id: { in: referenceIds }, ownerType: 'special_offer', ownerId: id, field: 'media' }
      if (offer.active) throw createHttpError(409, '套餐已启用，请重新读取后核对')
      if (offer.updatedAt.toISOString() !== expectedUpdatedAt) {
        // 已解绑的关联无法再次删除。重复请求只返回零，不触碰新版本。
        if (referenceIds.length && !await tx.fileAssetReference.findFirst({ where, select: { id: true } })) return success({ removed: 0 })
        throw createHttpError(409, '套餐已被修改，请重新读取后核对')
      }
      const removed = await tx.fileAssetReference.deleteMany({ where })
      if (removed.count > 0) {
        const updatedAt = new Date(Math.max(Date.now(), offer.updatedAt.getTime() + 1))
        await tx.specialOfferProduct.update({ where: { id }, data: { updatedAt } })
      }
      return success({ removed: removed.count })
    })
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
    const offer = await app.prisma.specialOfferProduct.findUnique({ where: { id }, select: { id: true } })
    if (!offer) return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })
    const uploaded = await persistMultipartUpload(app, request, `special-offer-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: 'special-offers', ownerId: id, title: offer.id },
      mediaOnly: true,
      imageOnly: purpose !== 'video',
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'special-offers', entityId: id, purpose, visibility: 'public' }
    })
    let referenceId: string | null
    try {
      if (purpose === 'video' && !uploaded.mimeType.startsWith('video/')) throw createHttpError(400, '该位置只支持视频')
      referenceId = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM SpecialOfferProduct WHERE id = ${id} FOR UPDATE`
        const binding = { assetId: uploaded.id, ownerType: 'special_offer', ownerId: id, field: 'media', purpose }
        if (purpose === 'cover') await tx.fileAssetReference.deleteMany({ where: { ownerType: binding.ownerType, ownerId: id, field: binding.field, purpose, assetId: { not: binding.assetId } } })
        if (await tx.fileAssetReference.findUnique({ where: { assetId_ownerType_ownerId_field_purpose: binding } })) return null
        const created = await tx.fileAssetReference.create({ data: { ...binding, sort: 0, visibility: 'public' } })
        return created.id
      })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '特惠媒体绑定失败且 OSS 补偿清理失败') }
      throw error
    }
    return success({ assetId: uploaded.id, url: uploaded.url, purpose, referenceId })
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
    return success(toAdminSpecialOfferPayload(offer, bookedCount, await currentTemplate(app.prisma)))
  })

  app.post('/v1/special-offers', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const parsed = createSpecialOfferSchema.parse(request.body)
    const body = { ...parsed, active: parsed.active ?? false }
    if (body.active) await validatePublicationRoutes(body)
    const created = await app.prisma.$transaction(async tx => {
      const stores = await ensureSpecialOfferReferences(tx, body)
      const originalPriceCents = await publicationPrice(tx, body, null, true)
      if (body.active) await ensurePublicationWindow(tx, body, stores)
      return tx.specialOfferProduct.create({
        data: { id: `offer_${randomUUID()}`, ...toSpecialOfferUpdateData(body), originalPriceCents, returnStores: { create: body.returnStoreIds.map(storeId => ({ store: { connect: { id: storeId } } })) } } as Prisma.SpecialOfferProductCreateInput,
        include: { vehicle: { include: { store: { include: { city: true } } } }, pickupStore: { include: { city: true } }, returnStores: { include: { store: { include: { city: true } } } } }
      })
    })
    return success(toAdminSpecialOfferPayload(created, 0, await currentTemplate(app.prisma)))
  })

  app.patch('/v1/special-offers/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const body = updateSpecialOfferSchema.parse(request.body)
    const before = await findAdminSpecialOfferById(app.prisma, id)
    if (!before) throw createHttpError(404, '特惠套餐不存在')
    const previousStoreIds = before.returnStores.map(row => row.storeId)
    const config = { ...before, ...body, returnStoreIds: body.returnStoreIds ?? previousStoreIds }
    const priceFields = ['vehicleId', 'pickupStoreId', 'availableStartDate', 'availableEndDate', 'rentalDays'] as const
    const priceChanged = priceFields.some(field => config[field] !== before[field])
    const destinationChanged = JSON.stringify([...config.returnStoreIds].sort()) !== JSON.stringify([...previousStoreIds].sort())
    const publishing = config.active && (!before.active || priceChanged || destinationChanged)
    if (publishing) await validatePublicationRoutes(config)
    const updated = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM SpecialOfferProduct WHERE id = ${id} FOR UPDATE`
      const existing = await findAdminSpecialOfferById(tx, id)
      if (!existing) return null
      if (existing.updatedAt.getTime() !== before.updatedAt.getTime() || (body.expectedUpdatedAt && body.expectedUpdatedAt !== existing.updatedAt.toISOString())) throw createHttpError(409, '套餐已被修改，请刷新后重试')
      const booked = await countSpecialOfferOrders(tx, id)
      if ((body.totalQuota ?? existing.totalQuota) < booked && body.totalQuota !== undefined) throw createHttpError(409, '活动名额不能小于已占用数量')
      if (booked && ((body.vehicleId && body.vehicleId !== existing.vehicleId) || (body.pickupStoreId && body.pickupStoreId !== existing.pickupStoreId)
        || (body.rentalDays && body.rentalDays !== existing.rentalDays)
        || (body.returnStoreIds && JSON.stringify([...body.returnStoreIds].sort()) !== JSON.stringify(existing.returnStores.map(row => row.storeId).sort())))) {
        throw createHttpError(409, '已有订单，变更车辆、门店或租期请新建套餐')
      }

      const stores = await ensureSpecialOfferReferences(tx, config)
      const estimating = priceChanged || Boolean(body.vehicleId && body.pickupStoreId && body.availableStartDate && body.availableEndDate && body.rentalDays) || (config.active && (!before.active || before.originalPriceCents === null))
      const originalPriceCents = await publicationPrice(tx, config, before.originalPriceCents, estimating)
      if (publishing) await ensurePublicationWindow(tx, config, stores)
      return tx.specialOfferProduct.update({
        where: { id },
        data: { ...toSpecialOfferUpdateData(body), originalPriceCents },
        include: {
          vehicle: { include: { store: { include: { city: true } } } },
          pickupStore: { include: { city: true } },
          returnStores: { include: { store: { include: { city: true } } } }
        }
      })
    })
    if (!updated) return reply.status(404).send({ code: 404, message: '特惠套餐不存在', data: null })

    const bookedCount = await countSpecialOfferOrders(app.prisma, id)
    return success(toAdminSpecialOfferPayload(updated, bookedCount, await currentTemplate(app.prisma)))
  })
}
