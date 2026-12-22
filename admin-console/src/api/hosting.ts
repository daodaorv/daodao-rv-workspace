import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam
} from './params'
import type { HostingOwnerCarApplicationListPayload, HostingOwnerCarApplicationListQuery, HostingIncomeLedgerPayload, HostingIncomeLedgerQuery, HostingPurchaseApplicationListPayload, HostingPurchaseApplicationListQuery, HostingVehicleBindingListPayload, HostingVehicleBindingListQuery, ReviewHostingOwnerCarApplicationParams, ReviewHostingOwnerCarApplicationResult, ReviewHostingPurchaseApplicationParams, ReviewHostingPurchaseApplicationResult, SubmitHostingVehicleBindingParams, HostingVehicleBindingRecord } from './types/hosting'

export type HostingCostCharge = { id: string; authorized: boolean; authorizationId?: string; authorizationLimit?: number; authorizationRemaining?: number; expiresAt?: string; chargeNo: string; ownerId: string; vehicleId: string; costType: string; amount: number; reason: string; status: string; paidAt: string | null; createdAt: string }

export type OwnerPendingHostingCost = Pick<HostingCostCharge, 'id' | 'chargeNo' | 'ownerId' | 'vehicleId' | 'costType' | 'reason' | 'amount' | 'createdAt'> & {
  plateNumber: string
  amountCents: number
  status: 'pending'
  ownerConfirmationRequired: true
  authorized: false
}

const financeHostingCostsPath = '/admin/v1/hosting/cost-charges'

export function fetchOwnerPendingHostingCosts() {
  return request<{ items: OwnerPendingHostingCost[] }>(`${financeHostingCostsPath}/owner-pending`)
}

export function fetchHostingCostCharges(params: { status?: string; ownerId?: string } = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.ownerId) query.set('ownerId', params.ownerId)
  return request<{ items: HostingCostCharge[] }>(`${financeHostingCostsPath}${query.toString() ? `?${query.toString()}` : ''}`)
}

export function payHostingCostChargeByWallet(id: string) {
  return request<{ chargeNo: string; status: string; amount: number }>(`${financeHostingCostsPath}/${encodeRequiredPathParam(id, 'id')}/pay-wallet`, { method: 'POST', body: '{}' })
}

function buildApplicationQuery(
  params?:
    | HostingPurchaseApplicationListQuery
    | HostingOwnerCarApplicationListQuery
) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildHostingOperationsQuery(params?: HostingVehicleBindingListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildHostingIncomeLedgerQuery(params?: HostingIncomeLedgerQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalStringParam(query, 'vehicleId', input.vehicleId)
    appendOptionalStringParam(query, 'startDate', input.startDate)
    appendOptionalStringParam(query, 'endDate', input.endDate)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeOptionalNumberParam(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value

  if (normalized === '' || normalized === null || normalized === undefined) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
}

function buildHostingVehicleBindingBody(data: Partial<SubmitHostingVehicleBindingParams>) {
  const body: Record<string, unknown> = {}
  const stringFields = [
    'accountId',
    'vehicleId',
    'status',
    'sourceType',
    'plateNumber',
    'location',
    'insuranceStatus',
    'nextMaintenanceAt',
    'contractNo',
    'contractStatus',
    'contractSignedAt',
    'contractStartDate',
    'contractEndDate',
    'contractFileUrl',
    'signatureAssetUrl'
  ] as const

  for (const field of stringFields) {
    const value = normalizeOptionalStringParam(data[field])
    if (value) {
      body[field] = value
    }
  }

  const revenueSharePercent = normalizeOptionalNumberParam(data.revenueSharePercent)
  if (typeof revenueSharePercent === 'number') {
    body.revenueSharePercent = revenueSharePercent
  }
  const reason = normalizeOptionalStringParam(data.reason)
  if (reason) {
    body.reason = reason
  }

  return body
}

function buildReviewBody(data:
  | ReviewHostingPurchaseApplicationParams
  | ReviewHostingOwnerCarApplicationParams
) {
  const input = data as Partial<
    ReviewHostingPurchaseApplicationParams
    | ReviewHostingOwnerCarApplicationParams
  > | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const body: { action: string; remark?: string } = {
    action: normalizeReviewActionParam(input?.action)
  }

  if (remark) {
    body.remark = remark
  }

  return body
}

export function fetchHostingPurchaseApplications(params?: HostingPurchaseApplicationListQuery) {
  return request<HostingPurchaseApplicationListPayload>(
    `/admin/v1/hosting/purchase-applications${buildApplicationQuery(params)}`
  )
}

export function fetchHostingVehicleBindings(params?: HostingVehicleBindingListQuery) {
  return request<HostingVehicleBindingListPayload>(
    `/admin/v1/hosting/vehicle-bindings${buildHostingOperationsQuery(params)}`
  )
}

export function setHostingPayoutPause(id: string, data: { paused: boolean; reason: string; expectedUpdatedAt?: string }) {
  return request<{ id: string; incomePayoutPaused: boolean; updatedAt: string }>(`/admin/v1/hosting/bindings/${encodeURIComponent(id)}/income-payout-pause`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export function terminateHostingBinding(id: string, data: { reason: string; expectedUpdatedAt?: string }) {
  return request<{ id: string; status: string; contractStatus: string; incomePayoutPaused: boolean; updatedAt: string }>(`/admin/v1/hosting/bindings/${encodeURIComponent(id)}/terminate`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export function createHostingVehicleBinding(data: SubmitHostingVehicleBindingParams) {
  return request<HostingVehicleBindingRecord>('/admin/v1/hosting/vehicle-bindings', {
    method: 'POST',
    body: JSON.stringify(buildHostingVehicleBindingBody(data))
  })
}

export function updateHostingVehicleBinding(data: SubmitHostingVehicleBindingParams & { id: string }) {
  const id = encodeRequiredPathParam(data?.id, 'id')

  return request<HostingVehicleBindingRecord>(`/admin/v1/hosting/vehicle-bindings/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(buildHostingVehicleBindingBody({
      ...data,
      id: undefined
    }))
  })
}

export function fetchHostingIncomeLedger(params?: HostingIncomeLedgerQuery) {
  return request<HostingIncomeLedgerPayload>(
    `/admin/v1/hosting/income-ledger${buildHostingIncomeLedgerQuery(params)}`
  )
}

export function fetchHostingSettlementReview(orderId: string) {
  const id = encodeRequiredPathParam(orderId, 'orderId')
  return request<{
    orderNo: string
    ownerName: string | null
    rentalFeeBase: number
    registeredSharePercent: number | null
    ownerShareAmount?: number | null
    canSettle?: boolean
    canReviewContract?: boolean
    contractCapturedAt?: string | null
    blockers: string[]
    posted: { id: string; amount: number; createdAt: string } | null
  }>(`/admin/v1/hosting/income-ledger/${id}/settlement-review`)
}

export function reviewHostingPickupContract(orderId: string, applicationNo: string, reason: string) {
  return request<{ orderId: string }>(`/admin/v1/hosting/income-ledger/${encodeRequiredPathParam(orderId, 'orderId')}/review-contract`, { method: 'POST', body: JSON.stringify({ applicationNo, reason }) })
}

export function postHostingOrderIncome(orderId: string) {
  return request<{ id: string; amount: number }>(`/admin/v1/hosting/income-ledger/${encodeRequiredPathParam(orderId, 'orderId')}/settle`, { method: 'POST' })
}

export function reviewHostingPurchaseApplication(data: ReviewHostingPurchaseApplicationParams) {
  return request<ReviewHostingPurchaseApplicationResult>(
    `/admin/v1/hosting/purchase-applications/${encodeRequiredPathParam(data?.id, 'id')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(buildReviewBody(data))
    }
  )
}

export function fetchHostingOwnerCarApplications(params?: HostingOwnerCarApplicationListQuery) {
  return request<HostingOwnerCarApplicationListPayload>(
    `/admin/v1/hosting/owner-car-applications${buildApplicationQuery(params)}`
  )
}

export function reviewHostingOwnerCarApplication(data: ReviewHostingOwnerCarApplicationParams) {
  return request<ReviewHostingOwnerCarApplicationResult>(
    `/admin/v1/hosting/owner-car-applications/${encodeRequiredPathParam(data?.id, 'id')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(buildReviewBody(data))
    }
  )
}

export type HostingCostBindingOption = {
  id: string
  plateNumber: string
  vehicle: { name: string; store: { name: string } }
}

export type HostingPaidCostService = {
  id: string
  chargeNo: string
  vehicleName: string
  plateNumber: string
  storeName: string
  costType: string
  amount: number
  reason: string
  serviceStatus: 'pending' | 'arranged' | 'completed'
  serviceNote: string | null
  updatedAt: string
}

const hostingCostOperationsPath = '/v1/hosting/cost-operations'

export function fetchHostingCostBindings(keyword: string, page: number) {
  const query = new URLSearchParams({ keyword, page: String(page) })
  return request<{ items: HostingCostBindingOption[]; hasMore: boolean }>(`${hostingCostOperationsPath}/bindings?${query}`)
}

export function createHostingCostCharge(bindingId: string, body: { costType: string; amount: number; reason: string; requestId: string }) {
  return request<{ id: string }>(`/v1/hosting/bindings/${encodeRequiredPathParam(bindingId, 'bindingId')}/cost-charges`, {
    method: 'POST', body: JSON.stringify(body)
  })
}

export function fetchHostingPaidCostServices(page: number) {
  return request<{ items: HostingPaidCostService[]; hasStore: boolean; hasMore: boolean }>(`${hostingCostOperationsPath}/services?page=${page}`)
}

export function saveHostingCostServiceProgress(id: string, body: { status: 'arranged' | 'completed'; note: string; expectedUpdatedAt: string }) {
  return request<HostingPaidCostService>(`${hostingCostOperationsPath}/services/${encodeRequiredPathParam(id, 'id')}/progress`, {
    method: 'POST', body: JSON.stringify(body)
  })
}
