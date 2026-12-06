import type {
  CalculatePriceParams,
  CreateOrderParams,
  OrderListResponse,
  OrderRecord,
  OrderStatus,
  PriceDetail
} from '@/types/order'
import { get, post } from '@/utils/request'
import { logger } from '@/utils/logger'
import { API_BASE_URL } from '@/config/api'
import { uploadAssetResult, type UploadAssetResult } from '@/api/upload'

import { buildFeeSelections } from '@/utils/value-fee-contract'

const MAX_ORDER_LIST_LIMIT = 50

type OrderListQuery = {
  status?: string
  visibility?: 'visible' | 'hidden' | 'all'
  page?: number
  limit?: number
}

function normalizeOrderListParams(params?: OrderListQuery): OrderListQuery | undefined {
  if (!params) {
    return params
  }

  const normalizedLimit = typeof params.limit === 'number'
    ? Math.min(Math.max(1, params.limit), MAX_ORDER_LIST_LIMIT)
    : params.limit

  return {
    ...params,
    limit: normalizedLimit
  }
}

function normalizeOrderListResponse(payload: OrderListResponse): OrderListResponse {
  const orders = Array.isArray(payload?.orders)
    ? payload.orders
    : (Array.isArray(payload?.list) ? payload.list : [])

  return {
    ...payload,
    orders,
    list: orders
  }
}

export function calculatePrice(data: CalculatePriceParams) {
  logger.debug('计算订单价格', data)
  return post<PriceDetail>('/v1/orders/calculate-price', data).then((response) => response.data)
}

export { buildFeeSelections }

export function createOrder(data: CreateOrderParams) {
  logger.debug('创建订单', { vehicleId: data.vehicleId })

  return post<OrderRecord>('/v1/orders', data).then((response) => response.data)
}

export function getOrders(params?: OrderListQuery) {
  return getUserOrders(params)
}

export function getUserOrders(params?: OrderListQuery) {
  const normalizedParams = normalizeOrderListParams(params)
  logger.debug('获取用户订单列表', normalizedParams)

  return get<OrderListResponse>('/v1/orders', normalizedParams).then((response) => normalizeOrderListResponse(response.data))
}

export function getOrderStatusList() {
  logger.debug('获取订单状态列表')
  return get<OrderStatus[]>('/v1/orders/statuses').then((response) => response.data)
}

export type OrderGuaranteeType = 'rental_deposit' | 'violation_deposit'
export type OrderGuaranteePaymentProvider = 'wechat' | 'alipay'

export interface OrderGuarantee {
  guaranteeType: OrderGuaranteeType
  status: string
  requiredAmount: number | null
  paidAmount: number
  frozenAmount: number
  deductedAmount: number
  releasedAmount: number
  outstandingAmount: number
  canPay: boolean
  paymentNo: string | null
}

export function getOrderGuarantees(orderId: string) {
  return get<{ items: OrderGuarantee[] }>(`/v1/orders/${encodeURIComponent(orderId)}/guarantees`).then((response) => response.data)
}

export interface OrderElectronicContract {
  id: string
  businessType: string
  businessId: string
  title: string
  status: string
  archiveStatus?: string
}

export function getOrderElectronicContracts(orderId: string) {
  return get<OrderElectronicContract[]>(`/v1/electronic-contracts?orderId=${encodeURIComponent(orderId)}`).then((response) => response.data)
}

export function payOrderGuaranteeOnline(
  orderId: string,
  data: { guaranteeType: OrderGuaranteeType; provider: OrderGuaranteePaymentProvider; authCode: string }
) {
  return post<{ paymentNo: string; paymentParams: Record<string, unknown> | null }>(
    `/v1/orders/${encodeURIComponent(orderId)}/guarantees/pay-online`,
    data
  ).then((response) => response.data)
}

export function getOrderGuaranteePaymentStatus(orderId: string, paymentNo: string) {
  return get<{ status: string }>(
    `/v1/orders/${encodeURIComponent(orderId)}/guarantees/payments/${encodeURIComponent(paymentNo)}/status`
  ).then((response) => response.data)
}

export function getOrderDetail(orderIdOrOrderNo: string) {
  logger.debug('获取订单详情', { orderIdOrOrderNo })

  return get<OrderRecord>(`/v1/orders/${orderIdOrOrderNo}`).then((response) => response.data)
}

export function cancelOrder(orderId: string, reason?: string) {
  logger.debug('取消订单', { orderId, reason })
  return post<{ success: boolean; orderNo?: string; status?: string; cancellationRequestStatus?: string | null }>(
    `/v1/orders/${orderId}/cancel`,
    { reason }
  ).then((response) => response.data)
}

export function hideOrder(orderId: string) {
  logger.debug('隐藏订单记录', { orderId })
  return post<{ id: string; hidden: true; customerHiddenAt: string }>(
    `/v1/orders/${orderId}/hide`
  ).then((response) => response.data)
}

export function unhideOrder(orderId: string) {
  logger.debug('恢复订单记录', { orderId })
  return post<{ id: string; hidden: false; customerHiddenAt: null }>(
    `/v1/orders/${orderId}/unhide`
  ).then((response) => response.data)
}

export interface RenewalCalculateResult {
  orderId: string
  orderNo: string
  requestedDays: number
  originalReturnTime: string
  newReturnTime: string
  dailyPrice: number
  totalAmount: number
}

export interface RenewalCreateResult extends RenewalCalculateResult {
  extensionId: string
  extensionNo: string
  status: string
}

export type OrderIncidentReportType = 'accident' | 'breakdown' | 'rescue' | 'violation' | 'dispute'

export interface IncidentReportCreateResult {
  reportId: string
  reportNo: string
  orderId: string
  orderNo: string
  reportType: OrderIncidentReportType
  status: string
  assetIds: string[]
  contactPhone: string
  location: {
    address: string
    latitude?: number
    longitude?: number
  }
  createdAt: string
}

export function calculateRenewal(orderId: string, days: number) {
  logger.debug('计算续租费用', { orderId, days })
  return post<RenewalCalculateResult>(`/v1/orders/${orderId}/renewal/calculate`, { days }).then((response) => response.data)
}

export function createRenewal(orderId: string, days: number) {
  logger.debug('提交续租申请', { orderId, days })
  return post<RenewalCreateResult>(`/v1/orders/${orderId}/renewal`, { days }).then((response) => response.data)
}

export function payRenewalByWallet(extensionId: string, paymentPassword: string) {
  logger.debug('余额支付续租费用', { extensionId })
  return post<{ extensionId: string; status: string; returnTime: string; amount: number }>(`/v1/orders/${extensionId}/renewal/pay-wallet`, { paymentPassword }).then((response) => response.data)
}

export interface RentalAdditionalCharge {
  id: string
  amount: number
  reason: string
  status: 'pending_review' | 'pending_confirmation' | 'pending_payment' | 'paid' | 'cancelled'
}

export function getRentalAdditionalCharges(orderId: string) {
  return get<RentalAdditionalCharge[]>(`/v1/orders/${encodeURIComponent(orderId)}/additional-charges`).then(response => response.data)
}

export function confirmRentalAdditionalCharge(id: string) {
  return post<Pick<RentalAdditionalCharge, 'id' | 'status'>>(`/v1/orders/additional-charges/${encodeURIComponent(id)}/confirm`, {})
}

export function payRentalAdditionalCharge(id: string, paymentPassword: string) {
  return post<Pick<RentalAdditionalCharge, 'id' | 'status'>>(`/v1/orders/additional-charges/${encodeURIComponent(id)}/pay-wallet`, { paymentPassword })
}

export function getIncidentTopUps(orderId: string) {
  return get<{ items: Array<{ id: string; topUpNo: string; amount: number; reason: string; status: string; expiresAt: string | null; paidAt: string | null; pendingPaymentNo: string | null }> }>(`/v1/orders/${orderId}/incident-top-ups`).then((response) => response.data)
}

export function getIncidentTopUpPaymentStatus(topUpId: string) {
  return get<{ status: string }>(`/v1/orders/incident-top-ups/${encodeURIComponent(topUpId)}/payment-status`).then(response => response.data)
}

export function payIncidentTopUpByWallet(topUpId: string, paymentPassword: string) {
  return post<{ topUpNo: string; status: string; amount: number; paidAt: string | null }>(`/v1/orders/incident-top-ups/${topUpId}/pay-wallet`, { paymentPassword }).then((response) => response.data)
}

export function payIncidentTopUpOnline(topUpId: string, provider: 'wechat' | 'alipay', authCode: string) {
  return post<{ paymentNo: string; provider: string; amount: number; paymentParams: Record<string, unknown> | null }>(`/v1/orders/incident-top-ups/${topUpId}/pay-online`, { provider, authCode }).then((response) => response.data)
}

export function createIncidentReport(orderId: string, data: {
  reportType: OrderIncidentReportType
  description: string
  assetIds: string[]
  contactPhone: string
  location: {
    address: string
    latitude?: number
    longitude?: number
  }
}) {
  logger.debug('提交订单异常申报', { orderId, reportType: data.reportType })
  return post<IncidentReportCreateResult>(`/v1/orders/${orderId}/incidents`, data).then((response) => response.data)
}

export function uploadIncidentImage(orderId: string, filePath: string): Promise<UploadAssetResult> {
  return uploadAssetResult(filePath, `${API_BASE_URL}/v1/orders/${encodeURIComponent(orderId)}/incidents/assets`)
}

export const orderApi = {
  calculatePrice,
  createOrder,
  getOrders,
  getUserOrders,
  getOrderStatusList,
  getOrderDetail,
  cancelOrder,
  hideOrder,
  unhideOrder,
  calculateRenewal,
  createRenewal,
  createIncidentReport,
  uploadIncidentImage
}

export default orderApi
