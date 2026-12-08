import { resolveGalleryAssets } from '../services/gallery-media-references.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { validateStoreOwnerSelection } from '../services/store-ownership-rules.js'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'
import {
  buildPagination,
  createHttpError,
  ensureAdminStoreScope,
  ensurePcAdminUser,
  getAdminDataScope,
  toIsoString,
  type AdminDataScopeContext
} from './admin-helpers.js'

const listStoresQuerySchema = z.object({
  cityId: z.string().trim().optional(),
  status: z.enum(['active', 'disabled']).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const stringArraySchema = z.array(z.string().trim().min(1)).max(20)
const storeStatusSchema = z.enum(['active', 'disabled'])

const serviceAreaSchema = z.object({
  radiusKm: z.coerce.number().min(0).default(0),
  description: z.string().trim().max(300).optional().default('')
})

const createCitySchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(1).max(80)
})

const updateCitySchema = z.object({
  name: z.string().trim().min(1).max(80)
})

const createStoreSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  cityId: z.string().trim().min(1).max(40),
  storeType: z.enum(['direct', 'agency', 'partner']).default('direct'),
  ownerPartnerId: z.string().trim().min(1).max(80).nullable().optional(),
  supportsCrossStoreReturn: z.boolean().default(false),
  rentalServiceFeeCents: z.coerce.number().int().min(0).default(0),
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(40),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  businessHours: z.string().trim().min(1).max(80),
  openingDate: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  images: stringArraySchema.default([]),
  facilities: stringArraySchema.default([]),
  services: stringArraySchema.default([]),
  serviceArea: serviceAreaSchema.optional(),
  status: storeStatusSchema.default('active'),
  reason: z.string().trim().max(200).optional().default('')
})

const serviceCapabilitySchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  enabled: z.boolean().default(true),
  description: z.string().trim().max(200).optional().default('')
})

const notificationReceiverSchema = z.object({
  accountId: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(60),
  phone: z.string().trim().min(1).max(40),
  role: z.string().trim().min(1).max(40),
  channels: z.array(z.string().trim().min(1).max(30)).max(10).default([])
})

const defaultAssigneeSchema = z.object({
  taskType: z.string().trim().min(1).max(40),
  assigneeId: z.string().trim().min(1).max(80),
  assigneeName: z.string().trim().min(1).max(60),
  assigneePhone: z.string().trim().min(1).max(40)
})

const updateStoreSchema = z.object({
  cityId: z.string().trim().min(1).max(40).optional(),
  storeType: z.enum(['direct', 'agency', 'partner']).optional(),
  ownerPartnerId: z.string().trim().min(1).max(80).nullable().optional(),
  supportsCrossStoreReturn: z.boolean().optional(),
  rentalServiceFeeCents: z.coerce.number().int().min(0).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().min(1).max(200).optional(),
  phone: z.string().trim().min(1).max(40).optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  businessHours: z.string().trim().min(1).max(80).optional(),
  openingDate: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  facilities: stringArraySchema.optional(),
  services: stringArraySchema.optional(),
  images: stringArraySchema.optional(),
  serviceArea: serviceAreaSchema.optional(),
  reason: z.string().trim().max(200).optional().default('')
})

const updateStoreConfigurationSchema = z.object({
  mallViewingCapacity: z.number().int().min(1).max(50).optional(),
  serviceCapabilities: z.array(serviceCapabilitySchema).max(20).optional(),
  notificationReceivers: z.array(notificationReceiverSchema).max(20).optional(),
  defaultAssignees: z.array(defaultAssigneeSchema).max(20).optional(),
  reason: z.string().trim().max(200).optional().default('')
})

const updateStoreStatusSchema = z.object({
  status: storeStatusSchema,
  reason: z.string().trim().min(1).max(200)
})

const storeInclude = {
  city: true,
  ownerPartner: {
    select: {
      id: true,
      partnerNo: true,
      name: true,
      entityName: true,
      status: true,
      roles: {
        where: { status: 'active' },
        select: { role: true }
      }
    }
  },
  operationLogs: {
    orderBy: { createdAt: 'desc' },
    take: 20
  },
  _count: {
    select: {
      vehicles: true,
      pickupOrders: true,
      returnOrders: true,
      hostingOwnerCarApplications: true
    }
  }
} satisfies Prisma.StoreInclude

type StoreWithRelations = Prisma.StoreGetPayload<{
  include: typeof storeInclude
}>

type CityWithCounts = Prisma.CityGetPayload<{
  include: {
    _count: {
      select: {
        stores: true
        campsites: true
        hostingOwnerCarApplications: true
      }
    }
  }
}>

function normalizeJsonStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : []
}

function toCityPayload(city: CityWithCounts) {
  return {
    id: city.id,
    name: city.name,
    storeCount: city._count.stores
  }
}

async function findCityWithCountsOrThrow(app: FastifyInstance, id: string) {
  const city = await app.prisma.city.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          stores: true,
          campsites: true,
          hostingOwnerCarApplications: true
        }
      }
    }
  })

  if (!city) {
    throw createHttpError(404, 'city not found')
  }

  return city
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function createGeneratedId(prefix: string, maxLength: number) {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 16)
  return `${prefix}_${suffix}`.slice(0, maxLength)
}

async function generateUniqueCityId(app: FastifyInstance) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = createGeneratedId('city', 40)
    const existing = await app.prisma.city.findUnique({
      where: { id: candidate }
    })
    if (!existing) {
      return candidate
    }
  }

  throw createHttpError(500, 'unable to generate city id')
}

async function generateUniqueStoreId(app: FastifyInstance) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = createGeneratedId('store', 80)
    const existing = await app.prisma.store.findUnique({
      where: { id: candidate }
    })
    if (!existing) {
      return candidate
    }
  }

  throw createHttpError(500, 'unable to generate store id')
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function normalizeBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeJsonObjectArray<T>(
  value: unknown,
  normalize: (item: Record<string, unknown>) => T | null
) {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map(normalize)
        .filter((item): item is T => Boolean(item))
    : []
}

function normalizeServiceCapabilities(value: unknown) {
  return normalizeJsonObjectArray(value, (item) => {
    const code = normalizeString(item.code)
    const name = normalizeString(item.name)
    if (!code || !name) {
      return null
    }

    return {
      code,
      name,
      enabled: normalizeBoolean(item.enabled, true),
      description: normalizeString(item.description)
    }
  })
}

function normalizeServiceFeeRules(value: unknown) {
  return normalizeJsonObjectArray(value, (item) => {
    const code = normalizeString(item.code)
    const name = normalizeString(item.name)
    const unit = normalizeString(item.unit)
    if (!code || !name || !unit) {
      return null
    }

    return {
      code,
      name,
      amount: normalizeNumber(item.amount),
      unit,
      enabled: normalizeBoolean(item.enabled, true),
      description: normalizeString(item.description)
    }
  })
}

function normalizeCrossStoreReturnRules(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    enabled: normalizeBoolean(source.enabled),
    pricingMode: normalizeString(source.pricingMode) || 'fixed',
    baseFee: normalizeNumber(source.baseFee),
    perKmFee: normalizeNumber(source.perKmFee),
    freeDistanceKm: normalizeNumber(source.freeDistanceKm),
    description: normalizeString(source.description)
  }
}

function normalizeServiceArea(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    radiusKm: normalizeNumber(source.radiusKm),
    description: normalizeString(source.description)
  }
}

function normalizeNotificationReceivers(value: unknown) {
  return normalizeJsonObjectArray(value, (item) => {
    const accountId = normalizeString(item.accountId)
    const name = normalizeString(item.name)
    const phone = normalizeString(item.phone)
    const role = normalizeString(item.role)
    if ((!accountId && !name) || !phone || !role) {
      return null
    }

    return {
      accountId,
      name,
      phone,
      role,
      channels: normalizeJsonStringArray(item.channels)
    }
  })
}

function normalizeDefaultAssignees(value: unknown) {
  return normalizeJsonObjectArray(value, (item) => {
    const taskType = normalizeString(item.taskType)
    const assigneeId = normalizeString(item.assigneeId)
    const assigneeName = normalizeString(item.assigneeName)
    const assigneePhone = normalizeString(item.assigneePhone)
    if (!taskType || !assigneeId || !assigneeName || !assigneePhone) {
      return null
    }

    return {
      taskType,
      assigneeId,
      assigneeName,
      assigneePhone
    }
  })
}

function normalizeStoreConfiguration(store: Pick<StoreWithRelations, 'mallViewingCapacity' | 'serviceCapabilities' | 'serviceFeeRules' | 'crossStoreReturnRules' | 'notificationReceivers' | 'defaultAssignees' | 'rentalServiceFeeCents'>) {
  return {
    rentalServiceFeeCents: store.rentalServiceFeeCents,
    mallViewingCapacity: store.mallViewingCapacity,
    serviceCapabilities: normalizeServiceCapabilities(store.serviceCapabilities),
    serviceFeeRules: normalizeServiceFeeRules(store.serviceFeeRules),
    crossStoreReturnRules: normalizeCrossStoreReturnRules(store.crossStoreReturnRules),
    notificationReceivers: normalizeNotificationReceivers(store.notificationReceivers),
    defaultAssignees: normalizeDefaultAssignees(store.defaultAssignees)
  }
}

function toJsonInput(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue
}

function applyStoreDataScope(where: Prisma.StoreWhereInput, scope: AdminDataScopeContext) {
  if (scope.type === 'platform') {
    return where
  }

  return {
    ...where,
    id: scope.storeId ?? '__admin_scope_denied__'
  }
}

function buildStoreWhere(query: z.infer<typeof listStoresQuerySchema>) {
  const where: Prisma.StoreWhereInput = {}

  if (query.cityId) {
    where.cityId = query.cityId
  }

  if (query.status) {
    where.status = query.status
  }

  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { name: { contains: query.keyword } },
      { address: { contains: query.keyword } },
      { phone: { contains: query.keyword } },
      { city: { name: { contains: query.keyword } } }
    ]
  }

  return where
}

function toAuditLogPayload(log: StoreWithRelations['operationLogs'][number]) {
  return {
    id: log.id,
    action: log.action,
    operatorId: log.operatorId ?? '',
    reason: log.reason ?? '',
    before: log.before ?? null,
    after: log.after ?? null,
    createdAt: log.createdAt.toISOString()
  }
}

function toStoreAuditSnapshot(store: StoreWithRelations) {
  return {
    id: store.id,
    cityId: store.cityId,
    storeType: store.storeType,
    ownerPartnerId: store.ownerPartnerId,
    supportsCrossStoreReturn: store.supportsCrossStoreReturn,
    name: store.name,
    address: store.address,
    phone: store.phone,
    latitude: store.latitude,
    longitude: store.longitude,
    businessHours: store.businessHours,
    openingDate: store.openingDate ?? '',
    description: store.description ?? '',
    facilities: normalizeJsonStringArray(store.facilities),
    services: normalizeJsonStringArray(store.services),
    images: normalizeJsonStringArray(store.images),
    status: store.status,
    serviceArea: normalizeServiceArea(store.serviceArea),
    ...normalizeStoreConfiguration(store)
  }
}

function toStorePayload(store: StoreWithRelations) {
  return {
    id: store.id,
    cityId: store.cityId,
    cityName: store.city.name,
    storeType: store.storeType,
    ownerPartnerId: store.ownerPartnerId,
    ownerPartner: store.ownerPartner
      ? {
          id: store.ownerPartner.id,
          partnerNo: store.ownerPartner.partnerNo,
          name: store.ownerPartner.name,
          entityName: store.ownerPartner.entityName,
          status: store.ownerPartner.status,
          roles: store.ownerPartner.roles.map(role => role.role)
        }
      : null,
    supportsCrossStoreReturn: store.supportsCrossStoreReturn,
    name: store.name,
    address: store.address,
    phone: store.phone,
    latitude: store.latitude,
    longitude: store.longitude,
    businessHours: store.businessHours,
    status: store.status,
    openingDate: store.openingDate ?? '',
    description: store.description ?? '',
    images: normalizeJsonStringArray(store.images),
    facilities: normalizeJsonStringArray(store.facilities),
    services: normalizeJsonStringArray(store.services),
    serviceArea: normalizeServiceArea(store.serviceArea),
    ...normalizeStoreConfiguration(store),
    auditLogs: store.operationLogs.map(toAuditLogPayload),
    vehicleCount: store.vehicleCount,
    rating: store.rating,
    reviewCount: store.reviewCount,
    summary: {
      vehicleCount: store._count.vehicles,
      pickupOrderCount: store._count.pickupOrders,
      returnOrderCount: store._count.returnOrders,
    hostingApplicationCount: store._count.hostingOwnerCarApplications
    },
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString()
  }
}

async function syncStoreImageReferences(prisma: Prisma.TransactionClient | PrismaClient, storeId: string, images: string[]) {
  const urls = [...new Set(images)]
  const assets = await resolveGalleryAssets(prisma, urls)
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'store', ownerId: storeId, field: 'images' } })
  const data = assets.flatMap(asset => {
    const sort = images.indexOf(asset.url)
    return sort >= 0 ? [{ assetId: asset.id, ownerType: 'store', ownerId: storeId, field: 'images', purpose: sort === 0 ? 'cover' : 'gallery', sort, visibility: 'public' }] : []
  })
  if (data.length) await prisma.fileAssetReference.createMany({ data, skipDuplicates: true })
}

async function findStoreOrThrow(app: FastifyInstance, id: string) {
  const store = await app.prisma.store.findUnique({
    where: { id },
    include: storeInclude
  })

  if (!store) {
    throw createHttpError(404, 'store not found')
  }

  return store
}

async function ensureCityExists(app: FastifyInstance, cityId: string) {
  const city = await app.prisma.city.findUnique({
    where: { id: cityId }
  })

  if (!city) {
    throw createHttpError(404, 'city not found')
  }

  return city
}

async function validateStoreOwnerOrThrow(
  prisma: Pick<PrismaClient, 'cooperationPartner'>,
  storeType: string,
  ownerPartnerId: string | null | undefined
) {
  const owner = ownerPartnerId
    ? await prisma.cooperationPartner.findUnique({
        where: { id: ownerPartnerId },
        select: {
          id: true,
          status: true,
          roles: {
            where: { status: 'active' },
            select: { role: true }
          }
        }
      })
    : null
  const result = validateStoreOwnerSelection({
    storeType,
    ownerPartnerId,
    ownerRoles: owner?.status === 'active' ? owner.roles.map(item => item.role) : []
  })
  if (!result.ok) throw createHttpError(400, result.message)
  if (result.ownerPartnerId && (!owner || owner.status !== 'active')) {
    throw createHttpError(400, '所选合作方不存在或已停用')
  }
  return result.ownerPartnerId
}

async function uploadStoreImage(app: FastifyInstance, request: FastifyRequest, id: string, purpose: 'cover' | 'gallery' | 'location', scope: Prisma.StoreWhereInput) {
    const store = await app.prisma.store.findFirst({ where: { AND: [{ id }, scope] }, select: { name: true } })
    if (!store) throw createHttpError(404, '门店不存在')
    const uploaded = await persistMultipartUpload(app, request, `store-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: 'stores', ownerId: id, title: store.name },
      mediaOnly: true,
      imageOnly: true,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: { domain: 'stores', entityId: id, purpose, visibility: 'public' }
    })
    try {
      const updated = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Store\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.store.findFirst({ where: { AND: [{ id }, scope] }, include: storeInclude })
        if (!current) throw createHttpError(404, '未找到可维护的门店')
        const currentImages = normalizeJsonStringArray(current.images)
        const nextImages = purpose === 'cover' ? [uploaded.url, ...currentImages.filter(item => item !== uploaded.url)] : [...currentImages, uploaded.url]
        const saved = await tx.store.update({ where: { id }, data: { images: toJsonInput(nextImages) }, include: storeInclude })
        await syncStoreImageReferences(tx, id, nextImages)
        return saved
      })
      return success({ assetId: uploaded.id, url: uploaded.url, store: toStorePayload(updated) })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '门店图片业务保存失败且 OSS 补偿清理失败') }
      throw error
    }
}

const storeCreationSchema = createStoreSchema.merge(updateStoreConfigurationSchema)

async function createStore(app: FastifyInstance, storeId: string, actorId: string, body: z.infer<typeof storeCreationSchema>, ownerPartnerId: string | null) {
    const store = await app.prisma.$transaction(async (tx) => {
      await tx.store.create({
        data: {
          id: storeId,
          cityId: body.cityId,
          storeType: body.storeType,
          ownerPartnerId,
          supportsCrossStoreReturn: body.supportsCrossStoreReturn,
          rentalServiceFeeCents: body.rentalServiceFeeCents,
          name: body.name,
          address: body.address,
          phone: body.phone,
          latitude: body.latitude,
          longitude: body.longitude,
          businessHours: body.businessHours,
          openingDate: body.openingDate || null,
          description: body.description || null,
          images: toJsonInput(body.images),
          facilities: toJsonInput(body.facilities),
          services: toJsonInput(body.services),
          serviceArea: body.serviceArea ? toJsonInput(body.serviceArea) : Prisma.DbNull,
          status: body.status,
          serviceCapabilities: toJsonInput(body.serviceCapabilities ?? []),
          notificationReceivers: toJsonInput(body.notificationReceivers ?? []),
          defaultAssignees: toJsonInput(body.defaultAssignees ?? []),
          mallViewingCapacity: body.mallViewingCapacity ?? 1
        }
      })
      await syncStoreImageReferences(tx, storeId, body.images)
      const created = await tx.store.findUniqueOrThrow({
        where: { id: storeId },
        include: storeInclude
      })
      await tx.storeOperationLog.create({
        data: {
          storeId,
          action: 'create',
          operatorId: actorId,
          reason: body.reason || 'store created',
          after: toJsonInput(toStoreAuditSnapshot(created))
        }
      })

      return tx.store.findUniqueOrThrow({
        where: { id: storeId },
        include: storeInclude
      })
    })

    return success(toStorePayload(store))
}

function registerOwnerOptions(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>) {
  app.get('/v1/stores/owner-partners', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const query = z.object({
      storeType: z.enum(['agency', 'partner']),
      keyword: z.string().trim().max(120).default(''),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20)
    }).parse(request.query)
    const role = query.storeType === 'agency' ? 'distributor' : 'store'
    const where = {
      status: 'active',
      roles: { some: { role, status: 'active' } },
      ...(query.keyword
        ? { OR: [{ name: { contains: query.keyword } }, { partnerNo: { contains: query.keyword } }, { entityName: { contains: query.keyword } }] }
        : {})
    } satisfies Prisma.CooperationPartnerWhereInput
    const skip = (query.page - 1) * query.pageSize
    const [total, partners] = await Promise.all([
      app.prisma.cooperationPartner.count({ where }),
      app.prisma.cooperationPartner.findMany({
        where,
        select: { id: true, partnerNo: true, name: true, entityName: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])
    return success({
      items: partners,
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })
}

function registerCityMaintenance(app: FastifyInstance, authorize: (request: FastifyRequest) => Promise<void>) {
  app.post('/v1/stores/cities', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const body = createCitySchema.parse(request.body)
    const cityId = body.id || (await generateUniqueCityId(app))
    const city = body.id
      ? await app.prisma.city.upsert({
          where: { id: cityId },
          update: { name: body.name },
          create: {
            id: cityId,
            name: body.name
          }
        })
      : await app.prisma.city.create({
          data: {
            id: cityId,
            name: body.name
          }
        })

    const cityWithCounts = await findCityWithCountsOrThrow(app, city.id)

    return success(toCityPayload(cityWithCounts))
  })

  app.patch('/v1/stores/cities/:id', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    await findCityWithCountsOrThrow(app, id)
    const body = updateCitySchema.parse(request.body)

    await app.prisma.city.update({
      where: { id },
      data: { name: body.name }
    })

    return success(toCityPayload(await findCityWithCountsOrThrow(app, id)))
  })

  app.delete('/v1/stores/cities/:id', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
    const { id } = request.params as { id: string }
    const city = await findCityWithCountsOrThrow(app, id)

    if (city._count.stores > 0 || city._count.campsites > 0 || city._count.hostingOwnerCarApplications > 0) {
      throw createHttpError(409, '城市仍有关联门店、营地或托管申请，不能删除')
    }

    await app.prisma.city.delete({
      where: { id }
    })

    return success({
      id,
      deleted: true
    })
  })
}

async function saveStoreConfiguration(app: FastifyInstance, id: string, actorId: string, body: z.infer<typeof updateStoreConfigurationSchema>, scope: Prisma.StoreWhereInput, previousUpdatedAt?: string) {
    const updated = await app.prisma.$transaction(async (tx) => {
      if (body.mallViewingCapacity !== undefined) {
        await acquireTransactionLock(tx, `mall-viewing:${id}`)
        const appointments = await tx.vehicleViewingAppointment.findMany({ where: { storeId: id, status: { in: ['requested', 'confirmed'] }, endsAt: { gt: new Date() } }, select: { startsAt: true, endsAt: true } })
        const events = appointments.flatMap(item => [{ time: item.startsAt.getTime(), delta: 1 }, { time: item.endsAt.getTime(), delta: -1 }]).sort((left, right) => left.time - right.time || left.delta - right.delta)
        let occupied = 0
        for (const event of events) {
          occupied += event.delta
          if (occupied > body.mallViewingCapacity) throw createHttpError(409, '看车容量不能低于已有有效预约的同时占用数量，请先协调预约')
        }
      }
      await tx.$queryRaw`SELECT id FROM Store WHERE id = ${id} FOR UPDATE`
      const previous = await tx.store.findFirst({ where: { AND: [{ id }, scope] }, include: storeInclude })
      if (!previous) throw createHttpError(404, '未找到可维护的门店')
      if (previousUpdatedAt && previous.updatedAt.toISOString() !== previousUpdatedAt) throw createHttpError(409, '门店配置已更新，请刷新后办理')
      const next = await tx.store.update({
        where: { id },
        data: {
          ...(body.serviceCapabilities !== undefined ? { serviceCapabilities: toJsonInput(body.serviceCapabilities) } : {}),
          ...(body.notificationReceivers !== undefined ? { notificationReceivers: toJsonInput(body.notificationReceivers) } : {}),
          ...(body.defaultAssignees !== undefined ? { defaultAssignees: toJsonInput(body.defaultAssignees) } : {}),
          ...(body.mallViewingCapacity !== undefined ? { mallViewingCapacity: body.mallViewingCapacity } : {})
        },
        include: storeInclude
      })

      await tx.storeOperationLog.create({
        data: {
          storeId: id,
          action: 'update_configuration',
          operatorId: actorId,
          reason: body.reason || 'configuration updated',
          before: toJsonInput(toStoreAuditSnapshot(previous)),
          after: toJsonInput(toStoreAuditSnapshot(next))
        }
      })

      return tx.store.findUniqueOrThrow({
        where: { id },
        include: storeInclude
      })
    })

    return success({
      ...toStorePayload(updated),
      updatedAt: toIsoString(updated.updatedAt)
    })
}

async function storeConfigurationOptions(app: FastifyInstance, accountScope: Prisma.AccountWhereInput) {
    const activeAccounts = await app.prisma.account.findMany({
        where: {
          ...accountScope, status: 'active',
          userType: { in: ['pc_admin', 'mobile_admin'] }
        },
        select: {
          id: true,
          phone: true,
          nickname: true,
          roles: true,
          userType: true
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 200
      })
    const notificationAccounts = activeAccounts
      .filter((account) => account.userType === 'pc_admin')
      .map((account) => ({
        id: account.id,
        nickname: account.nickname,
        phone: account.phone,
        roleCode: 'pc_admin',
        roleName: 'PC管理员'
      }))
    const assignees = activeAccounts
      .filter((account) => account.userType === 'mobile_admin')
      .map((account) => ({
        id: account.id,
        nickname: account.nickname,
        phone: account.phone,
        roleCode: 'mobile_admin',
        roleName: '移动管理员'
      }))



    return success({
      storeFee: {
        enabled: true,
        serviceFeeRules: [],
        crossStoreReturnRules: { enabled: true, pricingMode: 'distance', baseFee: 0, perKmFee: 0, freeDistanceKm: 0, description: '异地还车费用请到系统配置维护。' },
        description: '门店服务费由门店收费设置维护；异地还车费由系统配置维护。'
      },
      notificationAccounts,
      assignees,
      channelOptions: [
        { code: 'sms', name: '短信' },
        { code: 'in_app', name: '站内信' },
        { code: 'wechat', name: '微信' }
      ],
      taskTypeOptions: [
        { code: 'pickup', name: '取车交付' },
        { code: 'return', name: '还车验收' },
        { code: 'hosting_verify', name: '托管核验' }
      ]
    })
}

export function registerOpsStoreDirectory(app: FastifyInstance) {
  async function storeScope(request: FastifyRequest): Promise<Prisma.StoreWhereInput> {
    if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
    const staff = await app.prisma.account.findFirst({ where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' }, select: { roles: true, adminStoreId: true, adminOrganizationId: true } })
    const roles = normalizeRoleValues(staff?.roles)
    if (!staff || !(await resolveRolePermissions(app.prisma, roles)).includes('stores.view')) throw createHttpError(403, '无城市门店权限')
    const platform = roles.some(role => role.code === 'pc_admin')
    if (!platform && !staff.adminStoreId) throw createHttpError(403, '当前员工未绑定门店')
    return platform ? {} : { id: staff.adminStoreId!, cityId: staff.adminOrganizationId ?? undefined }
  }
  async function authorizeCityMaintenance(request: FastifyRequest) {
    const scope = await storeScope(request)
    if (scope.id) throw createHttpError(403, '仅平台人员可维护城市')
  }
  app.post('/v1/stores', { preHandler: app.authenticate }, async request => {
    await authorizeCityMaintenance(request)
    const body = createStoreSchema.omit({ images: true }).extend({
      latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180)
    }).strict().parse(request.body)
    await ensureCityExists(app, body.cityId)
    const ownerPartnerId = await validateStoreOwnerOrThrow(app.prisma, body.storeType, body.ownerPartnerId)
    return createStore(app, body.id || await generateUniqueStoreId(app), request.user.sub, { ...body, images: [] }, ownerPartnerId)
  })
  registerOwnerOptions(app, authorizeCityMaintenance)
  registerCityMaintenance(app, authorizeCityMaintenance)
  app.get('/v1/stores/cities', { preHandler: app.authenticate }, async request => {
    await authorizeCityMaintenance(request)
    const cities = await app.prisma.city.findMany({ select: { id: true, name: true, _count: { select: { stores: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }] })
    return success({ cities: cities.map(city => ({ id: city.id, name: city.name, storeCount: city._count.stores })) })
  })
  app.get('/v1/stores', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const query = listStoresQuerySchema.parse(request.query)
    const where = { AND: [buildStoreWhere(query), scope] }
    const result = await listStoreDirectory(app, query, where)
    return success({ ...result.data, canManageCities: !scope.id })
  })
  app.post('/v1/stores/:id/images/upload', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const { purpose } = z.object({ purpose: z.enum(['cover', 'gallery', 'location']).default('gallery') }).parse(request.query)
    const store = await app.prisma.store.findFirst({ where: { AND: [{ id }, scope] }, select: { id: true } })
    if (!store) throw createHttpError(404, '未找到可维护的门店')
    return uploadStoreImage(app, request, id, purpose, scope)
  })
  app.get('/v1/stores/:id/configuration-options', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const store = await app.prisma.store.findFirst({ where: { AND: [{ id }, scope] }, select: { cityId: true } })
    if (!store) throw createHttpError(404, '未找到可维护的门店')
    return storeConfigurationOptions(app, scope.id ? { adminStoreId: id, OR: [{ adminOrganizationId: null }, { adminOrganizationId: store.cityId }] } : {})
  })
  app.patch('/v1/stores/:id/configuration', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const { previousUpdatedAt, ...body } = updateStoreConfigurationSchema.extend({
      previousUpdatedAt: z.string().datetime(), reason: z.string().trim().min(1).max(200)
    }).strict().parse(request.body)
    if (body.mallViewingCapacity === undefined && !body.serviceCapabilities && !body.notificationReceivers && !body.defaultAssignees) throw createHttpError(400, '请填写要更新的门店配置')
    const store = await app.prisma.store.findFirst({ where: { AND: [{ id }, scope] }, select: { cityId: true } })
    if (!store) throw createHttpError(404, '未找到可维护的门店')
    if (body.notificationReceivers || body.defaultAssignees) {
      const { data: options } = await storeConfigurationOptions(app, scope.id ? { adminStoreId: id, OR: [{ adminOrganizationId: null }, { adminOrganizationId: store.cityId }] } : {})
      if (body.notificationReceivers) body.notificationReceivers = body.notificationReceivers.map(receiver => {
        const account = options.notificationAccounts.find(item => item.id === receiver.accountId)
        if (!account || receiver.channels.some(channel => !options.channelOptions.some(item => item.code === channel))) throw createHttpError(400, '请选择有效的通知接收人和渠道')
        return { accountId: account.id, name: account.nickname, phone: account.phone, role: account.roleName, channels: [...new Set(receiver.channels)] }
      })
      if (body.defaultAssignees) body.defaultAssignees = body.defaultAssignees.map(assignee => {
        const account = options.assignees.find(item => item.id === assignee.assigneeId)
        if (!account || !options.taskTypeOptions.some(item => item.code === assignee.taskType)) throw createHttpError(400, '请选择有效的任务和执行人')
        return { taskType: assignee.taskType, assigneeId: account.id, assigneeName: account.nickname, assigneePhone: account.phone }
      })
    }
    return saveStoreConfiguration(app, id, request.user.sub, body, scope, previousUpdatedAt)
  })
  app.patch('/v1/stores/:id/profile', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const { previousUpdatedAt, reason, ...changes } = updateStoreSchema.pick({
      cityId: true, storeType: true, ownerPartnerId: true, name: true, address: true, phone: true, businessHours: true, description: true, openingDate: true, supportsCrossStoreReturn: true, rentalServiceFeeCents: true, facilities: true, services: true, serviceArea: true, images: true
    }).extend({ latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(), previousUpdatedAt: z.string().datetime(), reason: z.string().trim().min(1).max(200) }).strict().parse(request.body)
    if (!Object.keys(changes).length) throw createHttpError(400, '请填写需要修改的门店资料')
    if (scope.id && (changes.cityId || changes.storeType || changes.ownerPartnerId !== undefined)) throw createHttpError(403, '仅平台人员可调整门店归属')
    if (changes.cityId) await ensureCityExists(app, changes.cityId)
    const store = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Store WHERE id = ${id} FOR UPDATE`
      const previous = await tx.store.findFirst({ where: { AND: [{ id }, scope] }, include: storeInclude })
      if (!previous) throw createHttpError(404, '未找到可维护的门店')
      if (previous.updatedAt.toISOString() !== previousUpdatedAt) throw createHttpError(409, '门店资料已更新，请刷新后办理')
      if (changes.storeType !== undefined || changes.ownerPartnerId !== undefined) {
        changes.ownerPartnerId = await validateStoreOwnerOrThrow(tx, changes.storeType ?? previous.storeType, changes.ownerPartnerId === undefined ? previous.ownerPartnerId : changes.ownerPartnerId)
      }
      if (changes.images) {
        const existing = new Set(normalizeJsonStringArray(previous.images))
        if (new Set(changes.images).size !== changes.images.length || changes.images.some(url => !existing.has(url))) throw createHttpError(400, '仅可调整当前门店已有图片')
      }
      const next = await tx.store.update({ where: { id }, data: changes, include: storeInclude })
      if (changes.images) await syncStoreImageReferences(tx, id, changes.images)
      await tx.storeOperationLog.create({ data: {
        storeId: id, action: 'update_profile', operatorId: request.user.sub, reason,
        before: toJsonInput(toStoreAuditSnapshot(previous)), after: toJsonInput(toStoreAuditSnapshot(next))
      } })
      return tx.store.findUniqueOrThrow({ where: { id }, include: storeInclude })
    })
    return success(toStorePayload(store))
  })
  app.patch('/v1/stores/:id/status', { preHandler: app.authenticate }, async request => {
    const scope = await storeScope(request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    const body = updateStoreStatusSchema.extend({ previousStatus: storeStatusSchema }).parse(request.body)
    return updateStoreStatus(app, id, request.user.sub, body, scope)
  })
}

async function listStoreDirectory(app: FastifyInstance, query: z.infer<typeof listStoresQuerySchema>, where: Prisma.StoreWhereInput) {
  const [total, stores] = await Promise.all([
    app.prisma.store.count({ where }),
    app.prisma.store.findMany({ where, include: storeInclude, orderBy: [{ cityId: 'asc' }, { name: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize })
  ])
  return success({ stores: stores.map(toStorePayload), pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total }) })
}

export async function registerAdminStoreRoutes(app: FastifyInstance) {
  registerCityMaintenance(app, async request => {
    ensurePcAdminUser(request)
    const scope = await getAdminDataScope(app, request)
    const { id } = request.params as { id?: string }
    await ensureAdminStoreScope(app, request, scope, { actionCode: 'stores.view', targetType: 'city', targetId: id ?? '', storeId: null, organizationId: id ?? null })
  })
  app.get('/v1/stores', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listStoresQuerySchema.parse(request.query)
    const scope = await getAdminDataScope(app, request)
    const where = applyStoreDataScope(buildStoreWhere(query), scope)
    return listStoreDirectory(app, query, where)
  })

  registerOwnerOptions(app, ensurePcAdminUser)

  app.get('/v1/stores/configuration-options', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    await getAdminDataScope(app, request)
    return storeConfigurationOptions(app, {})
  })

  app.post('/v1/stores', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = storeCreationSchema.parse(request.body)
    const storeId = body.id || (await generateUniqueStoreId(app))
    const scope = await getAdminDataScope(app, request)
    await ensureCityExists(app, body.cityId)
    const ownerPartnerId = await validateStoreOwnerOrThrow(app.prisma, body.storeType, body.ownerPartnerId)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: storeId,
      storeId,
      organizationId: body.cityId
    })

    return createStore(app, storeId, request.user.sub, body, ownerPartnerId)
  })

  app.post('/v1/stores/:id/images/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['cover', 'gallery', 'location']).default('gallery') }).parse(request.query).purpose
    const store = await findStoreOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: id,
      storeId: store.id,
      organizationId: store.cityId
    })
    return uploadStoreImage(app, request, id, purpose, { id, cityId: store.cityId })
  })

  app.get('/v1/stores/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const store = await findStoreOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: id,
      storeId: store.id,
      organizationId: store.cityId
    })

    return success(toStorePayload(store))
  })

  app.patch('/v1/stores/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const previous = await findStoreOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: id,
      storeId: previous.id,
      organizationId: previous.cityId
    })
    const body = updateStoreSchema.parse(request.body)
    if (body.cityId) {
      await ensureCityExists(app, body.cityId)
      await ensureAdminStoreScope(app, request, scope, {
        actionCode: 'stores.view',
        targetType: 'store',
        targetId: id,
        storeId: previous.id,
        organizationId: body.cityId
      })
    }
    const nextStoreType = body.storeType ?? previous.storeType
    const nextOwnerPartnerId = body.ownerPartnerId !== undefined ? body.ownerPartnerId : previous.ownerPartnerId
    const ownerPartnerId = await validateStoreOwnerOrThrow(app.prisma, nextStoreType, nextOwnerPartnerId)

    const updated = await app.prisma.$transaction(async (tx) => {
      const next = await tx.store.update({
        where: { id },
        data: {
          ...(body.cityId !== undefined ? { cityId: body.cityId } : {}),
          ...(body.storeType !== undefined ? { storeType: body.storeType } : {}),
          ownerPartnerId,
          ...(body.supportsCrossStoreReturn !== undefined ? { supportsCrossStoreReturn: body.supportsCrossStoreReturn } : {}),
          ...(body.rentalServiceFeeCents !== undefined ? { rentalServiceFeeCents: body.rentalServiceFeeCents } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.address !== undefined ? { address: body.address } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.latitude !== undefined ? { latitude: body.latitude } : {}),
          ...(body.longitude !== undefined ? { longitude: body.longitude } : {}),
          ...(body.businessHours !== undefined ? { businessHours: body.businessHours } : {}),
          ...(body.openingDate !== undefined ? { openingDate: body.openingDate || null } : {}),
          ...(body.description !== undefined ? { description: body.description || null } : {}),
          ...(body.facilities !== undefined ? { facilities: toJsonInput(body.facilities) } : {}),
          ...(body.services !== undefined ? { services: toJsonInput(body.services) } : {}),
          ...(body.images !== undefined ? { images: toJsonInput(body.images) } : {}),
          ...(body.serviceArea !== undefined ? { serviceArea: toJsonInput(body.serviceArea) } : {})
        },
        include: storeInclude
      })

      if (body.images !== undefined) await syncStoreImageReferences(tx, id, body.images)
      await tx.storeOperationLog.create({
        data: {
          storeId: id,
          action: 'update_profile',
          operatorId: request.user.sub,
          reason: body.reason || 'profile updated',
          before: toJsonInput(toStoreAuditSnapshot(previous)),
          after: toJsonInput(toStoreAuditSnapshot(next))
        }
      })

      return tx.store.findUniqueOrThrow({
        where: { id },
        include: storeInclude
      })
    })

    return success({
      ...toStorePayload(updated),
      updatedAt: toIsoString(updated.updatedAt)
    })
  })

  app.patch('/v1/stores/:id/configuration', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const previous = await findStoreOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: id,
      storeId: previous.id,
      organizationId: previous.cityId
    })
    const parsed = updateStoreConfigurationSchema.safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '门店配置无效，看车容量需为1至50的整数')
    return saveStoreConfiguration(app, id, request.user.sub, parsed.data, { id, cityId: previous.cityId })
  })

  app.patch('/v1/stores/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const previous = await findStoreOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'stores.view',
      targetType: 'store',
      targetId: id,
      storeId: previous.id,
      organizationId: previous.cityId
    })
    const body = updateStoreStatusSchema.parse(request.body)
    return updateStoreStatus(app, id, request.user.sub, body, applyStoreDataScope({}, scope))
  })
}

async function updateStoreStatus(app: FastifyInstance, id: string, actorId: string, body: z.infer<typeof updateStoreStatusSchema> & { previousStatus?: string }, scope: Prisma.StoreWhereInput) {
    const updated = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Store WHERE id = ${id} FOR UPDATE`
      const previous = await tx.store.findFirst({ where: { AND: [{ id }, scope] }, include: storeInclude })
      if (!previous) throw createHttpError(404, '未找到可维护的门店')
      if (body.previousStatus !== undefined && (previous.status !== body.previousStatus || previous.status === body.status)) throw createHttpError(409, '门店状态已更新，请刷新后办理')
      const next = await tx.store.update({
        where: { id },
        data: { status: body.status },
        include: storeInclude
      })

      await tx.storeOperationLog.create({
        data: {
          storeId: id,
          action: 'update_status',
          operatorId: actorId,
          reason: body.reason,
          before: toJsonInput(toStoreAuditSnapshot(previous)),
          after: toJsonInput(toStoreAuditSnapshot(next))
        }
      })

      return tx.store.findUniqueOrThrow({
        where: { id },
        include: storeInclude
      })
    })

    return success({
      ...toStorePayload(updated),
      updatedAt: toIsoString(updated.updatedAt)
    })
}
