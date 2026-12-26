import { invalidOwnerPlan, ownerShareSchema } from '../services/hosting-owner-plans.js'
import { staffScopeRoles } from '../services/staff-scope-roles.js'
import { isRentalVehicleChange, rentalPaidNetAmount } from '../services/rental-payment-progression-service.js'
import { rentalSourceSchema, rentalSourceWhere } from '../services/rental-order-source.js'
import { isSpecialOfferOrder, specialOfferOrderSnapshot } from '../services/special-offer-settlement.js'
import { ensurePlatformStaffPermission, getAdminAuthorizationContext, getAdminDataScope } from './admin-helpers.js'
import { plateRegistrationOpen } from './admin-order-vehicle-plate.js'
import { canOperateMobileTask, isRentalHandoff, mobileTaskScope, rentalStaffStore } from '../services/rental-handoff-scope.js'
import { intakeStoreScope } from './vehicle-intakes.js'
import { resolveRolePermissions } from '../services/system-role-service.js'
import { toMobileRenewalPayload } from './aftersale/renewals.js'
import { toMobileIncidentResolutionPayload } from './aftersale/resolutions.js'
import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { consumeHandoffDelegation, registerHandoffDelegations } from './handoff-delegations.js'
import { success } from '../lib/response.js'
import { registerVehicleAcceptanceDraftRoutes } from './vehicle-acceptance.js'
import { acceptanceContentSchema } from '../services/vehicle-acceptance-content.js'
import {
  assertFulfillmentTaskStatusTransition,
  buildFulfillmentTaskStatusLogCreateInput,
  resolveFulfillmentOperatorSource,
  readPickupGuaranteeReadiness,
  syncFulfillmentOrderAfterTaskCompletion,
  syncFulfillmentOrderAfterTaskProgress,
  syncHostingAssetIntake,
  listHostingVerificationVehicleCandidates,
  bindFulfillmentPrivateAssets,
  assertVinFreeJson,
  writeFulfillmentTaskCompletionResult
} from '../services/fulfillment-service.js'
import { WALLET_WITHDRAWAL_PENDING_STATUSES } from '../services/wallet-service.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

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
    code: 'vehicle_signature',
    label: '车辆与签字确认',
    copy: '核对已选车辆与签字材料，车辆以车辆库记录为准。',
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

const CONTACTABLE_RENTAL_STATUSES = new Set(['pending', 'paid', 'confirmed', 'ready', 'in_use', 'suspended', 'settled_pending_payment'])

const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const
const rentalWorkbenchTasks: Prisma.FulfillmentTaskWhereInput = {
  orderId: { not: null }, cooperationServiceId: null, taskType: { in: ['pickup', 'return', 'incident_followup'] }
}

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

const handoffNoticePageSchema = listTasksSchema.pick({ page: true, pageSize: true }).refine(
  ({ page, pageSize }) => Number.isSafeInteger((page - 1) * pageSize),
  { message: '页码超出范围', path: ['page'] }
)

const listRentalOrdersSchema = listTasksSchema.pick({ page: true, pageSize: true }).extend({
  rentalSource: rentalSourceSchema.optional(),
  status: z.string().trim().refine(value => ORDER_STATUS_NAMES.has(value)).optional(),
  storeRole: z.enum(['pickup', 'return', 'both']).optional(),
  pickupDate: z.string().date().optional(),
  returnDate: z.string().date().optional(),
  keyword: z.string().trim().min(1).max(80).optional()
})

function rentalOrderDay(date: string) {
  const start = new Date(`${date}T00:00:00+08:00`)
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) }
}

const assetIdSchema = z.string().trim().min(1).max(120)

const completionChecklistItemSchema = z.object({
  code: z.string().trim().min(1).max(80),
  label: z.string().trim().max(120).optional(),
  passed: z.boolean().optional(),
  result: z.string().trim().max(60).optional(),
  remark: z.string().trim().max(500).optional(),
  assetIds: z.array(assetIdSchema).default([])
}).strict()

const completionIssueSchema = z.object({
  code: z.string().trim().min(1).max(80),
  severity: z.string().trim().max(40).optional(),
  resolved: z.boolean().optional(),
  remark: z.string().trim().max(500).optional(),
  assetIds: z.array(assetIdSchema).default([])
}).strict()

const completionResultSchema = z.object({
  resultType: z.string().trim().min(1).max(60).default('normal'),
  summary: z.string().trim().max(500).optional(),
  mileage: z.coerce.number().int().min(0).optional(),
  costCents: z.coerce.number().int().min(0).default(0),
  checklist: z.array(completionChecklistItemSchema).default([]),
  metrics: z.record(z.string(), z.unknown()).default({}),
  assetIds: z.array(assetIdSchema).default([]),
  issueReports: z.array(completionIssueSchema).default([])
}).strict()

const assetIntakeSchema = z.object({
  vehicleId: z.string().trim().min(1),
  licensePlate: z.string().trim().min(1).max(40),
  vehicleStatus: z.enum(['available', 'maintenance', 'offline']).optional(),
  imageAssetId: assetIdSchema.optional(),
  photoAssetIds: z.array(assetIdSchema).default([]),
  signatureAssetId: assetIdSchema,
  contractNo: z.string().trim().min(1).max(80),
  contractFileAssetId: assetIdSchema,
  contractSignedAt: z.string().trim().min(1).optional(),
  contractStartDate: z.string().trim().min(1).optional(),
  contractEndDate: z.string().trim().min(1).optional(),
  revenueSharePercent: ownerShareSchema,
  operationCertificateNo: z.string().trim().max(80).optional(),
  insuranceStatus: z.string().trim().max(120).optional(),
  insuranceExpireAt: z.string().trim().min(1).optional(),
  inspectionExpireAt: z.string().trim().min(1).optional(),
  nextMaintenanceAt: z.string().trim().min(1).optional()
}).strict()

const updateTaskStatusSchema = z.object({
  delegationId: z.string().trim().min(1).optional(),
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
  incidentReport: true,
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
  return createBusinessHttpError(statusCode, message)
}

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw createHttpError(403, 'pc admin permission required')
  }
}

function ensureOpsUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'staff') {
    throw createHttpError(403, '请使用员工账号')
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
          // 租赁列表会取此条件的反集，显式排除 NULL，避免无备注订单被 SQL 三值逻辑漏掉。
          not: null,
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
    const incident = task.incidentReport

    return {
      sourceType: 'order_incident_task',
      sourceId: incident?.id ?? task.orderId,
      incidentReportId: incident?.id ?? null,
      incidentReportNo: incident?.reportNo ?? null,
      incidentStatus: incident?.status ?? null,
      incidentOperationRecordId: incident?.operationRecordId ?? null
    }
  }

  return {
    sourceType: 'order',
    sourceId: task.orderId,
    incidentReportId: null,
    incidentReportNo: null,
    incidentStatus: null,
    incidentOperationRecordId: null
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
    assetIds: toJsonArray(result.attachments),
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
    const photoAssetIds = Array.isArray(application.photoAssetIds)
      ? application.photoAssetIds.filter((item): item is string => typeof item === 'string')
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
      revenueSharePercent: application.revenueSharePercent,
      applicationType: 'hosting_owner_car',
      sourceType: 'hosting_owner_car_application',
      sourceId: application.id,
      contactName: application.ownerName,
      contactPhone: application.phone,
      cityId: application.cityId,
      cityName: application.city.name,
      licenseAssetId: application.licenseAssetId,
      photoAssetIds,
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
  const assignee = isRentalHandoff(orderTask) ? null : orderTask.assignee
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
    vehicleType: normalizeVehicleType(orderTask.order.vehicle.vehicleType),
    vehicleTypeLabel: getVehicleTypeLabel(orderTask.order.vehicle.vehicleType),
    vehicleSpecification: {
      seats: orderTask.order.vehicle.seats,
      beds: orderTask.order.vehicle.beds,
      fuelType: orderTask.order.vehicle.fuelType,
      transmission: orderTask.order.vehicle.transmission,
      features: Array.isArray(orderTask.order.vehicle.features) ? orderTask.order.vehicle.features : [],
      parameters: orderTask.order.vehicle.parameters ?? {},
      dimensions: orderTask.order.vehicle.dimensions ?? {}
    },
    storeId: store.id,
    storeName: store.name,
    pickupStoreId: orderTask.order.pickupStoreId,
    pickupStoreName: orderTask.order.pickupStore.name,
    returnStoreId: orderTask.order.returnStoreId,
    returnStoreName: orderTask.order.returnStore.name,
    pickupTime: orderTask.order.pickupTime.toISOString(),
    returnTime: orderTask.order.returnTime.toISOString(),
    dueAt: orderTask.dueAt?.toISOString() ?? null,
    assigneeId: assignee?.id ?? null,
    assigneeName: assignee?.nickname ?? null,
    assigneePhone: assignee?.phone ?? null,
    applicationId: null,
    applicationNo: null,
    applicationType: null,
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    incidentReportId: source.incidentReportId,
    incidentReportNo: source.incidentReportNo,
    incidentStatus: source.incidentStatus,
    incidentOperationRecordId: source.incidentOperationRecordId,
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
  const conditions: Prisma.FulfillmentTaskWhereInput[] = [{ cooperationServiceId: null }]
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
  if (taskType === 'pickup' && orderStatus !== 'ready') {
    throw createHttpError(409, 'pickup handoff record can only be created for confirmed or ready orders')
  }

  if (taskType === 'return' && orderStatus !== 'in_use') {
    throw createHttpError(409, 'return handoff record can only be created for in-use orders')
  }

  if (
    ['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection'].includes(taskType) &&
    !['ready', 'in_use', 'completed'].includes(orderStatus)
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

  if (task.cooperationServiceId) throw createHttpError(409, '请从合作服务单执行交接，不能使用租赁任务操作入口')

  return task
}

function assertTaskAssignable(task: TaskWithRelations) {
  if (isRentalHandoff(task)) throw createHttpError(409, '取还车记录由对应门店直接办理')
  if (!OPEN_TASK_STATUSES.some(status => status === task.status)) throw createHttpError(409, '仅可指派尚未结束的任务')
}

function eligibleDispatchStaff(task: TaskWithRelations): Prisma.AccountWhereInput {
  const storeId = task.hostingOwnerCarApplication?.storeId
  return { userType: 'staff', staffScope: 'store', status: 'active',
    ...(task.taskType === 'hosting_verify' ? { staffStores: { some: { storeId: storeId ?? '__denied__', store: { status: 'active' } } } } : {}) }
}

async function assignFulfillmentTask(task: TaskWithRelations, body: z.infer<typeof assignTaskSchema>, operatorId: string) {
  assertTaskAssignable(task)
  const dueAt = parseDateTime(body.dueAt)
  if (body.dueAt && !dueAt) throw createHttpError(400, '请填写有效的核验截止时间')
  return prisma.$transaction(async tx => {
    const assignee = await tx.account.findFirst({ where: { id: body.assigneeId, ...eligibleDispatchStaff(task) }, select: { id: true } })
    if (!assignee) throw createHttpError(404, '未找到在职的移动员工')
    const changed = await tx.fulfillmentTask.updateMany({
      where: { id: task.id, status: task.status, assigneeId: task.assigneeId, dueAt: task.dueAt, updatedAt: task.updatedAt },
      data: { assigneeId: assignee.id, dueAt: dueAt ?? task.dueAt, updatedAt: new Date(Math.max(Date.now(), task.updatedAt.getTime() + 1)) }
    })
    if (changed.count !== 1) throw createHttpError(409, '任务已更新，请刷新后重试')
    const nextTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })
    await tx.fulfillmentTaskLog.create({ data: {
      taskId: nextTask.id, action: 'assigned', status: nextTask.status, note: `assigned to ${assignee.id}`, operatorId
    } })
    return nextTask
  })
}

function registerOpsHostingVerificationDispatch(app: FastifyInstance) {
  const path = '/v1/hosting/owner-car-applications/:applicationId/verification-task/:id'
  async function loadTask(request: FastifyRequest) {
    await ensurePlatformStaffPermission(app, request, 'hosting.owner_car.review')
    await ensurePlatformStaffPermission(app, request, 'fulfillment.dispatch')
    const { applicationId, id } = z.object({ applicationId: z.string().min(1), id: z.string().min(1) }).parse(request.params)
    const task = await prisma.fulfillmentTask.findFirst({
      where: { id, taskType: 'hosting_verify', hostingOwnerCarApplicationId: applicationId, cooperationServiceId: null },
      include: taskInclude
    })
    if (!task) throw createHttpError(404, '未找到该申请的核验任务')
    assertTaskAssignable(task)
    return task
  }
  app.get(`${path}/assignees`, { preHandler: [app.authenticate] }, async request => {
    const task = await loadTask(request)
    const assignees = await prisma.account.findMany({
      where: eligibleDispatchStaff(task),
      select: { id: true, nickname: true, phone: true },
      orderBy: [{ nickname: 'asc' }, { id: 'asc' }]
    })
    return success({ assignees, updatedAt: task.updatedAt.toISOString(), assigneeId: task.assigneeId, dueAt: task.dueAt?.toISOString() ?? null })
  })
  app.put(`${path}/assign`, { preHandler: [app.authenticate] }, async request => {
    const task = await loadTask(request)
    const body = assignTaskSchema.extend({ expectedUpdatedAt: z.string().datetime(), dueAt: z.string().datetime({ offset: true }).optional() }).parse(request.body)
    if (new Date(body.expectedUpdatedAt).getTime() !== task.updatedAt.getTime()) throw createHttpError(409, '任务已更新，请刷新后重试')
    const result = await assignFulfillmentTask(task, body, request.user.sub)
    return success({ id: result.id, assigneeId: result.assigneeId, dueAt: result.dueAt?.toISOString() ?? null, updatedAt: result.updatedAt.toISOString() })
  })
}

async function assertTaskAccessibleForActor(task: TaskWithRelations, actor: { sub: string; userType: string; sessionId?: string }) {
  if (actor.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
  if (!await canOperateMobileTask(prisma, actor.sub, task, actor.sessionId)) {
    if (isRentalHandoff(task)) {
      const selected = await rentalStaffStore(prisma, actor.sub, actor.sessionId)
      const responsibleStore = task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId
      if (selected && selected !== responsibleStore) throw createHttpError(404, '未找到本店交接任务')
    }
    throw createHttpError(403, '当前账号无权办理此任务')
  }
}

function canPcOperateHandoff(task: TaskWithRelations, scope: Awaited<ReturnType<typeof getAdminDataScope>>) {
  if (scope.type === 'platform' || !isRentalHandoff(task)) return true
  const storeId = task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId
  return scope.storeId === storeId
}

async function assertPcHandoffStore(app: FastifyInstance, request: FastifyRequest, task: TaskWithRelations) {
  if (request.user.userType !== 'pc_admin' || !isRentalHandoff(task)) return
  if (!canPcOperateHandoff(task, await getAdminDataScope(app, request))) throw createHttpError(404, '未找到可办理的现场记录')
}

function countCompletionEvidenceAttachments(completionResult: z.infer<typeof completionResultSchema> | undefined) {
  if (!completionResult) {
    return 0
  }

  let count = completionResult.assetIds.length

  for (const item of completionResult.checklist) {
    count += item.assetIds.length
  }

  for (const issue of completionResult.issueReports) {
    count += issue.assetIds.length
  }

  return count
}

function completionAssetIds(body: z.infer<typeof updateTaskStatusSchema>) {
  const result = body.completionResult
  const intake = body.assetIntake
  return [...new Set([
    ...(result?.assetIds ?? []),
    ...(result?.checklist.flatMap(item => item.assetIds) ?? []),
    ...(result?.issueReports.flatMap(item => item.assetIds) ?? []),
    ...(intake?.imageAssetId ? [intake.imageAssetId] : []),
    ...(intake?.photoAssetIds ?? []),
    ...(intake?.signatureAssetId ? [intake.signatureAssetId] : []),
    ...(intake?.contractFileAssetId ? [intake.contractFileAssetId] : [])
  ])]
}

function assertCompletionEvidence(task: TaskWithRelations, body: z.infer<typeof updateTaskStatusSchema>) {
  if (body.status !== 'completed' || !['pickup', 'return', 'cleaning'].includes(task.taskType)) {
    return
  }

  const summary = body.completionResult?.summary?.trim()
  if (!summary) {
    throw createHttpError(400, '完成取车、还车或整备时必须填写验车说明')
  }

  if ((body.completionResult?.checklist.length ?? 0) === 0) {
    throw createHttpError(400, '完成取车、还车或整备时必须填写验车单')
  }

  if (countCompletionEvidenceAttachments(body.completionResult) === 0) {
    throw createHttpError(400, '完成取车、还车或整备时必须上传现场照片')
  }
}

function toTaskAuditSnapshot(task: TaskWithRelations) {
  return {
    status: task.status,
    lastNote: task.lastNote,
    acceptedAt: task.acceptedAt?.toISOString() ?? null,
    startedAt: task.startedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    cancelledAt: task.cancelledAt?.toISOString() ?? null,
    assigneeId: task.assigneeId
  } satisfies Prisma.InputJsonObject
}

function buildTaskAuditMetadata(task: TaskWithRelations, input: {
  operatorSource: string
  previousStatus: string
  nextStatus: string
  completionResultType?: string | null
  attachmentCount?: number
  hasAssetIntake?: boolean
}) {
  return {
    taskNo: task.taskNo,
    taskType: task.taskType,
    orderId: task.orderId ?? null,
    orderNo: task.order?.orderNo ?? null,
    hostingOwnerCarApplicationId: task.hostingOwnerCarApplicationId ?? null,
    hostingOwnerCarApplicationNo: task.hostingOwnerCarApplication?.applicationNo ?? null,
    operatorSource: input.operatorSource,
    statusFlow: `${input.previousStatus}->${input.nextStatus}`,
    completionResultType: input.completionResultType ?? null,
    attachmentCount: input.attachmentCount ?? 0,
    hasAssetIntake: input.hasAssetIntake ?? false
  } satisfies Prisma.InputJsonObject
}

async function updateTaskStatusForActor(
  app: FastifyInstance,
  request: FastifyRequest,
  taskId: string
) {
  const parsed = updateTaskStatusSchema.safeParse(request.body)
  if (!parsed.success) throw createHttpError(400, parsed.error.issues.some(issue => issue.path.includes('revenueSharePercent')) ? invalidOwnerPlan : '核验提交格式不正确，请检查必填资料；车辆配置和价格请在车辆库维护')
  const body = parsed.data
  assertVinFreeJson(body)
  const task = await findTaskOrThrow(taskId)

  const intakeRecord = await prisma.vehicleIntake.findUnique({ where: { taskId }, select: { storeId: true } })
  if (body.delegationId) {
    if (intakeRecord || !isRentalHandoff(task) || body.status !== 'completed') throw createHttpError(400, '代办申请仅用于完成对应取还车任务')
    await ensurePlatformStaffPermission(app, request, 'rental.handoff.delegation.request')
  } else if (intakeRecord) {
    const store = await intakeStoreScope(app, request)
    if (store && store !== intakeRecord.storeId) throw createHttpError(404, '未找到本店入场验收任务')
    if (!(task.taskType === 'hosting_verify' && task.status === 'completed' && body.status === 'completed' && body.assetIntake)) throw createHttpError(409, '请从统一验收单办理车辆入场')
  } else {
    await assertTaskAccessibleForActor(task, request.user)
    await assertPcHandoffStore(app, request, task)
  }

  if (task.hostingOwnerCarApplication?.status === 'rejected') throw createHttpError(409, '原申请已退回，不能继续核验或签约')
  if (task.taskType === 'hosting_verify' && task.status === 'completed' && body.status === 'completed' && body.assetIntake) {
    const contract = body.assetIntake
    const updatedTask = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM FulfillmentTask WHERE id = ${task.id} FOR UPDATE`
      const current = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })
      const intake = await tx.vehicleIntake.findUnique({ where: { taskId: task.id } })
      if (current.status !== 'completed' || !current.hostingOwnerCarApplication || intake?.status !== 'accepted' || intake.vehicleId !== contract.vehicleId) throw createHttpError(409, '签约车辆必须通过本次托管入场验收')
      if (current.hostingOwnerCarApplication.assetStatus === 'onboarded') {
        if (current.hostingOwnerCarApplication.revenueSharePercent !== contract.revenueSharePercent) throw createHttpError(409, '合同分成比例与车主申请选择的方案不一致')
        if (current.hostingOwnerCarApplication.contractNo !== contract.contractNo) throw createHttpError(409, '该申请已完成其他合同的托管签约')
        return current
      }
      await bindFulfillmentPrivateAssets(tx, task.id, request.user.sub, completionAssetIds(body))
      const snapshot = await syncHostingAssetIntake(tx, current, contract, body.completionResult?.summary ?? current.lastNote ?? '已通过托管入场验收')
      // Attach the contract without replacing the signed inspection's checklist and hash.
      await tx.fulfillmentTaskCompletionResult.update({ where: { taskId: task.id }, data: { assetIntake: snapshot } })
      if (body.note) await tx.fulfillmentTask.update({ where: { id: task.id }, data: { lastNote: body.note } })
      await tx.fulfillmentTaskLog.create({ data: buildFulfillmentTaskStatusLogCreateInput({ taskId: task.id, operatorId: request.user.sub, operatorSource: resolveFulfillmentOperatorSource(request.user.userType, request.url), previousStatus: 'completed', nextStatus: 'completed', note: '完成托管签约', assetIntake: contract }) })
      return tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })
    })
    return toTaskPayload(updatedTask)
  }
  if (isRentalHandoff(task) && body.status === 'accepted') throw createHttpError(409, '取还车记录由对应门店直接办理')
  assertFulfillmentTaskStatusTransition(task.status, body.status)
  const acceptance = body.status === 'completed' ? await prisma.vehicleAcceptance.findUnique({ where: { taskId } }) : null
  const requiresUnifiedAcceptance = isRentalHandoff(task) || Boolean(intakeRecord)
  if (body.status === 'completed' && requiresUnifiedAcceptance && !acceptance) throw createHttpError(409, '请从订单节点完成统一验收及双方确认')
  if (acceptance && acceptance.status !== 'completed') throw createHttpError(409, '统一验收尚未完成必要角色确认，不能完成订单节点')
  if (!acceptance) assertCompletionEvidence(task, body)

  const operatorSource = resolveFulfillmentOperatorSource(request.user.userType, request.url)
  const now = new Date()

  const updatedTask = await prisma.$transaction(async (tx) => {
    if (task.orderId && isRentalHandoff(task)) {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${task.orderId} FOR UPDATE`
      const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId } })
      if (!body.delegationId && request.user.userType === 'staff' && !await canOperateMobileTask(tx, request.user.sub, { ...task, order }, request.user.sessionId)) {
        throw createHttpError(404, '未找到可办理的现场记录')
      }
      if (task.taskType === 'pickup' && body.status !== 'cancelled' && order.cancellationRequestStatus === 'pending') {
        throw createHttpError(409, '取消申请待审核，暂不能推进取车任务')
      }
    }
    await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${task.id} FOR UPDATE`
    const currentTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })
    if (body.delegationId) await consumeHandoffDelegation(tx, task.id, body.delegationId, request.user.sub)
    if (currentTask.status !== task.status || (!isRentalHandoff(task) && currentTask.assigneeId !== task.assigneeId)) throw createHttpError(409, '任务已更新，请刷新后重试')
    if (body.status === 'completed') {
      const currentAcceptance = await tx.vehicleAcceptance.findUnique({ where: { taskId: task.id } })
      if (requiresUnifiedAcceptance && !currentAcceptance) throw createHttpError(409, '本订单节点必须完成统一验收')
      if (currentAcceptance) {
        if (currentAcceptance.status !== 'completed') throw createHttpError(409, '统一验收尚未完成必要角色确认')
        const content = acceptanceContentSchema.parse(currentAcceptance.content)
        body.completionResult = {
          resultType: 'unified_vehicle_acceptance', summary: content.remark || '统一车辆验收双方已确认',
          mileage: content.mileage ?? undefined, costCents: 0,
          checklist: content.checks.map(item => ({ ...item, passed: item.result === 'normal', assetIds: [] })),
          metrics: { templateVersion: content.templateVersion, acceptanceId: currentAcceptance.id, acceptanceVersion: currentAcceptance.version, contentHash: currentAcceptance.contentHash, photos: content.photos, damages: content.damages },
          assetIds: [], issueReports: []
        }
      }
    }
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

    const statusLogCreateInput = buildFulfillmentTaskStatusLogCreateInput({
      taskId: nextTask.id,
      operatorId: request.user.sub,
      operatorSource,
      previousStatus: task.status,
      nextStatus: body.status,
      note: body.note,
      completionResult: body.completionResult,
      assetIntake: body.assetIntake
    })

    await tx.fulfillmentTaskLog.create({
      data: statusLogCreateInput
    })

    if (body.status === 'accepted' || body.status === 'in_progress') {
      await syncFulfillmentOrderAfterTaskProgress(tx, nextTask, body.status, body.note)
    }

    if (body.status === 'completed') {
      await bindFulfillmentPrivateAssets(tx, nextTask.id, request.user.sub, completionAssetIds(body))
      let assetIntakeSnapshot: Prisma.InputJsonValue | undefined

      if (nextTask.taskType === 'hosting_verify') {
        if (!body.assetIntake) {
          throw createHttpError(400, 'hosting asset intake is required when completing hosting verification')
        }

        assetIntakeSnapshot = await syncHostingAssetIntake(tx, nextTask, body.assetIntake, body.completionResult?.summary)
      }

      await writeFulfillmentTaskCompletionResult(tx, {
        taskId: nextTask.id,
        taskType: nextTask.taskType,
        taskStatus: nextTask.status,
        completionResult: body.completionResult,
        assetIntake: assetIntakeSnapshot,
        operatorId: request.user.sub
      })
      await syncFulfillmentOrderAfterTaskCompletion(tx, { ...nextTask, handoffStaffId: request.user.userType === 'staff' ? request.user.sub : null }, body.note, body.completionResult)
    }

    if (operatorSource === 'admin_console') {
      await tx.adminAuditLog.create({
        data: {
          module: 'fulfillment',
          action: 'fulfillment.task.status.update',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          targetType: 'fulfillment_task',
          targetId: nextTask.id,
          reason: body.note ?? undefined,
          before: toTaskAuditSnapshot(task),
          after: toTaskAuditSnapshot(nextTask),
          metadata: buildTaskAuditMetadata(nextTask, {
            operatorSource,
            previousStatus: task.status,
            nextStatus: body.status,
            completionResultType: body.completionResult?.resultType ?? null,
            attachmentCount: statusLogCreateInput.attachmentCount,
            hasAssetIntake: Boolean(body.assetIntake)
          })
        }
      })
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

  return toTaskPayload(updatedTask)
}

export async function registerAdminFulfillmentRoutes(app: FastifyInstance) {
  registerHandoffDelegations(app)
  await registerVehicleAcceptanceDraftRoutes(app, '/v1/fulfillment/tasks')
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    await ensurePlatformStaffPermission(app, request, 'dashboard.view')

    const [total, pending, accepted, inProgress, completed, unassigned, pendingPaymentReviews, pendingWalletWithdrawals, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'completed' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, assigneeId: null, NOT: { orderId: { not: null }, taskType: { in: ['pickup', 'return'] } }, status: { in: OPEN_TASK_STATUSES as unknown as string[] } } }),
      prisma.payment.count({
        where: {
          paymentMethod: 'bank_transfer',
          status: 'pending',
          order: {
            status: 'pending'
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
        where: { cooperationServiceId: null },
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
    await ensurePlatformStaffPermission(app, request, 'fulfillment.dispatch')

    const assignees = await prisma.account.findMany({
      where: {
        userType: 'staff',
        staffScope: 'store',
        staffStores: { some: { store: { status: 'active' } } },
        status: 'active'
      },
      select: { id: true, nickname: true, phone: true },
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
    const { dataScope: scope } = await getAdminAuthorizationContext(app, request, 'fulfillment.dispatch')
    const query = listTasksSchema.parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const where = buildTaskWhere(query, scope.type === 'platform' ? {} : await mobileTaskScope(prisma, request.user.sub, request.user.sessionId))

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
      tasks: tasks.map(task => ({ ...toTaskPayload(task), canOperate: canPcOperateHandoff(task, scope) })),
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

    if (['pickup', 'return'].includes(body.taskType)) throw createHttpError(409, '取还车记录由订单流程自动生成')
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
    await ensurePlatformStaffPermission(app, request, 'fulfillment.dispatch')
    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)
    if (task.taskType === 'hosting_verify') await ensurePlatformStaffPermission(app, request, 'hosting.owner_car.review')
    const body = assignTaskSchema.parse(request.body)
    return success(toTaskPayload(await assignFulfillmentTask(task, body, request.user.sub)))
  })

  app.put('/v1/fulfillment/tasks/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')

    const { id } = request.params as { id: string }
    return success(await updateTaskStatusForActor(app, request, id))
  })

  app.post('/v1/fulfillment/tasks/:id/evidence/upload', { preHandler: [app.authenticate] }, async (request) => {
    await ensurePlatformStaffPermission(app, request, 'fulfillment.dispatch')

    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)
    await assertPcHandoffStore(app, request, task)

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      // Intake signatures finish the task before the separate hosting contract is recorded.
      const awaitingContract = task.taskType === 'hosting_verify' && task.status === 'completed' &&
        task.hostingOwnerCarApplication?.status === 'verified' && task.hostingOwnerCarApplication.assetStatus !== 'onboarded' &&
        await app.prisma.vehicleIntake.findFirst({ where: { taskId: id, status: 'accepted' }, select: { id: true } })
      if (!awaitingContract) throw createHttpError(409, '现场资料只能在执行记录未完成时上传')
    }

    return success(await persistMultipartUpload(app, request, 'fulfillment-evidence', {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'fulfillment', entityId: id, purpose: 'evidence', visibility: 'private' }
    }))
  })
}

async function handoffNotificationQuery(tx: Prisma.TransactionClient, storeId: string | null, accountId: string) {
  let where: Prisma.NotificationMessageWhereInput
  if (storeId) {
    const employee = await tx.account.findFirst({ where: { id: accountId, userType: 'staff', status: 'active', staffStores: { some: { storeId } } }, select: { roles: true, usesScopedRoleGrants: true } })
    const permissions = employee ? await resolveRolePermissions(tx, await staffScopeRoles(tx, accountId, employee, 'store', storeId), 'store') : []
    const types = [
      ...(permissions.includes('rental.handoff.operate') ? ['rental_task_created', 'rental_cross_store_pickup_completed', 'rental_schedule_risk'] : []),
      ...(permissions.includes('hosting.parking.intake') ? ['static_parking_paid'] : []),
      ...(permissions.includes('handoff.orders.execute') ? ['handoff_service_due', 'handoff_schedule_changed', 'handoff_return_rescheduled', 'handoff_return_store_changed', 'handoff_order_cancelled'] : [])
    ]
    where = { storeId, OR: [{ recipientAccountId: null }, { recipientAccountId: accountId }], type: { in: types } }
  } else {
    const coordinator = await tx.account.findFirst({ where: { id: accountId, userType: 'staff', status: 'active', staffScope: 'headquarters' }, select: { roles: true, usesScopedRoleGrants: true } })
    const canCoordinate = coordinator && (await resolveRolePermissions(tx, await staffScopeRoles(tx, accountId, coordinator, 'headquarters', null))).includes('fulfillment.dispatch')
    where = canCoordinate ? { storeId: null, recipientAccountId: accountId, type: { in: ['rental_task_needs_staff', 'static_parking_needs_staff'] } } : { id: { in: [] } }
  }
  return {
    where: { ...where, status: 'sent' },
    select: { id: true, type: true, title: true, content: true, sentAt: true, metadata: true, staffReads: { where: { accountId }, select: { readAt: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  } satisfies Prisma.NotificationMessageFindManyArgs
}

function withPersonalReadTime<T extends { staffReads: { readAt: Date }[] }>({ staffReads, ...notice }: T) {
  return { ...notice, readAt: staffReads[0]?.readAt ?? null }
}

export async function registerOpsFulfillmentRoutes(app: FastifyInstance) {
  registerHandoffDelegations(app)
  registerOpsHostingVerificationDispatch(app)
  app.get('/v1/handoff-notifications', { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
    const { page, pageSize } = handoffNoticePageSchema.parse(request.query)
    const storeId = await rentalStaffStore(prisma, request.user.sub, request.user.sessionId)
    const query = await handoffNotificationQuery(prisma, storeId, request.user.sub)
    const [total, items] = await prisma.$transaction([
      prisma.notificationMessage.count({ where: query.where }),
      prisma.notificationMessage.findMany({ ...query, skip: (page - 1) * pageSize, take: pageSize })
    ])
    return success({ items: items.map(withPersonalReadTime), pagination: { current: page, pageSize, total, pages: Math.ceil(total / pageSize) } })
  })

  app.put('/v1/handoff-notifications/:id/read', { preHandler: [app.authenticate] }, async request => {
    const { id } = request.params as { id: string }
    const { sub: accountId, sessionId } = request.user
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
    return prisma.$transaction(async tx => {
      const storeId = await rentalStaffStore(tx, accountId, sessionId)
      const query = await handoffNotificationQuery(tx, storeId, accountId)
      const notice = await tx.notificationMessage.findFirst({ where: { AND: [query.where, { id }] }, select: { id: true } })
      if (!notice) throw createHttpError(404, '未找到可查看的通知')
      await tx.staffNoticeRead.createMany({ data: [{ accountId, messageId: id }], skipDuplicates: true })
      return success(await tx.staffNoticeRead.findUniqueOrThrow({ where: { accountId_messageId: { accountId, messageId: id } }, select: { readAt: true } }))
    })
  })

  await registerVehicleAcceptanceDraftRoutes(app, '/v1/tasks')
  app.get('/v1/rental-orders', { preHandler: [app.authenticate] }, async request => {
    const storeId = await rentalStaffStore(prisma, request.user.sub, request.user.sessionId)
    if (!storeId) throw createHttpError(403, '当前账号未绑定门店')
    const { page, pageSize, status, storeRole, pickupDate, returnDate, keyword, rentalSource } = listRentalOrdersSchema.parse(request.query)
    const where: Prisma.OrderWhereInput = {
      OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }],
      status,
      pickupTime: pickupDate ? rentalOrderDay(pickupDate) : undefined,
      returnTime: returnDate ? rentalOrderDay(returnDate) : undefined
    }
    if (storeRole) {
      where.pickupStoreId = storeRole === 'return' ? { not: storeId } : storeId
      where.returnStoreId = storeRole === 'pickup' ? { not: storeId } : storeId
    }
    const filters: Prisma.OrderWhereInput[] = []
    if (rentalSource) filters.push(rentalSourceWhere(rentalSource))
    if (keyword) {
      filters.push({ OR: [
        { orderNo: { contains: keyword } },
        { vehicle: { licensePlate: { contains: keyword } } },
        ...(/^\d{4}$/.test(keyword) ? [{ contactPhone: { endsWith: keyword } }] : [])
      ] })
    }
    if (filters.length) where.AND = filters
    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where, skip: (page - 1) * pageSize, take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true, orderNo: true, status: true, inventoryDecisionStatus: true,
          pickupStoreId: true, returnStoreId: true, pickupTime: true, returnTime: true,
          pickupStore: { select: { name: true } }, returnStore: { select: { name: true } },
          vehicle: { select: { name: true, licensePlate: true } },
          fulfillmentTasks: {
            where: { taskType: { in: ['pickup', 'return'] }, cooperationServiceId: null },
            select: { id: true, taskType: true, status: true, completedAt: true },
            orderBy: { createdAt: 'asc' }
          }
        }
      })
    ])
    return success({
      orders: orders.map(({ pickupStore, returnStore, vehicle, fulfillmentTasks, ...order }) => ({
        ...order,
        pickupStoreName: pickupStore.name,
        returnStoreName: returnStore.name,
        vehicleName: vehicle.name,
        licensePlate: vehicle.licensePlate,
        storeRole: order.pickupStoreId === order.returnStoreId ? 'both' : order.pickupStoreId === storeId ? 'pickup' : 'return',
        handoffs: fulfillmentTasks.map(task => ({ ...task, statusName: TASK_STATUS_NAMES.get(task.status) ?? '待核查' }))
      })),
      pagination: { current: page, pageSize, total, pages: Math.ceil(total / pageSize) }
    })
  })

  app.get('/v1/rental-orders/:id', { preHandler: [app.authenticate] }, async request => {
    const storeId = await rentalStaffStore(prisma, request.user.sub, request.user.sessionId)
    if (!storeId) throw createHttpError(403, '当前账号未绑定门店')
    const { id } = z.object({ id: z.string().trim().min(1).max(120) }).parse(request.params)
    const order = await prisma.order.findFirst({
      where: { id, OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] },
      select: {
        id: true, orderNo: true, status: true, specialOfferId: true, inventoryDecisionStatus: true,
        accountId: true, contactName: true, actualAmount: true, serviceFee: true, pickupTime: true, returnTime: true, contactPhone: true, pickupStoreId: true, returnStoreId: true, cancellationRequestStatus: true, archivedAt: true, pricingSnapshot: true,
        pickupStore: { select: { name: true } }, returnStore: { select: { name: true } },
        vehicle: { select: { id: true, storeId: true, name: true, image: true, intakeVin: true, licensePlate: true, status: true } },
        incidentReports: {
          select: {
            id: true, reportNo: true, reportType: true, status: true, updatedAt: true, followUpTaskId: true,
            followUpTask: { select: { assigneeId: true, status: true } }
          },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }]
        },
        fulfillmentTasks: {
          where: { taskType: { in: ['pickup', 'return'] }, cooperationServiceId: null },
          select: { id: true, taskType: true, status: true, completedAt: true, acceptance: { select: { status: true, version: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        }
      }
    })
    if (!order) throw createHttpError(404, '未找到本店订单')
    const { accountId, contactName, actualAmount, serviceFee, contactPhone, fulfillmentTasks, pickupStoreId, returnStoreId, cancellationRequestStatus, incidentReports, vehicle, archivedAt, pricingSnapshot, ...detail } = order
    const settlementChargeId = specialOfferOrderSnapshot(pricingSnapshot).specialOfferReturnSettlement?.additionalChargeId
    const employee = await prisma.account.findFirst({ where: { id: request.user.sub, userType: 'staff', status: 'active', staffStores: { some: { storeId } } }, select: { roles: true, usesScopedRoleGrants: true } })
    if (!employee) throw createHttpError(403, '当前门店授权已变更，请刷新工作台')
    const permissions = await resolveRolePermissions(prisma, await staffScopeRoles(prisma, request.user.sub, employee, 'store', storeId), 'store')
    const canManageInventory = pickupStoreId === storeId && permissions.includes('orders.decision.review')
    const canAdjustAmount = pickupStoreId === storeId && permissions.includes('orders.amount.adjust')
    const canManageIncidentResolutions = pickupStoreId === storeId && permissions.includes('orders.aftersale.resolutions.manage')
    const resolutions = canManageIncidentResolutions && incidentReports.length
      ? (await prisma.orderIncidentResolutionLedger.findMany({
        where: { orderId: order.id },
        select: { id: true, incidentId: true, resolutionNo: true, responsibility: true, claimAmount: true, approvedClaimAmount: true,
          deductGuaranteeAmount: true, compensationType: true, compensationAmount: true, status: true, agreementSignedAt: true, topUps: { select: { id: true }, take: 1 } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })).map(toMobileIncidentResolutionPayload)
      : []
    const canReviewRenewals = pickupStoreId === storeId && permissions.includes('orders.aftersale.renewals.review')
    const renewals = pickupStoreId === storeId && (canReviewRenewals || permissions.includes('orders.aftersale.view'))
      ? (await prisma.orderExtensionRequest.findMany({ where: { orderId: order.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })).map(toMobileRenewalPayload)
      : null
    const refunds = pickupStoreId === storeId ? await prisma.paymentRefund.findMany({
      where: { orderId: order.id, order: { pickupStoreId: storeId } },
      select: { amount: true, status: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    }) : null
    const additionalCharges = pickupStoreId === storeId ? await prisma.rentalAdditionalCharge.findMany({
      where: { orderId: order.id, order: { pickupStoreId: storeId } },
      select: { id: true, amount: true, status: true, reason: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    }) : null
    const rentalCents = pricingSnapshot && typeof pricingSnapshot === 'object' && !Array.isArray(pricingSnapshot) && typeof pricingSnapshot.rentalFeeCents === 'number'
      ? pricingSnapshot.rentalFeeCents : null
    const pickupView = pickupStoreId === storeId
    const openPickup = pickupView && fulfillmentTasks.some(task => task.taskType === 'pickup' && OPEN_TASK_STATUSES.some(status => status === task.status))
    const [netPaidCents, guarantees, contract] = await Promise.all([
      pickupView ? rentalPaidNetAmount(prisma, order.id) : null,
      openPickup ? readPickupGuaranteeReadiness(prisma, { id: order.id, accountId, pricingSnapshot }) : null,
      openPickup ? prisma.electronicContract.findFirst({ where: { businessType: 'rental', businessId: order.id }, orderBy: [{ createdAt: 'desc' }, { version: 'desc' }], select: { status: true } }) : null
    ])
    return success({
      ...detail,
      renterNameMasked: contactName.trim() ? Array.from(contactName.trim())[0] + '**' : null,
      amounts: pickupView ? { rentalCents, payableCents: actualAmount, serviceFeeCents: serviceFee, netPaidCents } : null,
      pickupChecks: openPickup ? {
        inventoryReady: order.inventoryDecisionStatus === 'confirmed',
        rentalReady: isRentalVehicleChange(pricingSnapshot) ? Number(netPaidCents) >= actualAmount : ['paid', 'ready'].includes(order.status),
        guarantees, contractStatus: contract?.status ?? null
      } : null,
      vehicle: { id: vehicle.id, name: vehicle.name, image: vehicle.image, vin: vehicle.intakeVin, licensePlate: vehicle.licensePlate, status: vehicle.status },
      canRegisterVehiclePlate: canManageInventory && plateRegistrationOpen({ ...detail, archivedAt, cancellationRequestStatus })
        && vehicle.storeId === pickupStoreId && !vehicle.licensePlate?.trim(),
      canManageIncidentResolutions,
      incidentReports: incidentReports.map(({ followUpTaskId, followUpTask, ...incident }) => ({
        ...incident,
        ...(canManageIncidentResolutions ? {
          followUpTaskId,
          canHandleFollowUpTask: !!followUpTask && followUpTask.assigneeId === request.user.sub
            && ['pending', 'accepted', 'in_progress'].includes(followUpTask.status),
          resolutions: resolutions.filter(resolution => resolution.incidentId === incident.id)
        } : {})
      })),
      canReviewRenewals,
      renewals,
      statusName: ORDER_STATUS_NAMES.get(order.status) ?? '待核查',
      canReviewInventory: canManageInventory && order.inventoryDecisionStatus === 'pending' && ['pending', 'paid', 'confirmed'].includes(order.status),
      canChangeDeliveryVehicle: canManageInventory && !isSpecialOfferOrder(order) && !archivedAt && cancellationRequestStatus !== 'pending' && ['paid', 'ready', 'in_use'].includes(order.status) && order.inventoryDecisionStatus !== 'rejected',
      canCancelAdditionalCharges: canAdjustAmount,
      canReportIncident: ['paid', 'confirmed', 'ready', 'in_use', 'completed'].includes(order.status) && permissions.includes('orders.aftersale.incidents.handle'),
      canCreateDeliveryCharge: canAdjustAmount && order.status === 'ready' && cancellationRequestStatus !== 'pending',
      additionalCharges: additionalCharges?.map(charge => ({ ...charge, canCancel: canAdjustAmount && charge.id !== settlementChargeId && ['pending_confirmation', 'pending_payment'].includes(charge.status) })) ?? null,
      contactPhoneMasked: /^\d{11}$/.test(contactPhone) ? `${contactPhone.slice(0, 3)}****${contactPhone.slice(-4)}` : null,
      canCallCustomer: permissions.includes('orders.contact.call') && /^\d{11}$/.test(contactPhone) &&
        CONTACTABLE_RENTAL_STATUSES.has(order.status),
      refundSummary: refunds ? {
        totalAmount: refunds.reduce((total, refund) => total + refund.amount, 0) / 100,
        succeededAmount: refunds.reduce((total, refund) => total + (refund.status === 'succeeded' ? refund.amount : 0), 0) / 100,
        processingAmount: refunds.reduce((total, refund) => total + (['pending', 'approved', 'processing'].includes(refund.status) ? refund.amount : 0), 0) / 100,
        latestStatus: refunds[0]?.status ?? null
      } : null,
      handoffs: fulfillmentTasks.map(task => ({
        ...task,
        statusName: TASK_STATUS_NAMES.get(task.status) ?? '待核查',
        canOpen: storeId === (task.taskType === 'return' ? returnStoreId : pickupStoreId)
      }))
    })
  })

  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')

    const where: Prisma.FulfillmentTaskWhereInput = {
      cooperationServiceId: null,
      ...await mobileTaskScope(prisma, request.user.sub, request.user.sessionId)
    }

    const storeId = await rentalStaffStore(prisma, request.user.sub, request.user.sessionId)
    const [total, pending, accepted, inProgress, completed, recentTasks, notifications, rentalStatuses] = await Promise.all([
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
      }),
      prisma.notificationMessage.findMany({
        ...await handoffNotificationQuery(prisma, storeId, request.user.sub),
        take: 5
      }),
      prisma.fulfillmentTask.groupBy({ by: ['status'], where: { AND: [where, rentalWorkbenchTasks], status: { in: [...OPEN_TASK_STATUSES] } }, _count: true })
    ])

    return success({
      summary: {
        total,
        pending,
        accepted,
        inProgress,
        completed
      },
      rentalSummary: {
        pending: rentalStatuses.find(row => row.status === 'pending')?._count ?? 0,
        inProgress: rentalStatuses.reduce((count, row) => count + (row.status === 'pending' ? 0 : row._count), 0)
      },
      recentTasks: recentTasks.map(toTaskPayload),
      notifications: notifications.map(withPersonalReadTime)
    })
  })

  app.get('/v1/rental-orders/:id/customer-contact', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    const storeId = await rentalStaffStore(prisma, request.user.sub, request.user.sessionId)
    if (!storeId) throw createHttpError(403, '请选择已获授权的工作门店')
    const actor = await prisma.account.findFirst({
      where: { id: request.user.sub, userType: 'staff', status: 'active', staffStores: { some: { storeId } } },
      select: { roles: true, usesScopedRoleGrants: true }
    })
    if (!actor || !(await resolveRolePermissions(prisma, await staffScopeRoles(prisma, request.user.sub, actor, 'store', storeId), 'store')).includes('orders.contact.call')) {
      throw createHttpError(403, '当前账号没有联系客户权限')
    }
    const { id } = z.object({ id: z.string().trim().min(1).max(120) }).parse(request.params)
    const order = await prisma.order.findFirst({
      where: { id, OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] },
      select: { status: true, contactPhone: true }
    })
    if (!order) throw createHttpError(404, '未找到本店订单')
    if (!CONTACTABLE_RENTAL_STATUSES.has(order.status) ||
        !/^\d{11}$/.test(order.contactPhone)) throw createHttpError(409, '当前订单无法拨号')
    return success({ phone: order.contactPhone })
  })

  app.get('/v1/tasks', { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')
    const query = listTasksSchema.extend({ view: z.literal('workbench').optional(), workbenchStatus: z.enum(['pending', 'active']).optional() }).parse(request.query)
    const pageSize = query.pageSize
    const skip = (query.page - 1) * pageSize
    const scope = await mobileTaskScope(prisma, request.user.sub, request.user.sessionId)
    const workbenchStatuses = query.workbenchStatus === 'active' ? ['accepted', 'in_progress'] : query.workbenchStatus === 'pending' ? ['pending'] : [...OPEN_TASK_STATUSES]
    const where = query.view === 'workbench'
      ? { AND: [scope, rentalWorkbenchTasks, { taskType: query.taskType, status: { in: workbenchStatuses } }] }
      : buildTaskWhere(query, scope)

    const [total, tasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where }),
      prisma.fulfillmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: query.view === 'workbench' ? [{ dueAt: 'asc' }, { id: 'asc' }] : [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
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

  app.get('/v1/tasks/:id/hosting-vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)
    if (task.taskType !== 'hosting_verify' || !task.hostingOwnerCarApplication) {
      throw createHttpError(404, '未找到托管核验任务')
    }
    const storeId = await intakeStoreScope(app, request)
    if (!storeId || storeId !== task.hostingOwnerCarApplication.storeId) throw createHttpError(403, '请由执行门店办理托管核验')

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      throw createHttpError(409, '车辆候选只在未完成的托管核验任务中可用')
    }

    return success({
      vehicles: await listHostingVerificationVehicleCandidates(prisma, {
        storeId: task.hostingOwnerCarApplication.storeId,
        accountId: task.hostingOwnerCarApplication.accountId
      })
    })
  })

  app.post('/v1/tasks/:id/evidence/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)
    await assertTaskAccessibleForActor(task, request.user)

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      throw createHttpError(409, 'onsite evidence can only be uploaded while task is open')
    }

    return success(await persistMultipartUpload(app, request, 'fulfillment-evidence', {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'fulfillment', entityId: id, purpose: 'evidence', visibility: 'private' }
    }))
  })

  app.put('/v1/tasks/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'staff') throw createHttpError(403, '请使用员工账号')

    const { id } = request.params as { id: string }
    return success(await updateTaskStatusForActor(app, request, id))
  })
}
