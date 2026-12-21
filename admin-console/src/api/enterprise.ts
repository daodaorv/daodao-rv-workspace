import { request, requestBlob } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalPositiveIntegerParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { CreateEnterpriseBookingParams, EnterpriseBookingListPayload, EnterpriseBookingListQuery, EnterpriseBookingRecord, UpdateEnterpriseBookingParams } from './types/enterprise'

function buildEnterpriseBookingQuery(params?: EnterpriseBookingListQuery) {
  const query = new URLSearchParams()

  appendOptionalStringParam(query, 'status', params?.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'businessScenario', params?.businessScenario, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'settlementStatus', params?.settlementStatus, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'keyword', params?.keyword)
  appendOptionalPositiveIntegerParam(query, 'page', params?.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', params?.pageSize)

  return buildQueryString(query)
}

function appendOptionalStringBody(body: Record<string, unknown>, key: string, value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (normalized) {
    body[key] = normalized
  }
}

function appendOptionalBooleanBody(body: Record<string, unknown>, key: string, value: unknown) {
  if (typeof value === 'boolean') {
    body[key] = value
  }
}

function appendOptionalPositiveNumberBody(body: Record<string, unknown>, key: string, value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (Number.isFinite(parsed) && parsed > 0) {
    body[key] = parsed
  }
}

function appendOptionalPositiveIntegerBody(body: Record<string, unknown>, key: string, value: unknown) {
  const parsed = normalizeOptionalPositiveIntegerParam(value)
  if (parsed) {
    body[key] = parsed
  }
}

export function fetchEnterpriseBookingRequests(params?: EnterpriseBookingListQuery) {
  return request<EnterpriseBookingListPayload>(`/admin/v1/enterprise-bookings${buildEnterpriseBookingQuery(params)}`)
}

export function fetchEnterpriseMasterOrders(params: { keyword?: string; status?: string; accountId?: string; page?: number; pageSize?: number } = {}) {
  const query = new URLSearchParams()
  if (params.keyword?.trim()) query.set('keyword', params.keyword.trim())
  if (params.status && params.status !== 'all') query.set('status', params.status)
  if (params.accountId) query.set('accountId', params.accountId)
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  return request<{ items: Array<{ id: string; masterOrderNo: string; status: string; actualAmount: number; paidAmount: number; guaranteeAmount: number; subOrders: Array<{ subOrderNo: string; status: string }> }>; total: number }>(`/admin/v1/enterprise-master-orders${query.toString() ? `?${query.toString()}` : ''}`)
}

export function fetchEnterpriseMasterOrderDetail(id: string) {
  return request<{
    id: string; masterOrderNo: string; status: string; paymentStatus: string; contractStatus: string; creditStatus: string; invoiceStatus: string
    totalAmount: number; actualAmount: number; paidAmount: number; guaranteeAmount: number
    canPay: boolean; canSubmitProof: boolean; settlementMethod: string | null; transferProofs: EnterpriseProofSummary[]
    subOrders: Array<{ isFree: boolean; id: string; subOrderNo: string; status: string; inventoryStatus: string; actualAmount: number; quoteAmount: number }>
    guaranteeLedgers: Array<{ id: string; guaranteeNo: string; guaranteeType: string; status: string; amount: number; frozenAmount: number; deductedAmount: number; releasedAmount: number }>
    invoices: Array<{ id: string; invoiceNo: string; amount: number; status: string }>
  }>(`/admin/v1/enterprise-master-orders/${encodeRequiredPathParam(id, 'id')}`)
}

export function createEnterpriseBookingRequest(data: CreateEnterpriseBookingParams) {
  const input = data as Partial<CreateEnterpriseBookingParams>
  const body: Record<string, unknown> = {
    companyName: normalizeRequiredStringParam(input.companyName, 'companyName'),
    contactName: normalizeRequiredStringParam(input.contactName, 'contactName'),
    contactPhone: normalizeRequiredStringParam(input.contactPhone, 'contactPhone'),
    businessScenario: normalizeRequiredStringParam(input.businessScenario, 'businessScenario'),
    startTime: normalizeRequiredStringParam(input.startTime, 'startTime'),
    endTime: normalizeRequiredStringParam(input.endTime, 'endTime')
  }

  appendOptionalStringBody(body, 'accountId', input.accountId)
  appendOptionalStringBody(body, 'contactEmail', input.contactEmail)
  appendOptionalStringBody(body, 'pickupCity', input.pickupCity)
  appendOptionalStringBody(body, 'pickupStoreId', input.pickupStoreId)
  appendOptionalStringBody(body, 'returnStoreId', input.returnStoreId)
  appendOptionalStringBody(body, 'itinerary', input.itinerary)
  appendOptionalStringBody(body, 'settlementMethod', input.settlementMethod)
  appendOptionalStringBody(body, 'riskNotes', input.riskNotes)
  appendOptionalPositiveIntegerBody(body, 'vehicleCount', input.vehicleCount)
  appendOptionalPositiveIntegerBody(body, 'attendeeCount', input.attendeeCount)
  appendOptionalPositiveNumberBody(body, 'budgetAmount', input.budgetAmount)
  appendOptionalBooleanBody(body, 'contractRequired', input.contractRequired)
  appendOptionalBooleanBody(body, 'invoiceRequired', input.invoiceRequired)
  appendOptionalBooleanBody(body, 'creditRequired', input.creditRequired)

  return request<EnterpriseBookingRecord>('/admin/v1/enterprise-bookings', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function updateEnterpriseBookingRequest(data: UpdateEnterpriseBookingParams) {
  const input = data as Partial<UpdateEnterpriseBookingParams>
  const body: Record<string, unknown> = {}

  appendOptionalStringBody(body, 'expectedUpdatedAt', input.expectedUpdatedAt)
  appendOptionalStringBody(body, 'status', input.status)
  appendOptionalStringBody(body, 'contractStatus', input.contractStatus)
  appendOptionalStringBody(body, 'invoiceStatus', input.invoiceStatus)
  appendOptionalStringBody(body, 'creditStatus', input.creditStatus)
  appendOptionalStringBody(body, 'settlementStatus', input.settlementStatus)
  if (Object.prototype.hasOwnProperty.call(input, 'riskNotes')) {
    body.riskNotes = normalizeOptionalStringParam(input.riskNotes) ?? null
  }
  if (Object.prototype.hasOwnProperty.call(input, 'reviewRemark')) {
    body.reviewRemark = normalizeOptionalStringParam(input.reviewRemark) ?? null
  }

  return request<EnterpriseBookingRecord>(
    `/admin/v1/enterprise-bookings/${encodeRequiredPathParam(input.id, 'id')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function convertEnterpriseBooking(id: string) {
  return request<{ masterOrderId: string; masterOrderNo: string; status: string }>(
    `/admin/v1/enterprise-bookings/${encodeRequiredPathParam(id, 'id')}/convert`, { method: 'POST' })
}

export function requoteEnterpriseSubOrder(id: string, amount: number, enterpriseConfirmed: boolean, isFree = false) {
  return request<{ id: string; subOrderNo: string; quoteAmount: number; actualAmount: number; isFree: boolean; enterpriseConfirmed: true }>(
    `/admin/v1/enterprise-sub-orders/${encodeRequiredPathParam(id, 'id')}/requote`,
    { method: 'POST', body: JSON.stringify({ amount, enterpriseConfirmed, isFree }) })
}

export interface EnterpriseProofSummary {
  id: string
  reviewStatus: 'pending' | 'approved' | 'rejected'
  remark: string | null
  reviewRemark: string | null
  createdAt: string
  reviewedAt: string | null
}

export function fetchEnterpriseTransferProofs(params: { reviewStatus?: EnterpriseProofSummary['reviewStatus']; page?: number; pageSize?: number } = {}) {
  const query = new URLSearchParams()
  appendOptionalStringParam(query, 'reviewStatus', params.reviewStatus)
  appendOptionalPositiveIntegerParam(query, 'page', params.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', params.pageSize)
  return request<{ items: Array<EnterpriseProofSummary & { masterOrderId: string; masterOrderNo: string; amount: number; assetIds: string[] }>; total: number; page: number; pageSize: number }>(
    '/admin/v1/enterprise-transfer-proofs' + buildQueryString(query))
}

export function reviewEnterpriseTransferProof(id: string, body: { action: 'reject'; remark: string } | { action: 'approve'; remark: string; receivedAmount: number }) {
  return request<EnterpriseProofSummary>(`/admin/v1/enterprise-transfer-proofs/${encodeRequiredPathParam(id, 'id')}/review`, { method: 'POST', body: JSON.stringify(body) })
}

export function readEnterpriseTransferProof(id: string, assetId: string) {
  return requestBlob(`/admin/v1/enterprise-transfer-proofs/${encodeRequiredPathParam(id, 'id')}/assets/${encodeRequiredPathParam(assetId, 'assetId')}/content`)
}
