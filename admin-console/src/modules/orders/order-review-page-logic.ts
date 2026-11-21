import type { OrderListPayload, OrderRecord } from '@/api/types/orders'
import { getOrderStatusCode } from './order-utils'
import { getOrderListRowId, normalizeOrderRecord } from './order-list-page-logic'

export type OrderReviewAction = 'approve' | 'reject'

type UnsafeOrderListPayload = Partial<{
  orders: unknown
  list: unknown
}>

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function evaluateOrderReviewLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeOrderReviewListPayload(payload: UnsafeOrderListPayload | OrderListPayload) {
  const orders = Array.isArray(payload.orders) ? payload.orders : payload.list

  if (!Array.isArray(orders)) {
    return []
  }

  return orders
    .map(normalizeOrderRecord)
    .filter((order): order is OrderRecord => Boolean(order && getOrderReviewRowKey(order)))
}

export function getOrderReviewRowKey(order: Pick<OrderRecord, 'id' | 'orderNo'>) {
  return getOrderListRowId(order) || normalizeString(order.orderNo)
}

export function isOrderReviewActionBusy(activeReviewKey: string, order: Pick<OrderRecord, 'id' | 'orderNo'>) {
  const normalizedActiveReviewKey = normalizeString(activeReviewKey)
  const rowKey = getOrderReviewRowKey(order)

  return Boolean(normalizedActiveReviewKey && rowKey && normalizedActiveReviewKey === rowKey)
}

export function canReviewTransferProofOrder(order: OrderRecord) {
  const normalizedOrder = normalizeOrderRecord(order)

  if (!normalizedOrder) {
    return false
  }

  return (
    normalizedOrder.paymentSummary?.paymentMethod === 'bank_transfer' &&
    normalizedOrder.paymentSummary?.paymentStatus === 'pending' &&
    ['pending', 'paid'].includes(getOrderStatusCode(normalizedOrder))
  )
}

export function buildOrderReviewActionPlan(options: {
  activeOrderNo?: string
  activeReviewKey?: string
  order: OrderRecord
  action: OrderReviewAction
}) {
  if (normalizeString(options.activeReviewKey ?? options.activeOrderNo)) {
    return {
      status: 'busy'
    } as const
  }

  const order = normalizeOrderRecord(options.order)

  if (!order) {
    return {
      status: 'invalid',
      message: '缺少订单信息'
    } as const
  }

  const rowKey = getOrderReviewRowKey(order)

  if (!rowKey) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  const orderNo = normalizeString(order.orderNo)

  if (!orderNo) {
    return {
      status: 'invalid',
      message: '缺少订单号'
    } as const
  }

  if (!canReviewTransferProofOrder(order)) {
    return {
      status: 'not_reviewable',
      message: '当前订单不支持凭证审核'
    } as const
  }

  return {
    status: 'ready',
    rowKey,
    orderNo,
    action: options.action
  } as const
}
