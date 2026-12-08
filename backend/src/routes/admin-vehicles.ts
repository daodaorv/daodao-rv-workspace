import { acceptanceActionLabel } from '../services/acceptance-print.js'
import { businessFormSchema, listVehiclesQuerySchema, buildVehicleWhere } from '../services/vehicle-library-query.js'
import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import { vehicleParametersSchema, inheritVehicleSpecification } from '../lib/vehicle-spec-schema.js'
import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { vehicleCooperationTermsEnabled, vehicleCooperationTermsSchema } from '../services/vehicle-cooperation-terms.js'
import { customAlphabet } from 'nanoid'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { resolveOssConfig } from '../services/oss-config-service.js'
import {
  applyAdminStoreScopeToWhere,
  buildPagination,
  centsToYuan,
  createHttpError,
  ensureAdminActionPermission,
  ensureAdminStoreScope,
  ensurePcAdminUser,
  getAdminDataScope,
  toIsoString
} from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import { normalizeRichContent, richContentSchema, emptyRichContent } from '../lib/rich-content.js'
import { saveVehicleRichContentMedia } from '../services/vehicle-rich-content-media.js'
import { requiredVehicleSourceRoles, vehicleSourceRelationRole } from '../services/vehicle-source-rules.js'

const sourceOwnersQuerySchema = z.object({
  type: z.enum(['hosting', 'agency', 'partner']).optional(),
  keyword: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(2000).default(2000)
})
type SourceOwner = { id: string; type: 'hosting' | 'agency' | 'partner'; label: string }

export const inventoryCalendarQuerySchema = z.object({
  startDate: z.string().trim().min(1),
  endDate: z.string().trim().min(1),
  storeId: z.string().trim().optional(),
  cityId: z.string().trim().optional()
})

export const updateVehicleStatusSchema = z.object({
  status: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning', 'retired']),
  reason: z.string().trim().max(200).optional()
})


const optionalText = z.string().trim().max(500).nullable().optional()
const vehicleSourceTypeSchema = z.enum(['self_operated', 'hosting', 'agency', 'partner'])

const updateVehicleProfileSchema = z.object({
  businessForms: z.array(businessFormSchema).min(1).max(6).optional(),
  brandModelProfileId: z.string().trim().min(1).optional(),
  storeId: optionalText,
  name: optionalText,
  brand: optionalText,
  model: optionalText,
  vehicleType: vehicleTypeSchema.optional(),
  seats: z.coerce.number().int().min(0).optional(),
  beds: z.coerce.number().int().min(0).optional(),
  transmission: optionalText,
  fuelType: optionalText,
  richContent: richContentSchema.optional(),
  image: optionalText,
  images: z.array(z.string().trim()).max(5, '车辆主轮播图最多 5 张').optional(),
  features: z.array(z.string().trim()).optional(),
  parameters: vehicleParametersSchema.optional(),
  dimensions: z.object({
    lengthMm: z.number().int().positive().optional(),
    widthMm: z.number().int().positive().optional(),
    heightMm: z.number().int().positive().optional()
  }).strict().optional(),
  tags: z.array(z.string().trim()).optional(),
  licensePlate: optionalText,
  sourceType: vehicleSourceTypeSchema.optional(),
  sourceOwnerId: optionalText,
  cooperationTerms: vehicleCooperationTermsSchema.nullable().optional(),
  intakeAt: optionalText,
  operationCertificateNo: optionalText,
  insuranceStatus: optionalText,
  insuranceExpireAt: optionalText,
  inspectionExpireAt: optionalText,
  nextMaintenanceAt: optionalText,
  adminNotes: optionalText,
  telematicsProvider: optionalText,
  telematicsDeviceId: optionalText,
  telematicsBindingStatus: z.enum(['unbound', 'pending', 'bound', 'suspended']).optional(),
  telematicsActivatedAt: optionalText,
  telematicsLastEventAt: optionalText,
  reason: z.string().trim().max(200).optional(),
  mediaUploadSessionIds: z.array(z.string().trim().min(1)).max(4).optional()
})

export const createManualLockSchema = z.object({
  lockType: z.enum(['manual_unavailable', 'maintenance', 'reserved']).default('manual_unavailable'),
  startDate: z.string().trim().min(1),
  endDate: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(200)
})

export const releaseManualLockSchema = z.object({
  reason: z.string().trim().min(1).max(200)
})

const operationAssetIdsSchema = z.array(z.string().trim().min(1)).max(20).refine((ids) => new Set(ids).size === ids.length, '附件资产不能重复')

export const createOperationRecordSchema = z.object({
  recordType: z.enum(['maintenance', 'cleaning', 'accident', 'inspection', 'retire']),
  title: z.string().trim().min(1).max(120),
  status: z.string().trim().min(1).max(40).default('completed'),
  occurredAt: z.string().trim().optional(),
  cost: z.coerce.number().min(0).default(0),
  mileage: z.coerce.number().int().min(0).optional(),
  handlerName: z.string().trim().max(80).optional(),
  description: z.string().trim().max(5000).optional(),
  assetIds: operationAssetIdsSchema.default([])
}).strict()

export const createVehicleTransferSchema = z.object({
  toStoreId: z.string().trim().min(1),
  scheduledAt: z.string().trim().optional(),
  statusAfterTransfer: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).optional(),
  reason: z.string().trim().min(1).max(200)
})

export const retireVehicleSchema = z.object({
  retireType: z.enum(['retired', 'offline']).default('retired'),
  occurredAt: z.string().trim().optional(),
  reason: z.string().trim().min(1).max(120),
  description: z.string().trim().max(5000).optional(),
  assetIds: operationAssetIdsSchema.default([])
}).strict()

export const createVehicleSchema = updateVehicleProfileSchema.extend({
  id: optionalText,
  brandModelProfileId: z.string().trim().min(1),
  name: z.string().trim().min(1),
  brand: z.string().trim().min(1),
  model: z.string().trim().min(1),
  vehicleType: vehicleTypeSchema,
  seats: z.coerce.number().int().min(0).optional(),
  beds: z.coerce.number().int().min(0).optional(),
  transmission: optionalText, fuelType: optionalText,
  richContent: richContentSchema.optional(), image: optionalText,
  images: z.array(z.string().trim()).optional(), features: z.array(z.string().trim()).optional(), tags: z.array(z.string().trim()).optional(),
  parameters: vehicleParametersSchema.optional(),
  sourceType: vehicleSourceTypeSchema.optional(), sourceOwnerId: optionalText, cooperationTerms: vehicleCooperationTermsSchema.nullable().optional(), intakeAt: optionalText, operationCertificateNo: optionalText, insuranceStatus: optionalText,
  insuranceExpireAt: optionalText, inspectionExpireAt: optionalText, nextMaintenanceAt: optionalText, adminNotes: optionalText,
  telematicsProvider: optionalText, telematicsDeviceId: optionalText, telematicsBindingStatus: z.enum(['unbound', 'pending', 'bound', 'suspended']).optional(),
  telematicsActivatedAt: optionalText, telematicsLastEventAt: optionalText,
  businessForms: z.array(businessFormSchema).min(1).max(6),
  storeId: z.string().trim().min(1),
  licensePlate: z.string().trim().min(1),
  status: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).default('offline'),
  reason: z.string().trim().min(1).max(200)
}).strict()

const vehicleIdGenerator = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)

async function validateVehicleSourceOwner(tx: Prisma.TransactionClient, sourceType: string | undefined, sourceOwnerId: string | undefined) {
  if (!sourceType || sourceType === 'self_operated') {
    if (sourceOwnerId) throw createHttpError(400, '自有车辆不能填写来源主体')
    return null
  }
  if (!sourceOwnerId && sourceType === 'hosting') return null
  if (!sourceOwnerId) throw createHttpError(400, '请选择具体来源主体')
  if (sourceType === 'hosting') {
    const account = await tx.account.findFirst({ where: { id: sourceOwnerId, status: 'active', userType: 'customer' }, select: { id: true, nickname: true, phone: true } })
    if (!account) throw createHttpError(400, '托管车主不存在或已停用')
    return { kind: 'hosting' as const, account }
  }
  const requiredRoles = requiredVehicleSourceRoles(sourceType)
  const partner = await tx.cooperationPartner.findFirst({ where: { id: sourceOwnerId, status: 'active', AND: requiredRoles.map(role => ({ roles: { some: { role, status: 'active' } } })) }, select: { id: true, name: true } })
  if (!partner) throw createHttpError(400, sourceType === 'agency' ? '代理商须同时具备有效代理商与车辆来源方身份' : '请先到合作服务建立档案并登记车辆来源方身份')
  return { kind: 'partner' as const, partner }
}

export async function syncVehicleSourceBinding(tx: Prisma.TransactionClient, input: { vehicleId: string; sourceType?: string; sourceOwnerId?: string; plateNumber: string; storeName?: string | null }) {
  const owner = await validateVehicleSourceOwner(tx, input.sourceType, input.sourceOwnerId)
  const hostingOwnerId = owner?.kind === 'hosting' ? owner.account.id : undefined
  const bindings = await tx.$queryRaw<Array<{ id: string; accountId: string; status: string }>>`
    SELECT id, accountId, status FROM HostingVehicleBinding WHERE vehicleId = ${input.vehicleId} FOR UPDATE
  `
  if (bindings.some(binding => binding.status !== 'terminated' && binding.accountId !== hostingOwnerId)) {
    throw createHttpError(409, '车辆仍有未终止的托管绑定，请先在托管运营台账办理')
  }
  if (hostingOwnerId) {
    const current = bindings.find(binding => binding.accountId === hostingOwnerId && binding.status !== 'terminated')
    if (!current && bindings.some(binding => binding.accountId === hostingOwnerId && binding.status === 'terminated')) {
      throw createHttpError(409, '该车主的托管绑定已终止，请重新提交自有车托管申请并验车签约')
    }
    if (current) {
      await tx.hostingVehicleBinding.update({ where: { id: current.id }, data: { plateNumber: input.plateNumber } })
    } else {
      await tx.hostingVehicleBinding.create({ data: {
        accountId: hostingOwnerId, vehicleId: input.vehicleId, sourceType: 'owner_car', plateNumber: input.plateNumber, location: input.storeName ?? null
      } })
    }
  }
  await tx.cooperationResourceBinding.updateMany({ where: { resourceType: 'vehicle', resourceId: input.vehicleId, relationRole: 'vehicle_source', status: 'active' }, data: { status: 'inactive' } })
  if (owner?.kind !== 'partner') return
  const relationRole = vehicleSourceRelationRole(input.sourceType ?? '')
  await tx.cooperationResourceBinding.upsert({ where: { partnerId_resourceType_resourceId_relationRole: { partnerId: owner.partner.id, resourceType: 'vehicle', resourceId: input.vehicleId, relationRole } }, create: { partnerId: owner.partner.id, resourceType: 'vehicle', resourceId: input.vehicleId, relationRole }, update: { status: 'active' } })
}

const vehicleInclude = {
  brandModelProfile: true,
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
    brandModelProfile: true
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
    throw createHttpError(400, `${fieldName} 日期无效`)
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
    businessForms: vehicle.businessForms,
    storeId: vehicle.storeId,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    status: vehicle.status,
    rentalBasePriceCents: vehicle.brandModelProfile?.rentalBasePriceCents ?? 0,
    licensePlate: vehicle.licensePlate,
    sourceType: vehicle.sourceType,
    sourceOwnerId: vehicle.sourceOwnerId,
    ...(vehicleCooperationTermsEnabled() ? { cooperationTerms: vehicle.cooperationTerms } : {}),
    intakeAt: toIsoString(vehicle.intakeAt),
    operationCertificateNo: vehicle.operationCertificateNo,
    insuranceStatus: vehicle.insuranceStatus,
    insuranceExpireAt: toIsoString(vehicle.insuranceExpireAt),
    inspectionExpireAt: toIsoString(vehicle.inspectionExpireAt),
    nextMaintenanceAt: toIsoString(vehicle.nextMaintenanceAt),
    adminNotes: vehicle.adminNotes,
    telematicsProvider: vehicle.telematicsProvider,
    telematicsDeviceId: vehicle.telematicsDeviceId,
    telematicsBindingStatus: vehicle.telematicsBindingStatus,
    telematicsActivatedAt: toIsoString(vehicle.telematicsActivatedAt),
    telematicsLastEventAt: toIsoString(vehicle.telematicsLastEventAt)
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

export async function createVehicleOperation(tx: Prisma.TransactionClient, id: string, actorId: string, body: z.infer<typeof createOperationRecordSchema>, occurredAt: Date) {
  const assetIds = await validateVehicleOperationAssets(tx, id, body.assetIds, actorId)
  const created = await tx.vehicleOperationRecord.create({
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
      attachments: assetIds as Prisma.InputJsonValue,
      createdById: actorId
    }
  })
  if (assetIds.length) {
    await tx.fileAssetReference.createMany({
      data: assetIds.map((assetId, sort) => ({
        assetId,
        ownerType: 'vehicle_operation_record',
        ownerId: created.id,
        field: 'assetIds',
        purpose: 'attachment',
        sort,
        visibility: 'private'
      })),
      skipDuplicates: true
    })
  }
  return created
}

export async function retireVehicle(tx: Prisma.TransactionClient, id: string, actorId: string, body: z.infer<typeof retireVehicleSchema>, occurredAt: Date) {
  const updated = await tx.vehicle.update({ where: { id }, data: { status: body.retireType }, include: vehicleInclude })
  const record = await createVehicleOperation(tx, id, actorId, {
    recordType: 'retire', title: body.reason, status: body.retireType, description: body.description ?? body.reason,
    cost: 0, assetIds: body.assetIds
  }, occurredAt)
  return { updated, record }
}

export function toOperationRecordPayload(record: {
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
    assetIds: normalizeJsonArray(record.attachments).filter((item): item is string => typeof item === 'string'),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  }
}

async function validateVehicleOperationAssets(
  prisma: Pick<FastifyInstance['prisma'], 'fileAsset' | 'systemConfig'>,
  vehicleId: string,
  assetIds: readonly string[],
  uploadedBy: string
) {
  const normalizedIds = [...new Set(assetIds.map((assetId) => assetId.trim()).filter(Boolean))]
  if (normalizedIds.length === 0) return []

  const config = await resolveOssConfig(prisma)
  const assets = await prisma.fileAsset.findMany({
    where: {
      id: { in: normalizedIds },
      uploadedBy,
      storageProvider: 'oss',
      objectKey: { not: null }
    },
    select: { id: true, objectKey: true }
  })
  const validIds = assets
    .filter((asset) => matchesMediaObjectKey(asset.objectKey, { domain: 'vehicles', entityId: vehicleId, purpose: 'attachment', visibility: 'private' }, config.pathPrefix))
    .map((asset) => asset.id)
  if (validIds.length !== normalizedIds.length) {
    throw createHttpError(400, '附件资产不存在、未进入 OSS 或不属于当前车辆')
  }
  return normalizedIds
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
    brandModelProfileId: vehicle.brandModelProfileId,
    businessForms: vehicle.businessForms,
    storeId: vehicle.storeId,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    vehicleType: normalizeVehicleType(vehicle.vehicleType),
    typeLabel: getVehicleTypeLabel(vehicle.vehicleType),
    status: vehicle.status,
    rentalBasePriceCents: vehicle.brandModelProfile?.rentalBasePriceCents ?? 0,
    seats: vehicle.seats,
    beds: vehicle.beds,
    transmission: vehicle.transmission,
    fuelType: vehicle.fuelType,
    richContent: normalizeRichContent(vehicle.richContent),
    image: vehicle.image,
    images: normalizeJsonArray(vehicle.images),
    features: normalizeJsonArray(vehicle.features),
    parameters: vehicle.parameters ?? {},
    dimensions: vehicle.dimensions ?? {},
    tags: normalizeJsonArray(vehicle.tags),
    licensePlate: vehicle.licensePlate,
    sourceType: vehicle.sourceType,
    sourceOwnerId: vehicle.sourceOwnerId,
    ...(vehicleCooperationTermsEnabled() ? { cooperationTerms: vehicle.cooperationTerms } : {}),
    intakeAt: toIsoString(vehicle.intakeAt),
    operationCertificateNo: vehicle.operationCertificateNo,
    insuranceStatus: vehicle.insuranceStatus,
    insuranceExpireAt: toIsoString(vehicle.insuranceExpireAt),
    inspectionExpireAt: toIsoString(vehicle.inspectionExpireAt),
    nextMaintenanceAt: toIsoString(vehicle.nextMaintenanceAt),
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
    hostingBindings: vehicle.hostingBindings.map((binding) => ({
      id: binding.id,
      accountId: binding.accountId,
      ownerName: binding.account.nickname,
      ownerPhone: binding.account.phone,
      status: binding.status,
      ...(vehicleCooperationTermsEnabled() ? { revenueSharePercent: binding.revenueSharePercent } : {}),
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

export async function ensureNoActiveLockOverlap(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  startDate: Date,
  endDate: Date,
  excludeLockId?: string
) {
  const activeLock = await tx.vehicleLock.findFirst({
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
    throw createHttpError(409, '所选时段内车辆已被锁定，请调整起止时间')
  }
}

function parseDateOnlyOrThrow(value: string, fieldName: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createHttpError(400, `${fieldName} 须使用 YYYY-MM-DD 格式`)
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || toUtcDateKey(date) !== value) {
    throw createHttpError(400, `${fieldName} 日期无效`)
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
  const start = parseDateOnlyOrThrow(startDate, '开始日期')
  const end = parseDateOnlyOrThrow(endDate, '结束日期')

  if (end < start) {
    throw createHttpError(400, '结束日期不能早于开始日期')
  }

  if (end.getTime() - start.getTime() >= 62 * 86400000) {
    throw createHttpError(400, '日历最多可查询 62 天')
  }

  const dates: Array<{ key: string; start: Date; endExclusive: Date }> = []
  for (let cursor = new Date(start); cursor <= end; cursor = addUtcDays(cursor, 1)) {
    dates.push({
      key: toUtcDateKey(cursor),
      start: new Date(cursor),
      endExclusive: addUtcDays(cursor, 1)
    })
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

export async function buildVehicleInventoryCalendarPayload(
  db: Prisma.TransactionClient,
  query: z.infer<typeof inventoryCalendarQuerySchema>,
  allowedVehicles: Prisma.VehicleWhereInput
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

  const where = { AND: [baseWhere, allowedVehicles] }
  const vehicles = await db.vehicle.findMany({
    where,
    include: {
      brandModelProfile: true,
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
        db.order.findMany({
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
        db.vehicleLock.findMany({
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
        db.vehicleTransferRecord.findMany({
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
      rentalBasePriceCents: vehicle.brandModelProfile?.rentalBasePriceCents ?? 0,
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
  if (body.brandModelProfileId !== undefined) data.brandModelProfileId = body.brandModelProfileId
  assignStringField(data, 'brand', body.brand, { nullable: false })
  assignStringField(data, 'model', body.model, { nullable: false })
  assignStringField(data, 'vehicleType', body.vehicleType, { nullable: false })
  assignStringField(data, 'transmission', body.transmission, { nullable: false })
  assignStringField(data, 'fuelType', body.fuelType, { nullable: false })
  if (body.richContent !== undefined) data.richContent = body.richContent as Prisma.InputJsonValue
  assignStringField(data, 'image', body.image, { nullable: false })
  assignStringField(data, 'licensePlate', body.licensePlate, { nullable: true })
  assignStringField(data, 'sourceType', body.sourceType, { nullable: false })
  assignStringField(data, 'sourceOwnerId', body.sourceOwnerId, { nullable: true })
  if (body.cooperationTerms !== undefined) data.cooperationTerms = body.cooperationTerms ?? Prisma.DbNull
  assignDateField(data, 'intakeAt', body.intakeAt)
  if (body.businessForms) data.businessForms = [...new Set(body.businessForms)]
  assignStringField(data, 'operationCertificateNo', body.operationCertificateNo, { nullable: true })
  assignStringField(data, 'insuranceStatus', body.insuranceStatus, { nullable: true })
  assignStringField(data, 'adminNotes', body.adminNotes, { nullable: true })
  assignStringField(data, 'telematicsProvider', body.telematicsProvider, { nullable: true })
  assignStringField(data, 'telematicsDeviceId', body.telematicsDeviceId, { nullable: true })
  assignStringField(data, 'telematicsBindingStatus', body.telematicsBindingStatus, { nullable: false })
  assignDateField(data, 'insuranceExpireAt', body.insuranceExpireAt)
  assignDateField(data, 'inspectionExpireAt', body.inspectionExpireAt)
  assignDateField(data, 'nextMaintenanceAt', body.nextMaintenanceAt)
  assignDateField(data, 'telematicsActivatedAt', body.telematicsActivatedAt)
  assignDateField(data, 'telematicsLastEventAt', body.telematicsLastEventAt)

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

  if (body.parameters !== undefined) data.parameters = body.parameters as Prisma.InputJsonValue
  if (body.dimensions !== undefined) data.dimensions = body.dimensions ?? {}

  return data
}

function buildVehicleCreateData(body: z.infer<typeof createVehicleSchema>): Prisma.VehicleUncheckedCreateInput {
  return {
    id: body.id || `vehicle_${vehicleIdGenerator()}`,
    businessForms: [...new Set(body.businessForms)],
    storeId: body.storeId,
    name: body.name,
    brand: body.brand,
    model: body.model,
    vehicleType: body.vehicleType,
    status: body.status,
    seats: body.seats ?? 0,
    beds: body.beds ?? 0,
    transmission: body.transmission ?? '',
    fuelType: body.fuelType ?? '',
    richContent: body.richContent ?? emptyRichContent(),
    image: body.image ?? body.images?.[0] ?? '',
    images: body.images ?? [],
    features: body.features ?? [],
    parameters: body.parameters as Prisma.InputJsonValue ?? {},
    dimensions: body.dimensions ?? {},
    tags: body.tags ?? [],
    licensePlate: body.licensePlate,
    sourceType: body.sourceType || 'self_operated',
    sourceOwnerId: body.sourceOwnerId || null,
    cooperationTerms: body.cooperationTerms ?? Prisma.DbNull,
    intakeAt: parseDateOrThrow(body.intakeAt, 'intakeAt'),
    operationCertificateNo: body.operationCertificateNo || null,
    insuranceStatus: body.insuranceStatus || null,
    insuranceExpireAt: parseDateOrThrow(body.insuranceExpireAt, 'insuranceExpireAt'),
    inspectionExpireAt: parseDateOrThrow(body.inspectionExpireAt, 'inspectionExpireAt'),
    nextMaintenanceAt: parseDateOrThrow(body.nextMaintenanceAt, 'nextMaintenanceAt'),
    adminNotes: body.adminNotes || null,
    telematicsProvider: body.telematicsProvider || null,
    telematicsDeviceId: body.telematicsDeviceId || null,
    telematicsBindingStatus: body.telematicsBindingStatus || 'unbound',
    telematicsActivatedAt: parseDateOrThrow(body.telematicsActivatedAt, 'telematicsActivatedAt'),
    telematicsLastEventAt: parseDateOrThrow(body.telematicsLastEventAt, 'telematicsLastEventAt')
  }
}

export async function createVehicleFromProfile(
  app: FastifyInstance,
  actorId: string,
  body: z.infer<typeof createVehicleSchema>,
  completeIntake?: (tx: Prisma.TransactionClient, vehicle: Prisma.VehicleGetPayload<{ include: typeof vehicleInclude }>) => Promise<void>
) {
  const vehicleId = body.id || `vehicle_${vehicleIdGenerator()}`
  return saveVehicleRichContentMedia({
    app, actorId, ownerType: 'vehicle', ownerId: vehicleId, galleryUrls: body.images, coverUrl: body.image, archiveTitle: body.model, archiveModelId: body.brandModelProfileId,
    sessionIds: body.mediaUploadSessionIds, richContent: body.richContent ?? emptyRichContent(),
    save: async (tx, content, images, cover) => {
      const profile = await tx.brandModelProfile.findUnique({ where: { id: body.brandModelProfileId } })
      if (!profile || profile.status !== 'active') throw createHttpError(409, '品牌型号资料不存在或已停用')
      const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase()
      if (normalize(profile.brand) !== normalize(body.brand) || normalize(profile.model) !== normalize(body.model) || profile.vehicleType !== body.vehicleType) {
        throw createHttpError(409, '车辆品牌型号与所选资料不一致，请重新选择或清除资料关联')
      }
      const inherited = inheritVehicleSpecification({ ...body, transmission: body.transmission ?? undefined, fuelType: body.fuelType ?? undefined }, {
        seats: profile.seats, beds: profile.beds, transmission: profile.transmission, fuelType: profile.fuelType,
        features: Array.isArray(profile.features) ? profile.features.filter((item): item is string => typeof item === 'string') : [],
        parameters: profile.parameters && typeof profile.parameters === 'object' && !Array.isArray(profile.parameters) ? profile.parameters : {},
        dimensions: profile.dimensions && typeof profile.dimensions === 'object' && !Array.isArray(profile.dimensions) ? profile.dimensions as { lengthMm?: number; widthMm?: number; heightMm?: number } : {}
      })
      const merged = { ...body, images, image: cover, id: vehicleId, richContent: content, ...inherited, parameters: inherited.parameters ?? {}, features: inherited.features ?? [], dimensions: inherited.dimensions ?? {} }
      const created = await tx.vehicle.create({ data: { ...buildVehicleCreateData(merged), brandModelProfileId: profile.id }, include: vehicleInclude })
      await syncVehicleSourceBinding(tx, { vehicleId, sourceType: body.sourceType, sourceOwnerId: body.sourceOwnerId ?? undefined, plateNumber: body.licensePlate })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.create', actorId, targetType: 'vehicle', targetId: vehicleId,
        reason: body.reason, after: toAuditVehicleSnapshot(created) as Prisma.InputJsonValue, metadata: { brandModelProfileId: profile.id } } })
      await completeIntake?.(tx, created)
      return created
    }
  })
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

  registerVehicleAssetUpload(app, async (request, id) => {
    ensurePcAdminUser(request)
    const vehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage', targetType: 'vehicle', targetId: id,
      storeId: vehicle.storeId, organizationId: vehicle.store.cityId
    })
    return { id }
  })
  registerRemainingVehicleRoutes(app)
}

export function registerVehicleAssetUpload(app: FastifyInstance, authorize: (request: FastifyRequest, id: string) => Promise<Prisma.VehicleWhereInput>, galleryOnly = false) {
  app.post('/v1/vehicles/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const where = await authorize(request, id)
    const purpose = z.object({
      purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery')
    }).parse(request.query).purpose
    if (galleryOnly && purpose !== 'cover' && purpose !== 'gallery') throw createHttpError(400, '请选择封面或轮播图用途')

    const vehicle = await app.prisma.vehicle.findFirstOrThrow({ where, select: { model: true, brandModelProfileId: true } })
    const uploaded = await persistMultipartUpload(app, request, `vehicle-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: vehicle.brandModelProfileId ? 'vehicle-models' : 'vehicles', ownerId: vehicle.brandModelProfileId ?? id, title: vehicle.model },
      mediaOnly: true,
      maxBytes: 100 * 1024 * 1024,
      imageOnly: purpose !== 'video',
      mediaDescriptor: { domain: 'vehicles', entityId: id, purpose, visibility: 'public' }
    })
    if (purpose === 'video' && !uploaded.mimeType.startsWith('video/')) {
      await uploaded.cleanup?.()
      throw createHttpError(400, '视频用途仅支持 MP4 或 MOV 视频')
    }

    try {
      const result = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.vehicle.findFirst({ where, select: { images: true, image: true } })
        if (!current) throw createHttpError(404, '未找到可维护的车辆')
        const currentImages = Array.isArray(current.images) ? current.images.filter((item): item is string => typeof item === 'string') : []
        const nextImages = ['cover', 'gallery'].includes(purpose) ? [...new Set([...currentImages, uploaded.url])].slice(-5) : currentImages
        const saved = ['cover', 'gallery'].includes(purpose)
          ? await tx.vehicle.update({ where: { id }, data: { images: nextImages, ...(purpose === 'cover' ? { image: uploaded.url } : {}) }, select: { images: true, image: true } })
          : current
        await tx.fileAssetReference.createMany({ data: [{
          assetId: uploaded.id, ownerType: 'vehicle', ownerId: id,
          field: ['detail', 'video'].includes(purpose) ? 'richContent' : 'images', purpose,
          sort: ['detail', 'video'].includes(purpose) ? 0 : Math.max(0, nextImages.indexOf(uploaded.url)), visibility: 'public'
        }], skipDuplicates: true })
        return saved
      })
      return success({ assetId: uploaded.id, url: uploaded.url, purpose, vehicle: result })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], '车辆媒体保存失败且 OSS 补偿清理失败')
      }
      throw error
    }
  })

}

function requireCooperationTermsEnabled() {
  if (!vehicleCooperationTermsEnabled()) throw createHttpError(503, '车辆合作方式尚未开放')
}

function registerRemainingVehicleRoutes(app: FastifyInstance) {
  // 运营与退役附件属于车辆私有媒体；先按车辆稳定 ID 上传，保存记录时再按运营记录 ID 建立引用。
  app.post('/v1/vehicles/:id/operation-assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const vehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage', targetType: 'vehicle', targetId: id,
      storeId: vehicle.storeId, organizationId: vehicle.store.cityId
    })
    const uploaded = await persistMultipartUpload(app, request, `vehicle-operation-${id}`, {
      mediaOnly: true,
      maxBytes: 100 * 1024 * 1024,
      mediaDescriptor: { domain: 'vehicles', entityId: id, purpose: 'attachment', visibility: 'private' }
    })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })

  app.get('/v1/vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listVehiclesQuerySchema.parse(request.query)
    if (query.cooperationMode) requireCooperationTermsEnabled()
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

  app.post('/v1/vehicles/cooperation-terms/apply', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    requireCooperationTermsEnabled()
    const { vehicleIds, cooperationTerms } = z.object({
      vehicleIds: z.array(z.string().trim().min(1)).min(1).max(100),
      cooperationTerms: vehicleCooperationTermsSchema
    }).strict().parse(request.body)
    const scope = await getAdminDataScope(app, request)
    const ids = [...new Set(vehicleIds)].sort()
    const vehicles = await app.prisma.vehicle.findMany({ where: { id: { in: ids } }, include: { store: true } })
    if (vehicles.length !== ids.length) throw createHttpError(404, '部分车辆不存在')
    for (const vehicle of vehicles) {
      await ensureAdminStoreScope(app, request, scope, {
        actionCode: 'vehicles.manage', targetType: 'vehicle', targetId: vehicle.id,
        storeId: vehicle.storeId, organizationId: vehicle.store.cityId
      })
    }
    await app.prisma.$transaction(async tx => {
      for (const id of ids) {
        const vehicle = vehicles.find(item => item.id === id)!
        if (vehicle.sourceType !== 'partner' || !vehicle.sourceOwnerId) throw createHttpError(400, '只能向已绑定合作方的车辆套用合作方式')
        await validateVehicleSourceOwner(tx, 'partner', vehicle.sourceOwnerId)
        const result = await tx.vehicle.updateMany({
          where: { id, sourceType: 'partner', sourceOwnerId: vehicle.sourceOwnerId, storeId: vehicle.storeId },
          data: { cooperationTerms }
        })
        if (result.count !== 1) throw createHttpError(409, '车辆来源或门店已变化，请刷新后重试')
        await tx.adminAuditLog.create({ data: {
          module: 'vehicles', action: 'vehicles.cooperation-terms.apply', actorId: request.user.sub,
          targetType: 'vehicle', targetId: id, after: cooperationTerms
        } })
      }
    })
    return success({ updatedCount: ids.length })
  })

  app.get('/v1/vehicles/source-owners', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const query = sourceOwnersQuerySchema.parse(request.query)
    const keyword = query.keyword || undefined
    const types: Array<'hosting' | 'agency' | 'partner'> = query.type ? [query.type] : ['hosting', 'agency', 'partner']
    const ownerGroups: Array<{ type: SourceOwner['type']; total: number; owners: SourceOwner[] }> = await Promise.all(types.map(async type => {
      if (type === 'hosting') {
        const where: Prisma.AccountWhereInput = {
          status: 'active',
          userType: 'customer',
          ...(keyword ? { OR: [{ nickname: { contains: keyword } }, { phone: { contains: keyword } }] } : {})
        }
        const [total, items] = await Promise.all([
          app.prisma.account.count({ where }),
          app.prisma.account.findMany({ where, select: { id: true, nickname: true, phone: true }, orderBy: [{ nickname: 'asc' }, { id: 'asc' }], skip: query.type ? (query.page - 1) * query.pageSize : 0, take: query.type ? query.pageSize : 2000 })
        ])
        return { type, total, owners: items.map<SourceOwner>(item => ({ id: item.id, type, label: `${item.nickname || '未命名车主'}${item.phone ? ` · ${item.phone}` : ''}` })) }
      }
      const where: Prisma.CooperationPartnerWhereInput = {
        status: 'active',
        AND: requiredVehicleSourceRoles(type).map(role => ({ roles: { some: { status: 'active', role } } })),
        ...(keyword ? { OR: [{ name: { contains: keyword } }, { partnerNo: { contains: keyword } }] } : {})
      }
      const [total, items] = await Promise.all([
        app.prisma.cooperationPartner.count({ where }),
        app.prisma.cooperationPartner.findMany({ where, select: { id: true, name: true, partnerNo: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: query.type ? (query.page - 1) * query.pageSize : 0, take: query.type ? query.pageSize : 2000 })
      ])
      return { type, total, owners: items.map<SourceOwner>(item => ({ id: item.id, type, label: `${item.name} · ${item.partnerNo}` })) }
    }))
    const allOwners: SourceOwner[] = ownerGroups.flatMap(group => group.owners)
    allOwners.sort((left, right) => left.label.localeCompare(right.label, 'zh-CN') || left.id.localeCompare(right.id))
    const owners = query.type ? allOwners : allOwners.slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
    const total = query.type ? ownerGroups[0]?.total ?? 0 : ownerGroups.reduce((sum, group) => sum + group.total, 0)
    return success({ owners, pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total }) })
  })

  app.post('/v1/vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createVehicleSchema.parse(request.body)
    if (body.cooperationTerms !== undefined) requireCooperationTermsEnabled()
    if (body.cooperationTerms && body.sourceType !== 'partner') throw createHttpError(400, '仅合作供车可填写合作方式')
    if (vehicleCooperationTermsEnabled() && body.sourceType === 'hosting' && !body.sourceOwnerId) throw createHttpError(400, '请选择托管车主')
    const scope = await getAdminDataScope(app, request)
    const store = await ensureStoreExists(app, body.storeId)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage',
      targetType: 'store',
      targetId: body.storeId,
      storeId: store.id,
      organizationId: store.cityId
    })

    const vehicle = await createVehicleFromProfile(app, request.user.sub, body)

    return success(await toVehicleListItem(app, vehicle))
  })

  app.get('/v1/vehicles/inventory-calendar', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = inventoryCalendarQuerySchema.parse(request.query)
    const scope = await getAdminDataScope(app, request)

    return success(await buildVehicleInventoryCalendarPayload(app.prisma, query, applyAdminStoreScopeToWhere<Prisma.VehicleWhereInput>({}, scope)))
  })

  app.get('/v1/vehicles/:id/acceptance-history', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    await ensureAdminActionPermission(app, request, 'fulfillment.dispatch')
    if (process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') throw createHttpError(503, '统一验收尚未启用')
    const { id } = request.params as { id: string }
    const { page } = z.object({ page: z.coerce.number().int().min(1).max(1000000).default(1) }).parse(request.query)
    const vehicle = await findVehicleOrThrow(app, id)
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, {
      actionCode: 'vehicles.manage', targetType: 'vehicle', targetId: id,
      storeId: vehicle.storeId, organizationId: vehicle.store.cityId
    })
    if (scope.type === 'store' && !scope.storeId) throw createHttpError(403, '员工未绑定门店')
    const taskScope: Prisma.FulfillmentTaskWhereInput = {}
    if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') {
      taskScope.cooperationServiceId = null
      taskScope.NOT = { intake: { scene: 'cooperation_service' } }
    }
    const legacySnapshot: Prisma.FulfillmentTaskLogWhereInput = {
      metadata: { path: '$.snapshot', equals: Prisma.AnyNull }
    }
    const where: Prisma.FulfillmentTaskLogWhereInput = {
      action: 'acceptance_frozen',
      task: taskScope,
      OR: [
        { metadata: { path: '$.snapshot.context.vehicleId', equals: id } },
        { task: { intake: { vehicleId: id } } },
        { ...legacySnapshot, task: { completionResult: { metrics: { path: '$.vehicleId', equals: id } } } }
      ]
    }
    if (scope.storeId) {
      const storeId = scope.storeId
      taskScope.OR = [
        { intake: { storeId } },
        { cooperationService: { storeId } },
        { taskType: 'pickup', order: { pickupStoreId: storeId } },
        { taskType: 'return', order: { returnStoreId: storeId } },
        { hostingOwnerCarApplication: { storeId } }
      ]
      where.AND = { OR: [legacySnapshot, { metadata: { path: '$.snapshot.context.storeId', equals: storeId } }] }
    }
    const pageSize = 10
    const logs = await app.prisma.fulfillmentTaskLog.findMany({
      where,
      select: {
        id: true, taskId: true, createdAt: true, metadata: true,
        task: { select: { taskNo: true, taskType: true, intake: { select: { scene: true } } } }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize + 1
    })
    const items = logs.slice(0, pageSize).flatMap(log => {
      const meta = log.metadata
      if (!meta || typeof meta !== 'object' || Array.isArray(meta) || typeof meta.version !== 'number') return []
      return [{
        id: log.id, taskId: log.taskId, taskNo: log.task.taskNo, version: meta.version,
        actionLabel: acceptanceActionLabel(log.task.intake?.scene ?? log.task.taskType), frozenAt: log.createdAt
      }]
    })
    return success({ hasMore: logs.length > pageSize, items })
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
    if (body.cooperationTerms !== undefined) requireCooperationTermsEnabled()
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
    if (body.brandModelProfileId !== undefined || body.brand !== undefined || body.model !== undefined || body.vehicleType !== undefined) {
      const profileId = body.brandModelProfileId ?? beforeVehicle.brandModelProfileId
      const profile = profileId ? await app.prisma.brandModelProfile.findUnique({ where: { id: profileId } }) : null
      if (!profile || profile.status !== 'active') throw createHttpError(409, '请选择已启用的品牌型号')
      const same = (left: string, right: string) => left.normalize('NFKC').trim().toLowerCase() === right.normalize('NFKC').trim().toLowerCase()
      if (!same(body.brand ?? (body.brandModelProfileId ? profile.brand : beforeVehicle.brand), profile.brand) || !same(body.model ?? (body.brandModelProfileId ? profile.model : beforeVehicle.model), profile.model) || (body.vehicleType ?? (body.brandModelProfileId ? profile.vehicleType : beforeVehicle.vehicleType)) !== profile.vehicleType) {
        throw createHttpError(409, '车辆品牌、型号和车型必须与所选品牌型号一致')
      }
      if (body.brandModelProfileId) {
        data.brand = profile.brand
        data.model = profile.model
        data.vehicleType = profile.vehicleType
      }
    }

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

    if (Object.keys(data).length === 0 && !body.mediaUploadSessionIds?.length) {
      throw createHttpError(400, 'vehicle profile update payload is empty')
    }

    await saveVehicleRichContentMedia({
        app, actorId: request.user.sub, ownerType: 'vehicle', ownerId: id,
        galleryUrls: body.images, coverUrl: body.image, archiveTitle: body.model ?? beforeVehicle.model, archiveModelId: body.brandModelProfileId ?? beforeVehicle.brandModelProfileId,
        sessionIds: body.mediaUploadSessionIds, richContent: (body.richContent ?? beforeVehicle.richContent ?? emptyRichContent()) as z.infer<typeof richContentSchema>,
        save: async (tx, content, images, cover) => {
          const [current] = await tx.$queryRaw<Array<{ sourceType: string; sourceOwnerId: string | null; licensePlate: string | null }>>`
            SELECT sourceType, sourceOwnerId, licensePlate FROM Vehicle WHERE id = ${id} FOR UPDATE
          `
          if (!current) throw createHttpError(404, '车辆不存在')
          if ((body.sourceType !== undefined || body.sourceOwnerId !== undefined) &&
              (current.sourceType !== beforeVehicle.sourceType || current.sourceOwnerId !== beforeVehicle.sourceOwnerId)) {
            throw createHttpError(409, '车辆来源已变化，请刷新车辆资料后重试')
          }
          const sourceType = body.sourceType ?? current.sourceType
          const sourceOwnerId = body.sourceOwnerId === undefined ? current.sourceOwnerId : body.sourceOwnerId
          if (body.cooperationTerms && sourceType !== 'partner') throw createHttpError(400, '仅合作供车可填写合作方式')
          if (vehicleCooperationTermsEnabled() && sourceType === 'hosting' && !sourceOwnerId) throw createHttpError(400, '请选择托管车主')
          if (body.cooperationTerms && !sourceOwnerId) throw createHttpError(400, '请先到合作服务建立档案并绑定合作方')
          const sourceChanged = sourceType !== current.sourceType || sourceOwnerId !== current.sourceOwnerId
          const updated = await tx.vehicle.update({ where: { id }, data: {
            ...(sourceChanged ? { cooperationTerms: Prisma.DbNull } : {}),
            ...data, ...(body.images ? { images } : {}), ...(cover !== undefined ? { image: cover ?? '' } : {}), ...(body.richContent !== undefined || body.mediaUploadSessionIds?.length ? { richContent: content as Prisma.InputJsonValue } : {})
          }, include: { store: true } })
          if (updated.sourceType !== current.sourceType || updated.sourceOwnerId !== current.sourceOwnerId) {
            await syncVehicleSourceBinding(tx, {
              vehicleId: id,
              sourceType: updated.sourceType,
              sourceOwnerId: updated.sourceOwnerId ?? undefined,
              plateNumber: updated.licensePlate ?? '',
              storeName: updated.store.name
            })
          } else if (updated.licensePlate !== current.licensePlate) {
            await tx.hostingVehicleBinding.updateMany({ where: { vehicleId: id, status: { not: 'terminated' } }, data: { plateNumber: updated.licensePlate ?? '' } })
          }
          return updated
        }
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

    const lock = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${id} FOR UPDATE`
      await ensureNoActiveLockOverlap(tx, id, startDate, endDate)
      return tx.vehicleLock.create({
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

    const record = await app.prisma.$transaction(tx => createVehicleOperation(tx, id, request.user.sub, body, occurredAt))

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

    const { updated, record } = await app.prisma.$transaction(tx => retireVehicle(tx, id, request.user.sub, body, occurredAt))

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
