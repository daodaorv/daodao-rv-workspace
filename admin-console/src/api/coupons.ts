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
  UpdateAdminCouponStatusParams,
  UpdateAdminCouponStatusResult
} from './types'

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

export function updateAdminCouponStatus(data: UpdateAdminCouponStatusParams) {
  const input = data as Partial<UpdateAdminCouponStatusParams> | null | undefined
  const body: { status: string } = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }

  return request<UpdateAdminCouponStatusResult>(
    `/admin/v1/coupons/${encodeRequiredPathParam(input?.couponId, 'couponId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}
