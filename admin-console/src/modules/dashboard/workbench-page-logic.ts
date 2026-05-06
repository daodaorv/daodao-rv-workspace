import type { AdminWorkbenchPayload, FulfillmentTaskRecord } from '@/api/types'

export type AdminWorkbenchSummary = AdminWorkbenchPayload['summary']

const EMPTY_SUMMARY: AdminWorkbenchSummary = {
  total: 0,
  pending: 0,
  accepted: 0,
  inProgress: 0,
  completed: 0,
  unassigned: 0
}

type UnsafeWorkbenchPayload = Partial<{
  summary: Partial<Record<keyof AdminWorkbenchSummary, unknown>>
  recentTasks: unknown
}>

type UnsafeRecord = Record<string, unknown>

export function evaluateAdminWorkbenchLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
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

export function normalizeAdminWorkbenchTask(value: unknown): FulfillmentTaskRecord | null {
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

export function normalizeAdminWorkbenchPayload(payload: UnsafeWorkbenchPayload) {
  const sourceSummary = payload.summary ?? {}
  const summary: AdminWorkbenchSummary = {
    total: normalizeNumber(sourceSummary.total),
    pending: normalizeNumber(sourceSummary.pending),
    accepted: normalizeNumber(sourceSummary.accepted),
    inProgress: normalizeNumber(sourceSummary.inProgress),
    completed: normalizeNumber(sourceSummary.completed),
    unassigned: normalizeNumber(sourceSummary.unassigned)
  }

  return {
    summary,
    recentTasks: Array.isArray(payload.recentTasks)
      ? payload.recentTasks
          .map(normalizeAdminWorkbenchTask)
          .filter((task): task is FulfillmentTaskRecord => Boolean(task))
      : []
  }
}

export function createEmptyAdminWorkbenchSummary() {
  return {
    ...EMPTY_SUMMARY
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

export function createAdminWorkbenchTaskDisplay(task: FulfillmentTaskRecord) {
  const normalizedTask = normalizeAdminWorkbenchTask(task)
  const rowKey = normalizedTask?.id || normalizedTask?.taskNo || 'unknown-task'
  const taskType = normalizedTask?.taskType || ''
  const title = TASK_TYPE_LABELS[taskType] || normalizedTask?.taskTypeName || taskType || '--'
  const orderNo = normalizedTask?.orderNo || '--'
  const vehicleName = normalizedTask?.vehicleName || '--'
  const storeName = normalizedTask?.storeName || '--'
  const assigneeName = normalizedTask?.assigneeName || '待分配'
  const statusCode = normalizedTask?.status.code || ''
  const statusName = TASK_STATUS_LABELS[statusCode] || normalizedTask?.status.name || statusCode || '--'

  return {
    rowKey,
    title,
    subtitle: `${orderNo} / ${vehicleName}`,
    storeName,
    assigneeName,
    statusName
  }
}
