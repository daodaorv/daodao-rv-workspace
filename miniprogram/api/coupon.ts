/**
 * 优惠券相关API接口
 * 包含特惠商城、我的优惠券、邀请中心等功能的接口
 */

import { get, post } from '@/utils/request'
import {
  normalizeCouponCategories,
  normalizeCouponDetailPayload,
  normalizeCouponListPayload,
  normalizeCouponListParams,
  normalizeUserCouponItem,
  type CouponCategoryItem,
  type CouponListPayload,
  type CouponMallItem,
  type CouponStatus,
  type UserCouponItem
} from '@/utils/coupon'

export interface CouponListParams {
  category?: string
  page?: number
  pageSize?: number
}

export interface CouponClaimParams {
  payAmount?: number
  paymentMethod?: string
}

export interface CouponAvailabilityParams {
  couponId: string
  orderId?: string
  orderAmount?: number
}

export interface CouponAvailabilityResult {
  available: boolean
  reason: string
}

export interface MyCouponListParams {
  status?: 'unused' | 'used' | 'expired'
  page?: number
  pageSize?: number
}

function normalizeMyCouponStatus(status?: MyCouponListParams['status']): CouponStatus | undefined {
  if (status === 'unused') {
    return 'available'
  }

  if (status === 'used' || status === 'expired') {
    return status
  }

  return undefined
}

export function getCoupons(params?: CouponListParams): Promise<CouponListPayload<CouponMallItem>> {
  return get('/v1/coupons', normalizeCouponListParams(params)).then((response) =>
    normalizeCouponListPayload(response.data, normalizeUserCouponItem)
  )
}

export function getCouponDetail(id: string): Promise<CouponMallItem> {
  return get(`/v1/coupons/${id}`).then((response) => normalizeCouponDetailPayload(response.data))
}

export function claimCoupon(id: string, params?: CouponClaimParams) {
  return post(`/v1/coupons/${id}/claim`, params).then((response) => response.data)
}

export function getCouponCategories(): Promise<CouponCategoryItem[]> {
  return get('/v1/coupons/categories').then((response) => normalizeCouponCategories(response.data))
}

export function checkCouponAvailability(params: CouponAvailabilityParams): Promise<CouponAvailabilityResult> {
  return post('/v1/coupons/check-availability', params).then((response) => {
    const data = (response.data ?? {}) as Record<string, unknown>
    return {
      available: data.available === true,
      reason: typeof data.reason === 'string' ? data.reason.trim() : ''
    }
  })
}

export function getMyCoupons(params?: MyCouponListParams): Promise<CouponListPayload<UserCouponItem>> {
  const fallbackStatus = normalizeMyCouponStatus(params?.status)
  return get('/v1/coupons/my', normalizeCouponListParams(params)).then((response) =>
    normalizeCouponListPayload(response.data, (item) => normalizeUserCouponItem(item, fallbackStatus))
  )
}

export function shareCoupon(id: string) {
  return post(`/v1/coupons/${id}/share`).then((response) => response.data)
}

export function generateInviteCode() {
  return post('/v1/invite/generate-code').then((response) => response.data)
}

export function getInviteStats() {
  return get('/v1/invite/stats').then((response) => response.data)
}

export function getInviteRecords(params?: {
  page?: number
  pageSize?: number
}) {
  return get('/v1/invite/records', params).then((response) => response.data)
}

export function getAvailableCoupons(params: {
  orderAmount: number
  vehicleId?: string
  category?: string
}): Promise<CouponListPayload<UserCouponItem>> {
  return get('/v1/coupons/available', params).then((response) =>
    normalizeCouponListPayload(response.data, (item) => normalizeUserCouponItem(item, 'available'))
  )
}
