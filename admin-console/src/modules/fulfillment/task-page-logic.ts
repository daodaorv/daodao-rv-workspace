import { getOrderStatusName } from '../orders/order-utils'
import type { AssignFulfillmentTaskParams, CreateFulfillmentTaskParams, FulfillmentTaskCompletionResultInput, FulfillmentTaskRecord, FulfillmentTaskStatus, FulfillmentTaskType, UpdateFulfillmentTaskStatusParams } from '@/api/types/fulfillment'

export type FulfillmentTaskDraft = Omit<CreateFulfillmentTaskParams, 'taskType'> & {
  taskType: FulfillmentTaskType
}

export type FulfillmentTaskLoadState = {
  loading: boolean
}

export type FulfillmentTaskSubmitState = {
  creating: boolean
  editingTaskId: string
  draftTask: FulfillmentTaskDraft
}

export type FulfillmentTaskActionDraft = {
  note?: string
  summary?: string
  mileage?: string
  fuelLevel?: string
  batteryLevel?: string
  waterLevel?: string
  equipmentStatus?: string
  equipmentItems?: string[]
  exteriorStatus?: string
  exteriorIssues?: string[]
  interiorStatus?: string
  interiorIssues?: string[]
  tireStatus?: string
  tireStatusOption?: string
  dashboardStatus?: string
  dashboardStatusOption?: string
  rvLivingSystemStatus?: string
  rvLivingSystemItems?: string[]
  documentStatus?: string
  documentItems?: string[]
  customerConfirmation?: string
  customerConfirmationOption?: string
  photoAssetIds?: string[]
  signatureAssetId?: string
  costYuan?: string
  issueSummary?: string
  damageSummary?: string
  overtimeMinutes?: string
  cleaningStatus?: string
}

export type FulfillmentTaskActionPlan =
  | { status: 'busy' }
  | {
      status: 'invalid'
      reason:
        | 'missing_task_id'
        | 'missing_status'
        | 'missing_summary'
        | 'missing_checklist'
        | 'missing_photos'
        | 'invalid_assets'
        | 'invalid_mileage'
        | 'invalid_cost'
        | 'invalid_overtime'
      message: string
    }
  | { status: 'ready'; taskId: string; payload: UpdateFulfillmentTaskStatusParams; successMessage: string }

export type FulfillmentTaskSubmitPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_order_no' | 'missing_task_type' | 'missing_assignee'; message: string }
  | { status: 'create'; payload: CreateFulfillmentTaskParams }
  | { status: 'assign'; taskId: string; payload: AssignFulfillmentTaskParams }

type UnsafeRecord = Record<string, unknown>

export type FulfillmentTaskCardDisplay = {
  rowKey: string
  title: string
  orderReference: string
  incidentReference: string
  incidentStatus: string
  vehicleStoreSummary: string
  assigneeName: string
  assigneePhone: string
  statusName: string
  orderStatusName: string
  canAssign: boolean
  canAdvance: boolean
  canComplete: boolean
  nextStatus?: Exclude<FulfillmentTaskStatus, 'pending' | 'completed' | 'cancelled'>
  nextActionLabel?: string
  requiresCompletionSummary: boolean
  canOpenIncidentHandling: boolean
  incidentHandlingRoute?: FulfillmentTaskIncidentRoute
}

export type FulfillmentTaskIncidentRoute = {
  path: '/orders/aftersale'
  query: {
    incidentId: string
  }
}

const TASK_TYPE_LABELS: Record<string, string> = {
  pickup: '取车交付记录',
  return: '还车回收记录',
  hosting_verify: '自有车现场核验',
  incident_followup: '异常跟进记录',
  repair: '维修处理记录',
  cleaning: '整备清洁',
  maintenance: '维修保养',
  inspection: '巡检记录'
}

const TASK_STATUS_LABELS: Record<string, string> = {
  pending: '待接单',
  accepted: '已接单',
  in_progress: '处理中',
  completed: '已完成',
  cancelled: '已取消'
}

const NEXT_STATUS_FLOW: Partial<Record<FulfillmentTaskStatus, 'accepted' | 'in_progress'>> = {
  pending: 'accepted',
  accepted: 'in_progress'
}

const SUMMARY_REQUIRED_TASK_TYPES = new Set([
  'pickup',
  'return',
  'incident_followup',
  'repair',
  'cleaning',
  'maintenance',
  'inspection'
])

export function evaluateFulfillmentTaskLoad(state: FulfillmentTaskLoadState) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null || value === undefined) {
    return null
  }

  return typeof value === 'string' ? value.trim() : null
}

function isAssetId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value.trim())
}

function normalizeAssetIds(value: unknown) {
  return Array.isArray(value)
    ? Array.from(new Set(value.filter(isAssetId).map((item) => item.trim())))
    : []
}

function normalizeChecklistSelection(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function mergeChecklistSelection(selected: unknown, manualText: unknown) {
  const parts = [
    ...normalizeChecklistSelection(selected),
    normalizeString(manualText)
  ].filter(Boolean)

  return Array.from(new Set(parts)).join('；')
}

function normalizeOptionalIntegerText(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : NaN
}

function normalizeOptionalMoneyToCents(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (!normalized) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : NaN
}

function normalizeStatus(value: unknown): FulfillmentTaskRecord['status'] {
  if (typeof value === 'string') {
    return {
      code: value.trim(),
      name: ''
    }
  }

  if (!isPlainRecord(value)) {
    return {
      code: '',
      name: ''
    }
  }

  return {
    code: normalizeString(value.code),
    name: normalizeString(value.name)
  }
}

function normalizeCompletionResult(value: unknown): FulfillmentTaskRecord['completionResult'] {
  if (!isPlainRecord(value)) {
    return null
  }

  const resultType = normalizeString(value.resultType)
  if (!resultType) {
    return null
  }

  return {
    id: normalizeString(value.id) || undefined,
    taskId: normalizeString(value.taskId) || undefined,
    taskType: normalizeString(value.taskType) || undefined,
    resultType,
    status: normalizeString(value.status) || undefined,
    summary: normalizeString(value.summary) || undefined,
    costCents: typeof value.costCents === 'number' ? value.costCents : undefined,
    assetIds: Array.isArray(value.assetIds) ? normalizeAssetIds(value.assetIds) : undefined,
    checklist: Array.isArray(value.checklist)
      ? value.checklist.filter(isPlainRecord).map((item) => ({
          code: normalizeString(item.code),
          label: normalizeString(item.label) || undefined,
          passed: typeof item.passed === 'boolean' ? item.passed : undefined,
          result: normalizeString(item.result) || undefined,
          remark: normalizeString(item.remark) || undefined,
          assetIds: Array.isArray(item.assetIds) ? normalizeAssetIds(item.assetIds) : undefined
        }))
      : undefined,
    metrics: isPlainRecord(value.metrics) ? value.metrics : undefined,
    issueReports: Array.isArray(value.issueReports)
      ? value.issueReports.filter(isPlainRecord).map((item) => ({
          code: normalizeString(item.code),
          severity: normalizeString(item.severity) || undefined,
          resolved: typeof item.resolved === 'boolean' ? item.resolved : undefined,
          remark: normalizeString(item.remark) || undefined,
          assetIds: Array.isArray(item.assetIds) ? normalizeAssetIds(item.assetIds) : undefined
        }))
      : undefined,
    assetIntake: value.assetIntake,
    createdById: normalizeString(value.createdById) || undefined,
    createdAt: normalizeString(value.createdAt) || undefined,
    updatedAt: normalizeString(value.updatedAt) || undefined
  }
}

function normalizeFulfillmentTask(value: unknown): FulfillmentTaskRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    taskNo: normalizeString(value.taskNo),
    taskType: normalizeString(value.taskType) as FulfillmentTaskRecord['taskType'],
    taskTypeName: normalizeString(value.taskTypeName),
    ...(typeof value.canOperate === 'boolean' ? { canOperate: value.canOperate } : {}),
    status: normalizeStatus(value.status),
    orderId: normalizeNullableString(value.orderId),
    orderNo: normalizeNullableString(value.orderNo),
    orderStatus: normalizeStatus(value.orderStatus),
    vehicleId: normalizeNullableString(value.vehicleId),
    vehicleName: normalizeNullableString(value.vehicleName),
    storeId: normalizeString(value.storeId),
    storeName: normalizeString(value.storeName),
    pickupTime: normalizeString(value.pickupTime),
    returnTime: normalizeString(value.returnTime),
    dueAt: normalizeNullableString(value.dueAt),
    assigneeId: normalizeNullableString(value.assigneeId),
    assigneeName: normalizeNullableString(value.assigneeName),
    assigneePhone: normalizeNullableString(value.assigneePhone),
    applicationId: normalizeNullableString(value.applicationId),
    applicationNo: normalizeNullableString(value.applicationNo),
    applicationType: normalizeNullableString(value.applicationType),
    sourceType: normalizeNullableString(value.sourceType),
    sourceId: normalizeNullableString(value.sourceId),
    incidentReportId: normalizeNullableString(value.incidentReportId),
    incidentReportNo: normalizeNullableString(value.incidentReportNo),
    incidentStatus: normalizeNullableString(value.incidentStatus),
    incidentOperationRecordId: normalizeNullableString(value.incidentOperationRecordId),
    contactName: normalizeString(value.contactName),
    contactPhone: normalizeString(value.contactPhone),
    remarks: normalizeNullableString(value.remarks),
    note: normalizeNullableString(value.note),
    acceptedAt: normalizeNullableString(value.acceptedAt),
    startedAt: normalizeNullableString(value.startedAt),
    completedAt: normalizeNullableString(value.completedAt),
    cancelledAt: normalizeNullableString(value.cancelledAt),
    completionResult: normalizeCompletionResult(value.completionResult),
    createdAt: normalizeString(value.createdAt),
    updatedAt: normalizeString(value.updatedAt)
  }
}

export function normalizeFulfillmentTaskListPayload(payload: unknown) {
  const sourcePayload = isPlainRecord(payload) ? payload : {}

  return {
    tasks: Array.isArray(sourcePayload.tasks)
      ? sourcePayload.tasks
          .map(normalizeFulfillmentTask)
          .filter((task): task is FulfillmentTaskRecord => Boolean(task?.id))
    : []
  }
}

export function getFulfillmentTaskStatusCode(task: Pick<FulfillmentTaskRecord, 'status'> | null | undefined) {
  return normalizeString(task?.status?.code) as FulfillmentTaskStatus | ''
}

export function getFulfillmentTaskNextStatus(task: Pick<FulfillmentTaskRecord, 'status'> | null | undefined) {
  const currentStatus = getFulfillmentTaskStatusCode(task)
  return currentStatus && Object.hasOwn(NEXT_STATUS_FLOW, currentStatus) ? NEXT_STATUS_FLOW[currentStatus] : undefined
}

export function canAdvanceFulfillmentTask(task: Pick<FulfillmentTaskRecord, 'status'> | null | undefined) {
  return Boolean(getFulfillmentTaskNextStatus(task))
}

export function canCompleteFulfillmentTask(task: Pick<FulfillmentTaskRecord, 'status'> | null | undefined) {
  return ['pending', 'accepted', 'in_progress'].includes(getFulfillmentTaskStatusCode(task))
}

export function requiresCompletionSummary(task: Pick<FulfillmentTaskRecord, 'taskType'> | null | undefined) {
  return SUMMARY_REQUIRED_TASK_TYPES.has(normalizeString(task?.taskType))
}

export function isStructuredFulfillmentCompletionTask(task: Pick<FulfillmentTaskRecord, 'taskType'> | null | undefined) {
  return ['pickup', 'return', 'cleaning'].includes(normalizeString(task?.taskType))
}

export function buildIncidentHandlingRoute(
  task: Pick<FulfillmentTaskRecord, 'sourceType' | 'sourceId' | 'incidentReportId'> | null | undefined
): FulfillmentTaskIncidentRoute | undefined {
  if (normalizeString(task?.sourceType) !== 'order_incident_task') {
    return undefined
  }

  const incidentId = normalizeString(task?.incidentReportId) || normalizeString(task?.sourceId)
  if (!incidentId) {
    return undefined
  }

  return {
    path: '/orders/aftersale',
    query: {
      incidentId
    }
  }
}

export function createFulfillmentTaskCardDisplay(task: FulfillmentTaskRecord): FulfillmentTaskCardDisplay {
  const normalizedTask = normalizeFulfillmentTask(task)
  const rowKey = normalizedTask?.id || normalizedTask?.taskNo || 'unknown-task'
  const taskType = normalizedTask?.taskType || ''
  const title = taskType ? (Object.hasOwn(TASK_TYPE_LABELS, taskType) ? TASK_TYPE_LABELS[taskType] : '任务类型待核查') : '--'
  const incidentReference = normalizedTask?.incidentReportNo || ''
  const orderReference = incidentReference
    ? `${incidentReference} / ${normalizedTask?.orderNo || '--'}`
    : normalizedTask?.orderNo || normalizedTask?.applicationNo || '--'
  const vehicleName = normalizedTask?.vehicleName || '--'
  const storeName = normalizedTask?.storeName || '--'
  const assigneeName = normalizedTask?.assigneeName || '待分配'
  const assigneePhone = normalizedTask?.assigneePhone || '--'
  const statusCode = normalizedTask?.status.code ?? ''
  const statusName = statusCode ? (Object.hasOwn(TASK_STATUS_LABELS, statusCode) ? TASK_STATUS_LABELS[statusCode] : '任务状态待核查') : '--'
  const orderStatusCode = normalizedTask?.orderStatus?.code || ''
  const orderStatusName = orderStatusCode ? getOrderStatusName(orderStatusCode) : '--'
  const nextStatus = getFulfillmentTaskNextStatus(normalizedTask)
  const incidentHandlingRoute = buildIncidentHandlingRoute(normalizedTask)

  return {
    rowKey,
    title,
    orderReference,
    incidentReference,
    incidentStatus: normalizedTask?.incidentStatus || '',
    vehicleStoreSummary: `${vehicleName} / ${storeName}`,
    assigneeName,
    assigneePhone,
    statusName,
    orderStatusName,
    canAssign: ['pending', 'accepted', 'in_progress'].includes(statusCode),
    canAdvance: Boolean(nextStatus),
    canComplete: canCompleteFulfillmentTask(normalizedTask),
    nextStatus,
    nextActionLabel: nextStatus ? `记录为${TASK_STATUS_LABELS[nextStatus]}` : undefined,
    requiresCompletionSummary: requiresCompletionSummary(normalizedTask),
    canOpenIncidentHandling: Boolean(incidentHandlingRoute),
    incidentHandlingRoute
  }
}

export function buildFulfillmentTaskSubmitPlan(state: FulfillmentTaskSubmitState): FulfillmentTaskSubmitPlan {
  if (state.creating) {
    return {
      status: 'busy'
    }
  }

  const orderNo = state.draftTask.orderNo.trim()
  const assigneeId = state.draftTask.assigneeId?.trim() ?? ''
  const dueAt = state.draftTask.dueAt?.trim()

  if (!state.editingTaskId && !orderNo) {
    return {
      status: 'invalid',
      reason: 'missing_order_no',
      message: '请先输入订单号'
    }
  }

  if (!assigneeId) {
    return {
      status: 'invalid',
      reason: 'missing_assignee',
      message: '请选择执行人'
    }
  }

  if (state.editingTaskId) {
    return {
      status: 'assign',
      taskId: state.editingTaskId,
      payload: {
        assigneeId,
        ...(dueAt ? { dueAt } : {})
      }
    }
  }

  const taskType = normalizeString(state.draftTask.taskType) as FulfillmentTaskType

  if (!taskType || !TASK_TYPE_LABELS[taskType]) {
    return {
      status: 'invalid',
      reason: 'missing_task_type',
      message: '请选择记录类型'
    }
  }

  return {
    status: 'create',
    payload: {
      orderNo,
      taskType,
      assigneeId,
      ...(dueAt ? { dueAt } : {})
    }
  }
}

export function buildFulfillmentTaskActionPlan(options: {
  task: FulfillmentTaskRecord
  nextStatus: Exclude<FulfillmentTaskStatus, 'pending'>
  draft?: FulfillmentTaskActionDraft
  acting: boolean
}): FulfillmentTaskActionPlan {
  if (options.acting) {
    return {
      status: 'busy'
    }
  }

  const taskId = normalizeString(options.task.id)
  if (!taskId) {
    return {
      status: 'invalid',
      reason: 'missing_task_id',
      message: '缺少任务 ID'
    }
  }

  const nextStatus = normalizeString(options.nextStatus) as Exclude<FulfillmentTaskStatus, 'pending'>
  if (!nextStatus) {
    return {
      status: 'invalid',
      reason: 'missing_status',
      message: '缺少目标状态'
    }
  }

  const summary = normalizeString(options.draft?.summary)
  const note = normalizeString(options.draft?.note)

  if (nextStatus === 'completed' && requiresCompletionSummary(options.task) && !summary) {
    return {
      status: 'invalid',
      reason: 'missing_summary',
      message: '完成现场记录前请填写处理摘要'
    }
  }

  const mileage = normalizeOptionalIntegerText(options.draft?.mileage)
  if (Number.isNaN(mileage)) {
    return {
      status: 'invalid',
      reason: 'invalid_mileage',
      message: '里程必须是大于等于 0 的整数'
    }
  }

  const costCents = normalizeOptionalMoneyToCents(options.draft?.costYuan)
  if (Number.isNaN(costCents)) {
    return {
      status: 'invalid',
      reason: 'invalid_cost',
      message: '费用金额必须是大于等于 0 的数字'
    }
  }

  const overtimeMinutes = normalizeOptionalIntegerText(options.draft?.overtimeMinutes)
  if (Number.isNaN(overtimeMinutes)) {
    return {
      status: 'invalid',
      reason: 'invalid_overtime',
      message: '超时分钟数必须是大于等于 0 的整数'
    }
  }

  const payload: UpdateFulfillmentTaskStatusParams = {
    status: nextStatus
  }

  const taskType = normalizeString(options.task.taskType)
  const photoAssetIds = normalizeAssetIds(options.draft?.photoAssetIds)
  const signatureAssetId = normalizeString(options.draft?.signatureAssetId)
  if ((options.draft?.photoAssetIds && (!Array.isArray(options.draft.photoAssetIds) || options.draft.photoAssetIds.some((item) => !isAssetId(item)))) ||
      (signatureAssetId && !isAssetId(signatureAssetId))) {
    return { status: 'invalid', reason: 'invalid_assets', message: '现场资料必须使用当前任务上传的私有资产，请重新上传' }
  }
  const assetIds = Array.from(new Set([...photoAssetIds, ...(signatureAssetId ? [signatureAssetId] : [])]))
  const fuelLevel = normalizeString(options.draft?.fuelLevel)
  const batteryLevel = normalizeString(options.draft?.batteryLevel)
  const waterLevel = normalizeString(options.draft?.waterLevel)
  const equipmentStatus = normalizeString(options.draft?.equipmentStatus)
  const equipmentChecklist = mergeChecklistSelection(options.draft?.equipmentItems, options.draft?.equipmentStatus)
  const exteriorStatus = mergeChecklistSelection(options.draft?.exteriorIssues, options.draft?.exteriorStatus)
  const interiorStatus = mergeChecklistSelection(options.draft?.interiorIssues, options.draft?.interiorStatus)
  const tireStatus = mergeChecklistSelection(options.draft?.tireStatusOption ? [options.draft.tireStatusOption] : [], options.draft?.tireStatus)
  const dashboardStatus = mergeChecklistSelection(options.draft?.dashboardStatusOption ? [options.draft.dashboardStatusOption] : [], options.draft?.dashboardStatus)
  const rvLivingSystemStatus = mergeChecklistSelection(options.draft?.rvLivingSystemItems, options.draft?.rvLivingSystemStatus)
  const documentStatus = mergeChecklistSelection(options.draft?.documentItems, options.draft?.documentStatus)
  const customerConfirmation = mergeChecklistSelection(
    options.draft?.customerConfirmationOption ? [options.draft.customerConfirmationOption] : [],
    options.draft?.customerConfirmation
  )
  const cleaningStatus = normalizeString(options.draft?.cleaningStatus)

  if (nextStatus === 'completed' && isStructuredFulfillmentCompletionTask(options.task)) {
    const hasChecklistInput =
      mileage !== undefined ||
      Boolean(
        fuelLevel ||
        batteryLevel ||
        waterLevel ||
        equipmentStatus ||
        equipmentChecklist ||
        exteriorStatus ||
        interiorStatus ||
        tireStatus ||
        dashboardStatus ||
        rvLivingSystemStatus ||
        documentStatus ||
        customerConfirmation ||
        signatureAssetId ||
        cleaningStatus
      )

    if (!hasChecklistInput) {
      return {
        status: 'invalid',
        reason: 'missing_checklist',
        message: '完成取车、还车或整备前请填写验车单'
      }
    }

    if (assetIds.length === 0) {
      return {
        status: 'invalid',
        reason: 'missing_photos',
        message: '完成取车、还车或整备前请上传现场照片或签收凭证'
      }
    }
  }

  if (note) {
    payload.note = note
  }

  if (summary) {
    const issueSummary = normalizeString(options.draft?.issueSummary)
    const damageSummary = normalizeString(options.draft?.damageSummary)
    const metrics: Record<string, unknown> = {
      source: 'admin_console',
      fulfillmentTaskType: taskType
    }

    if (mileage !== undefined) {
      metrics.mileage = mileage
    }
    if (fuelLevel) {
      metrics.fuelLevel = fuelLevel
    }
    if (batteryLevel) {
      metrics.batteryLevel = batteryLevel
    }
    if (waterLevel) {
      metrics.waterLevel = waterLevel
    }
    if (equipmentStatus) {
      metrics.equipmentStatus = equipmentStatus
    }
    if (equipmentChecklist) {
      metrics.equipmentChecklist = equipmentChecklist
    }
    if (exteriorStatus) {
      metrics.exteriorStatus = exteriorStatus
    }
    if (interiorStatus) {
      metrics.interiorStatus = interiorStatus
    }
    if (tireStatus) {
      metrics.tireStatus = tireStatus
    }
    if (dashboardStatus) {
      metrics.dashboardStatus = dashboardStatus
    }
    if (rvLivingSystemStatus) {
      metrics.rvLivingSystemStatus = rvLivingSystemStatus
    }
    if (documentStatus) {
      metrics.documentStatus = documentStatus
    }
    if (customerConfirmation) {
      metrics.customerConfirmation = customerConfirmation
    }
    if (signatureAssetId) {
      metrics.signatureAssetId = signatureAssetId
    }
    if (damageSummary) {
      metrics.damageSummary = damageSummary
    }
    if (overtimeMinutes !== undefined) {
      metrics.overtimeMinutes = overtimeMinutes
    }
    if (cleaningStatus) {
      metrics.cleaningStatus = cleaningStatus
    }

    const checklist: NonNullable<FulfillmentTaskCompletionResultInput['checklist']> = []
    if (mileage !== undefined) {
      checklist.push({
        code: `${taskType || 'task'}_mileage`,
        label: taskType === 'return' ? '还车里程' : '交付里程',
        passed: true,
        result: String(mileage)
      })
    }
    if (fuelLevel || batteryLevel || waterLevel) {
      checklist.push({
        code: `${taskType || 'task'}_energy_water`,
        label: '油电水状态',
        passed: true,
        remark: [fuelLevel && `油量 ${fuelLevel}`, batteryLevel && `电量 ${batteryLevel}`, waterLevel && `水量 ${waterLevel}`]
          .filter(Boolean)
          .join('；')
      })
    }
    if (equipmentChecklist || equipmentStatus) {
      checklist.push({
        code: `${taskType || 'task'}_equipment`,
        label: '随车设备',
        passed: true,
        remark: equipmentChecklist || equipmentStatus
      })
    }
    if (exteriorStatus) {
      checklist.push({
        code: `${taskType || 'task'}_exterior`,
        label: '外观与车身',
        passed: true,
        remark: exteriorStatus
      })
    }
    if (interiorStatus) {
      checklist.push({
        code: `${taskType || 'task'}_interior`,
        label: '内饰与卫生',
        passed: true,
        remark: interiorStatus
      })
    }
    if (tireStatus || dashboardStatus) {
      checklist.push({
        code: `${taskType || 'task'}_vehicle_safety`,
        label: '轮胎与仪表',
        passed: true,
        remark: [tireStatus && `轮胎 ${tireStatus}`, dashboardStatus && `仪表 ${dashboardStatus}`].filter(Boolean).join('；')
      })
    }
    if (rvLivingSystemStatus) {
      checklist.push({
        code: `${taskType || 'task'}_rv_living_system`,
        label: '房车生活系统',
        passed: true,
        remark: rvLivingSystemStatus
      })
    }
    if (documentStatus || customerConfirmation) {
      checklist.push({
        code: `${taskType || 'task'}_documents_customer_confirmation`,
        label: '证件资料与客户确认',
        passed: true,
        remark: [documentStatus && `资料 ${documentStatus}`, customerConfirmation && `客户 ${customerConfirmation}`].filter(Boolean).join('；')
      })
    }
    if (signatureAssetId) {
      checklist.push({
        code: `${taskType || 'task'}_signature`,
        label: '签收凭证',
        passed: true,
        assetIds: [signatureAssetId]
      })
    }
    if ((taskType === 'return' || taskType === 'cleaning') && cleaningStatus) {
      checklist.push({
        code: `${taskType}_cleaning`,
        label: taskType === 'cleaning' ? '整备验收' : '清洁状态',
        passed: true,
        result: cleaningStatus
      })
    }

    const issueReports: NonNullable<FulfillmentTaskCompletionResultInput['issueReports']> = []
    if (issueSummary) {
      issueReports.push({
        code: `${taskType || 'task'}_exception`,
        severity: 'normal',
        resolved: false,
        remark: issueSummary,
        assetIds
      })
    }
    if (taskType === 'return' && damageSummary) {
      issueReports.push({
        code: 'return_damage',
        severity: 'high',
        resolved: false,
        remark: damageSummary,
        assetIds
      })
    }

    payload.completionResult = {
      resultType: taskType === 'pickup'
        ? 'pc_admin_pickup_completion'
        : taskType === 'return'
          ? 'pc_admin_return_completion'
          : taskType === 'cleaning'
            ? 'pc_admin_turnaround_completion'
            : 'pc_admin_task_completion',
      summary,
      ...(mileage !== undefined ? { mileage } : {}),
      ...(costCents !== undefined ? { costCents } : {}),
      ...(assetIds.length > 0 ? { assetIds } : {}),
      ...(checklist.length > 0 ? { checklist } : {}),
      ...(Object.keys(metrics).length > 2 ? { metrics } : {}),
      ...(issueReports.length > 0 ? { issueReports } : {})
    }

    if (!payload.note) {
      payload.note = summary
    }
  }

  const successMessage = nextStatus === 'completed'
    ? '现场执行记录已完成并同步订单节点'
    : `现场执行记录已记录为${TASK_STATUS_LABELS[nextStatus] || nextStatus}`

  return {
    status: 'ready',
    taskId,
    payload,
    successMessage
  }
}
