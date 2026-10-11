import { request, requestBlob } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type { AdminAftersaleAssetUploadPayload, AdminIncidentListPayload, AdminIncidentListQuery, AdminIncidentRecord, AdminIncidentExpenseListPayload, AdminIncidentExpenseListQuery, AdminIncidentExpenseRecord, AdminIncidentReconciliationExportPayload, AdminIncidentReconciliationExportQuery, AdminIncidentVendorSettlementListPayload, AdminIncidentVendorSettlementListQuery, AdminIncidentVendorSettlementRecord, AdminIncidentResolutionListPayload, AdminIncidentResolutionListQuery, AdminIncidentResolutionRecord, AdminRenewalListPayload, AdminRenewalListQuery, AdminRenewalRecord, CreateAdminIncidentReportParams, CreateAdminIncidentExpenseParams, CreateAdminIncidentResolutionParams, CreateAdminIncidentVendorSettlementParams, ReviewAdminIncidentExpenseParams, ReviewAdminRenewalParams, SubmitAdminIncidentProductionResolutionClaimCallbackParams, SubmitAdminIncidentProductionVendorSettlementPaymentCallbackParams, SubmitAdminIncidentResolutionClaimCallbackParams, SubmitAdminIncidentVendorSettlementPaymentCallbackParams, UpdateAdminIncidentExpenseTaxValidationParams, UpdateAdminIncidentResolutionStatusParams, UpdateAdminIncidentVendorSettlementPaymentProofParams, UpdateAdminIncidentVendorSettlementStatusParams, UpdateAdminIncidentStatusParams } from './types/aftersale'

export type { AdminAftersaleAssetUploadPayload } from './types/aftersale'

function buildRenewalQuery(params?: AdminRenewalListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildIncidentQuery(params?: AdminIncidentListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'incidentId', input.incidentId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderId', input.orderId)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'reportType', input.reportType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'reportNo', input.reportNo)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildIncidentResolutionQuery(params?: AdminIncidentResolutionListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'incidentId', input.incidentId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'responsibility', input.responsibility, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'claimStatus', input.claimStatus, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'orderId', input.orderId)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildIncidentExpenseQuery(params?: AdminIncidentExpenseListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'incidentId', input.incidentId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'expenseType', input.expenseType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'orderId', input.orderId)
    appendOptionalStringParam(query, 'vendorName', input.vendorName)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildIncidentVendorSettlementQuery(params?: AdminIncidentVendorSettlementListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'expenseId', input.expenseId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'incidentId', input.incidentId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'expenseType', input.expenseType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'orderId', input.orderId)
    appendOptionalStringParam(query, 'vendorName', input.vendorName)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildIncidentReconciliationExportQuery(params?: AdminIncidentReconciliationExportQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'from', input.from)
    appendOptionalStringParam(query, 'to', input.to)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'expenseType', input.expenseType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'orderId', input.orderId)
    appendOptionalStringParam(query, 'vendorName', input.vendorName)
  }

  return buildQueryString(query)
}

function appendOptionalBodyString(body: Record<string, unknown>, key: string, value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (normalized) {
    body[key] = normalized
  }
}

function appendOptionalBodyNumber(body: Record<string, unknown>, key: string, value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    body[key] = value
  }
}

function appendOptionalNonNegativeNumber(body: Record<string, unknown>, key: string, value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    body[key] = value
  }
}

function appendOptionalBodyStringArray(body: Record<string, unknown>, key: string, value: unknown) {
  if (!Array.isArray(value)) {
    return
  }

  const normalized = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)

  if (normalized.length > 0) {
    body[key] = normalized
  }
}

function appendOptionalBodyRecord(body: Record<string, unknown>, key: string, value: unknown) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    body[key] = value
  }
}

function buildIncidentOperationRecordBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {
    recordType: normalizeRequiredStringParam(input.recordType, 'operationRecord.recordType'),
    title: normalizeRequiredStringParam(input.title, 'operationRecord.title')
  }

  appendOptionalBodyString(body, 'status', input.status)
  appendOptionalBodyString(body, 'occurredAt', input.occurredAt)
  appendOptionalBodyNumber(body, 'cost', input.cost)
  appendOptionalBodyNumber(body, 'mileage', input.mileage)
  appendOptionalBodyString(body, 'handlerName', input.handlerName)
  appendOptionalBodyString(body, 'description', input.description)
  appendOptionalBodyStringArray(body, 'attachments', input.attachments)

  return body
}

function buildIncidentCreateBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('incident payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {
    orderIdOrOrderNo: normalizeRequiredStringParam(input.orderIdOrOrderNo, 'orderIdOrOrderNo'),
    reportType: normalizeRequiredStringParam(input.reportType, 'reportType'),
    description: normalizeRequiredStringParam(input.description, 'description')
  }

  appendOptionalBodyStringArray(body, 'imageAssetIds', input.imageAssetIds)
  appendOptionalBodyString(body, 'contactPhone', input.contactPhone)

  if (input.location && typeof input.location === 'object' && !Array.isArray(input.location)) {
    const locationInput = input.location as Record<string, unknown>
    const location: Record<string, unknown> = {}
    appendOptionalBodyString(location, 'address', locationInput.address)
    appendOptionalBodyNumber(location, 'latitude', locationInput.latitude)
    appendOptionalBodyNumber(location, 'longitude', locationInput.longitude)
    if (Object.keys(location).length > 0) {
      body.location = location
    }
  }

  appendOptionalBodyString(body, 'status', input.status)

  return body
}

function buildIncidentResolutionCreateBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('resolution payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {
    responsibility: normalizeRequiredStringParam(input.responsibility, 'responsibility')
  }

  appendOptionalBodyString(body, 'claimStatus', input.claimStatus)
  appendOptionalNonNegativeNumber(body, 'claimAmount', input.claimAmount)
  appendOptionalNonNegativeNumber(body, 'approvedClaimAmount', input.approvedClaimAmount)
  appendOptionalBodyString(body, 'compensationType', input.compensationType)
  appendOptionalNonNegativeNumber(body, 'compensationAmount', input.compensationAmount)
  appendOptionalNonNegativeNumber(body, 'deductGuaranteeAmount', input.deductGuaranteeAmount)
  body.resolution = normalizeRequiredStringParam(input.resolution, 'resolution')
  appendOptionalBodyString(body, 'negotiationSummary', input.negotiationSummary)
  appendOptionalBodyStringArray(body, 'assetIds', input.assetIds)
  appendOptionalBodyString(body, 'status', input.status)

  return body
}

function buildIncidentExpenseCreateBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('expense payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {}

  appendOptionalBodyString(body, 'operationRecordId', input.operationRecordId)
  body.expenseType = normalizeRequiredStringParam(input.expenseType, 'expenseType')
  body.vendorName = normalizeRequiredStringParam(input.vendorName, 'vendorName')
  appendOptionalBodyString(body, 'invoiceNo', input.invoiceNo)
  appendOptionalNonNegativeNumber(body, 'amount', input.amount)
  appendOptionalNonNegativeNumber(body, 'taxAmount', input.taxAmount)
  appendOptionalBodyString(body, 'description', input.description)
  appendOptionalBodyStringArray(body, 'assetIds', input.assetIds)

  if (typeof body.amount !== 'number' || body.amount <= 0) {
    throw new TypeError('amount must be positive')
  }

  return body
}

function buildIncidentVendorSettlementCreateBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('vendor settlement payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {}

  appendOptionalNonNegativeNumber(body, 'payableAmount', input.payableAmount)
  appendOptionalNonNegativeNumber(body, 'taxAmount', input.taxAmount)
  appendOptionalBodyString(body, 'payeeAccountName', input.payeeAccountName)
  appendOptionalBodyString(body, 'payeeAccountNo', input.payeeAccountNo)
  appendOptionalBodyString(body, 'payeeBankName', input.payeeBankName)
  appendOptionalBodyString(body, 'plannedPayAt', input.plannedPayAt)
  appendOptionalBodyString(body, 'settlementRemark', input.settlementRemark)
  appendOptionalBodyStringArray(body, 'assetIds', input.assetIds)
  appendOptionalBodyString(body, 'status', input.status)

  if (typeof body.payableAmount !== 'number' || body.payableAmount <= 0) {
    throw new TypeError('payableAmount must be positive')
  }

  return body
}

function buildIncidentVendorSettlementPaymentProofBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('vendor settlement payment proof payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {}

  appendOptionalNonNegativeNumber(body, 'paidAmount', input.paidAmount)
  if (typeof body.paidAmount !== 'number' || body.paidAmount <= 0) {
    throw new TypeError('paidAmount must be positive')
  }

  body.paymentMethod = normalizeRequiredStringParam(input.paymentMethod, 'paymentMethod')
  body.paymentReferenceNo = normalizeRequiredStringParam(input.paymentReferenceNo, 'paymentReferenceNo')
  appendOptionalBodyStringArray(body, 'paymentProofAssetIds', input.paymentProofAssetIds)
  appendOptionalBodyString(body, 'paymentRemark', input.paymentRemark)

  return body
}

function buildIncidentClaimCallbackBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('claim callback payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {
    channel: normalizeRequiredStringParam(input.channel, 'channel'),
    channelTransactionNo: normalizeRequiredStringParam(input.channelTransactionNo, 'channelTransactionNo')
  }

  appendOptionalBodyString(body, 'providerClaimNo', input.providerClaimNo)
  body.claimStatus = normalizeRequiredStringParam(input.claimStatus, 'claimStatus')
  appendOptionalNonNegativeNumber(body, 'approvedClaimAmount', input.approvedClaimAmount)
  if (typeof body.approvedClaimAmount !== 'number') {
    throw new TypeError('approvedClaimAmount is required')
  }

  appendOptionalBodyString(body, 'remark', input.remark)
  appendOptionalBodyString(body, 'timestamp', input.timestamp)
  appendOptionalBodyString(body, 'nonce', input.nonce)
  appendOptionalBodyString(body, 'signature', input.signature)
  appendOptionalBodyRecord(body, 'callbackPayload', input.callbackPayload)

  return body
}

function buildIncidentVendorSettlementPaymentCallbackBody(value: unknown) {
  const body = buildIncidentVendorSettlementPaymentProofBody(value)
  const input = value as Record<string, unknown>

  body.channel = normalizeRequiredStringParam(input.channel, 'channel')
  body.channelTransactionNo = normalizeRequiredStringParam(input.channelTransactionNo, 'channelTransactionNo')
  appendOptionalBodyString(body, 'timestamp', input.timestamp)
  appendOptionalBodyString(body, 'nonce', input.nonce)
  appendOptionalBodyString(body, 'signature', input.signature)
  appendOptionalBodyRecord(body, 'callbackPayload', input.callbackPayload)

  return body
}

function buildIncidentExpenseTaxValidationBody(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('tax validation payload is required')
  }

  const input = value as Record<string, unknown>
  const body: Record<string, unknown> = {
    status: normalizeRequiredStringParam(input.status, 'status')
  }

  appendOptionalBodyString(body, 'remark', input.remark)
  appendOptionalBodyStringArray(body, 'assetIds', input.assetIds)

  return body
}

export function fetchAdminRenewalRequests(params?: AdminRenewalListQuery) {
  return request<AdminRenewalListPayload>(`/admin/v1/orders/renewals${buildRenewalQuery(params)}`)
}

export function reviewAdminRenewalRequest(data: ReviewAdminRenewalParams) {
  const input = data as Partial<ReviewAdminRenewalParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const body: { action: string; remark?: string } = {
    action: normalizeReviewActionParam(input?.action)
  }

  if (remark) {
    body.remark = remark
  }

  return request<AdminRenewalRecord>(
    `/admin/v1/orders/renewals/${encodeRequiredPathParam(input?.renewalId, 'renewalId')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminIncidentReports(params?: AdminIncidentListQuery) {
  return request<AdminIncidentListPayload>(`/admin/v1/orders/incidents${buildIncidentQuery(params)}`)
}

export function createAdminIncidentReport(data: CreateAdminIncidentReportParams) {
  return request<AdminIncidentRecord>('/admin/v1/orders/incidents', {
    method: 'POST',
    body: JSON.stringify(buildIncidentCreateBody(data))
  })
}

function uploadAftersaleAsset(path: string, file: File) {
  const body = new FormData()
  body.append('file', file)
  return request<AdminAftersaleAssetUploadPayload>(path, { method: 'POST', body })
}

export function readAdminAftersaleAsset(assetId: string) {
  return requestBlob(`/v1/media-assets/${encodeRequiredPathParam(assetId, 'assetId')}/content`)
}

export function uploadAdminIncidentAsset(incidentId: string, file: File, purpose: 'evidence' | 'attachment' = 'evidence') {
  return uploadAftersaleAsset(
    `/admin/v1/orders/incidents/${encodeRequiredPathParam(incidentId, 'incidentId')}/assets/upload?purpose=${purpose}`,
    file
  )
}

export function bindAdminIncidentAssets(incidentId: string, assetIds: string[]) {
  return request<AdminIncidentRecord>(`/admin/v1/orders/incidents/${encodeRequiredPathParam(incidentId, 'incidentId')}/assets`, {
    method: 'POST',
    body: JSON.stringify({ assetIds })
  })
}

export function uploadAdminIncidentResolutionAsset(resolutionId: string, file: File) {
  return uploadAftersaleAsset(`/admin/v1/orders/incidents/resolutions/${encodeRequiredPathParam(resolutionId, 'resolutionId')}/assets/upload`, file)
}

export function uploadAdminIncidentExpenseAsset(expenseId: string, file: File, purpose: 'invoice' | 'evidence' | 'attachment' = 'invoice') {
  return uploadAftersaleAsset(`/admin/v1/orders/incidents/expenses/${encodeRequiredPathParam(expenseId, 'expenseId')}/assets/upload?purpose=${purpose}`, file)
}

export function uploadAdminIncidentVendorSettlementAsset(settlementId: string, file: File, purpose: 'settlement' | 'transfer-proof' = 'settlement') {
  return uploadAftersaleAsset(`/admin/v1/orders/incidents/vendor-settlements/${encodeRequiredPathParam(settlementId, 'settlementId')}/assets/upload?purpose=${purpose}`, file)
}

export function updateAdminIncidentStatus(data: UpdateAdminIncidentStatusParams) {
  const input = data as Partial<UpdateAdminIncidentStatusParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const assigneeId = normalizeOptionalStringParam(input?.assigneeId)
  const dueAt = normalizeOptionalStringParam(input?.dueAt)
  const body: {
    status: string
    remark?: string
    createTask?: boolean
    taskType?: string
    assigneeId?: string
    dueAt?: string
    vehicleStatus?: string
    operationRecord?: Record<string, unknown>
  } = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }

  if (remark) {
    body.remark = remark
  }
  if (typeof input?.createTask === 'boolean') {
    body.createTask = input.createTask
  }
  appendOptionalBodyString(body, 'taskType', input?.taskType)
  if (assigneeId) {
    body.assigneeId = assigneeId
  }
  if (dueAt) {
    body.dueAt = dueAt
  }
  appendOptionalBodyString(body, 'vehicleStatus', input?.vehicleStatus)
  const operationRecord = buildIncidentOperationRecordBody(input?.operationRecord)
  if (operationRecord) {
    body.operationRecord = operationRecord
  }

  return request<AdminIncidentRecord>(
    `/admin/v1/orders/incidents/${encodeRequiredPathParam(input?.incidentId, 'incidentId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminIncidentResolutionLedgers(params?: AdminIncidentResolutionListQuery) {
  return request<AdminIncidentResolutionListPayload>(`/admin/v1/orders/incidents/resolutions${buildIncidentResolutionQuery(params)}`)
}

export function createAdminIncidentResolutionLedger(data: CreateAdminIncidentResolutionParams) {
  const input = data as Partial<CreateAdminIncidentResolutionParams> | null | undefined
  return request<AdminIncidentResolutionRecord>(
    `/admin/v1/orders/incidents/${encodeRequiredPathParam(input?.incidentId, 'incidentId')}/resolution`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentResolutionCreateBody(input))
    }
  )
}

export function updateAdminIncidentResolutionStatus(data: UpdateAdminIncidentResolutionStatusParams) {
  const input = data as Partial<UpdateAdminIncidentResolutionStatusParams> | null | undefined
  const body: Record<string, unknown> = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }
  appendOptionalBodyString(body, 'remark', input?.remark)

  return request<AdminIncidentResolutionRecord>(
    `/admin/v1/orders/incidents/resolutions/${encodeRequiredPathParam(input?.resolutionId, 'resolutionId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function submitAdminIncidentResolutionClaimCallback(data: SubmitAdminIncidentResolutionClaimCallbackParams) {
  const input = data as Partial<SubmitAdminIncidentResolutionClaimCallbackParams> | null | undefined
  return request<AdminIncidentResolutionRecord>(
    `/admin/v1/orders/incidents/resolutions/${encodeRequiredPathParam(input?.resolutionId, 'resolutionId')}/claim-callback`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentClaimCallbackBody(input))
    }
  )
}

export function submitAdminIncidentProductionResolutionClaimCallback(
  data: SubmitAdminIncidentProductionResolutionClaimCallbackParams
) {
  const input = data as Partial<SubmitAdminIncidentProductionResolutionClaimCallbackParams> | null | undefined
  return request<AdminIncidentResolutionRecord>(
    `/admin/v1/orders/incidents/resolutions/${encodeRequiredPathParam(input?.resolutionId, 'resolutionId')}/production-claim-callback`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentClaimCallbackBody(input))
    }
  )
}

export function fetchAdminIncidentExpenseReviews(params?: AdminIncidentExpenseListQuery) {
  return request<AdminIncidentExpenseListPayload>(`/admin/v1/orders/incidents/expenses${buildIncidentExpenseQuery(params)}`)
}

export function createAdminIncidentExpenseReview(data: CreateAdminIncidentExpenseParams) {
  const input = data as Partial<CreateAdminIncidentExpenseParams> | null | undefined
  return request<AdminIncidentExpenseRecord>(
    `/admin/v1/orders/incidents/${encodeRequiredPathParam(input?.incidentId, 'incidentId')}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentExpenseCreateBody(input))
    }
  )
}

export function reviewAdminIncidentExpense(data: ReviewAdminIncidentExpenseParams) {
  const input = data as Partial<ReviewAdminIncidentExpenseParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const body: { action: string; remark?: string } = {
    action: normalizeReviewActionParam(input?.action)
  }

  if (remark) {
    body.remark = remark
  }

  return request<AdminIncidentExpenseRecord>(
    `/admin/v1/orders/incidents/expenses/${encodeRequiredPathParam(input?.expenseId, 'expenseId')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminIncidentExpenseTaxValidation(data: UpdateAdminIncidentExpenseTaxValidationParams) {
  const input = data as Partial<UpdateAdminIncidentExpenseTaxValidationParams> | null | undefined
  return request<AdminIncidentExpenseRecord>(
    `/admin/v1/orders/incidents/expenses/${encodeRequiredPathParam(input?.expenseId, 'expenseId')}/tax-validation`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildIncidentExpenseTaxValidationBody(input))
    }
  )
}

export function fetchAdminIncidentVendorSettlements(params?: AdminIncidentVendorSettlementListQuery) {
  return request<AdminIncidentVendorSettlementListPayload>(
    `/admin/v1/orders/incidents/vendor-settlements${buildIncidentVendorSettlementQuery(params)}`
  )
}

export function createAdminIncidentVendorSettlement(data: CreateAdminIncidentVendorSettlementParams) {
  const input = data as Partial<CreateAdminIncidentVendorSettlementParams> | null | undefined
  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/orders/incidents/expenses/${encodeRequiredPathParam(input?.expenseId, 'expenseId')}/vendor-settlement`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentVendorSettlementCreateBody(input))
    }
  )
}

export function updateAdminIncidentVendorSettlementStatus(data: UpdateAdminIncidentVendorSettlementStatusParams) {
  const input = data as Partial<UpdateAdminIncidentVendorSettlementStatusParams> | null | undefined
  const body: Record<string, unknown> = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }
  appendOptionalBodyString(body, 'remark', input?.remark)

  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/orders/incidents/vendor-settlements/${encodeRequiredPathParam(input?.settlementId, 'settlementId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminIncidentVendorSettlementPaymentProof(data: UpdateAdminIncidentVendorSettlementPaymentProofParams) {
  const input = data as Partial<UpdateAdminIncidentVendorSettlementPaymentProofParams> | null | undefined
  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/orders/incidents/vendor-settlements/${encodeRequiredPathParam(input?.settlementId, 'settlementId')}/payment-proof`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildIncidentVendorSettlementPaymentProofBody(input))
    }
  )
}

export function submitAdminIncidentVendorSettlementPaymentCallback(
  data: SubmitAdminIncidentVendorSettlementPaymentCallbackParams
) {
  const input = data as Partial<SubmitAdminIncidentVendorSettlementPaymentCallbackParams> | null | undefined
  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/orders/incidents/vendor-settlements/${encodeRequiredPathParam(input?.settlementId, 'settlementId')}/payment-callback`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentVendorSettlementPaymentCallbackBody(input))
    }
  )
}

export function submitAdminIncidentProductionVendorSettlementPaymentCallback(
  data: SubmitAdminIncidentProductionVendorSettlementPaymentCallbackParams
) {
  const input = data as Partial<SubmitAdminIncidentProductionVendorSettlementPaymentCallbackParams> | null | undefined
  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/orders/incidents/vendor-settlements/${encodeRequiredPathParam(input?.settlementId, 'settlementId')}/production-payment-callback`,
    {
      method: 'POST',
      body: JSON.stringify(buildIncidentVendorSettlementPaymentCallbackBody(input))
    }
  )
}

export function retryAdminIncidentVendorPaymentCallback(jobId: string) {
  return request<AdminIncidentVendorSettlementRecord>(
    `/admin/v1/finance/channel-callback-jobs/${encodeRequiredPathParam(jobId, 'channelCallbackJobId')}/retry`,
    {
      method: 'POST'
    }
  )
}

export function exportAdminIncidentReconciliation(params?: AdminIncidentReconciliationExportQuery) {
  return request<AdminIncidentReconciliationExportPayload>(
    `/admin/v1/orders/incidents/reconciliation/export${buildIncidentReconciliationExportQuery(params)}`
  )
}
