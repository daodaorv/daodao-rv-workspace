import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam
} from './params'
import type {
  HostingOwnerCarApplicationListPayload,
  HostingOwnerCarApplicationListQuery,
  HostingIncomeLedgerPayload,
  HostingIncomeLedgerQuery,
  HostingPurchaseApplicationListPayload,
  HostingPurchaseApplicationListQuery,
  HostingSelfUseRequestListPayload,
  HostingSelfUseRequestListQuery,
  HostingVehicleBindingListPayload,
  HostingVehicleBindingListQuery,
  ReviewHostingOwnerCarApplicationParams,
  ReviewHostingOwnerCarApplicationResult,
  ReviewHostingPurchaseApplicationParams,
  ReviewHostingPurchaseApplicationResult,
  ReviewHostingSelfUseRequestParams,
  ReviewHostingSelfUseRequestResult,
  SubmitHostingVehicleBindingParams,
  HostingVehicleBindingRecord
  ,StaticParkingApplicationListPayload, StaticParkingLedgerPayload, StaticParkingReviewParams, StaticParkingRenewParams, StaticParkingRefundParams
} from './types'

function buildApplicationQuery(
  params?:
    | HostingPurchaseApplicationListQuery
    | HostingOwnerCarApplicationListQuery
    | HostingSelfUseRequestListQuery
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
  | ReviewHostingSelfUseRequestParams
) {
  const input = data as Partial<
    ReviewHostingPurchaseApplicationParams
    | ReviewHostingOwnerCarApplicationParams
    | ReviewHostingSelfUseRequestParams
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

export function fetchHostingSelfUseRequests(params?: HostingSelfUseRequestListQuery) {
  return request<HostingSelfUseRequestListPayload>(
    `/admin/v1/hosting/self-use-requests${buildApplicationQuery(params)}`
  )
}

export function reviewHostingSelfUseRequest(data: ReviewHostingSelfUseRequestParams) {
  return request<ReviewHostingSelfUseRequestResult>(
    `/admin/v1/hosting/self-use-requests/${encodeRequiredPathParam(data?.id, 'id')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(buildReviewBody(data))
    }
  )
}

export function fetchStaticParkingApplications(params?: { status?: string; page?: number; pageSize?: number }) {
  return request<StaticParkingApplicationListPayload>(`/admin/v1/hosting/static-parking/applications${buildApplicationQuery(params as any)}`)
}
export function reviewStaticParkingApplication(data: StaticParkingReviewParams) {
  return request<StaticParkingApplicationListPayload>(`/admin/v1/hosting/static-parking/applications/${encodeRequiredPathParam(data.id,'id')}/review`, { method:'POST', body: JSON.stringify({ action:data.action, remark:data.remark }) })
}
export function renewStaticParking(data: StaticParkingRenewParams) {
  return request<StaticParkingApplicationListPayload>(`/admin/v1/hosting/static-parking/applications/${encodeRequiredPathParam(data.id,'id')}/renew`, { method:'POST', body: JSON.stringify({ months:data.months }) })
}
export function refundStaticParking(data: StaticParkingRefundParams) {
  return request<StaticParkingLedgerPayload>(`/admin/v1/hosting/static-parking/applications/${encodeRequiredPathParam(data.id,'id')}/refund`, { method:'POST', body: JSON.stringify({ amount:data.amount, reason:data.reason }) })
}
export function fetchStaticParkingRefundLedger(params?: { page?: number; pageSize?: number }) {
  return request<StaticParkingLedgerPayload>(`/admin/v1/hosting/static-parking/refunds${buildApplicationQuery(params as any)}`)
}
