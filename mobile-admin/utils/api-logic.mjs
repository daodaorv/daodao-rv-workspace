export const ORDER_STATUS_LABELS = {
  pending: '待支付',
  paid: '已支付',
  confirmed: '已确认',
  ready: '待取车',
  in_use: '使用中',
  completed: '已完成',
  cancelled: '已取消',
  refunded: '已退款'
}

export const TASK_STATUS_LABELS = {
  pending: '待接单',
  accepted: '已接单',
  in_progress: '处理中',
  completed: '已完成',
  cancelled: '已取消'
}

export const TASK_TYPE_LABELS = {
  pickup: '取车任务',
  return: '还车任务',
  hosting_verify: '自有车现场核验'
  ,
  incident_followup: 'Incident follow-up',
  repair: 'Repair work order',
  cleaning: 'Cleaning work order',
  maintenance: 'Maintenance work order',
  inspection: 'Inspection work order'
}

export function normalizeRequiredPathParam(value, fieldName) {
  const normalized = typeof value === 'string' ? value.trim() : ''

  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }

  return normalized
}

function normalizeOptionalStringParam(value) {
  const normalized = typeof value === 'string' ? value.trim() : ''
  return normalized || undefined
}

function normalizeOptionalIntegerParam(value) {
  const normalized = typeof value === 'string' ? value.trim() : value

  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

function appendOptionalStringParam(query, key, value, { omitValues = [] } = {}) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized || omitValues.includes(normalized.toLowerCase())) {
    return
  }

  query[key] = normalized
}

function appendOptionalIntegerParam(query, key, value) {
  const normalized = normalizeOptionalIntegerParam(value)
  if (typeof normalized === 'number') {
    query[key] = normalized
  }
}

function compactQueryParams(query) {
  return Object.keys(query).length > 0 ? query : undefined
}

function normalizeRequiredBodyParam(value, fieldName) {
  const normalized = typeof value === 'string' ? value.trim() : ''

  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }

  return normalized
}

function normalizeCode(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePayloadString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNullablePayloadString(value) {
  if (value === null) {
    return null
  }

  return normalizeOptionalStringParam(value)
}

function normalizeTaskStatusPayload(value) {
  if (typeof value === 'string') {
    return normalizePayloadString(value)
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return ''
  }

  return {
    code: normalizePayloadString(value.code),
    name: normalizePayloadString(value.name)
  }
}

function normalizePayloadStringArray(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string').map((item) => item.trim())
    : []
}

const OPS_TASK_CORE_STRING_FIELDS = new Set(['id', 'taskNo', 'taskType', 'taskTypeName'])
const OPS_TASK_NULLABLE_STRING_FIELDS = new Set([
  'acceptedAt',
  'applicationId',
  'applicationNo',
  'applicationType',
  'assigneeId',
  'assigneeName',
  'completedAt',
  'contactName',
  'contactPhone',
  'createdAt',
  'dueAt',
  'insuranceType',
  'licenseImage',
  'licensePlate',
  'note',
  'orderId',
  'orderNo',
  'remarks',
  'startedAt',
  'storeId',
  'storeName',
  'updatedAt',
  'vehicleId',
  'vehicleName'
])

function encodeRequiredPathParam(value, fieldName) {
  return encodeURIComponent(normalizeRequiredPathParam(value, fieldName))
}

export function buildLoginPayload(payload) {
  return {
    phone: normalizeRequiredBodyParam(payload?.phone, 'phone'),
    password: normalizeRequiredBodyParam(payload?.password, 'password')
  }
}

export function buildOrderDetailPath(orderIdOrOrderNo) {
  return `/v1/orders/${encodeRequiredPathParam(orderIdOrOrderNo, 'orderIdOrOrderNo')}`
}

export function buildOrderStatusPath(orderNo) {
  return `/v1/orders/${encodeRequiredPathParam(orderNo, 'orderNo')}/status`
}

export function buildOrderCancelPath(orderId) {
  return `/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/cancel`
}

export function buildOrderDeletePath(orderId) {
  return `/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}`
}

export function buildFulfillmentTaskStatusPath(taskId) {
  return `/ops/v1/tasks/${encodeRequiredPathParam(taskId, 'taskId')}/status`
}

export function buildStoreQueryParams(cityId) {
  const normalizedCityId = normalizeOptionalStringParam(cityId)
  return normalizedCityId ? { cityId: normalizedCityId } : undefined
}

export function buildOrderListQueryParams(params) {
  if (!params || typeof params !== 'object') {
    return undefined
  }

  const query = {}
  appendOptionalStringParam(query, 'status', params.status, { omitValues: ['all'] })
  appendOptionalIntegerParam(query, 'page', params.page)
  appendOptionalIntegerParam(query, 'pageSize', params.pageSize)
  appendOptionalIntegerParam(query, 'limit', params.limit)

  return compactQueryParams(query)
}

export function buildOpsTaskListQueryParams(params) {
  if (!params || typeof params !== 'object') {
    return undefined
  }

  const query = {}
  appendOptionalStringParam(query, 'status', params.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'taskType', params.taskType, { omitValues: ['all'] })
  appendOptionalIntegerParam(query, 'page', params.page)
  appendOptionalIntegerParam(query, 'pageSize', params.pageSize)

  return compactQueryParams(query)
}

export function buildOrderStatusPayload(status) {
  return {
    status: normalizeRequiredBodyParam(status, 'status')
  }
}

export function buildOrderCancelPayload(reason) {
  const normalizedReason = normalizeOptionalStringParam(reason)
  return normalizedReason ? { reason: normalizedReason } : {}
}

function normalizeTaskStatusExtraPayloadValue(value, fieldName = '') {
  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeTaskStatusExtraPayloadValue(item))
      .filter((item) => typeof item !== 'undefined')
  }

  if (value && typeof value === 'object') {
    const normalized = {}

    for (const [key, nestedValue] of Object.entries(value)) {
      const nextValue = normalizeTaskStatusExtraPayloadValue(nestedValue, key)
      if (typeof nextValue !== 'undefined') {
        normalized[key] = nextValue
      }
    }

    return Object.keys(normalized).length > 0 ? normalized : undefined
  }

  if (typeof value === 'string') {
    const normalized = value.trim()
    if (!normalized) {
      return undefined
    }

    return fieldName === 'vin' ? normalized.toUpperCase() : normalized
  }

  return typeof value === 'undefined' ? undefined : value
}

function normalizeTaskStatusExtraPayload(extraPayload) {
  if (!extraPayload || typeof extraPayload !== 'object' || Array.isArray(extraPayload)) {
    return {}
  }

  const payload = {}

  for (const key of ['completionResult', 'assetIntake']) {
    const normalized = normalizeTaskStatusExtraPayloadValue(extraPayload[key])
    if (typeof normalized !== 'undefined') {
      payload[key] = normalized
    }
  }

  return payload
}

export function buildFulfillmentTaskStatusPayload(status, note, extraPayload) {
  const payload = {
    status: normalizeRequiredBodyParam(status, 'status')
  }
  const normalizedNote = normalizeOptionalStringParam(note)

  return {
    ...payload,
    ...(normalizedNote ? { note: normalizedNote } : {}),
    ...normalizeTaskStatusExtraPayload(extraPayload)
  }
}

export function normalizeOpsTaskPayload(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    return null
  }

  const normalized = {}

  for (const key of Object.keys(task)) {
    const value = task[key]

    if (key === 'status' || key === 'orderStatus') {
      normalized[key] = normalizeTaskStatusPayload(value)
    } else if (key === 'photos') {
      normalized[key] = normalizePayloadStringArray(value)
    } else if (OPS_TASK_CORE_STRING_FIELDS.has(key)) {
      normalized[key] = normalizePayloadString(value)
    } else if (OPS_TASK_NULLABLE_STRING_FIELDS.has(key)) {
      normalized[key] = normalizeNullablePayloadString(value)
    } else {
      normalized[key] = normalizeOptionalStringParam(value)
    }
  }

  return normalized
}

export function getOrderStatusCode(input) {
  if (typeof input === 'string') {
    return input
  }

  if (typeof input?.status === 'string') {
    return input.status
  }

  return input?.status?.code || ''
}

export function getOrderStatusName(input) {
  const code = getOrderStatusCode(input)
  const localLabel = ORDER_STATUS_LABELS[code]
  if (localLabel) {
    return localLabel
  }

  if (typeof input?.status === 'object' && input?.status?.name) {
    return input.status.name
  }

  return code || '--'
}

export function getTaskStatusCode(input) {
  if (typeof input === 'string') {
    return normalizeCode(input)
  }

  if (typeof input?.status === 'string') {
    return normalizeCode(input.status)
  }

  return normalizeCode(input?.status?.code)
}

export function getTaskStatusName(input) {
  const code = getTaskStatusCode(input)
  const localLabel = TASK_STATUS_LABELS[code]
  if (localLabel) {
    return localLabel
  }

  if (typeof input?.status === 'object' && input?.status?.name) {
    return input.status.name
  }

  return code || '--'
}

export function getTaskTypeName(input) {
  const code = normalizeCode(typeof input === 'string' ? input : input?.taskType)
  return TASK_TYPE_LABELS[code] || code || '--'
}
