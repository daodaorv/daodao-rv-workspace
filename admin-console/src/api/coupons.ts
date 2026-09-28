import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type {
  AdminCouponDetailPayload,
  AdminCouponListPayload,
  AdminCouponListQuery,
  AdminCouponOperationSummaryPayload,
  AdminCouponPreviewParams,
  AdminCouponPreviewPayload,
  AdminCouponRecord,
  CopyAdminCouponParams,
  CopyAdminCouponResult,
  CreateAdminCouponParams,
  UpdateAdminCouponStatusParams,
  UpdateAdminCouponStatusResult
} from './types'

export function createAdminCoupon(params: CreateAdminCouponParams) {
  return request<AdminCouponRecord>('/admin/v1/coupons', { method: 'POST', body: JSON.stringify(params) })
}

function buildCouponQuery(params?: AdminCouponListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'category', input.category, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

export function fetchAdminCoupons(params?: AdminCouponListQuery) {
  return request<AdminCouponListPayload>(`/admin/v1/coupons${buildCouponQuery(params)}`)
}

export function fetchAdminCouponDetail(couponId: string) {
  return request<AdminCouponDetailPayload>(`/admin/v1/coupons/${encodeRequiredPathParam(couponId, 'couponId')}`)
}

function appendOptionalAmountParam(query: URLSearchParams, key: string, value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (normalized === undefined || normalized === null || normalized === '') {
    return
  }
  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  if (Number.isFinite(parsed) && parsed >= 0) {
    query.set(key, String(parsed))
  }
}

function buildCouponPreviewQuery(params: AdminCouponPreviewParams) {
  const query = new URLSearchParams()
  appendOptionalStringParam(query, 'accountId', params.accountId)
  appendOptionalAmountParam(query, 'orderAmount', params.orderAmount)
  appendOptionalStringParam(query, 'productType', params.productType)
  appendOptionalStringParam(query, 'cityCode', params.cityCode)
  appendOptionalStringParam(query, 'memberLevel', params.memberLevel)
  return buildQueryString(query)
}

export function fetchAdminCouponOperationSummary(couponId: string) {
  return request<AdminCouponOperationSummaryPayload>(`/admin/v1/coupons/${encodeRequiredPathParam(couponId, 'couponId')}/operations`)
}

export function previewAdminCoupon(params: AdminCouponPreviewParams) {
  const input = params as Partial<AdminCouponPreviewParams> | null | undefined
  const couponId = encodeRequiredPathParam(input?.couponId, 'couponId')
  return request<AdminCouponPreviewPayload>(`/admin/v1/coupons/${couponId}/preview${buildCouponPreviewQuery({
    couponId: input?.couponId ?? '',
    accountId: input?.accountId,
    orderAmount: input?.orderAmount,
    productType: input?.productType,
    cityCode: input?.cityCode,
    memberLevel: input?.memberLevel
  })}`)
}

export function copyAdminCoupon(data: CopyAdminCouponParams) {
  const input = data as Partial<CopyAdminCouponParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const body: { reason?: string } = {}
  if (reason) {
    body.reason = reason
  }

  return request<CopyAdminCouponResult>(
    `/admin/v1/coupons/${encodeRequiredPathParam(input?.couponId, 'couponId')}/copy`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminCouponStatus(data: UpdateAdminCouponStatusParams) {
  const input = data as Partial<UpdateAdminCouponStatusParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const body: { status: string; reason?: string } = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }
  if (reason) {
    body.reason = reason
  }

  return request<UpdateAdminCouponStatusResult>(
    `/admin/v1/coupons/${encodeRequiredPathParam(input?.couponId, 'couponId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}
