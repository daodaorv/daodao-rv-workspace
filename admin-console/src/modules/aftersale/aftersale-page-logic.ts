import type {
  AdminIncidentListPayload,
  AdminIncidentRecord,
  AdminIncidentExpenseListPayload,
  AdminIncidentExpenseRecord,
  AdminIncidentHandlingTemplate,
  AdminIncidentReconciliationExportPayload,
  AdminIncidentReconciliationExportQuery,
  AdminIncidentReconciliationRow,
  AdminIncidentVendorSettlementListPayload,
  AdminIncidentVendorSettlementRecord,
  AdminIncidentOperationRecord,
  AdminIncidentResolutionListPayload,
  AdminIncidentResolutionRecord,
  CreateAdminIncidentExpenseParams,
  CreateAdminIncidentReportParams,
  CreateAdminIncidentResolutionParams,
  CreateAdminIncidentVendorSettlementParams,
  ReviewAdminIncidentExpenseParams,
  SubmitAdminIncidentResolutionClaimCallbackParams,
  SubmitAdminIncidentVendorSettlementPaymentCallbackParams,
  UpdateAdminIncidentExpenseTaxValidationParams,
  UpdateAdminIncidentResolutionStatusParams,
  UpdateAdminIncidentVendorSettlementPaymentProofParams,
  UpdateAdminIncidentVendorSettlementStatusParams,
  UpdateAdminIncidentStatusParams,
  AdminRenewalListPayload,
  AdminRenewalRecord,
  AdminAftersaleOrderSummary,
  PaginationPayload
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>
type PermissionSet = ReadonlySet<string>
export type AftersaleDetailKind = 'renewal' | 'incident' | 'resolution' | 'expense' | 'vendor_settlement'
export type AftersaleDetailRecord =
  | AdminRenewalRecord
  | AdminIncidentRecord
  | AdminIncidentResolutionRecord
  | AdminIncidentExpenseRecord
  | AdminIncidentVendorSettlementRecord

function buildForbiddenAction(actionCode: string, message: string) {
  return {
    status: 'forbidden',
    actionCode,
    message
  } as const
}

function checkActionPermission(permissionSet: PermissionSet | undefined, actionCode: string, message: string) {
  return permissionSet && !permissionSet.has(actionCode) ? buildForbiddenAction(actionCode, message) : null
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeOptionalNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeBoolean(value: unknown) {
  return value === true
}

export function getAftersaleDetailOrderNo(record: Partial<AdminAftersaleOrderSummary & { order?: AdminAftersaleOrderSummary }> | undefined) {
  return normalizeString(record?.orderNo) || normalizeString(record?.order?.orderNo)
}

export function buildAftersaleDetailTitle(kind: AftersaleDetailKind, record: AftersaleDetailRecord | undefined) {
  const labelMap: Record<AftersaleDetailKind, string> = {
    renewal: '续租详情',
    incident: '异常单详情',
    resolution: '理赔/赔付详情',
    expense: '费用凭证详情',
    vendor_settlement: '供应商结算详情'
  }
  const source = isRecord(record) ? record : {} as UnsafeRecord
  const primaryNo =
    normalizeString(source.extensionNo) ||
    normalizeString(source.reportNo) ||
    normalizeString(source.resolutionNo) ||
    normalizeString(source.expenseNo) ||
    normalizeString(source.settlementNo)

  return primaryNo ? `${labelMap[kind]} ${primaryNo}` : labelMap[kind]
}

function normalizeChannelCallbackStatus(value: unknown) {
  if (!isRecord(value)) {
    return null
  }

  const jobId = normalizeString(value.jobId)
  const processingStatus = normalizeString(value.processingStatus)
  const signatureStatus = normalizeString(value.signatureStatus)
  if (!jobId && !processingStatus && !signatureStatus) {
    return null
  }

  return {
    jobId,
    processingStatus,
    signatureStatus,
    retryCount: normalizeNonNegativeInteger(value.retryCount, 0),
    maxRetryCount: normalizeNonNegativeInteger(value.maxRetryCount, 0),
    nextRetryAt: normalizeString(value.nextRetryAt) || null,
    errorMessage: normalizeString(value.errorMessage) || null,
    channel: normalizeString(value.channel) || null,
    channelTransactionNo: normalizeString(value.channelTransactionNo) || null,
    idempotentReplay: normalizeBoolean(value.idempotentReplay)
  }
}

function normalizeCountMap(value: unknown) {
  const source = isRecord(value) ? value : {}
  return Object.entries(source).reduce<Record<string, number>>((counts, [key, count]) => {
    const normalizedKey = normalizeString(key)
    if (!normalizedKey || typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
      return counts
    }
    counts[normalizedKey] = Math.trunc(count)
    return counts
  }, {})
}

function normalizeIncidentResolutionSummary(value: unknown) {
  if (!isRecord(value)) {
    return undefined
  }

  return {
    total: normalizeNonNegativeInteger(value.total, 0),
    statusCounts: normalizeCountMap(value.statusCounts),
    claimStatusCounts: normalizeCountMap(value.claimStatusCounts),
    claimAmount: normalizeNumber(value.claimAmount),
    approvedClaimAmount: normalizeNumber(value.approvedClaimAmount),
    compensationAmount: normalizeNumber(value.compensationAmount),
    deductGuaranteeAmount: normalizeNumber(value.deductGuaranteeAmount)
  }
}

function normalizeIncidentExpenseSummary(value: unknown) {
  if (!isRecord(value)) {
    return undefined
  }

  return {
    total: normalizeNonNegativeInteger(value.total, 0),
    statusCounts: normalizeCountMap(value.statusCounts),
    amount: normalizeNumber(value.amount),
    approvedAmount: normalizeNumber(value.approvedAmount),
    taxAmount: normalizeNumber(value.taxAmount)
  }
}

function normalizeIncidentVendorSettlementSummary(value: unknown) {
  if (!isRecord(value)) {
    return undefined
  }

  return {
    total: normalizeNonNegativeInteger(value.total, 0),
    statusCounts: normalizeCountMap(value.statusCounts),
    payableAmount: normalizeNumber(value.payableAmount),
    paidAmount: normalizeNumber(value.paidAmount),
    taxAmount: normalizeNumber(value.taxAmount)
  }
}

export function evaluateAftersaleLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeAftersaleOrderSummary(value: unknown): AdminAftersaleOrderSummary | undefined {
  const source = isRecord(value) ? value : {}
  const id = normalizeString(source.id)
  const orderNo = normalizeString(source.orderNo)
  const status = normalizeString(source.status)

  if (!id || !orderNo || !status) {
    return undefined
  }

  const summary: AdminAftersaleOrderSummary = {
    id,
    orderNo,
    status
  }

  const pickupTime = normalizeString(source.pickupTime)
  if (pickupTime) {
    summary.pickupTime = pickupTime
  }

  const returnTime = normalizeString(source.returnTime)
  if (returnTime) {
    summary.returnTime = returnTime
  }

  const actualAmount = normalizeOptionalNumber(source.actualAmount)
  if (actualAmount !== undefined) {
    summary.actualAmount = actualAmount
  }

  return summary
}

function normalizeOperationRecordPayload(value: unknown): AdminIncidentOperationRecord | null {
  const source = isRecord(value) ? value : null
  if (!source) {
    return null
  }

  const recordType = normalizeString(source.recordType)
  const title = normalizeString(source.title)
  if (!recordType || !title) {
    return null
  }

  const record: AdminIncidentOperationRecord = {
    id: normalizeString(source.id),
    vehicleId: normalizeString(source.vehicleId),
    recordType,
    title,
    status: normalizeString(source.status),
    occurredAt: normalizeString(source.occurredAt),
    cost: normalizeNumber(source.cost),
    mileage: normalizeOptionalNumber(source.mileage) ?? null,
    handlerName: normalizeString(source.handlerName) || null,
    description: normalizeString(source.description) || null,
    attachments: normalizeStringArray(source.attachments),
    createdById: normalizeString(source.createdById) || null,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }

  return record
}

function normalizeIncidentHandlingTemplate(value: unknown): AdminIncidentHandlingTemplate | null {
  const source = isRecord(value) ? value : null
  if (!source) {
    return null
  }

  const code = normalizeString(source.code)
  const label = normalizeString(source.label)
  if (!code || !label) {
    return null
  }

  const template: AdminIncidentHandlingTemplate = {
    code,
    label,
    taskType: normalizeString(source.taskType) || 'incident_followup'
  }

  const vehicleStatus = normalizeString(source.vehicleStatus)
  if (vehicleStatus) {
    template.vehicleStatus = vehicleStatus
  }

  const remark = normalizeString(source.remark)
  if (remark) {
    template.remark = remark
  }

  const operationRecord = normalizeOperationRecordPayload(source.operationRecord)
  if (operationRecord) {
    template.operationRecord = operationRecord
  }

  return template
}

function normalizeIncidentHandlingTemplates(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeIncidentHandlingTemplate).filter((item): item is AdminIncidentHandlingTemplate => Boolean(item))
    : []
}

function normalizeResolutionPayload(value: unknown): AdminIncidentResolutionRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    resolutionNo: normalizeString(source.resolutionNo),
    incidentId: normalizeString(source.incidentId),
    reportNo: normalizeString(source.reportNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    responsibility: normalizeString(source.responsibility),
    claimStatus: normalizeString(source.claimStatus),
    claimAmount: normalizeNumber(source.claimAmount),
    approvedClaimAmount: normalizeNumber(source.approvedClaimAmount),
    compensationType: normalizeString(source.compensationType),
    compensationAmount: normalizeNumber(source.compensationAmount),
    deductGuaranteeAmount: normalizeNumber(source.deductGuaranteeAmount),
    resolution: normalizeString(source.resolution),
    negotiationSummary: normalizeString(source.negotiationSummary) || null,
    attachments: normalizeStringArray(source.attachments),
    channelCallback: normalizeChannelCallbackStatus(source.channelCallback),
    status: normalizeString(source.status),
    settledAt: normalizeString(source.settledAt) || null,
    operatedAt: normalizeString(source.operatedAt) || null,
    operatedById: normalizeString(source.operatedById) || null,
    incident: isRecord(source.incident) ? source.incident : undefined,
    customer: isRecord(source.customer) ? source.customer : undefined,
    operator: isRecord(source.operator) ? source.operator : null,
    order: normalizeAftersaleOrderSummary(source.order),
    vehicle: isRecord(source.vehicle) ? source.vehicle : undefined,
    pickupStore: isRecord(source.pickupStore) ? source.pickupStore : undefined,
    returnStore: isRecord(source.returnStore) ? source.returnStore : undefined,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeExpensePayload(value: unknown): AdminIncidentExpenseRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    expenseNo: normalizeString(source.expenseNo),
    incidentId: normalizeString(source.incidentId),
    reportNo: normalizeString(source.reportNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    operationRecordId: normalizeString(source.operationRecordId) || null,
    expenseType: normalizeString(source.expenseType),
    vendorName: normalizeString(source.vendorName),
    invoiceNo: normalizeString(source.invoiceNo) || null,
    amount: normalizeNumber(source.amount),
    taxAmount: normalizeNumber(source.taxAmount),
    description: normalizeString(source.description) || null,
    attachments: normalizeStringArray(source.attachments),
    status: normalizeString(source.status),
    reviewRemark: normalizeString(source.reviewRemark) || null,
    reviewedAt: normalizeString(source.reviewedAt) || null,
    reviewedById: normalizeString(source.reviewedById) || null,
    taxValidationStatus: normalizeString(source.taxValidationStatus) || 'unchecked',
    taxValidationRemark: normalizeString(source.taxValidationRemark) || null,
    taxValidationAttachments: normalizeStringArray(source.taxValidationAttachments),
    taxValidatedAt: normalizeString(source.taxValidatedAt) || null,
    taxValidatedById: normalizeString(source.taxValidatedById) || null,
    incident: isRecord(source.incident) ? source.incident : undefined,
    operationRecord: normalizeOperationRecordPayload(source.operationRecord),
    customer: isRecord(source.customer) ? source.customer : undefined,
    reviewer: isRecord(source.reviewer) ? source.reviewer : null,
    order: normalizeAftersaleOrderSummary(source.order),
    vehicle: isRecord(source.vehicle) ? source.vehicle : undefined,
    pickupStore: isRecord(source.pickupStore) ? source.pickupStore : undefined,
    returnStore: isRecord(source.returnStore) ? source.returnStore : undefined,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeVendorSettlementPayload(value: unknown): AdminIncidentVendorSettlementRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    settlementNo: normalizeString(source.settlementNo),
    expenseId: normalizeString(source.expenseId),
    expenseNo: normalizeString(source.expenseNo),
    incidentId: normalizeString(source.incidentId),
    reportNo: normalizeString(source.reportNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    operationRecordId: normalizeString(source.operationRecordId) || null,
    expenseType: normalizeString(source.expenseType),
    vendorName: normalizeString(source.vendorName),
    invoiceNo: normalizeString(source.invoiceNo) || null,
    payableAmount: normalizeNumber(source.payableAmount),
    taxAmount: normalizeNumber(source.taxAmount),
    payeeAccountName: normalizeString(source.payeeAccountName) || null,
    payeeAccountNo: normalizeString(source.payeeAccountNo) || null,
    payeeBankName: normalizeString(source.payeeBankName) || null,
    plannedPayAt: normalizeString(source.plannedPayAt) || null,
    settlementRemark: normalizeString(source.settlementRemark) || null,
    attachments: normalizeStringArray(source.attachments),
    paidAmount: source.paidAmount === null || source.paidAmount === undefined ? null : normalizeNumber(source.paidAmount),
    paymentMethod: normalizeString(source.paymentMethod) || null,
    paymentReferenceNo: normalizeString(source.paymentReferenceNo) || null,
    paymentProofAttachments: normalizeStringArray(source.paymentProofAttachments),
    paymentRemark: normalizeString(source.paymentRemark) || null,
    paidAt: normalizeString(source.paidAt) || null,
    paidById: normalizeString(source.paidById) || null,
    channelCallback: normalizeChannelCallbackStatus(source.channelCallback),
    status: normalizeString(source.status),
    settledAt: normalizeString(source.settledAt) || null,
    operatedAt: normalizeString(source.operatedAt) || null,
    operatedById: normalizeString(source.operatedById) || null,
    expense: isRecord(source.expense) ? source.expense : undefined,
    incident: isRecord(source.incident) ? source.incident : undefined,
    operationRecord: normalizeOperationRecordPayload(source.operationRecord),
    customer: isRecord(source.customer) ? source.customer : undefined,
    operator: isRecord(source.operator) ? source.operator : null,
    order: normalizeAftersaleOrderSummary(source.order),
    vehicle: isRecord(source.vehicle) ? source.vehicle : undefined,
    pickupStore: isRecord(source.pickupStore) ? source.pickupStore : undefined,
    returnStore: isRecord(source.returnStore) ? source.returnStore : undefined,
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizePagination(value: unknown, fallback: PaginationPayload, count: number): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, count),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

export function normalizeRenewalPayload(value: unknown): AdminRenewalRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    extensionNo: normalizeString(source.extensionNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    requestedDays: normalizeNumber(source.requestedDays),
    originalReturnTime: normalizeString(source.originalReturnTime),
    newReturnTime: normalizeString(source.newReturnTime),
    dailyPrice: normalizeNumber(source.dailyPrice),
    totalAmount: normalizeNumber(source.totalAmount),
    status: normalizeString(source.status),
    customer: isRecord(source.customer) ? source.customer : {},
    vehicle: isRecord(source.vehicle) ? source.vehicle : {},
    pickupStore: isRecord(source.pickupStore) ? source.pickupStore : {},
    returnStore: isRecord(source.returnStore) ? source.returnStore : {},
    order: normalizeAftersaleOrderSummary(source.order),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeIncidentPayload(value: unknown): AdminIncidentRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    reportNo: normalizeString(source.reportNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    reportType: normalizeString(source.reportType),
    description: normalizeString(source.description),
    imageUrls: Array.isArray(source.imageUrls) ? source.imageUrls : [],
    contactPhone: normalizeString(source.contactPhone),
    location: isRecord(source.location) ? source.location as AdminIncidentRecord['location'] : undefined,
    status: normalizeString(source.status),
    customer: isRecord(source.customer) ? source.customer : {},
    vehicle: isRecord(source.vehicle) ? source.vehicle : {},
    pickupStore: isRecord(source.pickupStore) ? source.pickupStore : {},
    returnStore: isRecord(source.returnStore) ? source.returnStore : {},
    order: normalizeAftersaleOrderSummary(source.order),
    followUpTask: isRecord(source.followUpTask) ? source.followUpTask : null,
    operationRecord: normalizeOperationRecordPayload(source.operationRecord),
    handlingTemplates: normalizeIncidentHandlingTemplates(source.handlingTemplates),
    resolutionSummary: normalizeIncidentResolutionSummary(source.resolutionSummary),
    expenseSummary: normalizeIncidentExpenseSummary(source.expenseSummary),
    vendorSettlementSummary: normalizeIncidentVendorSettlementSummary(source.vendorSettlementSummary),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeRenewalListPayload(
  payload: Partial<AdminRenewalListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const renewals = Array.isArray(source.renewals)
    ? source.renewals.map(normalizeRenewalPayload).filter((item) => Boolean(item.id))
    : []

  return {
    renewals,
    pagination: normalizePagination(source.pagination, fallbackPagination, renewals.length)
  }
}

export function normalizeIncidentListPayload(
  payload: Partial<AdminIncidentListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const incidents = Array.isArray(source.incidents)
    ? source.incidents.map(normalizeIncidentPayload).filter((item) => Boolean(item.id))
    : []

  return {
    incidents,
    pagination: normalizePagination(source.pagination, fallbackPagination, incidents.length)
  }
}

const RESOLUTION_SUMMARY_STATUS_PRIORITY = ['settled', 'confirmed', 'draft', 'cancelled']
const EXPENSE_SUMMARY_STATUS_PRIORITY = ['approved', 'pending', 'rejected']
const VENDOR_SETTLEMENT_SUMMARY_STATUS_PRIORITY = ['paid', 'confirmed', 'pending', 'cancelled']
const RESOLUTION_SUMMARY_STATUS_TEXT: Record<string, string> = {
  draft: '草稿',
  confirmed: '已确认',
  settled: '已结清',
  cancelled: '已取消'
}
const EXPENSE_SUMMARY_STATUS_TEXT: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回'
}
const VENDOR_SETTLEMENT_SUMMARY_STATUS_TEXT: Record<string, string> = {
  pending: '待确认',
  confirmed: '已确认',
  paid: '已付款',
  cancelled: '已取消'
}

function formatYuanAmount(value: number) {
  const amount = Math.round(normalizeNumber(value) * 100) / 100
  if (Number.isInteger(amount)) {
    return `¥${amount}`
  }

  return `¥${amount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}`
}

function getSummaryStatusText(
  counts: Record<string, number> | undefined,
  priority: string[],
  labels: Record<string, string>
) {
  const source = counts ?? {}
  const key = priority.find((status) => (source[status] ?? 0) > 0) ?? Object.keys(source).find((status) => source[status] > 0)
  if (!key) {
    return ''
  }

  return `${labels[key] ?? key} ${source[key]} 笔`
}

export function getIncidentCollaborationSummaryText(incident: AdminIncidentRecord | undefined) {
  const resolution = incident?.resolutionSummary
  const expense = incident?.expenseSummary
  const settlement = incident?.vendorSettlementSummary
  const resolutionParts = [`理赔 ${resolution?.total ?? 0} 笔`]
  const expenseParts = [`费用 ${expense?.total ?? 0} 笔`]
  const settlementParts = [`供应商 ${settlement?.total ?? 0} 笔`]
  const resolutionStatus = getSummaryStatusText(
    resolution?.statusCounts,
    RESOLUTION_SUMMARY_STATUS_PRIORITY,
    RESOLUTION_SUMMARY_STATUS_TEXT
  )
  const expenseStatus = getSummaryStatusText(
    expense?.statusCounts,
    EXPENSE_SUMMARY_STATUS_PRIORITY,
    EXPENSE_SUMMARY_STATUS_TEXT
  )
  const settlementStatus = getSummaryStatusText(
    settlement?.statusCounts,
    VENDOR_SETTLEMENT_SUMMARY_STATUS_PRIORITY,
    VENDOR_SETTLEMENT_SUMMARY_STATUS_TEXT
  )

  if (resolutionStatus) {
    resolutionParts.push(resolutionStatus)
  }
  if ((resolution?.approvedClaimAmount ?? 0) > 0) {
    resolutionParts.push(`核赔 ${formatYuanAmount(resolution?.approvedClaimAmount ?? 0)}`)
  }
  if (expenseStatus) {
    expenseParts.push(expenseStatus)
  }
  if ((expense?.approvedAmount ?? 0) > 0) {
    expenseParts.push(`通过 ${formatYuanAmount(expense?.approvedAmount ?? 0)}`)
  }
  if (settlementStatus) {
    settlementParts.push(settlementStatus)
  }
  if ((settlement?.payableAmount ?? 0) > 0) {
    settlementParts.push(`应付 ${formatYuanAmount(settlement?.payableAmount ?? 0)}`)
  }

  return [resolutionParts.join('/'), expenseParts.join('/'), settlementParts.join('/')].join('；')
}

export function normalizeIncidentResolutionListPayload(
  payload: Partial<AdminIncidentResolutionListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const resolutions = Array.isArray(source.resolutions)
    ? source.resolutions.map(normalizeResolutionPayload).filter((item) => Boolean(item.id))
    : []

  return {
    resolutions,
    pagination: normalizePagination(source.pagination, fallbackPagination, resolutions.length)
  }
}

export function normalizeIncidentExpenseListPayload(
  payload: Partial<AdminIncidentExpenseListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const expenses = Array.isArray(source.expenses)
    ? source.expenses.map(normalizeExpensePayload).filter((item) => Boolean(item.id))
    : []

  return {
    expenses,
    pagination: normalizePagination(source.pagination, fallbackPagination, expenses.length)
  }
}

export function normalizeIncidentVendorSettlementListPayload(
  payload: Partial<AdminIncidentVendorSettlementListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const settlements = Array.isArray(source.settlements)
    ? source.settlements.map(normalizeVendorSettlementPayload).filter((item) => Boolean(item.id))
    : []

  return {
    settlements,
    pagination: normalizePagination(source.pagination, fallbackPagination, settlements.length)
  }
}

function normalizeReconciliationRowPayload(value: unknown): AdminIncidentReconciliationRow {
  const source = isRecord(value) ? value : {}

  return {
    category: normalizeString(source.category),
    recordId: normalizeString(source.recordId),
    recordNo: normalizeString(source.recordNo),
    expenseNo: normalizeString(source.expenseNo),
    settlementNo: normalizeString(source.settlementNo),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    incidentId: normalizeString(source.incidentId),
    reportNo: normalizeString(source.reportNo),
    expenseType: normalizeString(source.expenseType),
    vendorName: normalizeString(source.vendorName),
    invoiceNo: normalizeString(source.invoiceNo),
    status: normalizeString(source.status),
    amount: normalizeNumber(source.amount),
    payableAmount: normalizeNumber(source.payableAmount),
    taxAmount: normalizeNumber(source.taxAmount),
    channel: normalizeString(source.channel),
    signatureStatus: normalizeString(source.signatureStatus),
    processingStatus: normalizeString(source.processingStatus),
    retryCount: normalizeNonNegativeInteger(source.retryCount, 0),
    debitAccountCode: normalizeString(source.debitAccountCode),
    creditAccountCode: normalizeString(source.creditAccountCode),
    occurredAt: normalizeString(source.occurredAt),
    description: normalizeString(source.description)
  }
}

export function normalizeIncidentReconciliationExportPayload(
  payload: Partial<AdminIncidentReconciliationExportPayload> | unknown
): AdminIncidentReconciliationExportPayload {
  const source = isRecord(payload) ? payload : {}
  const range = isRecord(source.range) ? source.range : {}
  const summary = isRecord(source.summary) ? source.summary : {}
  const rows = Array.isArray(source.rows)
    ? source.rows.map(normalizeReconciliationRowPayload).filter((item) => Boolean(item.category))
    : []

  return {
    exportBatchNo: normalizeString(source.exportBatchNo),
    generatedAt: normalizeString(source.generatedAt),
    range: {
      from: normalizeString(range.from),
      to: normalizeString(range.to)
    },
    summary: {
      expenseCount: normalizeNumber(summary.expenseCount),
      expenseAmount: normalizeNumber(summary.expenseAmount),
      settlementCount: normalizeNumber(summary.settlementCount),
      payableAmount: normalizeNumber(summary.payableAmount),
      taxAmount: normalizeNumber(summary.taxAmount)
    },
    rows,
    csvText: normalizeString(source.csvText)
  }
}

export function buildRenewalReviewPlan(options: {
  activeId: string
  renewal: AdminRenewalRecord | undefined
  action: 'approve' | 'reject'
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.renewals.review',
    '缺少续租审核权限'
  )
  if (forbidden) {
    return forbidden
  }

  const renewalId = options.renewal?.id.trim() ?? ''
  if (!renewalId) {
    return { status: 'invalid', message: 'missing renewal id' } as const
  }

  if (!['pending_payment', 'pending', 'submitted'].includes(options.renewal?.status ?? '')) {
    return { status: 'not_reviewable', message: 'renewal is not reviewable' } as const
  }

  return {
    status: 'ready',
    renewalId,
    action: options.action
  } as const
}

export function buildIncidentStatusPlan(options: {
  activeId: string
  incident: AdminIncidentRecord | undefined
  status: 'reported' | 'processing' | 'resolved' | 'closed' | 'rejected'
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.incidents.handle',
    '缺少异常单处理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const incidentId = options.incident?.id.trim() ?? ''
  if (!incidentId) {
    return { status: 'invalid', message: 'missing incident id' } as const
  }

  if (options.incident?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  return {
    status: 'ready',
    incidentId,
    nextStatus: options.status
  } as const
}

const INCIDENT_TASK_TYPES = new Set(['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection'])
const INCIDENT_STATUSES = new Set(['reported', 'processing', 'resolved', 'closed', 'rejected'])
const INCIDENT_REPORT_TYPES = new Set(['accident', 'breakdown', 'rescue', 'violation', 'dispute'])
const INCIDENT_CREATE_STATUSES = new Set(['reported', 'processing'])
const VEHICLE_STATUSES = new Set(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning'])
const OPERATION_RECORD_TYPES = new Set(['maintenance', 'cleaning', 'accident', 'inspection'])
const RESOLUTION_RESPONSIBILITIES = new Set(['customer', 'platform', 'vehicle_owner', 'third_party', 'shared', 'unknown'])
const RESOLUTION_CLAIM_STATUSES = new Set(['not_required', 'pending', 'submitted', 'approved', 'rejected', 'settled'])
const CALLBACK_CLAIM_STATUSES = new Set(['submitted', 'approved', 'rejected', 'settled'])
const RESOLUTION_COMPENSATION_TYPES = new Set(['none', 'refund', 'coupon', 'wallet_credit', 'offline'])
const RESOLUTION_STATUSES = new Set(['draft', 'confirmed', 'settled', 'cancelled'])
const CLOSED_RESOLUTION_STATUSES = new Set(['settled', 'cancelled'])
const INCIDENT_EXPENSE_TYPES = new Set(['repair_invoice', 'repair_quote', 'cleaning_invoice', 'inspection_report', 'other'])
const TAX_VALIDATION_STATUSES = new Set(['unchecked', 'valid', 'invalid', 'not_applicable'])
const VENDOR_SETTLEMENT_STATUSES = new Set(['pending', 'confirmed', 'paid', 'cancelled'])
const CLOSED_VENDOR_SETTLEMENT_STATUSES = new Set(['paid', 'cancelled'])

function pickSupported(value: unknown, supported: Set<string>, fallback: string) {
  const normalized = normalizeString(value)
  return supported.has(normalized) ? normalized : fallback
}

function appendOptionalString(body: Record<string, unknown>, key: string, value: unknown) {
  const normalized = normalizeString(value)
  if (normalized) {
    body[key] = normalized
  }
}

function appendOptionalNumber(body: Record<string, unknown>, key: string, value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    body[key] = value
  }
}

function appendOptionalQueryString(
  query: AdminIncidentReconciliationExportQuery,
  key: keyof AdminIncidentReconciliationExportQuery,
  value: unknown
) {
  const normalized = normalizeString(value)
  if (normalized && normalized.toLowerCase() !== 'all') {
    query[key] = normalized
  }
}

function normalizeTextArray(value: unknown) {
  if (typeof value === 'string') {
    return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
  }

  return normalizeStringArray(value)
}

export function buildIncidentCreatePlan(options: {
  activeId: string
  form: {
    orderIdOrOrderNo?: unknown
    reportType?: unknown
    description?: unknown
    images?: unknown
    imageText?: unknown
    contactPhone?: unknown
    location?: unknown
    locationAddress?: unknown
    latitude?: unknown
    longitude?: unknown
    status?: unknown
  }
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.incidents.handle',
    '缺少异常单处理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const source = options.form
  const orderIdOrOrderNo = normalizeString(source.orderIdOrOrderNo)
  if (!orderIdOrOrderNo) {
    return { status: 'invalid', message: '请填写订单号或订单 ID' } as const
  }

  const description = normalizeString(source.description)
  if (!description) {
    return { status: 'invalid', message: '请填写异常描述' } as const
  }

  const locationSource = isRecord(source.location) ? source.location : {}
  const location: NonNullable<CreateAdminIncidentReportParams['location']> = {}
  const address = normalizeString(source.locationAddress) || normalizeString(locationSource.address)
  if (address) {
    location.address = address
  }

  const latitude = normalizeOptionalNumber(source.latitude) ?? normalizeOptionalNumber(locationSource.latitude)
  const longitude = normalizeOptionalNumber(source.longitude) ?? normalizeOptionalNumber(locationSource.longitude)
  if (latitude !== undefined) {
    location.latitude = latitude
  }
  if (longitude !== undefined) {
    location.longitude = longitude
  }

  const payload: CreateAdminIncidentReportParams = {
    orderIdOrOrderNo,
    reportType: pickSupported(source.reportType, INCIDENT_REPORT_TYPES, 'rescue'),
    description
  }

  const images = normalizeStringArray(source.images)
  const imageText = normalizeTextArray(source.imageText)
  const imageUrls = images.length > 0 ? images : imageText
  if (imageUrls.length > 0) {
    payload.images = imageUrls
  }

  const contactPhone = normalizeString(source.contactPhone)
  if (contactPhone) {
    payload.contactPhone = contactPhone
  }
  if (Object.keys(location).length > 0) {
    payload.location = location
  }

  const status = pickSupported(source.status, INCIDENT_CREATE_STATUSES, '')
  if (status) {
    payload.status = status
  }

  return {
    status: 'ready',
    orderIdOrOrderNo,
    payload
  } as const
}

export type AdminIncidentWorkOrderDraft = {
  status: string
  taskType: string
  vehicleStatus: string
  dueAt: string
  remark: string
  attachmentText: string
  operationRecord: {
    recordType: string
    title: string
    status: string
    cost: number
    mileage: number | undefined
    handlerName: string
    description: string
    attachments: string[]
  }
}

function getDefaultIncidentRecordType(taskType: string) {
  if (taskType === 'cleaning') {
    return 'cleaning'
  }
  if (taskType === 'inspection' || taskType === 'incident_followup') {
    return 'inspection'
  }

  return 'maintenance'
}

function getDefaultIncidentVehicleStatus(taskType: string) {
  if (taskType === 'cleaning') {
    return 'cleaning'
  }
  if (taskType === 'inspection' || taskType === 'incident_followup') {
    return 'locked'
  }

  return 'maintenance'
}

function pickIncidentHandlingTemplate(
  incident: AdminIncidentRecord | undefined,
  taskType: string
): AdminIncidentHandlingTemplate | undefined {
  return incident?.handlingTemplates?.find(
    (template) => pickSupported(template.taskType, INCIDENT_TASK_TYPES, '') === taskType
  )
}

export function buildIncidentWorkOrderDraft(
  incident: AdminIncidentRecord | undefined,
  requestedTaskType: string
): AdminIncidentWorkOrderDraft {
  const taskType = pickSupported(requestedTaskType, INCIDENT_TASK_TYPES, 'incident_followup')
  const template = pickIncidentHandlingTemplate(incident, taskType)
  const templateRecord = template?.operationRecord
  const reportNo = normalizeString(incident?.reportNo)
  const defaultTitle = reportNo ? `${reportNo} 售后跟进` : '售后跟进'
  const defaultRemark = reportNo ? `${reportNo} 售后工单` : '售后工单'
  const defaultRecordType = getDefaultIncidentRecordType(taskType)

  return {
    status: 'processing',
    taskType,
    vehicleStatus: pickSupported(
      template?.vehicleStatus,
      VEHICLE_STATUSES,
      getDefaultIncidentVehicleStatus(taskType)
    ),
    dueAt: '',
    remark: normalizeString(template?.remark) || defaultRemark,
    attachmentText: normalizeStringArray(incident?.imageUrls).join('\n'),
    operationRecord: {
      recordType: pickSupported(templateRecord?.recordType, OPERATION_RECORD_TYPES, defaultRecordType),
      title: normalizeString(templateRecord?.title) || defaultTitle,
      status: normalizeString(templateRecord?.status) || 'pending',
      cost: normalizeNumber(templateRecord?.cost),
      mileage: normalizeOptionalNumber(templateRecord?.mileage),
      handlerName: normalizeString(templateRecord?.handlerName),
      description: normalizeString(templateRecord?.description) || normalizeString(incident?.description),
      attachments: normalizeStringArray(templateRecord?.attachments)
    }
  }
}

function buildOperationRecordPlan(value: unknown) {
  const source = isRecord(value) ? value : {}
  const title = normalizeString(source.title)
  if (!title) {
    return {
      status: 'invalid',
      message: 'operation record title is required'
    } as const
  }

  const payload: Record<string, unknown> = {
    recordType: pickSupported(source.recordType, OPERATION_RECORD_TYPES, 'maintenance'),
    title
  }

  appendOptionalString(payload, 'status', source.status)
  appendOptionalString(payload, 'occurredAt', source.occurredAt)
  appendOptionalNumber(payload, 'cost', source.cost)
  appendOptionalNumber(payload, 'mileage', source.mileage)
  appendOptionalString(payload, 'handlerName', source.handlerName)
  appendOptionalString(payload, 'description', source.description)
  const attachments = normalizeStringArray(source.attachments)
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  return {
    status: 'ready',
    payload
  } as const
}

export function buildIncidentWorkOrderPlan(options: {
  activeId: string
  incident: AdminIncidentRecord | undefined
  form: {
    status?: string
    taskType?: string
    assigneeId?: string
    dueAt?: string
    vehicleStatus?: string
    remark?: string
    operationRecord?: Partial<AdminIncidentOperationRecord>
  }
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.work_orders.create',
    '缺少售后工单创建权限'
  )
  if (forbidden) {
    return forbidden
  }

  const incidentId = options.incident?.id.trim() ?? ''
  if (!incidentId) {
    return { status: 'invalid', message: 'missing incident id' } as const
  }

  const operationRecordPlan = buildOperationRecordPlan(options.form.operationRecord)
  if (operationRecordPlan.status !== 'ready') {
    return operationRecordPlan
  }

  const payload: UpdateAdminIncidentStatusParams = {
    incidentId,
    status: pickSupported(options.form.status, INCIDENT_STATUSES, 'processing') as UpdateAdminIncidentStatusParams['status'],
    createTask: true,
    taskType: pickSupported(options.form.taskType, INCIDENT_TASK_TYPES, 'incident_followup'),
    operationRecord: operationRecordPlan.payload as unknown as AdminIncidentOperationRecord
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'assigneeId', options.form.assigneeId)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'dueAt', options.form.dueAt)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.form.remark)
  const vehicleStatus = pickSupported(options.form.vehicleStatus, VEHICLE_STATUSES, '')
  if (vehicleStatus) {
    payload.vehicleStatus = vehicleStatus
  }

  return {
    status: 'ready',
    incidentId,
    payload
  } as const
}

export function buildIncidentResolutionCreatePlan(options: {
  activeId: string
  incident: AdminIncidentRecord | undefined
  form: Partial<CreateAdminIncidentResolutionParams>
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.resolutions.manage',
    '缺少理赔赔付处理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const incidentId = options.incident?.id.trim() ?? ''
  if (!incidentId) {
    return { status: 'invalid', message: 'missing incident id' } as const
  }

  const resolution = normalizeString(options.form.resolution)
  if (!resolution) {
    return { status: 'invalid', message: 'resolution is required' } as const
  }

  const payload: CreateAdminIncidentResolutionParams = {
    incidentId,
    responsibility: pickSupported(options.form.responsibility, RESOLUTION_RESPONSIBILITIES, 'unknown'),
    claimStatus: pickSupported(options.form.claimStatus, RESOLUTION_CLAIM_STATUSES, 'not_required'),
    compensationType: pickSupported(options.form.compensationType, RESOLUTION_COMPENSATION_TYPES, 'none'),
    resolution,
    status: pickSupported(options.form.status, RESOLUTION_STATUSES, 'draft')
  }

  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'claimAmount', options.form.claimAmount)
  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'approvedClaimAmount', options.form.approvedClaimAmount)
  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'compensationAmount', options.form.compensationAmount)
  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'deductGuaranteeAmount', options.form.deductGuaranteeAmount)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'negotiationSummary', options.form.negotiationSummary)
  const attachments = normalizeStringArray(options.form.attachments)
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  return {
    status: 'ready',
    incidentId,
    payload
  } as const
}

export function buildIncidentResolutionStatusPlan(options: {
  activeId: string
  resolution: AdminIncidentResolutionRecord | undefined
  status: 'confirmed' | 'settled' | 'cancelled'
  remark?: string
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.resolutions.manage',
    '缺少理赔赔付处理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const resolutionId = options.resolution?.id.trim() ?? ''
  if (!resolutionId) {
    return { status: 'invalid', message: 'missing resolution id' } as const
  }

  if (CLOSED_RESOLUTION_STATUSES.has(options.resolution?.status ?? '')) {
    return { status: 'closed', message: 'resolution ledger is closed' } as const
  }

  if (options.resolution?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  const payload: UpdateAdminIncidentResolutionStatusParams = {
    resolutionId,
    status: options.status
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.remark)

  return {
    status: 'ready',
    resolutionId,
    payload
  } as const
}

export function buildIncidentResolutionClaimCallbackPlan(options: {
  activeId: string
  resolution: AdminIncidentResolutionRecord | undefined
  form: Partial<SubmitAdminIncidentResolutionClaimCallbackParams>
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.claim_callbacks.submit',
    '缺少理赔回调登记权限'
  )
  if (forbidden) {
    return forbidden
  }

  const resolutionId = options.resolution?.id.trim() ?? ''
  if (!resolutionId) {
    return { status: 'invalid', message: 'missing resolution id' } as const
  }

  const resolution = options.resolution
  if (!resolution) {
    return { status: 'invalid', message: 'missing resolution id' } as const
  }

  if (CLOSED_RESOLUTION_STATUSES.has(resolution.status ?? '')) {
    return { status: 'closed', message: 'resolution is closed' } as const
  }

  if (resolution.claimStatus === 'not_required' || resolution.claimAmount <= 0) {
    return { status: 'not_claimable', message: 'resolution does not require insurance claim' } as const
  }

  if (
    typeof options.form.approvedClaimAmount !== 'number' ||
    !Number.isFinite(options.form.approvedClaimAmount) ||
    options.form.approvedClaimAmount < 0
  ) {
    return { status: 'invalid', message: 'approved claim amount must be non-negative' } as const
  }

  if (options.form.approvedClaimAmount > resolution.claimAmount) {
    return { status: 'invalid', message: 'approved claim amount cannot exceed claim amount' } as const
  }

  const channel = normalizeString(options.form.channel)
  if (!channel) {
    return { status: 'invalid', message: 'callback channel is required' } as const
  }

  const channelTransactionNo = normalizeString(options.form.channelTransactionNo)
  if (!channelTransactionNo) {
    return { status: 'invalid', message: 'callback transaction no is required' } as const
  }

  const payload: SubmitAdminIncidentResolutionClaimCallbackParams = {
    resolutionId,
    channel,
    channelTransactionNo,
    claimStatus: pickSupported(options.form.claimStatus, CALLBACK_CLAIM_STATUSES, 'approved'),
    approvedClaimAmount: options.form.approvedClaimAmount
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'providerClaimNo', options.form.providerClaimNo)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.form.remark)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'timestamp', options.form.timestamp)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'nonce', options.form.nonce)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'signature', options.form.signature)
  if (options.form.callbackPayload && typeof options.form.callbackPayload === 'object' && !Array.isArray(options.form.callbackPayload)) {
    payload.callbackPayload = options.form.callbackPayload
  }

  return {
    status: 'ready',
    resolutionId,
    payload
  } as const
}

export function buildIncidentExpenseCreatePlan(options: {
  activeId: string
  incident: AdminIncidentRecord | undefined
  form: Partial<CreateAdminIncidentExpenseParams>
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.expenses.create',
    '缺少费用凭证创建权限'
  )
  if (forbidden) {
    return forbidden
  }

  const incidentId = options.incident?.id.trim() ?? ''
  if (!incidentId) {
    return { status: 'invalid', message: 'missing incident id' } as const
  }

  const vendorName = normalizeString(options.form.vendorName)
  if (!vendorName) {
    return { status: 'invalid', message: 'vendor name is required' } as const
  }

  if (typeof options.form.amount !== 'number' || !Number.isFinite(options.form.amount) || options.form.amount <= 0) {
    return { status: 'invalid', message: 'amount must be positive' } as const
  }

  const payload: CreateAdminIncidentExpenseParams = {
    incidentId,
    expenseType: pickSupported(options.form.expenseType, INCIDENT_EXPENSE_TYPES, 'other'),
    vendorName,
    amount: options.form.amount
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'operationRecordId', options.form.operationRecordId)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'invoiceNo', options.form.invoiceNo)
  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'taxAmount', options.form.taxAmount)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'description', options.form.description)
  const attachments = normalizeStringArray(options.form.attachments)
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  return {
    status: 'ready',
    incidentId,
    payload
  } as const
}

export function buildIncidentExpenseReviewPlan(options: {
  activeId: string
  expense: AdminIncidentExpenseRecord | undefined
  action: 'approve' | 'reject'
  remark?: string
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.expenses.review',
    '缺少费用凭证审核权限'
  )
  if (forbidden) {
    return forbidden
  }

  const expenseId = options.expense?.id.trim() ?? ''
  if (!expenseId) {
    return { status: 'invalid', message: 'missing expense id' } as const
  }

  if (options.expense?.status !== 'pending') {
    return { status: 'not_reviewable', message: 'expense is not pending' } as const
  }

  const payload: ReviewAdminIncidentExpenseParams = {
    expenseId,
    action: options.action
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.remark)

  return {
    status: 'ready',
    expenseId,
    payload
  } as const
}

export function buildIncidentExpenseTaxValidationPlan(options: {
  activeId: string
  expense: AdminIncidentExpenseRecord | undefined
  status: 'unchecked' | 'valid' | 'invalid' | 'not_applicable' | string
  remark?: string
  attachments?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.tax_invoices.validate',
    '缺少税票校验权限'
  )
  if (forbidden) {
    return forbidden
  }

  const expenseId = options.expense?.id.trim() ?? ''
  if (!expenseId) {
    return { status: 'invalid', message: 'missing expense id' } as const
  }

  if (options.expense?.status !== 'approved') {
    return { status: 'not_reviewable', message: 'expense is not approved' } as const
  }

  const status = pickSupported(options.status, TAX_VALIDATION_STATUSES, 'unchecked') as UpdateAdminIncidentExpenseTaxValidationParams['status']
  if (status === 'valid' && !normalizeString(options.expense?.invoiceNo)) {
    return { status: 'invalid', message: 'invoice number is required' } as const
  }

  const payload: UpdateAdminIncidentExpenseTaxValidationParams = {
    expenseId,
    status
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.remark)
  const attachments = normalizeStringArray(options.attachments)
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  return {
    status: 'ready',
    expenseId,
    payload
  } as const
}

export function buildIncidentVendorSettlementCreatePlan(options: {
  activeId: string
  expense: AdminIncidentExpenseRecord | undefined
  form: Partial<CreateAdminIncidentVendorSettlementParams>
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.vendor_settlements.create',
    '缺少供应商结算创建权限'
  )
  if (forbidden) {
    return forbidden
  }

  const expenseId = options.expense?.id.trim() ?? ''
  if (!expenseId) {
    return { status: 'invalid', message: 'missing expense id' } as const
  }

  if (options.expense?.status !== 'approved') {
    return { status: 'not_reviewable', message: 'expense is not approved' } as const
  }

  if (typeof options.form.payableAmount !== 'number' || !Number.isFinite(options.form.payableAmount) || options.form.payableAmount <= 0) {
    return { status: 'invalid', message: 'payable amount must be positive' } as const
  }

  const payload: CreateAdminIncidentVendorSettlementParams = {
    expenseId,
    payableAmount: options.form.payableAmount,
    status: pickSupported(options.form.status, VENDOR_SETTLEMENT_STATUSES, 'pending')
  }

  appendOptionalNumber(payload as unknown as Record<string, unknown>, 'taxAmount', options.form.taxAmount)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'payeeAccountName', options.form.payeeAccountName)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'payeeAccountNo', options.form.payeeAccountNo)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'payeeBankName', options.form.payeeBankName)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'plannedPayAt', options.form.plannedPayAt)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'settlementRemark', options.form.settlementRemark)
  const attachments = normalizeStringArray(options.form.attachments)
  if (attachments.length > 0) {
    payload.attachments = attachments
  }

  return {
    status: 'ready',
    expenseId,
    payload
  } as const
}

export function buildIncidentVendorSettlementStatusPlan(options: {
  activeId: string
  settlement: AdminIncidentVendorSettlementRecord | undefined
  status: 'confirmed' | 'paid' | 'cancelled'
  remark?: string
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.vendor_settlements.manage',
    '缺少供应商结算处理权限'
  )
  if (forbidden) {
    return forbidden
  }

  const settlementId = options.settlement?.id.trim() ?? ''
  if (!settlementId) {
    return { status: 'invalid', message: 'missing settlement id' } as const
  }

  if (CLOSED_VENDOR_SETTLEMENT_STATUSES.has(options.settlement?.status ?? '')) {
    return { status: 'closed', message: 'vendor settlement is closed' } as const
  }

  if (options.settlement?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  const payload: UpdateAdminIncidentVendorSettlementStatusParams = {
    settlementId,
    status: options.status
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'remark', options.remark)

  return {
    status: 'ready',
    settlementId,
    payload
  } as const
}

export function buildIncidentVendorSettlementPaymentProofPlan(options: {
  activeId: string
  settlement: AdminIncidentVendorSettlementRecord | undefined
  form: Partial<UpdateAdminIncidentVendorSettlementPaymentProofParams>
  permissionSet?: PermissionSet
}) {
  if (options.activeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.vendor_payments.proof',
    '缺少供应商付款登记权限'
  )
  if (forbidden) {
    return forbidden
  }

  const settlementId = options.settlement?.id.trim() ?? ''
  if (!settlementId) {
    return { status: 'invalid', message: 'missing settlement id' } as const
  }

  if (CLOSED_VENDOR_SETTLEMENT_STATUSES.has(options.settlement?.status ?? '')) {
    return { status: 'closed', message: 'vendor settlement is closed' } as const
  }

  if (options.settlement?.status !== 'confirmed') {
    return { status: 'not_payable', message: 'vendor settlement is not confirmed' } as const
  }

  if (typeof options.form.paidAmount !== 'number' || !Number.isFinite(options.form.paidAmount) || options.form.paidAmount <= 0) {
    return { status: 'invalid', message: 'paid amount must be positive' } as const
  }

  if (options.form.paidAmount > options.settlement.payableAmount) {
    return { status: 'invalid', message: 'paid amount cannot exceed payable amount' } as const
  }

  const paymentMethod = normalizeString(options.form.paymentMethod)
  if (!paymentMethod) {
    return { status: 'invalid', message: 'payment method is required' } as const
  }

  const paymentReferenceNo = normalizeString(options.form.paymentReferenceNo)
  if (!paymentReferenceNo) {
    return { status: 'invalid', message: 'payment reference no is required' } as const
  }

  const payload: UpdateAdminIncidentVendorSettlementPaymentProofParams = {
    settlementId,
    paidAmount: options.form.paidAmount,
    paymentMethod,
    paymentReferenceNo
  }

  const paymentProofAttachments = normalizeStringArray(options.form.paymentProofAttachments)
  if (paymentProofAttachments.length > 0) {
    payload.paymentProofAttachments = paymentProofAttachments
  }
  appendOptionalString(payload as unknown as Record<string, unknown>, 'paymentRemark', options.form.paymentRemark)

  return {
    status: 'ready',
    settlementId,
    payload
  } as const
}

export function buildIncidentVendorSettlementPaymentCallbackPlan(options: {
  activeId: string
  settlement: AdminIncidentVendorSettlementRecord | undefined
  form: Partial<SubmitAdminIncidentVendorSettlementPaymentCallbackParams>
  permissionSet?: PermissionSet
}) {
  const forbidden = checkActionPermission(
    options.permissionSet,
    'orders.aftersale.vendor_payments.callback',
    '缺少供应商付款回调权限'
  )
  if (forbidden) {
    return forbidden
  }

  const proofPlan = buildIncidentVendorSettlementPaymentProofPlan({ ...options, permissionSet: undefined })
  if (proofPlan.status !== 'ready') {
    return proofPlan
  }

  const channel = normalizeString(options.form.channel)
  if (!channel) {
    return { status: 'invalid', message: 'callback channel is required' } as const
  }

  const channelTransactionNo = normalizeString(options.form.channelTransactionNo)
  if (!channelTransactionNo) {
    return { status: 'invalid', message: 'callback transaction no is required' } as const
  }

  const payload: SubmitAdminIncidentVendorSettlementPaymentCallbackParams = {
    ...proofPlan.payload,
    channel,
    channelTransactionNo
  }

  appendOptionalString(payload as unknown as Record<string, unknown>, 'timestamp', options.form.timestamp)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'nonce', options.form.nonce)
  appendOptionalString(payload as unknown as Record<string, unknown>, 'signature', options.form.signature)
  if (options.form.callbackPayload && typeof options.form.callbackPayload === 'object' && !Array.isArray(options.form.callbackPayload)) {
    payload.callbackPayload = options.form.callbackPayload
  }

  return {
    status: 'ready',
    settlementId: proofPlan.settlementId,
    payload
  } as const
}

export function buildIncidentReconciliationExportPlan(input: {
  loading: boolean
  from?: unknown
  to?: unknown
  status?: unknown
  expenseType?: unknown
  orderNo?: unknown
  vendorName?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    input.permissionSet,
    'orders.aftersale.reconciliation.export',
    '缺少售后对账导出权限'
  )
  if (forbidden) {
    return forbidden
  }

  const query: AdminIncidentReconciliationExportQuery = {}
  appendOptionalQueryString(query, 'from', input.from)
  appendOptionalQueryString(query, 'to', input.to)
  appendOptionalQueryString(query, 'status', input.status)
  appendOptionalQueryString(query, 'expenseType', input.expenseType)
  appendOptionalQueryString(query, 'orderNo', input.orderNo)
  appendOptionalQueryString(query, 'vendorName', input.vendorName)

  return {
    status: 'ready',
    query
  } as const
}
