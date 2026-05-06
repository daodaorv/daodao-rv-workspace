import type {
  AssignFulfillmentTaskParams,
  CreateFulfillmentTaskParams,
  FulfillmentTaskRecord,
  FulfillmentTaskType
} from '@/api/types'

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

export type FulfillmentTaskSubmitPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_order_no' | 'missing_assignee'; message: string }
  | { status: 'create'; payload: CreateFulfillmentTaskParams }
  | { status: 'assign'; taskId: string; payload: AssignFulfillmentTaskParams }

type UnsafeRecord = Record<string, unknown>

export type FulfillmentTaskCardDisplay = {
  rowKey: string
  title: string
  orderReference: string
  vehicleStoreSummary: string
  assigneeName: string
  assigneePhone: string
  statusName: string
  orderStatusName: string
  canAssign: boolean
}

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

function normalizeFulfillmentTask(value: unknown): FulfillmentTaskRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    taskNo: normalizeString(value.taskNo),
    taskType: normalizeString(value.taskType) as FulfillmentTaskRecord['taskType'],
    taskTypeName: normalizeString(value.taskTypeName),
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
    contactName: normalizeString(value.contactName),
    contactPhone: normalizeString(value.contactPhone),
    remarks: normalizeNullableString(value.remarks),
    note: normalizeNullableString(value.note),
    acceptedAt: normalizeNullableString(value.acceptedAt),
    startedAt: normalizeNullableString(value.startedAt),
    completedAt: normalizeNullableString(value.completedAt),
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

const TASK_TYPE_LABELS: Record<string, string> = {
  pickup: '取车任务',
  return: '还车任务',
  hosting_verify: '自有车现场核验'
}

const TASK_STATUS_LABELS: Record<string, string> = {
  pending: '待接单',
  accepted: '已接单',
  in_progress: '处理中',
  completed: '已完成',
  cancelled: '已取消'
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: '待支付',
  paid: '已支付',
  confirmed: '已确认',
  ready: '待取车',
  in_use: '使用中',
  completed: '已完成',
  cancelled: '已取消',
  refunded: '已退款'
}

export function createFulfillmentTaskCardDisplay(task: FulfillmentTaskRecord): FulfillmentTaskCardDisplay {
  const normalizedTask = normalizeFulfillmentTask(task)
  const rowKey = normalizedTask?.id || normalizedTask?.taskNo || 'unknown-task'
  const taskType = normalizedTask?.taskType || ''
  const title = TASK_TYPE_LABELS[taskType] || normalizedTask?.taskTypeName || taskType || '--'
  const orderReference = normalizedTask?.orderNo || normalizedTask?.applicationNo || '--'
  const vehicleName = normalizedTask?.vehicleName || '--'
  const storeName = normalizedTask?.storeName || '--'
  const assigneeName = normalizedTask?.assigneeName || '待分配'
  const assigneePhone = normalizedTask?.assigneePhone || '--'
  const statusCode = normalizedTask?.status.code ?? ''
  const statusName = TASK_STATUS_LABELS[statusCode] || normalizedTask?.status.name || statusCode || '--'
  const orderStatusCode = normalizedTask?.orderStatus?.code || ''
  const orderStatusName = ORDER_STATUS_LABELS[orderStatusCode] || normalizedTask?.orderStatus?.name || orderStatusCode || '--'

  return {
    rowKey,
    title,
    orderReference,
    vehicleStoreSummary: `${vehicleName} / ${storeName}`,
    assigneeName,
    assigneePhone,
    statusName,
    orderStatusName,
    canAssign: !['completed', 'cancelled'].includes(statusCode)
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

  const taskType = state.draftTask.taskType === 'return' ? 'return' : 'pickup'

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
