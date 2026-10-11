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
  pickup: '取车交付记录',
  return: '还车回收记录',
  hosting_verify: '自有车现场核验',
  incident_followup: '异常跟进记录',
  repair: '维修处理记录',
  cleaning: '整备清洁',
  maintenance: '维修保养',
  inspection: '巡检记录'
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

function normalizeAssetId(value) {
  const normalized = normalizePayloadString(value)
  if (!normalized || /[\s/\\]/.test(normalized) || /^[a-z][a-z\d+.-]*:/i.test(normalized)) {
    return ''
  }

  return normalized
}

function normalizeAssetIdArray(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeAssetId(item)).filter(Boolean)
  }

  if (typeof value === 'string') {
    return value.split(/[,\n]/).map((item) => normalizeAssetId(item)).filter(Boolean)
  }

  return []
}

function isPlainPayloadRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizePayloadBoolean(value) {
  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') {
      return true
    }
    if (normalized === 'false') {
      return false
    }
  }

  return undefined
}

function normalizeVin(value) {
  return normalizePayloadString(value).toUpperCase()
}

function normalizeCompletionPhotoPayload(value) {
  return normalizeAssetIdArray(value)
}

function normalizeChecklistItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return null
  }

  const code = normalizePayloadString(item.code)
  const label = normalizePayloadString(item.label)
  if (!code || !label) {
    return null
  }

  const copy = normalizePayloadString(item.copy)

  return {
    code,
    label,
    ...(copy ? { copy } : {}),
    required: item.required === true
  }
}

function normalizeChecklistPayload(value) {
  return Array.isArray(value)
    ? value.map((item) => normalizeChecklistItem(item)).filter(Boolean)
    : []
}

function normalizeChecklistResultItem(item) {
  if (!isPlainPayloadRecord(item)) {
    return null
  }

  const code = normalizePayloadString(item.code)
  const checked = normalizePayloadBoolean(item.checked)
  if (!code || typeof checked !== 'boolean') {
    return null
  }

  const note = normalizePayloadString(item.note)

  return {
    code,
    passed: checked,
    ...(note ? { remark: note } : {})
  }
}

function normalizeOptionalNumber(value) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (normalized === '' || normalized === null || normalized === undefined) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeOptionalFiniteNumber(value) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (normalized === '' || normalized === null || normalized === undefined) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

function normalizeAssetIntakePayload(value) {
  if (!isPlainPayloadRecord(value)) {
    return undefined
  }

  const normalized = {}
  const stringFields = [
    'vin',
    'licensePlate',
    'vehicleName',
    'vehicleType',
    'brand',
    'model',
    'vehicleStatus',
    'transmission',
    'fuelType',
    'imageAssetId',
    'signatureAssetId',
    'contractNo',
    'contractFileAssetId',
    'contractSignedAt',
    'contractStartDate',
    'contractEndDate',
    'operationCertificateNo',
    'insuranceStatus',
    'insuranceExpireAt',
    'inspectionExpireAt',
    'nextMaintenanceAt'
  ]
  const assetIdFields = new Set(['imageAssetId', 'signatureAssetId', 'contractFileAssetId'])
  const numberFields = ['dailyPriceCents', 'seats', 'beds', 'revenueSharePercent']

  for (const field of stringFields) {
    const normalizedValue = field === 'vin'
      ? normalizeVin(value[field])
      : assetIdFields.has(field)
        ? normalizeAssetId(value[field])
        : normalizePayloadString(value[field])
    if (normalizedValue) {
      normalized[field] = normalizedValue
    }
  }

  for (const field of numberFields) {
    const normalizedValue = normalizeOptionalNumber(value[field])
    if (normalizedValue !== undefined) {
      normalized[field] = normalizedValue
    }
  }

  const assetIds = normalizeCompletionPhotoPayload(value.photoAssetIds)
  if (assetIds.length > 0) {
    normalized.photoAssetIds = assetIds
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined
}

function normalizeCompletionNestedRecord(record, normalizers) {
  if (!isPlainPayloadRecord(record)) {
    return undefined
  }

  const normalized = {}

  for (const [key, normalizer] of Object.entries(normalizers)) {
    const value = normalizer(record[key])
    if (value !== undefined && value !== '') {
      normalized[key] = value
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined
}

function normalizeCompletionMetricsPayload(value) {
  if (!isPlainPayloadRecord(value)) {
    return undefined
  }

  const normalized = {}
  const signature = normalizeCompletionNestedRecord(value.signature, {
    signerName: normalizePayloadString,
    assetId: normalizeAssetId
  })
  if (signature) {
    normalized.signature = signature
  }

  const location = normalizeCompletionNestedRecord(value.location, {
    address: normalizePayloadString,
    latitude: normalizeOptionalFiniteNumber,
    longitude: normalizeOptionalFiniteNumber
  })
  if (location) {
    normalized.location = location
  }

  const scan = normalizeCompletionNestedRecord(value.scan, {
    code: normalizePayloadString,
    source: normalizePayloadString
  })
  if (scan) {
    normalized.scan = scan
  }

  const offlineDraft = normalizeCompletionNestedRecord(value.offlineDraft, {
    id: normalizePayloadString,
    savedAt: normalizePayloadString
  })
  if (offlineDraft) {
    normalized.offlineDraft = offlineDraft
  }

  const photoWatermark = normalizeCompletionNestedRecord(value.photoWatermark, {
    text: normalizePayloadString
  })
  if (photoWatermark) {
    normalized.photoWatermark = photoWatermark
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined
}

function normalizeCompletionIssueReport(item) {
  if (!isPlainPayloadRecord(item)) {
    return null
  }

  const code = normalizePayloadString(item.code)
  if (!code) {
    return null
  }

  const severity = normalizePayloadString(item.severity)
  const remark = normalizePayloadString(item.remark)
  const attachments = normalizeCompletionPhotoPayload(item.assetIds)

  return {
    code,
    ...(severity ? { severity } : {}),
    ...(typeof item.resolved === 'boolean' ? { resolved: item.resolved } : {}),
    ...(remark ? { remark } : {}),
    ...(attachments.length > 0 ? { assetIds: attachments } : {})
  }
}

function normalizeCompletionResultPayload(value) {
  if (!isPlainPayloadRecord(value)) {
    return undefined
  }

  const resultType = normalizePayloadString(value.resultType)
  if (!resultType) {
    return undefined
  }

  const normalized = { resultType }
  const stringFields = ['taskType', 'outcome', 'applicationNo', 'summary', 'note', 'status']

  for (const field of stringFields) {
    const normalizedValue = normalizePayloadString(value[field])
    if (normalizedValue) {
      normalized[field] = normalizedValue
    }
  }

  const vin = normalizeVin(value.vin)
  if (vin) {
    normalized.vin = vin
  }

  const signature = normalizeCompletionNestedRecord(value.signature, {
    signerName: normalizePayloadString,
    signedAt: normalizePayloadString,
    assetId: normalizeAssetId
  })
  if (signature) {
    normalized.signature = signature
  }

  const contract = normalizeCompletionNestedRecord(value.contract, {
    confirmed: normalizePayloadBoolean,
    archiveNo: normalizePayloadString
  })
  if (contract) {
    normalized.contract = contract
  }

  const vehicleEntry = normalizeCompletionNestedRecord(value.vehicleEntry, {
    confirmed: normalizePayloadBoolean,
    location: normalizePayloadString
  })
  if (vehicleEntry) {
    normalized.vehicleEntry = vehicleEntry
  }

  const photos = normalizeCompletionPhotoPayload(value.assetIds)
  const attachments = normalizeCompletionPhotoPayload(value.assetIds)
  const allAttachments = [...new Set([...attachments, ...photos])]
  if (allAttachments.length > 0) {
    normalized.assetIds = allAttachments
  }

  const metrics = normalizeCompletionMetricsPayload(value.metrics)
  if (metrics) {
    normalized.metrics = metrics
  }

  const checklistResults = Array.isArray(value.checklistResults)
    ? value.checklistResults.map((item) => normalizeChecklistResultItem(item)).filter(Boolean)
    : []
  const checklist = Array.isArray(value.checklist)
    ? value.checklist.map((item) => normalizeChecklistResultItem(item)).filter(Boolean)
    : []
  const allChecklist = [...checklist, ...checklistResults]
  if (allChecklist.length > 0) {
    normalized.checklist = allChecklist
  }

  const costCents = normalizeOptionalNumber(value.costCents)
  if (costCents !== undefined) {
    normalized.costCents = costCents
  }

  if (Array.isArray(value.issueReports)) {
    const issueReports = value.issueReports.map((item) => normalizeCompletionIssueReport(item)).filter(Boolean)
    if (issueReports.length > 0) {
      normalized.issueReports = issueReports
    }
  }

  const assetIntake = normalizeAssetIntakePayload(value.assetIntake)
  if (assetIntake) {
    normalized.assetIntake = assetIntake
  }

  return normalized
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
  'sourceId',
  'sourceType',
  'startedAt',
  'storeId',
  'storeName',
  'updatedAt',
  'vehicleId',
  'vehicleName',
  'vehicleType',
  'vehicleTypeLabel'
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
  appendOptionalStringParam(query, 'orderNo', params.orderNo)
  appendOptionalStringParam(query, 'domain', params.domain, { omitValues: ['all'] })
  appendOptionalIntegerParam(query, 'page', params.page)
  appendOptionalIntegerParam(query, 'pageSize', params.pageSize)

  return compactQueryParams(query)
}

export function buildOrderCancelPayload(reason) {
  const normalizedReason = normalizeOptionalStringParam(reason)
  return normalizedReason ? { reason: normalizedReason } : {}
}

export function buildFulfillmentTaskStatusPayload(status, note, completionResult, assetIntake) {
  const payload = {
    status: normalizeRequiredBodyParam(status, 'status')
  }
  const normalizedNote = normalizeOptionalStringParam(note)
  const normalizedCompletionResult = normalizeCompletionResultPayload(completionResult)
  const normalizedAssetIntake = normalizeAssetIntakePayload(assetIntake)

  if (normalizedNote) {
    payload.note = normalizedNote
  }

  if (normalizedCompletionResult) {
    payload.completionResult = normalizedCompletionResult
  }

  if (normalizedAssetIntake) {
    payload.assetIntake = normalizedAssetIntake
  }

  return payload
}

export function normalizeOpsTaskPayload(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    return null
  }

  const normalized = {}
  const normalizedTaskType = normalizePayloadString(task.taskType)
  const isHostingVerificationTask = normalizedTaskType === 'hosting_verify'

  for (const key of Object.keys(task)) {
    const value = task[key]

    if (key === 'status' || key === 'orderStatus') {
      normalized[key] = normalizeTaskStatusPayload(value)
    } else if (key === 'taskType') {
      normalized[key] = normalizedTaskType
    } else if (key === 'photoAssetIds') {
      if (isHostingVerificationTask) {
        normalized[key] = normalizeCompletionPhotoPayload(value)
      }
    } else if (key === 'licenseImage' || key === 'photos') {
      if (!isHostingVerificationTask) {
        normalized[key] = key === 'photos'
          ? normalizePayloadStringArray(value)
          : normalizeNullablePayloadString(value)
      }
    } else if (key === 'assetIds') {
      normalized[key] = normalizeCompletionPhotoPayload(value)
    } else if (key === 'checklist') {
      normalized[key] = normalizeChecklistPayload(value)
    } else if (key === 'completionResult') {
      normalized[key] = normalizeCompletionResultPayload(value)
    } else if (key === 'vehicleSpecification' || key === 'specifications') {
      normalized[key] = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
    } else if (key === 'assetIntake') {
      normalized[key] = normalizeAssetIntakePayload(value)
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
