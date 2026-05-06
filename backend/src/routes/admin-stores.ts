import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'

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
  coverageCities: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  description: z.string().trim().max(300).optional().default('')
})

const createCitySchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(80)
})

const createStoreSchema = z.object({
  id: z.string().trim().min(1).max(80),
  cityId: z.string().trim().min(1).max(40),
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

const serviceFeeRuleSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  amount: z.coerce.number().min(0),
  unit: z.string().trim().min(1).max(40),
  enabled: z.boolean().default(true),
  description: z.string().trim().max(200).optional().default('')
})

const crossStoreReturnRulesSchema = z.object({
  enabled: z.boolean().default(false),
  pricingMode: z.string().trim().min(1).max(40).default('fixed'),
  baseFee: z.coerce.number().min(0).default(0),
  perKmFee: z.coerce.number().min(0).default(0),
  freeDistanceKm: z.coerce.number().min(0).default(0),
  cityWhitelist: z.array(z.string().trim().min(1).max(40)).max(50).default([]),
  description: z.string().trim().max(300).optional().default('')
})

const notificationReceiverSchema = z.object({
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
  serviceCapabilities: z.array(serviceCapabilitySchema).max(20).optional(),
  serviceFeeRules: z.array(serviceFeeRuleSchema).max(30).optional(),
  crossStoreReturnRules: crossStoreReturnRulesSchema.optional(),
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
  operationLogs: {
    orderBy: { createdAt: 'desc' },
    take: 20
  },
  _count: {
    select: {
      vehicles: true,
      pickupOrders: true,
      returnOrders: true,
      hostingOwnerCarApplications: true,
      pickupHostingSelfUseRequests: true,
      returnHostingSelfUseRequests: true
    }
  }
} satisfies Prisma.StoreInclude

type StoreWithRelations = Prisma.StoreGetPayload<{
  include: typeof storeInclude
}>

function normalizeJsonStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : []
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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
    cityWhitelist: normalizeJsonStringArray(source.cityWhitelist),
    description: normalizeString(source.description)
  }
}

function normalizeServiceArea(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    radiusKm: normalizeNumber(source.radiusKm),
    coverageCities: normalizeJsonStringArray(source.coverageCities),
    description: normalizeString(source.description)
  }
}

function normalizeNotificationReceivers(value: unknown) {
  return normalizeJsonObjectArray(value, (item) => {
    const name = normalizeString(item.name)
    const phone = normalizeString(item.phone)
    const role = normalizeString(item.role)
    if (!name || !phone || !role) {
      return null
    }

    return {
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

function normalizeStoreConfiguration(store: Pick<StoreWithRelations, 'serviceCapabilities' | 'serviceFeeRules' | 'crossStoreReturnRules' | 'notificationReceivers' | 'defaultAssignees'>) {
  return {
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
      hostingApplicationCount: store._count.hostingOwnerCarApplications,
      selfUseRequestCount: store._count.pickupHostingSelfUseRequests + store._count.returnHostingSelfUseRequests
    },
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString()
  }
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

export async function registerAdminStoreRoutes(app: FastifyInstance) {
  app.post('/v1/stores/cities', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createCitySchema.parse(request.body)
    const city = await app.prisma.city.upsert({
      where: { id: body.id },
      update: { name: body.name },
      create: {
        id: body.id,
        name: body.name
      }
    })

    return success({
      id: city.id,
      name: city.name
    })
  })

  app.get('/v1/stores', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listStoresQuerySchema.parse(request.query)
    const where = buildStoreWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, stores] = await Promise.all([
      app.prisma.store.count({ where }),
      app.prisma.store.findMany({
        where,
        include: storeInclude,
        orderBy: [{ cityId: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      stores: stores.map(toStorePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/stores', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createStoreSchema.parse(request.body)
    await ensureCityExists(app, body.cityId)

    const store = await app.prisma.$transaction(async (tx) => {
      await tx.store.create({
        data: {
          id: body.id,
          cityId: body.cityId,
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
          status: body.status
        }
      })
      const created = await tx.store.findUniqueOrThrow({
        where: { id: body.id },
        include: storeInclude
      })
      await tx.storeOperationLog.create({
        data: {
          storeId: body.id,
          action: 'create',
          operatorId: request.user.sub,
          reason: body.reason || 'store created',
          after: toJsonInput(toStoreAuditSnapshot(created))
        }
      })

      return tx.store.findUniqueOrThrow({
        where: { id: body.id },
        include: storeInclude
      })
    })

    return success(toStorePayload(store))
  })

  app.get('/v1/stores/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const store = await findStoreOrThrow(app, id)

    return success(toStorePayload(store))
  })

  app.patch('/v1/stores/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const previous = await findStoreOrThrow(app, id)
    const body = updateStoreSchema.parse(request.body)
    if (body.cityId) {
      await ensureCityExists(app, body.cityId)
    }

    const updated = await app.prisma.$transaction(async (tx) => {
      const next = await tx.store.update({
        where: { id },
        data: {
          ...(body.cityId !== undefined ? { cityId: body.cityId } : {}),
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
    const body = updateStoreConfigurationSchema.parse(request.body)

    const updated = await app.prisma.$transaction(async (tx) => {
      const next = await tx.store.update({
        where: { id },
        data: {
          ...(body.serviceCapabilities !== undefined ? { serviceCapabilities: toJsonInput(body.serviceCapabilities) } : {}),
          ...(body.serviceFeeRules !== undefined ? { serviceFeeRules: toJsonInput(body.serviceFeeRules) } : {}),
          ...(body.crossStoreReturnRules !== undefined ? { crossStoreReturnRules: toJsonInput(body.crossStoreReturnRules) } : {}),
          ...(body.notificationReceivers !== undefined ? { notificationReceivers: toJsonInput(body.notificationReceivers) } : {}),
          ...(body.defaultAssignees !== undefined ? { defaultAssignees: toJsonInput(body.defaultAssignees) } : {})
        },
        include: storeInclude
      })

      await tx.storeOperationLog.create({
        data: {
          storeId: id,
          action: 'update_configuration',
          operatorId: request.user.sub,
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
  })

  app.patch('/v1/stores/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const previous = await findStoreOrThrow(app, id)
    const body = updateStoreStatusSchema.parse(request.body)

    const updated = await app.prisma.$transaction(async (tx) => {
      const next = await tx.store.update({
        where: { id },
        data: { status: body.status },
        include: storeInclude
      })

      await tx.storeOperationLog.create({
        data: {
          storeId: id,
          action: 'update_status',
          operatorId: request.user.sub,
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
  })
}
