import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { success } from '../lib/response.js'
import { WALLET_WITHDRAWAL_PENDING_STATUSES } from '../services/wallet-service.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const assetIdAlphabet = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)

const TASK_TYPE_DEFINITIONS = [
  { code: 'pickup', name: '取车交付记录' },
  { code: 'return', name: '还车回收记录' },
  { code: 'hosting_verify', name: '自有车现场核验' },
  { code: 'incident_followup', name: '异常跟进记录' },
  { code: 'repair', name: '维修处理记录' },
  { code: 'cleaning', name: '整备清洁' },
  { code: 'maintenance', name: '维修保养' },
  { code: 'inspection', name: '巡检记录' }
] as const

const INCIDENT_TASK_TYPES = new Set(['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection'])

const HOSTING_VERIFY_CHECKLIST = [
  {
    code: 'exterior',
    label: '外观核验',
    copy: '拍摄车头、车尾、两侧、里程和油电状态，确保图片清晰可追溯。',
    required: true
  },
  {
    code: 'certificate',
    label: '证件与身份',
    copy: '核对行驶证、车主身份和车辆授权材料。',
    required: true
  },
  {
    code: 'cabin_equipment',
    label: '车厢与设备',
    copy: '记录车厢状态、电池、水电和缺失配件，异常必须备注。',
    required: true
  },
  {
    code: 'vin_signature',
    label: 'VIN 与签字确认',
    copy: '当前仅提示现场人员核对 VIN 与签字材料，正式 VIN 入库、电子签名和合同归档仍属后续节点。',
    required: true
  }
] as const

const TASK_STATUS_DEFINITIONS = [
  { code: 'pending', name: '待接单' },
  { code: 'accepted', name: '已接单' },
  { code: 'in_progress', name: '处理中' },
  { code: 'completed', name: '已完成' },
  { code: 'cancelled', name: '已取消' }
] as const

const ORDER_STATUS_DEFINITIONS = [
  { code: 'pending', name: '待支付' },
  { code: 'paid', name: '已支付' },
  { code: 'confirmed', name: '已确认' },
  { code: 'ready', name: '待取车' },
  { code: 'in_use', name: '使用中' },
  { code: 'completed', name: '已完成' },
  { code: 'cancelled', name: '已取消' },
  { code: 'refunded', name: '已退款' }
] as const

const TASK_TYPE_NAMES = new Map<string, string>(TASK_TYPE_DEFINITIONS.map((item) => [item.code, item.name]))
const TASK_STATUS_NAMES = new Map<string, string>(TASK_STATUS_DEFINITIONS.map((item) => [item.code, item.name]))
const ORDER_STATUS_NAMES = new Map<string, string>(ORDER_STATUS_DEFINITIONS.map((item) => [item.code, item.name]))

const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const
const MOBILE_ADMIN_USER_TYPE = 'mobile_admin'

const createTaskSchema = z.object({
  orderNo: z.string().trim().min(1),
  taskType: z.enum(['pickup', 'return', 'incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection']),
  assigneeId: z.string().trim().min(1).optional(),
  dueAt: z.string().trim().min(1).optional()
})

const assignTaskSchema = z.object({
  assigneeId: z.string().trim().min(1),
  dueAt: z.string().trim().min(1).optional()
})

const listTasksSchema = z.object({
  status: z.string().trim().min(1).optional(),
  taskType: z.string().trim().min(1).optional(),
  orderNo: z.string().trim().min(1).optional(),
  domain: z.enum(['all', 'rental', 'hosting']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const urlStringSchema = z.string().trim().url()

const completionChecklistItemSchema = z.object({
  code: z.string().trim().min(1).max(80),
  label: z.string().trim().max(120).optional(),
  passed: z.boolean().optional(),
  result: z.string().trim().max(60).optional(),
  remark: z.string().trim().max(500).optional(),
  attachments: z.array(urlStringSchema).default([])
}).passthrough()

const completionIssueSchema = z.object({
  code: z.string().trim().min(1).max(80),
  severity: z.string().trim().max(40).optional(),
  resolved: z.boolean().optional(),
  remark: z.string().trim().max(500).optional(),
  attachments: z.array(urlStringSchema).default([])
}).passthrough()

const completionResultSchema = z.object({
  resultType: z.string().trim().min(1).max(60).default('normal'),
  summary: z.string().trim().max(500).optional(),
  mileage: z.coerce.number().int().min(0).optional(),
  costCents: z.coerce.number().int().min(0).default(0),
  checklist: z.array(completionChecklistItemSchema).default([]),
  metrics: z.record(z.unknown()).default({}),
  attachments: z.array(urlStringSchema).default([]),
  issueReports: z.array(completionIssueSchema).default([])
}).passthrough()

const assetIntakeSchema = z.object({
  vin: z.string().trim().min(5).max(40).transform((value) => value.toUpperCase()),
  licensePlate: z.string().trim().min(1).max(40),
  vehicleName: z.string().trim().min(1).max(120).optional(),
  brand: z.string().trim().min(1).max(80).optional(),
  model: z.string().trim().min(1).max(80).optional(),
  vehicleStatus: z.enum(['available', 'maintenance', 'inactive']).default('available'),
  dailyPriceCents: z.coerce.number().int().min(0).optional(),
  seats: z.coerce.number().int().min(0).optional(),
  beds: z.coerce.number().int().min(0).optional(),
  transmission: z.string().trim().min(1).max(40).optional(),
  fuelType: z.string().trim().min(1).max(40).optional(),
  image: urlStringSchema.optional(),
  photos: z.array(urlStringSchema).default([]),
  signatureAssetUrl: urlStringSchema,
  contractNo: z.string().trim().min(1).max(80),
  contractFileUrl: urlStringSchema,
  contractSignedAt: z.string().trim().min(1).optional(),
  contractStartDate: z.string().trim().min(1).optional(),
  contractEndDate: z.string().trim().min(1).optional(),
  revenueSharePercent: z.coerce.number().int().min(0).max(100).optional(),
  operationCertificateNo: z.string().trim().max(80).optional(),
  insuranceStatus: z.string().trim().max(120).optional(),
  insuranceExpireAt: z.string().trim().min(1).optional(),
  inspectionExpireAt: z.string().trim().min(1).optional(),
  nextMaintenanceAt: z.string().trim().min(1).optional()
})

type CompletionResultInput = z.infer<typeof completionResultSchema>
type AssetIntakeInput = z.infer<typeof assetIntakeSchema>

const updateTaskStatusSchema = z.object({
  status: z.enum(['accepted', 'in_progress', 'completed', 'cancelled']),
  note: z.string().trim().max(200).optional(),
  completionResult: completionResultSchema.optional(),
  assetIntake: assetIntakeSchema.optional()
})

const taskInclude = {
  order: {
    include: {
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  hostingOwnerCarApplication: {
    include: {
      city: true,
      store: true
    }
  },
  assignee: true,
  completionResult: true
} satisfies Prisma.FulfillmentTaskInclude

type TaskWithRelations = Prisma.FulfillmentTaskGetPayload<{
  include: typeof taskInclude
}>

type OrderBackedTask = TaskWithRelations & {
  order: NonNullable<TaskWithRelations['order']>
}

type OwnerCarVerificationTask = TaskWithRelations & {
  hostingOwnerCarApplication: NonNullable<TaskWithRelations['hostingOwnerCarApplication']>
}

function isOwnerCarVerificationTask(task: TaskWithRelations): task is OwnerCarVerificationTask {
  return task.taskType === 'hosting_verify' && Boolean(task.hostingOwnerCarApplication)
}

function requireOrderBackedTask(task: TaskWithRelations): OrderBackedTask {
  if (!task.order) {
    throw createHttpError(500, 'order-backed task is missing order')
  }

  return task as OrderBackedTask
}

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function createHttpError(statusCode: number, message: string) {
  const error = new Error(message) as Error & { statusCode: number }
  error.statusCode = statusCode
  return error
}

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw createHttpError(403, 'pc admin permission required')
  }
}

function ensureOpsUser(request: { user: { userType: string } }) {
  if (!['mobile_admin', 'pc_admin'].includes(request.user.userType)) {
    throw createHttpError(403, 'ops permission required')
  }
}

function buildOrderStatusPayload(status: string) {
  return {
    code: status,
    name: ORDER_STATUS_NAMES.get(status) ?? status
  }
}

function buildTaskStatusPayload(status: string) {
  return {
    code: status,
    name: TASK_STATUS_NAMES.get(status) ?? status
  }
}

function generateHostedVehicleId() {
  return `vehicle_hosted_${assetIdAlphabet()}`
}

function toStringArray(value: Prisma.JsonValue | null | undefined) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function toJsonArray(value: Prisma.JsonValue | null | undefined) {
  return Array.isArray(value) ? value : []
}

function toJsonObject(value: Prisma.JsonValue | null | undefined) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value
  }

  return {}
}

function parseDateTime(value?: string | null) {
  if (!value) {
    return null
  }

  const normalized = value.replace(' ', 'T')
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseAssetDate(value: string | undefined, fieldName: string) {
  if (!value) {
    return null
  }

  const parsed = parseDateTime(value)
  if (!parsed) {
    throw createHttpError(400, `${fieldName} is invalid`)
  }

  return parsed
}

function normalizeTaskStatus(status?: string) {
  if (!status) {
    return undefined
  }

  return TASK_STATUS_NAMES.has(status) ? status : undefined
}

function normalizeTaskType(taskType?: string) {
  if (!taskType) {
    return undefined
  }

  return TASK_TYPE_NAMES.has(taskType) ? taskType : undefined
}

function buildHostingDomainFilters(): Prisma.FulfillmentTaskWhereInput[] {
  return [
    {
      taskType: 'hosting_verify'
    },
    {
      order: {
        remarks: {
          startsWith: 'hosting-self-use:'
        }
      }
    },
    {
      order: {
        remarks: {
          startsWith: 'hosting-owner-car:'
        }
      }
    }
  ]
}

function hasWhereConditions(where: Prisma.FulfillmentTaskWhereInput) {
  return Object.keys(where).length > 0
}

function getTaskStore(task: OrderBackedTask) {
  return task.taskType === 'return' ? task.order.returnStore : task.order.pickupStore
}

function getOrderBackedTaskSource(task: OrderBackedTask) {
  if (INCIDENT_TASK_TYPES.has(task.taskType)) {
    return {
      sourceType: 'order_incident_task',
      sourceId: task.orderId
    }
  }

  return {
    sourceType: 'order',
    sourceId: task.orderId
  }
}

function toCompletionResultPayload(result: TaskWithRelations['completionResult']) {
  if (!result) {
    return null
  }

  return {
    id: result.id,
    taskId: result.taskId,
    taskType: result.taskType,
    resultType: result.resultType,
    status: result.status,
    summary: result.summary,
    costCents: result.costCents,
    checklist: toJsonArray(result.checklist),
    metrics: toJsonObject(result.metrics),
    attachments: toJsonArray(result.attachments),
    issueReports: toJsonArray(result.issueReports),
    assetIntake: result.assetIntake ?? null,
    createdById: result.createdById,
    createdAt: result.createdAt.toISOString(),
    updatedAt: result.updatedAt.toISOString()
  }
}

function toTaskPayload(task: TaskWithRelations) {
  if (task.taskType === 'hosting_verify') {
    if (!isOwnerCarVerificationTask(task)) {
      throw createHttpError(500, 'hosting verification task is missing owner-car application')
    }

    const application = task.hostingOwnerCarApplication
    const photos = Array.isArray(application.photos)
      ? application.photos.filter((item): item is string => typeof item === 'string')
      : []

    return {
      id: task.id,
      taskNo: task.taskNo,
      taskType: task.taskType,
      taskTypeName: TASK_TYPE_NAMES.get(task.taskType) ?? task.taskType,
      status: buildTaskStatusPayload(task.status),
      orderId: null,
      orderNo: null,
      orderStatus: null,
      vehicleId: null,
      vehicleName: null,
      storeId: application.storeId,
      storeName: application.store.name,
      pickupTime: null,
      returnTime: null,
      dueAt: task.dueAt?.toISOString() ?? null,
      assigneeId: task.assigneeId,
      assigneeName: task.assignee?.nickname ?? null,
      assigneePhone: task.assignee?.phone ?? null,
      applicationId: application.id,
      applicationNo: application.applicationNo,
      applicationType: 'hosting_owner_car',
      sourceType: 'hosting_owner_car_application',
      sourceId: application.id,
      contactName: application.ownerName,
      contactPhone: application.phone,
      cityId: application.cityId,
      cityName: application.city.name,
      licenseImage: application.licenseImage,
      photos,
      checklist: HOSTING_VERIFY_CHECKLIST,
      remarks: `hosting-owner-car:${application.applicationNo}`,
      note: task.lastNote,
      completionResult: toCompletionResultPayload(task.completionResult),
      acceptedAt: task.acceptedAt?.toISOString() ?? null,
      startedAt: task.startedAt?.toISOString() ?? null,
      completedAt: task.completedAt?.toISOString() ?? null,
      cancelledAt: task.cancelledAt?.toISOString() ?? null,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString()
    }
  }

  const orderTask = requireOrderBackedTask(task)
  const store = getTaskStore(orderTask)
  const source = getOrderBackedTaskSource(orderTask)

  return {
    id: orderTask.id,
    taskNo: orderTask.taskNo,
    taskType: orderTask.taskType,
    taskTypeName: TASK_TYPE_NAMES.get(orderTask.taskType) ?? orderTask.taskType,
    status: buildTaskStatusPayload(orderTask.status),
    orderId: orderTask.orderId,
    orderNo: orderTask.order.orderNo,
    orderStatus: buildOrderStatusPayload(orderTask.order.status),
    vehicleId: orderTask.order.vehicleId,
    vehicleName: orderTask.order.vehicle.name,
    storeId: store.id,
    storeName: store.name,
    pickupTime: orderTask.order.pickupTime.toISOString(),
    returnTime: orderTask.order.returnTime.toISOString(),
    dueAt: orderTask.dueAt?.toISOString() ?? null,
    assigneeId: orderTask.assigneeId,
    assigneeName: orderTask.assignee?.nickname ?? null,
    assigneePhone: orderTask.assignee?.phone ?? null,
    applicationId: null,
    applicationNo: null,
    applicationType: null,
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    contactName: orderTask.order.contactName,
    contactPhone: orderTask.order.contactPhone,
    remarks: orderTask.order.remarks,
    note: orderTask.lastNote,
    completionResult: toCompletionResultPayload(orderTask.completionResult),
    acceptedAt: orderTask.acceptedAt?.toISOString() ?? null,
    startedAt: orderTask.startedAt?.toISOString() ?? null,
    completedAt: orderTask.completedAt?.toISOString() ?? null,
    cancelledAt: orderTask.cancelledAt?.toISOString() ?? null,
    createdAt: orderTask.createdAt.toISOString(),
    updatedAt: orderTask.updatedAt.toISOString()
  }
}

function buildTaskWhere(
  query: z.infer<typeof listTasksSchema>,
  baseWhere: Prisma.FulfillmentTaskWhereInput = {}
): Prisma.FulfillmentTaskWhereInput {
  const conditions: Prisma.FulfillmentTaskWhereInput[] = []
  if (hasWhereConditions(baseWhere)) {
    conditions.push(baseWhere)
  }

  const normalizedStatus = normalizeTaskStatus(query.status)
  if (query.status && !normalizedStatus) {
    return {
      id: '__not_exists__'
    }
  }

  const normalizedTaskType = normalizeTaskType(query.taskType)
  if (query.taskType && !normalizedTaskType) {
    return {
      id: '__not_exists__'
    }
  }

  if (normalizedStatus) {
    conditions.push({
      status: normalizedStatus
    })
  }

  if (normalizedTaskType) {
    conditions.push({
      taskType: normalizedTaskType
    })
  }

  if (query.orderNo) {
    conditions.push({
      order: {
        orderNo: query.orderNo
      }
    })
  }

  if (query.domain === 'hosting') {
    conditions.push({
      OR: buildHostingDomainFilters()
    })
  }

  if (query.domain === 'rental') {
    conditions.push({
      NOT: {
        OR: buildHostingDomainFilters()
      }
    })
  }

  if (conditions.length === 0) {
    return {}
  }

  if (conditions.length === 1) {
    return conditions[0] ?? {}
  }

  return {
    AND: conditions
  }
}

async function findMobileAdminAssignee(assigneeId?: string) {
  if (!assigneeId) {
    return null
  }

  const assignee = await prisma.account.findUnique({
    where: { id: assigneeId }
  })

  if (!assignee || assignee.userType !== MOBILE_ADMIN_USER_TYPE) {
    throw createHttpError(404, 'mobile admin assignee not found')
  }

  return assignee
}

async function findOrderForTaskCreation(orderNo: string) {
  const order = await prisma.order.findUnique({
    where: { orderNo },
    include: {
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  })

  if (!order) {
    throw createHttpError(404, 'order not found')
  }

  return order
}

function assertTaskTypeMatchesOrder(
  orderStatus: string,
  taskType: 'pickup' | 'return' | 'incident_followup' | 'repair' | 'cleaning' | 'maintenance' | 'inspection'
) {
  if (taskType === 'pickup' && !['confirmed', 'ready'].includes(orderStatus)) {
    throw createHttpError(409, 'pickup handoff record can only be created for confirmed or ready orders')
  }

  if (taskType === 'return' && orderStatus !== 'in_use') {
    throw createHttpError(409, 'return handoff record can only be created for in-use orders')
  }

  if (
    ['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection'].includes(taskType) &&
    !['confirmed', 'ready', 'in_use', 'completed'].includes(orderStatus)
  ) {
    throw createHttpError(409, 'aftersale and turnaround tasks require confirmed, ready, in-use, or completed orders')
  }
}

async function findTaskOrThrow(taskId: string) {
  const task = await prisma.fulfillmentTask.findUnique({
    where: { id: taskId },
    include: taskInclude
  })

  if (!task) {
    throw createHttpError(404, 'task not found')
  }

  return task
}

async function createOrderStatusLog(
  tx: Prisma.TransactionClient,
  orderId: string,
  status: string,
  message: string
) {
  await tx.orderStatusLog.create({
    data: {
      orderId,
      status,
      message
    }
  })
}

function buildCompletionMetrics(completionResult?: CompletionResultInput) {
  return {
    ...(completionResult?.metrics ?? {}),
    ...(completionResult?.mileage !== undefined ? { mileage: completionResult.mileage } : {})
  }
}

async function writeTaskCompletionResult(
  tx: Prisma.TransactionClient,
  task: TaskWithRelations,
  input: {
    completionResult?: CompletionResultInput
    assetIntake?: Prisma.InputJsonValue
    operatorId: string
  }
) {
  if (!input.completionResult && !input.assetIntake) {
    return
  }

  const completionResult = input.completionResult
  const data: Prisma.FulfillmentTaskCompletionResultUncheckedUpdateInput = {
    taskType: task.taskType,
    resultType: completionResult?.resultType ?? 'normal',
    status: task.status,
    summary: completionResult?.summary ?? null,
    costCents: completionResult?.costCents ?? 0,
    checklist: (completionResult?.checklist ?? []) as Prisma.InputJsonValue,
    metrics: buildCompletionMetrics(completionResult) as Prisma.InputJsonValue,
    attachments: (completionResult?.attachments ?? []) as Prisma.InputJsonValue,
    issueReports: (completionResult?.issueReports ?? []) as Prisma.InputJsonValue,
    createdById: input.operatorId,
    ...(input.assetIntake ? { assetIntake: input.assetIntake } : {})
  }

  await tx.fulfillmentTaskCompletionResult.upsert({
    where: {
      taskId: task.id
    },
    create: {
      taskId: task.id,
      ...data
    } as Prisma.FulfillmentTaskCompletionResultUncheckedCreateInput,
    update: data
  })
}

async function syncHostingAssetIntake(
  tx: Prisma.TransactionClient,
  task: TaskWithRelations,
  assetIntake: AssetIntakeInput
) {
  if (!isOwnerCarVerificationTask(task)) {
    throw createHttpError(409, 'hosting asset intake can only be submitted for hosting verification tasks')
  }

  const application = task.hostingOwnerCarApplication
  const applicationPhotos = toStringArray(application.photos)
  const vehicleImages = assetIntake.photos.length > 0
    ? assetIntake.photos
    : applicationPhotos.length > 0
      ? applicationPhotos
      : [assetIntake.image ?? application.licenseImage]
  const vehicleImage = assetIntake.image ?? vehicleImages[0] ?? application.licenseImage
  const contractSignedAt = parseAssetDate(assetIntake.contractSignedAt, 'contractSignedAt') ?? new Date()
  const contractStartDate = parseAssetDate(assetIntake.contractStartDate, 'contractStartDate')
  const contractEndDate = parseAssetDate(assetIntake.contractEndDate, 'contractEndDate')
  const insuranceExpireAt = parseAssetDate(assetIntake.insuranceExpireAt, 'insuranceExpireAt')
  const inspectionExpireAt = parseAssetDate(assetIntake.inspectionExpireAt, 'inspectionExpireAt')
  const nextMaintenanceAt = parseAssetDate(assetIntake.nextMaintenanceAt, 'nextMaintenanceAt')

  if (contractStartDate && contractEndDate && contractEndDate <= contractStartDate) {
    throw createHttpError(400, 'contractEndDate must be after contractStartDate')
  }

  const vehicleData = {
    storeId: application.storeId,
    name: assetIntake.vehicleName ?? `${assetIntake.brand ?? 'Owner'} ${assetIntake.model ?? assetIntake.vin}`,
    brand: assetIntake.brand ?? 'owner_hosted',
    model: assetIntake.model ?? 'owner_car',
    type: 'motorhome',
    status: assetIntake.vehicleStatus,
    dailyPrice: assetIntake.dailyPriceCents ?? 0,
    seats: assetIntake.seats ?? 0,
    beds: assetIntake.beds ?? 0,
    transmission: assetIntake.transmission ?? 'unknown',
    fuelType: assetIntake.fuelType ?? 'unknown',
    description: `owner-car hosting application ${application.applicationNo}`,
    image: vehicleImage,
    images: vehicleImages as Prisma.InputJsonValue,
    features: [] as Prisma.InputJsonValue,
    tags: ['owner_hosted', 'hosting'] as Prisma.InputJsonValue,
    licensePlate: assetIntake.licensePlate,
    vin: assetIntake.vin,
    sourceType: 'owner_hosted',
    operationCertificateNo: assetIntake.operationCertificateNo ?? null,
    insuranceStatus: assetIntake.insuranceStatus ?? null,
    insuranceExpireAt,
    inspectionExpireAt,
    nextMaintenanceAt,
    assetOwner: application.ownerName
  }

  const existingVehicle = await tx.vehicle.findUnique({
    where: {
      vin: assetIntake.vin
    }
  })
  const vehicle = existingVehicle
    ? await tx.vehicle.update({
        where: {
          id: existingVehicle.id
        },
        data: vehicleData
      })
    : await tx.vehicle.create({
        data: {
          id: generateHostedVehicleId(),
          ...vehicleData
        }
      })

  const binding = await tx.hostingVehicleBinding.upsert({
    where: {
      accountId_vehicleId: {
        accountId: application.accountId,
        vehicleId: vehicle.id
      }
    },
    create: {
      accountId: application.accountId,
      vehicleId: vehicle.id,
      status: 'active',
      sourceType: 'owner_car_application',
      plateNumber: assetIntake.licensePlate,
      location: application.store.name,
      insuranceStatus: assetIntake.insuranceStatus ?? null,
      nextMaintenanceAt,
      contractNo: assetIntake.contractNo,
      contractStatus: 'active',
      contractSignedAt,
      contractStartDate,
      contractEndDate,
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      revenueSharePercent: assetIntake.revenueSharePercent ?? null
    },
    update: {
      status: 'active',
      sourceType: 'owner_car_application',
      plateNumber: assetIntake.licensePlate,
      location: application.store.name,
      insuranceStatus: assetIntake.insuranceStatus ?? null,
      nextMaintenanceAt,
      contractNo: assetIntake.contractNo,
      contractStatus: 'active',
      contractSignedAt,
      contractStartDate,
      contractEndDate,
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      revenueSharePercent: assetIntake.revenueSharePercent ?? null
    }
  })

  const snapshot = {
    assetStatus: 'onboarded',
    vin: assetIntake.vin,
    vehicleId: vehicle.id,
    bindingId: binding.id,
    licensePlate: assetIntake.licensePlate,
    contractNo: assetIntake.contractNo,
    contractFileUrl: assetIntake.contractFileUrl,
    signatureAssetUrl: assetIntake.signatureAssetUrl,
    contractSignedAt: contractSignedAt.toISOString(),
    contractStartDate: contractStartDate?.toISOString() ?? null,
    contractEndDate: contractEndDate?.toISOString() ?? null,
    revenueSharePercent: assetIntake.revenueSharePercent ?? null,
    onboardedAt: new Date().toISOString()
  }

  await tx.hostingOwnerCarApplication.update({
    where: {
      id: application.id
    },
    data: {
      status: 'verified',
      assetStatus: 'onboarded',
      vin: assetIntake.vin,
      vehicleId: vehicle.id,
      bindingId: binding.id,
      contractNo: assetIntake.contractNo,
      contractFileUrl: assetIntake.contractFileUrl,
      signatureAssetUrl: assetIntake.signatureAssetUrl,
      onboardedAt: new Date(snapshot.onboardedAt),
      assetSnapshot: snapshot as Prisma.InputJsonValue
    }
  })

  return snapshot as Prisma.InputJsonValue
}

async function syncOrderAfterTaskCompletion(
  tx: Prisma.TransactionClient,
  task: TaskWithRelations,
  note?: string
) {
  if (task.taskType === 'hosting_verify') {
    if (task.hostingOwnerCarApplicationId) {
      await tx.hostingOwnerCarApplication.update({
        where: { id: task.hostingOwnerCarApplicationId },
        data: {
          status: 'verified'
        }
      })
    }

    return
  }

  const orderTask = requireOrderBackedTask(task)

  if (orderTask.taskType === 'pickup' && orderTask.order.status !== 'in_use') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'in_use'
      }
    })

    await createOrderStatusLog(tx, orderTask.order.id, 'in_use', note || 'pickup handoff record completed')
    return
  }

  if (orderTask.taskType === 'return' && orderTask.order.status !== 'completed') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'completed'
      }
    })

    await createOrderStatusLog(tx, orderTask.order.id, 'completed', note || 'return handoff record completed')
    await tx.vehicleLock.updateMany({
      where: {
        orderNo: orderTask.order.orderNo,
        releasedAt: null
      },
      data: {
        releasedAt: new Date()
      }
    })
  }
}

async function syncOrderAfterTaskProgress(
  tx: Prisma.TransactionClient,
  task: TaskWithRelations,
  nextStatus: 'accepted' | 'in_progress',
  note?: string
) {
  if (task.taskType === 'hosting_verify') {
    return
  }

  const orderTask = requireOrderBackedTask(task)

  if (orderTask.taskType === 'pickup' && orderTask.order.status === 'confirmed') {
    await tx.order.update({
      where: { id: orderTask.order.id },
      data: {
        status: 'ready'
      }
    })

    await createOrderStatusLog(
      tx,
      orderTask.order.id,
      'ready',
      note || (nextStatus === 'accepted' ? '取车交付记录已接单，待现场交付' : '取车交付记录开始执行，待现场交付')
    )
  }
}

export async function registerAdminFulfillmentRoutes(app: FastifyInstance) {
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const [total, pending, accepted, inProgress, completed, unassigned, pendingPaymentReviews, pendingWalletWithdrawals, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count(),
      prisma.fulfillmentTask.count({ where: { status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { status: 'completed' } }),
      prisma.fulfillmentTask.count({ where: { assigneeId: null, status: { in: OPEN_TASK_STATUSES as unknown as string[] } } }),
      prisma.payment.count({
        where: {
          paymentMethod: 'bank_transfer',
          status: 'pending',
          order: {
            status: 'paid'
          }
        }
      }),
      prisma.walletWithdrawal.count({
        where: {
          status: {
            in: WALLET_WITHDRAWAL_PENDING_STATUSES as unknown as string[]
          }
        }
      }),
      prisma.fulfillmentTask.findMany({
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 5
      })
    ])

    return success({
      summary: {
        total,
        pending,
        accepted,
        inProgress,
        completed,
        unassigned,
        pendingPaymentReviews,
        pendingWalletWithdrawals
      },
      recentTasks: recentTasks.map(toTaskPayload)
    })
  })

  app.get('/v1/fulfillment/assignees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const assignees = await prisma.account.findMany({
      where: {
        userType: MOBILE_ADMIN_USER_TYPE,
        status: 'active'
      },
      orderBy: [{ nickname: 'asc' }, { createdAt: 'asc' }]
    })

    return success(
      assignees.map((item) => ({
        id: item.id,
        nickname: item.nickname,
        phone: item.phone
      }))
    )
  })

  app.get('/v1/fulfillment/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listTasksSchema.parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const where = buildTaskWhere(query)

    const [total, tasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize
      })
    ])

    return success({
      tasks: tasks.map(toTaskPayload),
      pagination: {
        current: query.page,
        pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / pageSize)
      }
    })
  })

  app.post('/v1/fulfillment/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createTaskSchema.parse(request.body)
    const dueAt = parseDateTime(body.dueAt)

    if (body.dueAt && !dueAt) {
      throw createHttpError(400, 'invalid dueAt')
    }

    const [order, assignee] = await Promise.all([
      findOrderForTaskCreation(body.orderNo),
      findMobileAdminAssignee(body.assigneeId)
    ])

    assertTaskTypeMatchesOrder(order.status, body.taskType)

    const existingTask = await prisma.fulfillmentTask.findFirst({
      where: {
        orderId: order.id,
        taskType: body.taskType,
        status: {
          in: OPEN_TASK_STATUSES as unknown as string[]
        }
      }
    })

    if (existingTask) {
      throw createHttpError(409, 'open task already exists for the order and task type')
    }

    const createdTask = await prisma.$transaction(async (tx) => {
      const task = await tx.fulfillmentTask.create({
        data: {
          taskNo: generateTaskNo(),
          orderId: order.id,
          taskType: body.taskType,
          status: 'pending',
          dueAt,
          assigneeId: assignee?.id ?? null,
          createdById: request.user.sub
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: task.id,
          action: 'created',
          status: 'pending',
          note: body.assigneeId ? `assigned to ${body.assigneeId}` : null,
          operatorId: request.user.sub
        }
      })

      return task
    })

    return success(toTaskPayload(createdTask))
  })

  app.put('/v1/fulfillment/tasks/:id/assign', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const { id } = request.params as { id: string }
    const body = assignTaskSchema.parse(request.body)
    const dueAt = parseDateTime(body.dueAt)

    if (body.dueAt && !dueAt) {
      throw createHttpError(400, 'invalid dueAt')
    }

    const [task, assignee] = await Promise.all([
      findTaskOrThrow(id),
      findMobileAdminAssignee(body.assigneeId)
    ])

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      throw createHttpError(409, 'onsite record can only be assigned while open')
    }

    const updatedTask = await prisma.$transaction(async (tx) => {
      const nextTask = await tx.fulfillmentTask.update({
        where: { id: task.id },
        data: {
          assigneeId: assignee?.id ?? null,
          dueAt: dueAt ?? task.dueAt
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: nextTask.id,
          action: 'assigned',
          status: nextTask.status,
          note: `assigned to ${assignee?.id ?? body.assigneeId}`,
          operatorId: request.user.sub
        }
      })

      return nextTask
    })

    return success(toTaskPayload(updatedTask))
  })
}

export async function registerOpsFulfillmentRoutes(app: FastifyInstance) {
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const where: Prisma.FulfillmentTaskWhereInput = {
      assigneeId: request.user.sub
    }

    const [total, pending, accepted, inProgress, completed, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { ...where, status: 'completed' } }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 5
      })
    ])

    return success({
      summary: {
        total,
        pending,
        accepted,
        inProgress,
        completed
      },
      recentTasks: recentTasks.map(toTaskPayload)
    })
  })

  app.get('/v1/tasks', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)
    const query = listTasksSchema.parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const where = buildTaskWhere(query, {
      assigneeId: request.user.sub
    })

    const [total, tasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize
      })
    ])

    return success({
      tasks: tasks.map(toTaskPayload),
      pagination: {
        current: query.page,
        pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / pageSize)
      }
    })
  })

  app.put('/v1/tasks/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    const body = updateTaskStatusSchema.parse(request.body)
    const task = await findTaskOrThrow(id)

    if (task.assigneeId !== request.user.sub && request.user.userType !== 'pc_admin') {
      throw createHttpError(404, 'task not found')
    }

    const allowedPreviousStatuses: Record<z.infer<typeof updateTaskStatusSchema>['status'], string[]> = {
      accepted: ['pending', 'accepted'],
      in_progress: ['pending', 'accepted', 'in_progress'],
      completed: ['pending', 'accepted', 'in_progress'],
      cancelled: ['pending', 'accepted', 'in_progress']
    }

    if (!allowedPreviousStatuses[body.status].includes(task.status)) {
      throw createHttpError(409, 'task status transition is invalid')
    }

    const now = new Date()

    const updatedTask = await prisma.$transaction(async (tx) => {
      const nextTask = await tx.fulfillmentTask.update({
        where: { id: task.id },
        data: {
          status: body.status,
          lastNote: body.note ?? task.lastNote,
          acceptedAt: body.status === 'accepted' || body.status === 'in_progress' || body.status === 'completed'
            ? task.acceptedAt ?? now
            : task.acceptedAt,
          startedAt: body.status === 'in_progress' || body.status === 'completed'
            ? task.startedAt ?? now
            : task.startedAt,
          completedAt: body.status === 'completed' ? now : task.completedAt,
          cancelledAt: body.status === 'cancelled' ? now : task.cancelledAt
        },
        include: taskInclude
      })

      await tx.fulfillmentTaskLog.create({
        data: {
          taskId: nextTask.id,
          action: 'status_changed',
          status: body.status,
          note: body.note ?? null,
          operatorId: request.user.sub
        }
      })

      if (body.status === 'accepted' || body.status === 'in_progress') {
        await syncOrderAfterTaskProgress(tx, nextTask, body.status, body.note)
      }

      if (body.status === 'completed') {
        let assetIntakeSnapshot: Prisma.InputJsonValue | undefined

        if (nextTask.taskType === 'hosting_verify') {
          if (!body.assetIntake) {
            throw createHttpError(400, 'hosting asset intake is required when completing hosting verification')
          }

          assetIntakeSnapshot = await syncHostingAssetIntake(tx, nextTask, body.assetIntake)
        }

        await writeTaskCompletionResult(tx, nextTask, {
          completionResult: body.completionResult,
          assetIntake: assetIntakeSnapshot,
          operatorId: request.user.sub
        })
        await syncOrderAfterTaskCompletion(tx, nextTask, body.note)
      }

      const reloadedTask = await tx.fulfillmentTask.findUnique({
        where: {
          id: nextTask.id
        },
        include: taskInclude
      })

      if (!reloadedTask) {
        throw createHttpError(404, 'task not found')
      }

      return reloadedTask
    })

    return success(toTaskPayload(updatedTask))
  })
}
