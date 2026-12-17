import type { SpecialOfferQuote } from '@/utils/rental-quote'
import { logger } from '@/utils/logger'
import { request } from '@/utils/request'
import {
  normalizeSpecialOfferDetail,
  normalizeSpecialOfferListItem,
  sanitizeSpecialOfferListParams,
  type SpecialOfferDetail,
  type SpecialOfferListItem,
  type SpecialOfferListParams
} from '@/utils/special-offer'

interface SpecialOfferOrderPayload {
  attemptId: string
  rentalNoticeVersion: string
  rentalNoticeAccepted: true
  offerId: string
  returnStoreId: string
  pickupDate: string
  pickupTime?: string
  insuranceType?: string
  selectedServices?: string[]
  feeSelections?: Array<{ feeId: string; version: number; quantity: number }>
  quoteVersion?: string
  couponCode?: string
  channelCode?: string
  shareTicket?: string
  remarks?: string
  contactInfo: {
    name: string
    phone: string
    idCard?: string
    ocrToken: string
  }
}

type SpecialOfferOrderResult = { orderId: string; recovered: true } | {
  orderId: string
  orderNo: string
  status: string
  amount: {
    packageFee: number
    insuranceFee: number
    serviceFee: number
    discount: number
    totalAmount: number
  }
  pickupStoreId: string
  returnStoreId: string
  pickupTime: string
  returnTime: string
  expireTime: string
}

export async function calculateSpecialOfferQuote(payload: Pick<SpecialOfferOrderPayload, 'offerId' | 'returnStoreId' | 'pickupDate' | 'pickupTime' | 'insuranceType' | 'feeSelections' | 'couponCode'> & { expectedVehicleId?: string }) {
  const response = await request<SpecialOfferQuote>({
    url: '/v1/special-offers/calculate-price', method: 'POST', data: payload
  })
  return response.data
}

export interface SpecialOfferCity { id: string; name: string }

interface SpecialOfferListResponse {
  cities: SpecialOfferCity[]
  list: unknown[]
  pagination?: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
  }
}

interface SpecialOfferListResult {
  cities: SpecialOfferCity[]
  list: SpecialOfferListItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

/**
 * 获取特惠套餐列表
 */
export async function getSpecialOfferList(params: SpecialOfferListParams): Promise<SpecialOfferListResult> {
  const sanitizedParams = sanitizeSpecialOfferListParams(params)
  const response = await request<SpecialOfferListResponse>({
    url: '/v1/special-offers',
    method: 'GET',
    data: sanitizedParams
  })

  const payload = response.data || {}
  const list = Array.isArray(payload.list)
    ? payload.list
        .map((item) => normalizeSpecialOfferListItem(item))
        .filter(Boolean) as SpecialOfferListItem[]
    : []

  return {
    list,
    cities: Array.isArray(payload.cities) ? payload.cities : [],
    pagination: {
      page: payload.pagination?.page ?? sanitizedParams.page ?? 1,
      limit: payload.pagination?.limit ?? sanitizedParams.limit ?? 20,
      total: payload.pagination?.total ?? list.length,
      totalPages: payload.pagination?.totalPages ?? 1
    }
  }
}

/**
 * 获取特惠套餐详情
 */
export async function getSpecialOfferDetail(id: string): Promise<SpecialOfferDetail> {
  const offerId = typeof id === 'string' ? id.trim() : ''
  if (!offerId) {
    throw new Error('特惠套餐编号不能为空')
  }

  const response = await request<unknown>({
    url: `/v1/special-offers/${encodeURIComponent(offerId)}`,
    method: 'GET'
  })

  const detail = normalizeSpecialOfferDetail(response.data)
  if (!detail) {
    logger.error('特惠套餐详情格式异常', response.data)
    throw new Error('特惠套餐详情数据异常')
  }

  return detail
}

/**
 * 检查套餐可用性
 */
export async function checkSpecialOfferAvailability(offerId: string, pickupDate: string, pickupTime: string, returnStoreId?: string) {
  const normalizedOfferId = typeof offerId === 'string' ? offerId.trim() : ''
  const normalizedPickupDate = typeof pickupDate === 'string' ? pickupDate.trim() : ''

  if (!normalizedOfferId) {
    throw new Error('特惠套餐编号不能为空')
  }
  if (!normalizedPickupDate) {
    throw new Error('取车日期不能为空')
  }

  return request<{
    vehicleId: string
    available: boolean
    remainingQuota: number
    reason: string
    message: string
    returnOptions: Array<{ storeId: string; available: boolean; message: string }>
  }>({
    url: `/v1/special-offers/${encodeURIComponent(normalizedOfferId)}/availability`,
    method: 'GET',
    data: { pickupDate: normalizedPickupDate, pickupTime, returnStoreId: returnStoreId || undefined }
  }).then((result) => result.data)
}

export async function findSpecialOfferAttempt(attemptId: string) {
  const response = await request<{ orderId: string | null }>({
    url: '/v1/special-offers/orders/attempts/' + encodeURIComponent(attemptId),
    method: 'GET'
  })
  return response.data.orderId
}

export async function createSpecialOfferOrder(payload: SpecialOfferOrderPayload): Promise<SpecialOfferOrderResult> {
  const response = await request<SpecialOfferOrderResult>({
    url: '/v1/special-offers/orders',
    method: 'POST',
    data: payload
  })

  return response.data
}

export default {
  getSpecialOfferList,
  getSpecialOfferDetail,
  checkSpecialOfferAvailability,
  createSpecialOfferOrder
}
