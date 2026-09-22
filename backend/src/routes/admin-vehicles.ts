import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import { isVehicleType, normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import {
  applyAdminStoreScopeToWhere,
  buildPagination,
  centsToYuan,
  createHttpError,
  ensureAdminStoreScope,
  ensurePcAdminUser,
  getAdminDataScope,
  toIsoString
} from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const businessUseSchema = z.enum(['rental', 'new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale', 'hosting', 'static_hosting'])

const listVehiclesQuerySchema = z.object({
  businessUse: businessUseSchema.optional(),
  modelCatalogId: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  storeId: z.string().trim().optional(),
  cityId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const inventoryCalendarQuerySchema = z.object({
  startDate: z.string().trim().min(1),
  endDate: z.string().trim().min(1),
  storeId: z.string().trim().optional(),
  cityId: z.string().trim().optional()
})

const listVehicleModelsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const updateVehicleStatusSchema = z.object({
  status: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning', 'retired']),
  reason: z.string().trim().max(200).optional()
})


const optionalText = z.string().trim().max(500).nullable().optional()
const optionalLongText = z.string().trim().max(20000).nullable().optional()
const vehicleSourceTypeSchema = z.enum(['self_operated', 'hosting', 'agency', 'partner'])

const updateVehicleProfileSchema = z.object({
  businessUses: z.array(businessUseSchema).min(1).max(6).optional(),
  storeId: optionalText,
  name: optionalText,
  brand: optionalText,
  model: optionalText,
  type: vehicleTypeSchema.optional(),
  dailyPrice: z.coerce.number().min(0).optional(),
  seats: z.coerce.number().int().min(0).optional(),
  beds: z.coerce.number().int().min(0).optional(),
  transmission: optionalText,
  fuelType: optionalText,
  description: optionalLongText,
  image: optionalText,
  images: z.array(z.string().trim()).optional(),
  features: z.array(z.string().trim()).optional(),
  tags: z.array(z.string().trim()).optional(),
  licensePlate: optionalText,
  vin: optionalText,
  sourceType: vehicleSourceTypeSchema.optional(),
  operationCertificateNo: optionalText,
  insuranceStatus: optionalText,
  insuranceExpireAt: optionalText,
  inspectionExpireAt: optionalText,
  nextMaintenanceAt: optionalText,
  assetOwner: optionalText,
  adminNotes: optionalText,
  telematicsProvider: optionalText,
  telematicsDeviceId: optionalText,
  telematicsBindingStatus: z.enum(['unbound', 'pending', 'bound', 'suspended']).optional(),
  telematicsActivatedAt: optionalText,
  telematicsLastEventAt: optionalText,
  reason: z.string().trim().max(200).optional()
})

const createManualLockSchema = z.object({
  lockType: z.enum(['manual_unavailable', 'maintenance', 'reserved']).default('manual_unavailable'),
  startDate: z.string().trim().min(1),
  endDate: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(200)
})

const releaseManualLockSchema = z.object({
  reason: z.string().trim().min(1).max(200)
})

const createOperationRecordSchema = z.object({
  recordType: z.enum(['maintenance', 'cleaning', 'accident', 'inspection', 'retire']),
  title: z.string().trim().min(1).max(120),
  status: z.string().trim().min(1).max(40).default('completed'),
  occurredAt: z.string().trim().optional(),
  cost: z.coerce.number().min(0).default(0),
  mileage: z.coerce.number().int().min(0).optional(),
  handlerName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  attachments: z.array(z.string().trim()).default([])
})

const createVehicleTransferSchema = z.object({
  toStoreId: z.string().trim().min(1),
  scheduledAt: z.string().trim().optional(),
  statusAfterTransfer: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).optional(),
  reason: z.string().trim().min(1).max(200)
})

const retireVehicleSchema = z.object({
  retireType: z.enum(['retired', 'offline']).default('retired'),
  occurredAt: z.string().trim().optional(),
  reason: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  attachments: z.array(z.string().trim()).default([])
})

const vehicleModelMutationSchema = z.object({
  code: optionalText,
  name: optionalText,
  brand: optionalText,
  model: optionalText,
  type: vehicleTypeSchema.optional(),
  defaultDailyPrice: z.coerce.number().min(0).optional(),
  seats: z.coerce.number().int().min(0).optional(),
  beds: z.coerce.number().int().min(0).optional(),
  transmission: optionalText,
  fuelType: optionalText,
  description: optionalLongText,
  image: optionalText,
  images: z.array(z.string().trim()).optional(),
  features: z.array(z.string().trim()).optional(),
  tags: z.array(z.string().trim()).optional(),
  status: optionalText,
  reason: z.string().trim().max(200).optional()
})

const createVehicleSchema = updateVehicleProfileSchema.extend({
  id: optionalText,
  modelCatalogId: z.string().trim().min(1),
  storeId: z.string().trim().min(1),
  licensePlate: z.string().trim().min(1),
  vin: z.string().trim().min(1),
  status: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).default('offline'),
  reason: z.string().trim().min(1).max(200)
})

const vehicleIdGenerator = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)
const vehicleModelCodeGenerator = customAlphabet('0123456789ABCDEFGHJKLMNPQRSTUVWXYZ', 8)

async function generateVehicleModelCode(app: FastifyInstance) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `VM-${vehicleModelCodeGenerator()}`
    const existing = await app.prisma.vehicleModelCatalog.findUnique({
      where: { code },
      select: { id: true }
    })

    if (!existing) {
      return code
    }
  }

  throw createHttpError(500, 'failed to generate vehicle model code')
}

const vehicleInclude = {
  modelCatalog: true,
  store: {
    include: {
      city: true
    }
  },
  hostingBindings: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      }
    }
  }
} satisfies Prisma.VehicleInclude

type VehicleWithRelations = Prisma.VehicleGetPayload<{
  include: typeof vehicleInclude
}>

type InventoryCalendarVehicle = Prisma.VehicleGetPayload<{
  include: {
    store: {
      include: {
        city: true
      }
    }
  }
}>

type InventoryCalendarOrder = Prisma.OrderGetPayload<{
  select: {
    id: true
    orderNo: true
    vehicleId: true
    status: true
    pickupTime: true
    returnTime: true
  }
}>

type InventoryCalendarLock = Prisma.VehicleLockGetPayload<{
  select: {
    id: true
    vehicleId: true
    orderNo: true
    startDate: true
    endDate: true
    lockType: true
    reason: true
  }
}>

type InventoryCalendarTransfer = Prisma.VehicleTransferRecordGetPayload<{
  select: {
    id: true
    vehicleId: true
    fromStoreId: true
    toStoreId: true
    statusAfterTransfer: true
    reason: true
    scheduledAt: true
    transferredAt: true
    fromStore: {
      select: {
        name: true
      }
    }
    toStore: {
      select: {
        name: true
      }
    }
  }
}>

type VehicleModelCatalogRecord = Prisma.VehicleModelCatalogGetPayload<object>

function buildVehicleWhere(query: z.infer<typeof listVehiclesQuerySchema>) {
  const where: Prisma.VehicleWhereInput = {}
  if (query.businessUse) where.businessUses = { array_contains: [query.businessUse] }
  if (query.modelCatalogId) where.modelCatalogId = query.modelCatalogId

  if (query.status) {
    where.status = query.status
  }

  if (query.storeId) {
    where.storeId = query.storeId
  }

  if (query.cityId) {
    where.store = {
      cityId: query.cityId
    }
  }

  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { name: { contains: query.keyword } },
      { brand: { contains: query.keyword } },
      { model: { contains: query.keyword } },
      { licensePlate: { contains: query.keyword } },
      { vin: { contains: query.keyword } }
    ]
  }

  return where
}

function buildVehicleModelWhere(query: z.infer<typeof listVehicleModelsQuerySchema>) {
  const where: Prisma.VehicleModelCatalogWhereInput = {}

  if (query.status) {
    where.status = query.status
  }

  if (query.keyword) {
    where.OR = [
      { code: { contains: query.keyword } },
      { name: { contains: query.keyword } },
      { brand: { contains: query.keyword } },
      { model: { contains: query.keyword } }
    ]
  }

  return where
}

function normalizeJsonArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function normalizeStringArray(value: string[] | undefined) {
  return value?.map((item) => item.trim()).filter(Boolean)
}

function yuanToCents(value: number) {
  return Math.round(value * 100)
}

function parseDateOrThrow(value: string | null | undefined, fieldName: string) {
  if (!value) {
    return null
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, `${fieldName} is invalid`)
  }

  return date
}

function assignStringField<T extends Record<string, unknown>>(
  data: T,
  field: keyof T,
  value: string | null | undefined,
  options: { nullable: boolean }
) {
  if (value === undefined) {
    return
  }

  const normalized = value === null || value === '' ? null : value
  if (normalized === null && !options.nullable) {
    return
  }

  data[field] = normalized as T[keyof T]
}

function assignDateField<T extends Record<string, unknown>>(data: T, field: keyof T, value: string | null | undefined) {
  if (value === undefined) {
    return
  }

  data[field] = parseDateOrThrow(value, String(field)) as T[keyof T]
}

async function getVehicleSummary(
  app: FastifyInstance,
  vehicle: {
    id: string
    name: string
    operationCertificateNo: string | null
    insuranceExpireAt: Date | null
    inspectionExpireAt: Date | null
    nextMaintenanceAt: Date | null
    telematicsProvider: string | null
    telematicsDeviceId: string | null
    telematicsBindingStatus: string
    telematicsActivatedAt: Date | null
    telematicsLastEventAt: Date | null
  }
) {
  const [activeLockCount, orderCount, hostingBindingCount, latestOperationRecord, latestMileageRecord] = await Promise.all([
    app.prisma.vehicleLock.count({
      where: {
        vehicleId: vehicle.id,
        releasedAt: null,
        expiresAt: {
          gt: new Date()
        }
      }
    }),
    app.prisma.order.count({ where: { vehicleId: vehicle.id } }),
    app.prisma.hostingVehicleBinding.count({ where: { vehicleId: vehicle.id } }),
    app.prisma.vehicleOperationRecord.findFirst({
      where: { vehicleId: vehicle.id },
      orderBy: { occurredAt: 'desc' },
      select: { occurredAt: true }
    }),
    app.prisma.vehicleOperationRecord.findFirst({
      where: {
        vehicleId: vehicle.id,
        mileage: {
          not: null
        }
      },
      orderBy: { occurredAt: 'desc' },
      select: {
        mileage: true,
        occurredAt: true
      }
    })
  ])

  return {
    activeLockCount,
    orderCount,
    hostingBindingCount,
    latestMileage: latestMileageRecord?.mileage ?? null,
    latestMileageAt: toIsoString(latestMileageRecord?.occurredAt),
    latestOperationAt: toIsoString(latestOperationRecord?.occurredAt),
    riskAlerts: buildVehicleProfileRiskAlerts(vehicle, latestMileageRecord),
    telematicsReadiness: buildVehicleTelematicsReadiness(vehicle)
  }
}

function buildVehicleTelematicsReadiness(vehicle: {
  telematicsProvider: string | null
  telematicsDeviceId: string | null
  telematicsBindingStatus: string
  telematicsActivatedAt: Date | null
  telematicsLastEventAt: Date | null
}) {
  const missing: Array<{ code: string; message: string; metric: string }> = []

  if (!vehicle.telematicsProvider) {
    missing.push({
      code: 'telematics_provider_missing',
      message: '未选择车联网设备服务商',
      metric: 'telematicsProvider'
    })
  }

  if (!vehicle.telematicsDeviceId) {
    missing.push({
      code: 'telematics_device_missing',
      message: '未绑定车联网设备编号',
      metric: 'telematicsDeviceId'
    })
  }

  if (vehicle.telematicsBindingStatus !== 'bound') {
    missing.push({
      code: 'telematics_binding_not_ready',
      message: '车联网设备尚未完成绑定验收',
      metric: 'telematicsBindingStatus'
    })
  }

  if (!vehicle.telematicsLastEventAt) {
    missing.push({
      code: 'telematics_event_missing',
      message: '尚未收到真实设备事件',
      metric: 'telematicsLastEventAt'
    })
  }

  return {
    provider: vehicle.telematicsProvider,
    deviceId: vehicle.telematicsDeviceId,
    bindingStatus: vehicle.telematicsBindingStatus,
    activatedAt: toIsoString(vehicle.telematicsActivatedAt),
    lastEventAt: toIsoString(vehicle.telematicsLastEventAt),
    ready: missing.length === 0,
    missing
  }
}

function daysUntilDate(date: Date, now = new Date()) {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const target = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  return Math.floor((target - startOfToday) / 86_400_000)
}

function buildDateRiskAlert(input: {
  date: Date | null
  missingCode: string
  expiredCode: string
  expiringCode: string
  missingMessage: string
  expiredMessage: string
  expiringMessage: (days: number) => string
  metric: string
  thresholdDays: number
}) {
  if (!input.date) {
    return {
      level: 'info',
      code: input.missingCode,
      message: input.missingMessage,
      metric: input.metric,
      value: null,
      threshold: input.thresholdDays
    }
  }

  const days = daysUntilDate(input.date)
  if (days < 0) {
    return {
      level: 'warning',
      code: input.expiredCode,
      message: input.expiredMessage,
      metric: input.metric,
      value: days,
      threshold: 0
    }
  }

  if (days <= input.thresholdDays) {
    return {
      level: 'warning',
      code: input.expiringCode,
      message: input.expiringMessage(days),
      metric: input.metric,
      value: days,
      threshold: input.thresholdDays
    }
  }

  return null
}

function buildVehicleProfileRiskAlerts(
  vehicle: {
    name: string
    operationCertificateNo: string | null
    insuranceExpireAt: Date | null
    inspectionExpireAt: Date | null
    nextMaintenanceAt: Date | null
  },
  latestMileageRecord: { mileage: number | null; occurredAt: Date } | null
) {
  const alerts: Array<{
    level: string
    code: string
    message: string
    metric: string
    value: number | string | null
    threshold: number | null
  }> = []

  if (!vehicle.operationCertificateNo) {
    alerts.push({
      level: 'warning',
      code: 'operation_certificate_missing',
      message: `${vehicle.name} 未录入运营证号，请补齐车辆运营资质资料`,
      metric: 'operationCertificateNo',
      value: null,
      threshold: null
    })
  }

  const insuranceAlert = buildDateRiskAlert({
    date: vehicle.insuranceExpireAt,
    missingCode: 'insurance_expire_missing',
    expiredCode: 'insurance_expired',
    expiringCode: 'insurance_expiring',
    missingMessage: `${vehicle.name} 未录入保险到期日`,
    expiredMessage: `${vehicle.name} 保险已过期，请先补齐续保资料`,
    expiringMessage: (days) => `${vehicle.name} 保险将在 ${days} 天内到期`,
    metric: 'insuranceExpireAt',
    thresholdDays: 30
  })
  if (insuranceAlert) {
    alerts.push(insuranceAlert)
  }

  const inspectionAlert = buildDateRiskAlert({
    date: vehicle.inspectionExpireAt,
    missingCode: 'inspection_expire_missing',
    expiredCode: 'inspection_expired',
    expiringCode: 'inspection_expiring',
    missingMessage: `${vehicle.name} 未录入年检到期日`,
    expiredMessage: `${vehicle.name} 年检已过期，请先安排复检`,
    expiringMessage: (days) => `${vehicle.name} 年检将在 ${days} 天内到期`,
    metric: 'inspectionExpireAt',
    thresholdDays: 30
  })
  if (inspectionAlert) {
    alerts.push(inspectionAlert)
  }

  const maintenanceAlert = buildDateRiskAlert({
    date: vehicle.nextMaintenanceAt,
    missingCode: 'maintenance_due_missing',
    expiredCode: 'maintenance_overdue',
    expiringCode: 'maintenance_due',
    missingMessage: `${vehicle.name} 未录入下次保养时间`,
    expiredMessage: `${vehicle.name} 已超过计划保养时间`,
    expiringMessage: (days) => `${vehicle.name} 将在 ${days} 天内到达计划保养时间`,
    metric: 'nextMaintenanceAt',
    thresholdDays: 14
  })
  if (maintenanceAlert) {
    alerts.push(maintenanceAlert)
  }

  if (latestMileageRecord?.mileage === undefined || latestMileageRecord.mileage === null) {
    alerts.push({
      level: 'info',
      code: 'mileage_missing',
      message: `${vehicle.name} 暂无运营记录里程，请在取还车或维保记录中补录`,
      metric: 'latestMileage',
      value: null,
      threshold: null
    })
  }

  return alerts
}

function toAuditVehicleSnapshot(vehicle: VehicleWithRelations) {
  return {
    id: vehicle.id,
    modelCatalogId: vehicle.modelCatalogId,
    businessUses: vehicle.businessUses,
    storeId: vehicle.storeId,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    status: vehicle.status,
    dailyPrice: centsToYuan(vehicle.dailyPrice),
    licensePlate: vehicle.licensePlate,
    vin: vehicle.vin,
    sourceType: vehicle.sourceType,
    operationCertificateNo: vehicle.operationCertificateNo,
    insuranceStatus: vehicle.insuranceStatus,
    insuranceExpireAt: toIsoString(vehicle.insuranceExpireAt),
    inspectionExpireAt: toIsoString(vehicle.inspectionExpireAt),
    nextMaintenanceAt: toIsoString(vehicle.nextMaintenanceAt),
    assetOwner: vehicle.assetOwner,
    adminNotes: vehicle.adminNotes,
    telematicsProvider: vehicle.telematicsProvider,
    telematicsDeviceId: vehicle.telematicsDeviceId,
    telematicsBindingStatus: vehicle.telematicsBindingStatus,
    telematicsActivatedAt: toIsoString(vehicle.telematicsActivatedAt),
    telematicsLastEventAt: toIsoString(vehicle.telematicsLastEventAt)
  }
}

function toVehicleModelPayload(model: VehicleModelCatalogRecord) {
  return {
    id: model.id,
    code: model.code,
    name: model.name,
    brand: model.brand,
    model: model.model,
    type: normalizeVehicleType(model.type),
    typeLabel: getVehicleTypeLabel(model.type),
    defaultDailyPrice: centsToYuan(model.defaultDailyPrice),
    seats: model.seats,
    beds: model.beds,
    transmission: model.transmission,
    fuelType: model.fuelType,
    description: model.description,
    image: model.image,
    images: normalizeJsonArray(model.images),
    features: normalizeJsonArray(model.features),
    tags: normalizeJsonArray(model.tags),
    status: model.status,
    createdAt: model.createdAt.toISOString(),
    updatedAt: model.updatedAt.toISOString()
  }
}

function toLockPayload(lock: {
  id: string
  vehicleId: string
  accountId: string
  orderNo: string | null
  startDate: Date
  endDate: Date
  expiresAt: Date
  releasedAt: Date | null
  lockType: string
  reason: string | null
  createdById: string | null
  createdAt?: Date
  updatedAt?: Date
}) {
  return {
    id: lock.id,
    vehicleId: lock.vehicleId,
    accountId: lock.accountId,
    orderNo: lock.orderNo,
    startDate: lock.startDate.toISOString(),
    endDate: lock.endDate.toISOString(),
    expiresAt: lock.expiresAt.toISOString(),
    releasedAt: toIsoString(lock.releasedAt),
    lockType: lock.lockType,
    reason: lock.reason,
    createdById: lock.createdById,
    createdAt: lock.createdAt ? lock.createdAt.toISOString() : null,
    updatedAt: lock.updatedAt ? lock.updatedAt.toISOString() : null
  }
}

function toOperationRecordPayload(record: {
  id: string
  vehicleId: string
  recordType: string
  title: string
  status: string
  occurredAt: Date
  costCents: number
  mileage: number | null
  handlerName: string | null
  description: string | null
  attachments: unknown
  createdById: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: record.id,
    vehicleId: record.vehicleId,
    recordType: record.recordType,
    title: record.title,
    status: record.status,
    occurredAt: record.occurredAt.toISOString(),
    cost: centsToYuan(record.costCents),
    mileage: record.mileage,
    handlerName: record.handlerName,
    description: record.description,
    attachments: normalizeJsonArray(record.attachments),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  }
}

function toTransferRecordPayload(record: {
  id: string
  vehicleId: string
  fromStoreId: string
  toStoreId: string
  statusAfterTransfer: string | null
  reason: string
  scheduledAt: Date | null
  transferredAt: Date
  createdById: string | null
  createdAt: Date
  updatedAt: Date
  fromStore?: {
    name: string
  }
  toStore?: {
    name: string
  }
}) {
  return {
    id: record.id,
    vehicleId: record.vehicleId,
    fromStoreId: record.fromStoreId,
    toStoreId: record.toStoreId,
    fromStoreName: record.fromStore?.name ?? null,
    toStoreName: record.toStore?.name ?? null,
    statusAfterTransfer: record.statusAfterTransfer,
    reason: record.reason,
    scheduledAt: toIsoString(record.scheduledAt),
    transferredAt: record.transferredAt.toISOString(),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  }
}

async function toVehicleListItem(app: FastifyInstance, vehicle: VehicleWithRelations) {
  return {
    id: vehicle.id,
    modelCatalogId: vehicle.modelCatalogId,
    businessUses: vehicle.businessUses,
    storeId: vehicle.storeId,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    type: normalizeVehicleType(vehicle.type),
    typeLabel: getVehicleTypeLabel(vehicle.type),
    status: vehicle.status,
    dailyPrice: centsToYuan(vehicle.dailyPrice),
    seats: vehicle.seats,
    beds: vehicle.beds,
    transmission: vehicle.transmission,
    fuelType: vehicle.fuelType,
    description: vehicle.description,
    image: vehicle.image,
    images: normalizeJsonArray(vehicle.images),
    features: normalizeJsonArray(vehicle.features),
    tags: normalizeJsonArray(vehicle.tags),
    licensePlate: vehicle.licensePlate,
    vin: vehicle.vin,
    sourceType: vehicle.sourceType,
    operationCertificateNo: vehicle.operationCertificateNo,
    insuranceStatus: vehicle.insuranceStatus,
    insuranceExpireAt: toIsoString(vehicle.insuranceExpireAt),
    inspectionExpireAt: toIsoString(vehicle.inspectionExpireAt),
    nextMaintenanceAt: toIsoString(vehicle.nextMaintenanceAt),
    assetOwner: vehicle.assetOwner,
    adminNotes: vehicle.adminNotes,
    telematicsProvider: vehicle.telematicsProvider,
    telematicsDeviceId: vehicle.telematicsDeviceId,
    telematicsBindingStatus: vehicle.telematicsBindingStatus,
    telematicsActivatedAt: toIsoString(vehicle.telematicsActivatedAt),
    telematicsLastEventAt: toIsoString(vehicle.telematicsLastEventAt),
    rating: vehicle.rating,
    reviewCount: vehicle.reviewCount,
    store: {
      id: vehicle.store.id,
      cityId: vehicle.store.cityId,
      cityName: vehicle.store.city.name,
      name: vehicle.store.name,
      address: vehicle.store.address,
      phone: vehicle.store.phone,
      businessHours: vehicle.store.businessHours
    },
    modelCatalog: vehicle.modelCatalog ? toVehicleModelPayload(vehicle.modelCatalog) : null,
    hostingBindings: vehicle.hostingBindings.map((binding) => ({
      id: binding.id,
      accountId: binding.accountId,
      ownerName: binding.account.nickname,
      ownerPhone: binding.account.phone,
      status: binding.status,
      sourceType: binding.sourceType,
      plateNumber: binding.plateNumber,
      insuranceStatus: binding.insuranceStatus,
      nextMaintenanceAt: toIsoString(binding.nextMaintenanceAt)
    })),
    summary: await getVehicleSummary(app, vehicle),
    createdAt: vehicle.createdAt.toISOString(),
    updatedAt: vehicle.updatedAt.toISOString()
  }
}

async function findVehicleOrThrow(app: FastifyInstance, id: string) {
  const vehicle = await app.prisma.vehicle.findUnique({
    where: { id },
    include: vehicleInclude
  })

  if (!vehicle) {
    throw createHttpError(404, 'vehicle not found')
  }

  return vehicle
}

async function createVehicleAuditLog(
  app: FastifyInstance,
  request: { user: { sub: string } },
  input: {
    action: string
    targetId: string
    reason?: string | null
    before?: Prisma.InputJsonValue
    after?: Prisma.InputJsonValue
    metadata?: Prisma.InputJsonValue
    targetType?: string
  }
) {
  await createAdminAuditLog(app, {
    module: 'vehicles',
    action: input.action,
    actorId: request.user.sub,
    targetType: input.targetType ?? 'vehicle',
    targetId: input.targetId,
    reason: input.reason,
    before: input.before,
    after: input.after,
    metadata: input.metadata
  })
}

async function ensureStoreExists(app: FastifyInstance, storeId: string) {
  const store = await app.prisma.store.findUnique({
    where: { id: storeId },
    select: { id: true, cityId: true }
  })

  if (!store) {
    throw createHttpError(404, 'store not found')
  }

  return store
}

async function ensureNoActiveLockOverlap(
  app: FastifyInstance,
  vehicleId: string,
  startDate: Date,
  endDate: Date,
  excludeLockId?: string
) {
  const activeLock = await app.prisma.vehicleLock.findFirst({
    where: {
      id: excludeLockId ? { not: excludeLockId } : undefined,
      vehicleId,
      releasedAt: null,
      expiresAt: {
        gt: new Date()
      },
      startDate: {
        lte: endDate
      },
      endDate: {
        gte: startDate
      }
    }
  })

  if (activeLock) {
    throw createHttpError(409, 'vehicle has active lock in selected range')
  }
}

function parseDateOnlyOrThrow(value: string, fieldName: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createHttpError(400, `${fieldName} must use YYYY-MM-DD`)
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, `${fieldName} is invalid`)
  }

  return date
}

function addUtcDays(date: Date, days: number) {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

function toUtcDateKey(date: Date) {
  return date.toISOString().slice(0, 10)
}

function buildInventoryDateRange(startDate: string, endDate: string) {
  const start = parseDateOnlyOrThrow(startDate, 'startDate')
  const end = parseDateOnlyOrThrow(endDate, 'endDate')

  if (end < start) {
    throw createHttpError(400, 'endDate must be greater than or equal to startDate')
  }

  const dates: Array<{ key: string; start: Date; endExclusive: Date }> = []
  for (let cursor = new Date(start); cursor <= end; cursor = addUtcDays(cursor, 1)) {
    dates.push({
      key: toUtcDateKey(cursor),
      start: new Date(cursor),
      endExclusive: addUtcDays(cursor, 1)
    })
  }

  if (dates.length > 62) {
    throw createHttpError(400, 'inventory calendar range cannot exceed 62 days')
  }

  return {
    start,
    end,
    endExclusive: addUtcDays(end, 1),
    dates
  }
}

function overlapsDay(start: Date, end: Date, day: { start: Date; endExclusive: Date }) {
  return start < day.endExclusive && end > day.start
}

function groupByVehicleId<T extends { vehicleId: string }>(records: T[]) {
  return records.reduce<Record<string, T[]>>((acc, record) => {
    acc[record.vehicleId] = acc[record.vehicleId] ?? []
    acc[record.vehicleId].push(record)
    return acc
  }, {})
}

function getVehicleBaseCalendarStatus(status: string) {
  if (status === 'offline' || status === 'retired') {
    return 'offline'
  }

  if (status === 'maintenance' || status === 'cleaning') {
    return 'maintenance'
  }

  if (status === 'in_use') {
    return 'in_use'
  }

  if (status === 'locked') {
    return 'locked'
  }

  return 'available'
}

function getLockCalendarStatus(locks: InventoryCalendarLock[]) {
  if (locks.some((lock) => lock.lockType === 'maintenance')) {
    return 'maintenance'
  }

  if (locks.length > 0) {
    return 'locked'
  }

  return ''
}

function getTransferCalendarWindow(transfer: InventoryCalendarTransfer) {
  const points = [transfer.scheduledAt, transfer.transferredAt]
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => a.getTime() - b.getTime())
  const start = points[0] ?? transfer.transferredAt
  const rawEnd = points[points.length - 1] ?? transfer.transferredAt

  return {
    start,
    end: rawEnd > start ? rawEnd : addUtcDays(start, 1)
  }
}

function getTransferRouteLabel(transfer: InventoryCalendarTransfer) {
  return `${transfer.fromStore.name} -> ${transfer.toStore.name}`
}

function getTransferRouteKey(transfer: InventoryCalendarTransfer) {
  return `${transfer.fromStoreId}->${transfer.toStoreId}`
}

function getTransferFlowStatus(transfer: InventoryCalendarTransfer) {
  if (!transfer.scheduledAt) {
    return {
      status: 'missing_schedule',
      label: '未填计划时间'
    }
  }

  if (transfer.transferredAt < transfer.scheduledAt) {
    return {
      status: 'early_completed',
      label: '提前完成调拨'
    }
  }

  if (toUtcDateKey(transfer.scheduledAt) === toUtcDateKey(transfer.transferredAt)) {
    return {
      status: 'same_day_completed',
      label: '当日完成调拨'
    }
  }

  return {
    status: 'extended_in_transit',
    label: '跨日调拨在途'
  }
}

function incrementTransferFlowCounter(target: {
  plannedTransferCount: number
  missingScheduleCount: number
  sameDayCompletedCount: number
  earlyCompletedCount: number
  extendedTransferCount: number
}, flowStatus: string) {
  if (flowStatus === 'missing_schedule') {
    target.missingScheduleCount += 1
    return
  }

  target.plannedTransferCount += 1

  if (flowStatus === 'same_day_completed') {
    target.sameDayCompletedCount += 1
  } else if (flowStatus === 'early_completed') {
    target.earlyCompletedCount += 1
  } else if (flowStatus === 'extended_in_transit') {
    target.extendedTransferCount += 1
  }
}

function buildInventoryTransferFlowBreakdown(input: {
  transferCount: number
  missingScheduleCount: number
  sameDayCompletedCount: number
  earlyCompletedCount: number
  extendedTransferCount: number
}) {
  const items = [
    { status: 'same_day_completed', label: '当日完成调拨', count: input.sameDayCompletedCount },
    { status: 'early_completed', label: '提前完成调拨', count: input.earlyCompletedCount },
    { status: 'extended_in_transit', label: '跨日调拨在途', count: input.extendedTransferCount },
    { status: 'missing_schedule', label: '未填计划时间', count: input.missingScheduleCount }
  ]

  return items
    .filter((item) => item.count > 0)
    .map((item) => ({
      ...item,
      percentage: input.transferCount > 0
        ? roundPercent((item.count / input.transferCount) * 100)
        : 0
    }))
}

function buildInventoryTransferFlowSummary(
  transfers: InventoryCalendarTransfer[],
  transferInTransitDayCounts: Map<string, number>
) {
  const summary = {
    transferCount: transfers.length,
    vehicleCount: new Set(transfers.map((transfer) => transfer.vehicleId)).size,
    routeCount: new Set(transfers.map(getTransferRouteKey)).size,
    inTransitVehicleDays: Array.from(transferInTransitDayCounts.values())
      .reduce((total, days) => total + days, 0),
    plannedTransferCount: 0,
    missingScheduleCount: 0,
    sameDayCompletedCount: 0,
    earlyCompletedCount: 0,
    extendedTransferCount: 0
  }
  const routeCounters = new Map<string, {
    routeKey: string
    fromStoreId: string
    fromStoreName: string
    toStoreId: string
    toStoreName: string
    transferCount: number
    vehicleIds: Set<string>
    inTransitVehicleDays: number
    plannedTransferCount: number
    missingScheduleCount: number
    sameDayCompletedCount: number
    earlyCompletedCount: number
    extendedTransferCount: number
    latestScheduledAt: Date | null
    latestTransferredAt: Date | null
    statusAfterTransferCounts: Record<string, number>
    reasons: Set<string>
  }>()

  for (const transfer of transfers) {
    const { status } = getTransferFlowStatus(transfer)
    incrementTransferFlowCounter(summary, status)

    const routeKey = getTransferRouteKey(transfer)
    const route = routeCounters.get(routeKey) ?? {
      routeKey,
      fromStoreId: transfer.fromStoreId,
      fromStoreName: transfer.fromStore.name,
      toStoreId: transfer.toStoreId,
      toStoreName: transfer.toStore.name,
      transferCount: 0,
      vehicleIds: new Set<string>(),
      inTransitVehicleDays: 0,
      plannedTransferCount: 0,
      missingScheduleCount: 0,
      sameDayCompletedCount: 0,
      earlyCompletedCount: 0,
      extendedTransferCount: 0,
      latestScheduledAt: null,
      latestTransferredAt: null,
      statusAfterTransferCounts: {},
      reasons: new Set<string>()
    }

    route.transferCount += 1
    route.vehicleIds.add(transfer.vehicleId)
    route.inTransitVehicleDays += transferInTransitDayCounts.get(transfer.id) ?? 0
    incrementTransferFlowCounter(route, status)

    if (transfer.scheduledAt && (!route.latestScheduledAt || transfer.scheduledAt > route.latestScheduledAt)) {
      route.latestScheduledAt = transfer.scheduledAt
    }
    if (!route.latestTransferredAt || transfer.transferredAt > route.latestTransferredAt) {
      route.latestTransferredAt = transfer.transferredAt
    }

    const nextStatus = transfer.statusAfterTransfer || 'not_specified'
    route.statusAfterTransferCounts[nextStatus] = (route.statusAfterTransferCounts[nextStatus] ?? 0) + 1
    if (transfer.reason) {
      route.reasons.add(transfer.reason)
    }
    routeCounters.set(routeKey, route)
  }

  const statusBreakdown = buildInventoryTransferFlowBreakdown(summary)
  const routeRecords = Array.from(routeCounters.values())
    .map((route) => ({
      routeKey: route.routeKey,
      fromStoreId: route.fromStoreId,
      fromStoreName: route.fromStoreName,
      toStoreId: route.toStoreId,
      toStoreName: route.toStoreName,
      routeLabel: `${route.fromStoreName} -> ${route.toStoreName}`,
      transferCount: route.transferCount,
      vehicleCount: route.vehicleIds.size,
      inTransitVehicleDays: route.inTransitVehicleDays,
      plannedTransferCount: route.plannedTransferCount,
      missingScheduleCount: route.missingScheduleCount,
      sameDayCompletedCount: route.sameDayCompletedCount,
      earlyCompletedCount: route.earlyCompletedCount,
      extendedTransferCount: route.extendedTransferCount,
      latestScheduledAt: toIsoString(route.latestScheduledAt),
      latestTransferredAt: toIsoString(route.latestTransferredAt),
      statusAfterTransferCounts: route.statusAfterTransferCounts,
      reasons: Array.from(route.reasons),
      statusBreakdown: buildInventoryTransferFlowBreakdown(route)
    }))
    .sort((left, right) =>
      right.inTransitVehicleDays - left.inTransitVehicleDays ||
      right.transferCount - left.transferCount ||
      left.routeLabel.localeCompare(right.routeLabel, 'zh-CN') ||
      left.routeKey.localeCompare(right.routeKey)
    )

  return {
    ...summary,
    statusBreakdown,
    routeRecords
  }
}

function incrementInventoryCounters(target: {
  available: number
  occupied: number
  inTransit: number
  maintenance: number
  locked: number
  offline: number
  inUse: number
}, status: string) {
  if (status === 'available') {
    target.available += 1
  } else if (status === 'occupied') {
    target.occupied += 1
  } else if (status === 'in_transit') {
    target.inTransit += 1
  } else if (status === 'maintenance') {
    target.maintenance += 1
  } else if (status === 'locked') {
    target.locked += 1
  } else if (status === 'offline') {
    target.offline += 1
  } else if (status === 'in_use') {
    target.inUse += 1
  }
}

function roundPercent(value: number) {
  return Math.round(value * 100) / 100
}

function buildInventoryUtilizationBreakdown(summary: {
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays: number
}) {
  const items = [
    { status: 'available', label: '可租车日', days: summary.availableDays },
    { status: 'occupied', label: '订单占用', days: summary.occupiedDays },
    { status: 'in_transit', label: '调拨在途', days: summary.inTransitDays },
    { status: 'maintenance', label: '维修整备', days: summary.maintenanceDays },
    { status: 'locked', label: '运营锁定', days: summary.lockedDays },
    { status: 'offline', label: '不可用', days: summary.offlineDays },
    { status: 'in_use', label: '使用中', days: summary.inUseDays }
  ]

  return items.map((item) => ({
    ...item,
    percentage: summary.totalVehicleDays > 0
      ? roundPercent((item.days / summary.totalVehicleDays) * 100)
      : 0
    }))
}

function buildInventoryVehicleUtilization(input: {
  vehicle: InventoryCalendarVehicle
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays: number
}) {
  const nonOrderBlockedDays = input.inTransitDays + input.maintenanceDays + input.lockedDays + input.offlineDays + input.inUseDays

  return {
    vehicleId: input.vehicle.id,
    vehicleName: input.vehicle.name,
    licensePlate: input.vehicle.licensePlate,
    storeId: input.vehicle.storeId,
    storeName: input.vehicle.store.name,
    cityId: input.vehicle.store.cityId,
    cityName: input.vehicle.store.city.name,
    sourceType: input.vehicle.sourceType,
    totalVehicleDays: input.totalVehicleDays,
    availableDays: input.availableDays,
    occupiedDays: input.occupiedDays,
    inTransitDays: input.inTransitDays,
    maintenanceDays: input.maintenanceDays,
    lockedDays: input.lockedDays,
    offlineDays: input.offlineDays,
    inUseDays: input.inUseDays,
    nonOrderBlockedDays,
    utilizationRate: input.totalVehicleDays > 0
      ? roundPercent((input.occupiedDays / input.totalVehicleDays) * 100)
      : 0,
    availableRate: input.totalVehicleDays > 0
      ? roundPercent((input.availableDays / input.totalVehicleDays) * 100)
      : 0,
    nonOrderBlockedRate: input.totalVehicleDays > 0
      ? roundPercent((nonOrderBlockedDays / input.totalVehicleDays) * 100)
      : 0
  }
}

function incrementInventorySummaryCounts(target: {
  availableDays: number
  occupiedDays: number
  inTransitDays: number
  maintenanceDays: number
  lockedDays: number
  offlineDays: number
  inUseDays: number
}, status: string) {
  if (status === 'available') {
    target.availableDays += 1
  } else if (status === 'occupied') {
    target.occupiedDays += 1
  } else if (status === 'in_transit') {
    target.inTransitDays += 1
  } else if (status === 'maintenance') {
    target.maintenanceDays += 1
  } else if (status === 'locked') {
    target.lockedDays += 1
  } else if (status === 'offline') {
    target.offlineDays += 1
  } else if (status === 'in_use') {
    target.inUseDays += 1
  }
}

function buildInventoryStoreRiskAlerts(stores: Array<{
  storeId: string
  storeName: string
  totalVehicleDays: number
  availableDays: number
  occupiedDays: number
  inTransitDays: number
  maintenanceDays: number
  lockedDays: number
}>) {
  return stores.flatMap((store) => {
    if (store.totalVehicleDays <= 0) {
      return []
    }

    const alerts: Array<{
      storeId: string
      storeName: string
      level: 'warning' | 'info'
      code: string
      message: string
      metric: string
      value: number
      threshold: number
    }> = []
    const availableRate = roundPercent((store.availableDays / store.totalVehicleDays) * 100)
    const nonOrderBlockedDays = store.inTransitDays + store.maintenanceDays + store.lockedDays
    const nonOrderBlockedRate = roundPercent((nonOrderBlockedDays / store.totalVehicleDays) * 100)
    const occupancyRate = roundPercent((store.occupiedDays / store.totalVehicleDays) * 100)

    if (availableRate < 20 && store.availableDays <= 1) {
      alerts.push({
        storeId: store.storeId,
        storeName: store.storeName,
        level: 'warning',
        code: 'low_available_days',
        message: `${store.storeName} 可租车日不足，请优先检查调拨、整备或运营锁定安排`,
        metric: 'availableRate',
        value: availableRate,
        threshold: 20
      })
    }

    if (nonOrderBlockedRate >= 50 && nonOrderBlockedDays > 0) {
      alerts.push({
        storeId: store.storeId,
        storeName: store.storeName,
        level: 'warning',
        code: 'high_non_order_blocked_days',
        message: `${store.storeName} 非订单占用车日偏高，请复核调拨在途、维修整备和运营锁定原因`,
        metric: 'nonOrderBlockedRate',
        value: nonOrderBlockedRate,
        threshold: 50
      })
    }

    if (occupancyRate === 0 && store.availableDays > 0) {
      alerts.push({
        storeId: store.storeId,
        storeName: store.storeName,
        level: 'info',
        code: 'zero_occupied_days',
        message: `${store.storeName} 当前周期暂无订单占用，可结合门店经营计划评估促销或调拨`,
        metric: 'occupancyRate',
        value: occupancyRate,
        threshold: 0
      })
    }

    return alerts
  })
}

async function buildVehicleInventoryCalendarPayload(
  app: FastifyInstance,
  query: z.infer<typeof inventoryCalendarQuerySchema>,
  scope: Awaited<ReturnType<typeof getAdminDataScope>>
) {
  const range = buildInventoryDateRange(query.startDate, query.endDate)
  const baseWhere: Prisma.VehicleWhereInput = {}

  if (query.storeId) {
    baseWhere.storeId = query.storeId
  }

  if (query.cityId) {
    baseWhere.store = {
      cityId: query.cityId
    }
  }

  const where = applyAdminStoreScopeToWhere(baseWhere, scope)
  const vehicles = await app.prisma.vehicle.findMany({
    where,
    include: {
      store: {
        include: {
          city: true
        }
      }
    },
    orderBy: [{ storeId: 'asc' }, { id: 'asc' }]
  })
  const vehicleIds = vehicles.map((vehicle) => vehicle.id)

  const [orders, locks, transfers] = vehicleIds.length > 0
    ? await Promise.all([
        app.prisma.order.findMany({
          where: {
            vehicleId: { in: vehicleIds },
            status: { notIn: ['cancelled', 'refunded'] },
            pickupTime: { lt: range.endExclusive },
            returnTime: { gt: range.start }
          },
          select: {
            id: true,
            orderNo: true,
            vehicleId: true,
            status: true,
            pickupTime: true,
            returnTime: true
          },
          orderBy: [{ pickupTime: 'asc' }, { orderNo: 'asc' }]
        }),
        app.prisma.vehicleLock.findMany({
          where: {
            vehicleId: { in: vehicleIds },
            releasedAt: null,
            startDate: { lt: range.endExclusive },
            endDate: { gt: range.start }
          },
          select: {
            id: true,
            vehicleId: true,
            orderNo: true,
            startDate: true,
            endDate: true,
            lockType: true,
            reason: true
          },
          orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }]
        }),
        app.prisma.vehicleTransferRecord.findMany({
          where: {
            vehicleId: { in: vehicleIds },
            OR: [
              {
                scheduledAt: { lt: range.endExclusive },
                transferredAt: { gt: range.start }
              },
              {
                scheduledAt: { gte: range.start, lt: range.endExclusive }
              },
              {
                transferredAt: { gte: range.start, lt: range.endExclusive }
              }
            ]
          },
          select: {
            id: true,
            vehicleId: true,
            fromStoreId: true,
            toStoreId: true,
            statusAfterTransfer: true,
            reason: true,
            scheduledAt: true,
            transferredAt: true,
            fromStore: {
              select: {
                name: true
              }
            },
            toStore: {
              select: {
                name: true
              }
            }
          },
          orderBy: [{ scheduledAt: 'asc' }, { transferredAt: 'asc' }, { createdAt: 'asc' }]
        })
      ])
    : [[], [], []] as [InventoryCalendarOrder[], InventoryCalendarLock[], InventoryCalendarTransfer[]]

  const ordersByVehicle = groupByVehicleId(orders)
  const locksByVehicle = groupByVehicleId(locks)
  const transfersByVehicle = groupByVehicleId(transfers)
  const dayCounters = Object.fromEntries(
    range.dates.map((day) => [
      day.key,
      {
        date: day.key,
        total: vehicles.length,
        available: 0,
        occupied: 0,
        inTransit: 0,
        maintenance: 0,
        locked: 0,
        offline: 0,
        inUse: 0
      }
    ])
  ) as Record<string, {
    date: string
    total: number
    available: number
    occupied: number
    inTransit: number
    maintenance: number
    locked: number
    offline: number
    inUse: number
  }>

  const summary = {
    vehicleCount: vehicles.length,
    dayCount: range.dates.length,
    totalVehicleDays: vehicles.length * range.dates.length,
    availableDays: 0,
    occupiedDays: 0,
    inTransitDays: 0,
    maintenanceDays: 0,
    lockedDays: 0,
    offlineDays: 0,
    inUseDays: 0,
    utilizationRate: 0
  }

  const storeCounters = new Map<string, {
    storeId: string
    storeName: string
    cityId: string
    cityName: string
    vehicleCount: number
    dayCount: number
    totalVehicleDays: number
    availableDays: number
    occupiedDays: number
    inTransitDays: number
    maintenanceDays: number
    lockedDays: number
    offlineDays: number
    inUseDays: number
  }>()

  for (const vehicle of vehicles) {
    const existing = storeCounters.get(vehicle.storeId)
    if (existing) {
      existing.vehicleCount += 1
      existing.totalVehicleDays += range.dates.length
      continue
    }

    storeCounters.set(vehicle.storeId, {
      storeId: vehicle.storeId,
      storeName: vehicle.store.name,
      cityId: vehicle.store.cityId,
      cityName: vehicle.store.city.name,
      vehicleCount: 1,
      dayCount: range.dates.length,
      totalVehicleDays: range.dates.length,
      availableDays: 0,
      occupiedDays: 0,
      inTransitDays: 0,
      maintenanceDays: 0,
      lockedDays: 0,
      offlineDays: 0,
      inUseDays: 0
    })
  }

  const vehicleUtilization: ReturnType<typeof buildInventoryVehicleUtilization>[] = []
  const transferInTransitDayCounts = new Map<string, number>()
  const vehicleRows = vehicles.map((vehicle: InventoryCalendarVehicle) => {
    const vehicleOrders = ordersByVehicle[vehicle.id] ?? []
    const vehicleLocks = locksByVehicle[vehicle.id] ?? []
    const vehicleTransfers = transfersByVehicle[vehicle.id] ?? []
    const storeCounter = storeCounters.get(vehicle.storeId)
    const vehicleCounter = {
      totalVehicleDays: range.dates.length,
      availableDays: 0,
      occupiedDays: 0,
      inTransitDays: 0,
      maintenanceDays: 0,
      lockedDays: 0,
      offlineDays: 0,
      inUseDays: 0
    }
    const days = range.dates.map((day) => {
      const dayOrders = vehicleOrders.filter((order) => overlapsDay(order.pickupTime, order.returnTime, day))
      const dayLocks = vehicleLocks.filter((lock) => overlapsDay(lock.startDate, lock.endDate, day))
      const dayTransfers = vehicleTransfers.filter((transfer) => {
        const window = getTransferCalendarWindow(transfer)
        return overlapsDay(window.start, window.end, day)
      })
      for (const transfer of dayTransfers) {
        transferInTransitDayCounts.set(transfer.id, (transferInTransitDayCounts.get(transfer.id) ?? 0) + 1)
      }
      const lockStatus = getLockCalendarStatus(dayLocks)
      const baseStatus = getVehicleBaseCalendarStatus(vehicle.status)
      const transferStatus = dayTransfers.length > 0 ? 'in_transit' : ''
      const status = dayOrders.length > 0 ? 'occupied' : (transferStatus || lockStatus || baseStatus)
      const source = dayOrders.length > 0 ? 'order' : (transferStatus ? 'transfer' : (lockStatus ? 'lock' : 'vehicle'))

      incrementInventoryCounters(dayCounters[day.key], status)
      incrementInventorySummaryCounts(summary, status)
      if (storeCounter) {
        incrementInventorySummaryCounts(storeCounter, status)
      }
      incrementInventorySummaryCounts(vehicleCounter, status)

      return {
        date: day.key,
        status,
        source,
        orderNos: dayOrders.map((order) => order.orderNo),
        orderStatuses: dayOrders.map((order) => order.status),
        lockIds: dayLocks.map((lock) => lock.id),
        lockTypes: [...new Set(dayLocks.map((lock) => lock.lockType))],
        transferIds: dayTransfers.map((transfer) => transfer.id),
        transferRouteLabels: [...new Set(dayTransfers.map(getTransferRouteLabel))],
        reasons: [...new Set([
          ...dayLocks.map((lock) => lock.reason),
          ...dayTransfers.map((transfer) => transfer.reason)
        ].filter(Boolean))]
      }
    })

    vehicleUtilization.push(buildInventoryVehicleUtilization({
      vehicle,
      ...vehicleCounter
    }))

    return {
      id: vehicle.id,
      name: vehicle.name,
      licensePlate: vehicle.licensePlate,
      status: vehicle.status,
      sourceType: vehicle.sourceType,
      storeId: vehicle.storeId,
      storeName: vehicle.store.name,
      cityId: vehicle.store.cityId,
      cityName: vehicle.store.city.name,
      dailyPrice: centsToYuan(vehicle.dailyPrice),
      days
    }
  })

  summary.utilizationRate = summary.totalVehicleDays > 0
    ? roundPercent((summary.occupiedDays / summary.totalVehicleDays) * 100)
    : 0
  const utilizationBreakdown = buildInventoryUtilizationBreakdown(summary)
  const transferFlowSummary = buildInventoryTransferFlowSummary(transfers, transferInTransitDayCounts)
  const storeBreakdown = Array.from(storeCounters.values())
    .map((store) => {
      const utilizationRate = store.totalVehicleDays > 0
        ? roundPercent((store.occupiedDays / store.totalVehicleDays) * 100)
        : 0

      return {
        ...store,
        utilizationRate,
        utilizationBreakdown: buildInventoryUtilizationBreakdown(store)
      }
    })
    .sort((left, right) =>
      right.utilizationRate - left.utilizationRate ||
      right.occupiedDays - left.occupiedDays ||
      left.storeName.localeCompare(right.storeName, 'zh-CN') ||
      left.storeId.localeCompare(right.storeId)
    )
  const storeRiskAlerts = buildInventoryStoreRiskAlerts(storeBreakdown)
  vehicleUtilization.sort((left, right) =>
    right.nonOrderBlockedRate - left.nonOrderBlockedRate ||
    left.utilizationRate - right.utilizationRate ||
    left.availableRate - right.availableRate ||
    left.vehicleName.localeCompare(right.vehicleName, 'zh-CN') ||
    left.vehicleId.localeCompare(right.vehicleId)
  )

  return {
    startDate: toUtcDateKey(range.start),
    endDate: toUtcDateKey(range.end),
    summary: {
      ...summary,
      utilizationBreakdown,
      transferFlowSummary,
      storeBreakdown,
      storeRiskAlerts,
      vehicleUtilization
    },
    days: range.dates.map((day) => dayCounters[day.key]),
    vehicles: vehicleRows
  }
}

function buildVehicleProfileUpdateData(body: z.infer<typeof updateVehicleProfileSchema>) {
  const data: Prisma.VehicleUncheckedUpdateInput = {}

  assignStringField(data, 'storeId', body.storeId, { nullable: false })
  assignStringField(data, 'name', body.name, { nullable: false })
  assignStringField(data, 'brand', body.brand, { nullable: false })
  assignStringField(data, 'model', body.model, { nullable: false })
  assignStringField(data, 'type', body.type, { nullable: false })
  assignStringField(data, 'transmission', body.transmission, { nullable: false })
  assignStringField(data, 'fuelType', body.fuelType, { nullable: false })
  assignStringField(data, 'description', body.description, { nullable: false })
  assignStringField(data, 'image', body.image, { nullable: false })
  assignStringField(data, 'licensePlate', body.licensePlate, { nullable: true })
  assignStringField(data, 'vin', body.vin, { nullable: true })
  assignStringField(data, 'sourceType', body.sourceType, { nullable: false })
  if (body.businessUses) data.businessUses = [...new Set(body.businessUses)]
  assignStringField(data, 'operationCertificateNo', body.operationCertificateNo, { nullable: true })
  assignStringField(data, 'insuranceStatus', body.insuranceStatus, { nullable: true })
  assignStringField(data, 'assetOwner', body.assetOwner, { nullable: true })
  assignStringField(data, 'adminNotes', body.adminNotes, { nullable: true })
  assignStringField(data, 'telematicsProvider', body.telematicsProvider, { nullable: true })
  assignStringField(data, 'telematicsDeviceId', body.telematicsDeviceId, { nullable: true })
  assignStringField(data, 'telematicsBindingStatus', body.telematicsBindingStatus, { nullable: false })
  assignDateField(data, 'insuranceExpireAt', body.insuranceExpireAt)
  assignDateField(data, 'inspectionExpireAt', body.inspectionExpireAt)
  assignDateField(data, 'nextMaintenanceAt', body.nextMaintenanceAt)
  assignDateField(data, 'telematicsActivatedAt', body.telematicsActivatedAt)
  assignDateField(data, 'telematicsLastEventAt', body.telematicsLastEventAt)

  if (body.dailyPrice !== undefined) {
    data.dailyPrice = yuanToCents(body.dailyPrice)
  }

  if (body.seats !== undefined) {
    data.seats = body.seats
  }

  if (body.beds !== undefined) {
    data.beds = body.beds
  }

  const images = normalizeStringArray(body.images)
  if (images) {
    data.images = images
  }

  const features = normalizeStringArray(body.features)
  if (features) {
    data.features = features
  }

  const tags = normalizeStringArray(body.tags)
  if (tags) {
    data.tags = tags
  }

  return data
}

function buildVehicleModelMutationData(body: z.infer<typeof vehicleModelMutationSchema>, options: { create: boolean }) {
  const data: Prisma.VehicleModelCatalogUncheckedCreateInput | Prisma.VehicleModelCatalogUncheckedUpdateInput = {}

  if (!options.create) {
    assignStringField(data, 'code', body.code, { nullable: false })
  }
  assignStringField(data, 'name', body.name, { nullable: false })
  assignStringField(data, 'brand', body.brand, { nullable: false })
  assignStringField(data, 'model', body.model, { nullable: false })
  assignStringField(data, 'type', body.type, { nullable: false })
  assignStringField(data, 'transmission', body.transmission, { nullable: false })
  assignStringField(data, 'fuelType', body.fuelType, { nullable: false })
  assignStringField(data, 'description', body.description, { nullable: false })
  assignStringField(data, 'image', body.image, { nullable: false })
  assignStringField(data, 'status', body.status, { nullable: false })

  if (body.defaultDailyPrice !== undefined) {
    data.defaultDailyPrice = yuanToCents(body.defaultDailyPrice)
  }

  if (body.seats !== undefined) {
    data.seats = body.seats
  }

  if (body.beds !== undefined) {
    data.beds = body.beds
  }

  const images = normalizeStringArray(body.images)
  if (images) {
    data.images = images
  }

  const features = normalizeStringArray(body.features)
  if (features) {
    data.features = features
  }

  const tags = normalizeStringArray(body.tags)
  if (tags) {
    data.tags = tags
  }

  if (options.create) {
    const missingRequired = ['name', 'brand', 'model', 'defaultDailyPrice'].filter((field) => data[field as keyof typeof data] === undefined)
    if (missingRequired.length > 0) {
      throw createHttpError(400, `vehicle model missing required fields: ${missingRequired.join(', ')}`)
    }

    if (!isVehicleType(data.type)) throw createHttpError(400, '请选择房车类型')
    data.seats ??= 0
    data.beds ??= 0
    data.transmission ??= 'automatic'
    data.fuelType ??= 'diesel'
    data.description ??= ''
    data.image ??= ''
    data.images ??= []
    data.features ??= []
    data.tags ??= []
    data.status ??= 'active'
  }

  return data
}

function buildVehicleCreateData(
  body: z.infer<typeof createVehicleSchema>,
  model: VehicleModelCatalogRecord
): Prisma.VehicleUncheckedCreateInput {
  const profileData = buildVehicleProfileUpdateData(body)
  if (!isVehicleType(normalizeVehicleType(profileData.type ?? model.type))) throw createHttpError(400, '请先完善车型模板的房车类型')

  return {
    id: body.id || `vehicle_${vehicleIdGenerator()}`,
    modelCatalogId: model.id,
    businessUses: body.businessUses ?? ['rental'],
    storeId: body.storeId,
    name: typeof profileData.name === 'string' ? profileData.name : model.name,
    brand: typeof profileData.brand === 'string' ? profileData.brand : model.brand,
    model: typeof profileData.model === 'string' ? profileData.model : model.model,
    type: normalizeVehicleType(typeof profileData.type === 'string' ? profileData.type : model.type),
    status: body.status,
    dailyPrice: typeof profileData.dailyPrice === 'number' ? profileData.dailyPrice : model.defaultDailyPrice,
    seats: typeof profileData.seats === 'number' ? profileData.seats : model.seats,
    beds: typeof profileData.beds === 'number' ? profileData.beds : model.beds,
    transmission: typeof profileData.transmission === 'string' ? profileData.transmission : model.transmission,
    fuelType: typeof profileData.fuelType === 'string' ? profileData.fuelType : model.fuelType,
    description: typeof profileData.description === 'string' ? profileData.description : model.description,
    image: typeof profileData.image === 'string' ? profileData.image : model.image,
    images: (profileData.images ?? normalizeJsonArray(model.images)) as Prisma.InputJsonValue,
    features: (profileData.features ?? normalizeJsonArray(model.features)) as Prisma.InputJsonValue,
    tags: (profileData.tags ?? normalizeJsonArray(model.tags)) as Prisma.InputJsonValue,
    licensePlate: body.licensePlate,
    vin: body.vin,
    sourceType: body.sourceType || 'self_operated',
    operationCertificateNo: body.operationCertificateNo || null,
    insuranceStatus: body.insuranceStatus || null,
    insuranceExpireAt: parseDateOrThrow(body.insuranceExpireAt, 'insuranceExpireAt'),
    inspectionExpireAt: parseDateOrThrow(body.inspectionExpireAt, 'inspectionExpireAt'),
    nextMaintenanceAt: parseDateOrThrow(body.nextMaintenanceAt, 'nextMaintenanceAt'),
    assetOwner: body.assetOwner || null,
    adminNotes: body.adminNotes || null,
    telematicsProvider: body.telematicsProvider || null,
    telematicsDeviceId: body.telematicsDeviceId || null,
    telematicsBindingStatus: body.telematicsBindingStatus || 'unbound',
    telematicsActivatedAt: parseDateOrThrow(body.telematicsActivatedAt, 'telematicsActivatedAt'),
    telematicsLastEventAt: parseDateOrThrow(body.telematicsLastEventAt, 'telematicsLastEventAt')
  }
}

export async function registerAdminVehicleRoutes(app: FastifyInstance) {
  app.post('/v1/vehicles/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const uploaded = await persistMultipartUpload(app, request, 'vehicle-models')

    return success({
      url: uploaded.url,
      publicPath: uploaded.publicPath
    })
  })

  app.get('/v1/vehicles/models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listVehicleModelsQuerySchema.parse(request.query)
    const where = buildVehicleModelWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, models] = await Promise.all([
      app.prisma.vehicleModelCatalog.count({ where }),
      app.prisma.vehicleModelCatalog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      models: models.map(toVehicleModelPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/vehicles/models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = vehicleModelMutationSchema.parse(request.body)
    const data = buildVehicleModelMutationData(body, { create: true }) as Prisma.VehicleModelCatalogUncheckedCreateInput
    data.code = await generateVehicleModelCode(app)

    const model = await app.prisma.vehicleModelCatalog.create({
      data
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.model.create',
      targetType: 'vehicle_model',
      targetId: model.id,
      reason: body.reason,
      after: toVehicleModelPayload(model) as Prisma.InputJsonValue,
      metadata: { code: model.code } as Prisma.InputJsonValue
    })

    return success(toVehicleModelPayload(model))
  })

  app.patch('/v1/vehicles/models/:modelId', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { modelId } = request.params as { modelId: string }
    const body = vehicleModelMutationSchema.parse(request.body)
    const before = await app.prisma.vehicleModelCatalog.findUnique({
      where: { id: modelId }
    })

    if (!before) {
      throw createHttpError(404, 'vehicle model not found')
    }

    const data = buildVehicleModelMutationData(body, { create: false }) as Prisma.VehicleModelCatalogUncheckedUpdateInput
    if (Object.keys(data).length === 0) {
      throw createHttpError(400, 'vehicle model update payload is empty')
    }

    const updated = await app.prisma.vehicleModelCatalog.update({
      where: { id: modelId },
      data
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.model.update',
      targetType: 'vehicle_model',
      targetId: modelId,
      reason: body.reason,
      before: toVehicleModelPayload(before) as Prisma.InputJsonValue,
      after: toVehicleModelPayload(updated) as Prisma.InputJsonValue,
      metadata: { code: updated.code } as Prisma.InputJsonValue
    })

    return success(toVehicleModelPayload(updated))
  })

  app.get('/v1/vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listVehiclesQuerySchema.parse(request.query)
    const scope = await getAdminDataScope(app, request)
    const where = applyAdminStoreScopeToWhere(buildVehicleWhere(query), scope)
    const skip = (query.page - 1) * query.pageSize

    const [total, vehicles] = await Promise.all([
      app.prisma.vehicle.count({ where }),
      app.prisma.vehicle.findMany({
        where,
        include: vehicleInclude,
        orderBy: [{ storeId: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      vehicles: await Promise.all(vehicles.map((vehicle) => toVehicleListItem(app, vehicle))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createVehicleSchema.parse(request.body)
    const scope = await getAdminDataScope(app, request)
    const store = await ensureStoreExists(app, body.storeId)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage',
      targetType: 'store',
      targetId: body.storeId,
      storeId: store.id,
      organizationId: store.cityId
    })

    const model = await app.prisma.vehicleModelCatalog.findUnique({
      where: { id: body.modelCatalogId }
    })

    if (!model) {
      throw createHttpError(404, '车型不存在')
    }
    if (model.status !== 'active') throw createHttpError(409, '车型已停用，不能新增车辆')

    const vehicle = await app.prisma.vehicle.create({
      data: buildVehicleCreateData(body, model),
      include: vehicleInclude
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.create',
      targetId: vehicle.id,
      reason: body.reason,
      after: toAuditVehicleSnapshot(vehicle) as Prisma.InputJsonValue,
      metadata: { modelCatalogId: model.id, modelCode: model.code } as Prisma.InputJsonValue
    })

    return success(await toVehicleListItem(app, vehicle))
  })

  app.get('/v1/vehicles/inventory-calendar', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = inventoryCalendarQuerySchema.parse(request.query)
    const scope = await getAdminDataScope(app, request)

    return success(await buildVehicleInventoryCalendarPayload(app, query, scope))
  })

  app.get('/v1/vehicles/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const vehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage',
      targetType: 'vehicle',
      targetId: id,
      storeId: vehicle.storeId,
      organizationId: vehicle.store.cityId
    })

    const [payload, lockCalendar, recentOrders, operationRecords, transferRecords] = await Promise.all([
      toVehicleListItem(app, vehicle),
      app.prisma.vehicleLock.findMany({
        where: { vehicleId: id },
        include: {
          account: {
            select: {
              id: true,
              nickname: true,
              phone: true
            }
          }
        },
        orderBy: [{ startDate: 'asc' }, { createdAt: 'desc' }],
        take: 30
      }),
      app.prisma.order.findMany({
        where: { vehicleId: id },
        include: {
          account: {
            select: {
              id: true,
              nickname: true,
              phone: true
            }
          },
          pickupStore: true,
          returnStore: true
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 10
      }),
      app.prisma.vehicleOperationRecord.findMany({
        where: { vehicleId: id },
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        take: 20
      }),
      app.prisma.vehicleTransferRecord.findMany({
        where: { vehicleId: id },
        include: {
          fromStore: true,
          toStore: true
        },
        orderBy: [{ transferredAt: 'desc' }, { createdAt: 'desc' }],
        take: 20
      })
    ])

    return success({
      ...payload,
      lockCalendar: lockCalendar.map((lock) => ({
        id: lock.id,
        accountId: lock.accountId,
        accountName: lock.account.nickname,
        accountPhone: lock.account.phone,
        orderNo: lock.orderNo,
        startDate: lock.startDate.toISOString(),
        endDate: lock.endDate.toISOString(),
        expiresAt: lock.expiresAt.toISOString(),
        releasedAt: toIsoString(lock.releasedAt),
        lockType: lock.lockType,
        reason: lock.reason,
        createdById: lock.createdById
      })),
      recentOrders: recentOrders.map((order) => ({
        id: order.id,
        orderNo: order.orderNo,
        status: order.status,
        accountId: order.accountId,
        customerName: order.account.nickname,
        customerPhone: order.account.phone,
        pickupStoreName: order.pickupStore.name,
        returnStoreName: order.returnStore.name,
        actualAmount: centsToYuan(order.actualAmount),
        pickupTime: order.pickupTime.toISOString(),
        returnTime: order.returnTime.toISOString(),
        createdAt: order.createdAt.toISOString()
      })),
      operationRecords: operationRecords.map(toOperationRecordPayload),
      transferRecords: transferRecords.map(toTransferRecordPayload)
    })
  })

  app.patch('/v1/vehicles/:id/profile', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateVehicleProfileSchema.parse(request.body)
    const beforeVehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage',
      targetType: 'vehicle',
      targetId: id,
      storeId: beforeVehicle.storeId,
      organizationId: beforeVehicle.store.cityId
    })
    const data = buildVehicleProfileUpdateData(body)

    if (body.storeId) {
      const targetStore = await ensureStoreExists(app, body.storeId)
      await ensureAdminStoreScope(app, request, scope, {
        actionCode: 'vehicles.manage',
        targetType: 'store',
        targetId: body.storeId,
        storeId: targetStore.id,
        organizationId: targetStore.cityId
      })
    }

    if (Object.keys(data).length === 0) {
      throw createHttpError(400, 'vehicle profile update payload is empty')
    }

    await app.prisma.vehicle.update({
      where: { id },
      data
    })

    const updated = await findVehicleOrThrow(app, id)
    await createVehicleAuditLog(app, request, {
      action: 'vehicles.profile.update',
      targetId: id,
      reason: body.reason,
      before: toAuditVehicleSnapshot(beforeVehicle) as Prisma.InputJsonValue,
      after: toAuditVehicleSnapshot(updated) as Prisma.InputJsonValue
    })

    return success(await toVehicleListItem(app, updated))
  })

  app.post('/v1/vehicles/:id/locks', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createManualLockSchema.parse(request.body)
    await findVehicleOrThrow(app, id)

    const startDate = parseDateOrThrow(body.startDate, 'startDate')
    const endDate = parseDateOrThrow(body.endDate, 'endDate')

    if (!startDate || !endDate || endDate < startDate || endDate <= new Date()) {
      throw createHttpError(400, 'manual lock date range is invalid')
    }

    await ensureNoActiveLockOverlap(app, id, startDate, endDate)

    const lock = await app.prisma.vehicleLock.create({
      data: {
        vehicleId: id,
        accountId: request.user.sub,
        orderNo: 'ADMIN_MANUAL_UNAVAILABLE',
        startDate,
        endDate,
        expiresAt: endDate,
        lockType: body.lockType,
        reason: body.reason,
        createdById: request.user.sub
      }
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.lock.create',
      targetId: id,
      reason: body.reason,
      after: toLockPayload(lock) as Prisma.InputJsonValue
    })

    return success(toLockPayload(lock))
  })

  app.patch('/v1/vehicles/:id/locks/:lockId/release', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id, lockId } = request.params as { id: string; lockId: string }
    const body = releaseManualLockSchema.parse(request.body)
    await findVehicleOrThrow(app, id)

    const lock = await app.prisma.vehicleLock.findFirst({
      where: {
        id: lockId,
        vehicleId: id
      }
    })

    if (!lock) {
      throw createHttpError(404, 'vehicle lock not found')
    }

    if (lock.releasedAt) {
      return success({
        ...toLockPayload(lock),
        released: true,
        reason: body.reason
      })
    }

    const updated = await app.prisma.vehicleLock.update({
      where: { id: lock.id },
      data: {
        releasedAt: new Date()
      }
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.lock.release',
      targetId: id,
      reason: body.reason,
      before: toLockPayload(lock) as Prisma.InputJsonValue,
      after: toLockPayload(updated) as Prisma.InputJsonValue
    })

    return success({
      ...toLockPayload(updated),
      released: true,
      reason: body.reason
    })
  })

  app.post('/v1/vehicles/:id/operation-records', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createOperationRecordSchema.parse(request.body)
    await findVehicleOrThrow(app, id)

    const occurredAt = body.occurredAt ? parseDateOrThrow(body.occurredAt, 'occurredAt') : new Date()
    if (!occurredAt) {
      throw createHttpError(400, 'occurredAt is invalid')
    }

    const record = await app.prisma.vehicleOperationRecord.create({
      data: {
        vehicleId: id,
        recordType: body.recordType,
        title: body.title,
        status: body.status,
        occurredAt,
        costCents: yuanToCents(body.cost),
        mileage: body.mileage,
        handlerName: body.handlerName,
        description: body.description,
        attachments: normalizeStringArray(body.attachments) ?? [],
        createdById: request.user.sub
      }
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.operation_record.create',
      targetId: id,
      reason: body.title,
      after: toOperationRecordPayload(record) as Prisma.InputJsonValue
    })

    return success(toOperationRecordPayload(record))
  })

  app.post('/v1/vehicles/:id/transfers', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = createVehicleTransferSchema.parse(request.body)
    const beforeVehicle = await findVehicleOrThrow(app, id)
    await ensureStoreExists(app, body.toStoreId)

    if (beforeVehicle.storeId === body.toStoreId) {
      throw createHttpError(409, 'vehicle already belongs to target store')
    }

    const scheduledAt = parseDateOrThrow(body.scheduledAt, 'scheduledAt')

    const [record] = await app.prisma.$transaction([
      app.prisma.vehicleTransferRecord.create({
        data: {
          vehicleId: id,
          fromStoreId: beforeVehicle.storeId,
          toStoreId: body.toStoreId,
          statusAfterTransfer: body.statusAfterTransfer ?? null,
          reason: body.reason,
          scheduledAt,
          createdById: request.user.sub
        },
        include: {
          fromStore: true,
          toStore: true
        }
      }),
      app.prisma.vehicle.update({
        where: { id },
        data: {
          storeId: body.toStoreId,
          ...(body.statusAfterTransfer ? { status: body.statusAfterTransfer } : {})
        }
      })
    ])

    const updated = await findVehicleOrThrow(app, id)
    await createVehicleAuditLog(app, request, {
      action: 'vehicles.transfer.create',
      targetId: id,
      reason: body.reason,
      before: toAuditVehicleSnapshot(beforeVehicle) as Prisma.InputJsonValue,
      after: toAuditVehicleSnapshot(updated) as Prisma.InputJsonValue,
      metadata: {
        transferRecord: toTransferRecordPayload(record)
      } as Prisma.InputJsonValue
    })

    return success(toTransferRecordPayload(record))
  })

  app.post('/v1/vehicles/:id/retire', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = retireVehicleSchema.parse(request.body)
    const beforeVehicle = await findVehicleOrThrow(app, id)
    const occurredAt = body.occurredAt ? parseDateOrThrow(body.occurredAt, 'occurredAt') : new Date()

    if (!occurredAt) {
      throw createHttpError(400, 'occurredAt is invalid')
    }

    const [updated, record] = await app.prisma.$transaction([
      app.prisma.vehicle.update({
        where: { id },
        data: {
          status: body.retireType
        },
        include: vehicleInclude
      }),
      app.prisma.vehicleOperationRecord.create({
        data: {
          vehicleId: id,
          recordType: 'retire',
          title: body.reason,
          status: body.retireType,
          occurredAt,
          costCents: 0,
          description: body.description,
          attachments: normalizeStringArray(body.attachments) ?? [],
          createdById: request.user.sub
        }
      })
    ])

    const operationRecord = toOperationRecordPayload(record)
    await createVehicleAuditLog(app, request, {
      action: 'vehicles.retire.create',
      targetId: id,
      reason: body.reason,
      before: toAuditVehicleSnapshot(beforeVehicle) as Prisma.InputJsonValue,
      after: toAuditVehicleSnapshot(updated) as Prisma.InputJsonValue,
      metadata: {
        operationRecord
      } as Prisma.InputJsonValue
    })

    return success({
      vehicle: await toVehicleListItem(app, updated),
      operationRecord
    })
  })

  app.patch('/v1/vehicles/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateVehicleStatusSchema.parse(request.body)
    const beforeVehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage',
      targetType: 'vehicle',
      targetId: id,
      storeId: beforeVehicle.storeId,
      organizationId: beforeVehicle.store.cityId
    })

    const updated = await app.prisma.vehicle.update({
      where: { id },
      data: {
        status: body.status
      },
      include: vehicleInclude
    })

    await createVehicleAuditLog(app, request, {
      action: 'vehicles.status.update',
      targetId: id,
      reason: body.reason,
      before: toAuditVehicleSnapshot(beforeVehicle) as Prisma.InputJsonValue,
      after: toAuditVehicleSnapshot(updated) as Prisma.InputJsonValue
    })

    return success({
      id: updated.id,
      status: updated.status,
      reason: body.reason ?? null,
      updatedAt: updated.updatedAt.toISOString()
    })
  })
}
