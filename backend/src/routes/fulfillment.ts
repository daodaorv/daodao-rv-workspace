import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { Prisma } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { success } from '../lib/response.js'
import { registerVehicleAcceptanceDraftRoutes } from './vehicle-acceptance.js'
import { acceptanceContentSchema } from '../services/vehicle-acceptance-content.js'
import {
  assertFulfillmentTaskStatusTransition,
  buildFulfillmentTaskStatusLogCreateInput,
  resolveFulfillmentOperatorSource,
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
  metrics: z.record(z.unknown()).default({}),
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
  revenueSharePercent: z.coerce.number().int().min(0).max(100).optional(),
  operationCertificateNo: z.string().trim().max(80).optional(),
  insuranceStatus: z.string().trim().max(120).optional(),
  insuranceExpireAt: z.string().trim().min(1).optional(),
  inspectionExpireAt: z.string().trim().min(1).optional(),
  nextMaintenanceAt: z.string().trim().min(1).optional()
}).strict()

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

function assertTaskAccessibleForActor(task: TaskWithRelations, actor: { sub: string; userType: string }) {
  if (task.assigneeId !== actor.sub && actor.userType !== 'pc_admin') {
    throw createHttpError(404, 'task not found')
  }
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
  request: { user: { sub: string; userType: string; phone?: string }; body: unknown },
  taskId: string
) {
  const parsed = updateTaskStatusSchema.safeParse(request.body)
  if (!parsed.success) throw createHttpError(400, '核验提交格式不正确，请检查必填资料；车辆配置和价格请在车辆库维护')
  const body = parsed.data
  assertVinFreeJson(body)
  const task = await findTaskOrThrow(taskId)

  assertTaskAccessibleForActor(task, request.user)

  assertFulfillmentTaskStatusTransition(task.status, body.status)
  const acceptance = body.status === 'completed' ? await prisma.vehicleAcceptance.findUnique({ where: { taskId } }) : null
  const requiresUnifiedAcceptance = process.env.UNIFIED_ACCEPTANCE_ENABLED === 'true' && ['pickup', 'return'].includes(task.taskType) && Boolean(task.orderId)
  if (body.status === 'completed' && requiresUnifiedAcceptance && !acceptance) throw createHttpError(409, '请从订单节点完成统一验收及双方确认')
  if (acceptance && acceptance.status !== 'completed') throw createHttpError(409, '统一验收尚未完成必要角色确认，不能完成订单节点')
  if (!acceptance) assertCompletionEvidence(task, body)

  const operatorSource = resolveFulfillmentOperatorSource(request.user.userType)
  const now = new Date()

  const updatedTask = await prisma.$transaction(async (tx) => {
    if (task.orderId && task.taskType === 'pickup' && body.status !== 'cancelled') {
      const [order] = await tx.$queryRaw<Array<{ cancellationRequestStatus: string | null }>>`SELECT cancellationRequestStatus FROM \`Order\` WHERE id = ${task.orderId} FOR UPDATE`
      if (order?.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能推进取车任务')
    }
    await tx.$queryRaw`SELECT \`id\` FROM \`FulfillmentTask\` WHERE \`id\` = ${task.id} FOR UPDATE`
    const currentTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })
    if (currentTask.status !== task.status || currentTask.assigneeId !== task.assigneeId) throw createHttpError(409, '任务已更新，请刷新后重试')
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
          metrics: { acceptanceId: currentAcceptance.id, acceptanceVersion: currentAcceptance.version, contentHash: currentAcceptance.contentHash, photos: content.photos, damages: content.damages },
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

        assetIntakeSnapshot = await syncHostingAssetIntake(tx, nextTask, body.assetIntake)
      }

      await writeFulfillmentTaskCompletionResult(tx, {
        taskId: nextTask.id,
        taskType: nextTask.taskType,
        taskStatus: nextTask.status,
        completionResult: body.completionResult,
        assetIntake: assetIntakeSnapshot,
        operatorId: request.user.sub
      })
      await syncFulfillmentOrderAfterTaskCompletion(tx, nextTask, body.note, body.completionResult)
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
  await registerVehicleAcceptanceDraftRoutes(app, '/v1/fulfillment/tasks')
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const [total, pending, accepted, inProgress, completed, unassigned, pendingPaymentReviews, pendingWalletWithdrawals, recentTasks] = await Promise.all([
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'pending' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'accepted' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'in_progress' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, status: 'completed' } }),
      prisma.fulfillmentTask.count({ where: { cooperationServiceId: null, assigneeId: null, status: { in: OPEN_TASK_STATUSES as unknown as string[] } } }),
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
      const changed = await tx.fulfillmentTask.updateMany({
        where: { id: task.id, status: task.status, assigneeId: task.assigneeId, dueAt: task.dueAt },
        data: {
          assigneeId: assignee?.id ?? null,
          dueAt: dueAt ?? task.dueAt
        }
      })
      if (changed.count !== 1) throw createHttpError(409, '任务已更新，请刷新后重试')
      const nextTask = await tx.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })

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

  app.put('/v1/fulfillment/tasks/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const { id } = request.params as { id: string }
    return success(await updateTaskStatusForActor(request, id))
  })

  app.post('/v1/fulfillment/tasks/:id/evidence/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)

    if (!OPEN_TASK_STATUSES.includes(task.status as (typeof OPEN_TASK_STATUSES)[number])) {
      throw createHttpError(409, '现场资料只能在执行记录未完成时上传')
    }

    return success(await persistMultipartUpload(app, request, 'fulfillment-evidence', {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'fulfillment', entityId: id, purpose: 'evidence', visibility: 'private' }
    }))
  })
}

export async function registerOpsFulfillmentRoutes(app: FastifyInstance) {
  await registerVehicleAcceptanceDraftRoutes(app, '/v1/tasks')
  app.get('/v1/workbench', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const where: Prisma.FulfillmentTaskWhereInput = {
      cooperationServiceId: null,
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

  app.get('/v1/tasks/:id/hosting-vehicles', { preHandler: [app.authenticate] }, async (request) => {
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    const task = await findTaskOrThrow(id)
    if (request.user.userType !== 'mobile_admin') {
      throw createHttpError(403, 'mobile admin permission required')
    }
    if (task.assigneeId !== request.user.sub) {
      throw createHttpError(404, 'task not found')
    }

    if (task.taskType !== 'hosting_verify' || !task.hostingOwnerCarApplication) {
      throw createHttpError(404, 'task not found')
    }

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
    assertTaskAccessibleForActor(task, request.user)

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
    ensureOpsUser(request)

    const { id } = request.params as { id: string }
    return success(await updateTaskStatusForActor(request, id))
  })
}
