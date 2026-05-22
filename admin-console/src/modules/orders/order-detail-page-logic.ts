import type { FulfillmentTaskQuery, OrderRecord } from '@/api/types'
import { canCancelOrder, canDeleteOrder } from './order-utils'
import { getOrderListRowId, normalizeOrderRecord } from './order-list-page-logic'

export type OrderDetailAction = 'cancel' | 'delete'
export type OrderRouteTarget = string | string[] | null | undefined
export type OrderDecisionAction = 'approve' | 'reject'
export const ORDER_PAYMENT_UNCONFIRMED_MESSAGE =
  '订单支付尚未完成财务资金确认，请先到财务资金的支付审核确认款项，再进行订单确认或拒单'

export function evaluateOrderDetailLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeOrderDetailTarget(value: OrderRouteTarget) {
  const candidates = Array.isArray(value) ? value : [value]
  const target = candidates.find((item) => typeof item === 'string' && item.trim())?.trim()

  if (!target) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  return {
    status: 'ready',
    target
  } as const
}

export function buildOrderDetailRouteChangePlan(options: {
  previousTarget: OrderRouteTarget
  nextTarget: OrderRouteTarget
}) {
  const nextTarget = normalizeOrderDetailTarget(options.nextTarget)
  if (nextTarget.status !== 'ready') {
    return nextTarget
  }

  const previousTarget = normalizeOrderDetailTarget(options.previousTarget)
  if (previousTarget.status === 'ready' && previousTarget.target === nextTarget.target) {
    return {
      status: 'unchanged'
    } as const
  }

  return {
    status: 'reload',
    target: nextTarget.target
  } as const
}

export function normalizeOrderDetailPayload(payload: unknown) {
  const order = normalizeOrderRecord(payload)
  const hasIdentifier = Boolean(order?.id || order?.orderNo)

  return hasIdentifier ? order : null
}

export function shouldUseHostingFulfillmentLane(detail: OrderRecord | null | undefined) {
  return Boolean(detail?.hostingSelfUseRequest)
}

export function buildOrderDetailFulfillmentQuery(detail: OrderRecord | null | undefined) {
  if (!detail) {
    return {
      status: 'invalid',
      message: '缺少订单详情'
    } as const
  }

  if (shouldUseHostingFulfillmentLane(detail)) {
    return {
      status: 'hosting',
      message: '托管自用订单请回托管中心处理'
    } as const
  }

  const orderNo = typeof detail.orderNo === 'string' ? detail.orderNo.trim() : ''
  if (!orderNo) {
    return {
      status: 'invalid',
      message: '缺少订单号'
    } as const
  }

  return {
    status: 'ready',
    query: {
      domain: 'rental',
      orderNo,
      page: 1,
      pageSize: 20
    } satisfies FulfillmentTaskQuery
  } as const
}

export function buildOrderDetailActionPlan(options: {
  busy: boolean
  detail: OrderRecord | null
  action: OrderDetailAction
}) {
  if (options.busy) {
    return {
      status: 'busy'
    } as const
  }

  if (!options.detail) {
    return {
      status: 'invalid',
      message: '缺少订单详情'
    } as const
  }

  const orderId = getOrderListRowId(options.detail)

  if (!orderId) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  if (options.action === 'cancel' && !canCancelOrder(options.detail)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可取消'
    } as const
  }

  if (options.action === 'delete' && !canDeleteOrder(options.detail)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可删除'
    } as const
  }

  return {
    status: 'ready',
    action: options.action,
    orderId,
    orderNo: typeof options.detail.orderNo === 'string' ? options.detail.orderNo.trim() : ''
  } as const
}

export function canReviewOrderDecision(detail: OrderRecord | null | undefined) {
  return Boolean(
    detail &&
      getOrderListRowId(detail) &&
      detail.orderNo?.trim() &&
      (typeof detail.status === 'string' ? detail.status.trim() === 'paid' : detail.status?.code === 'paid') &&
      isOrderPaymentConfirmedForDecision(detail)
  )
}

export function isOrderPaymentConfirmedForDecision(detail: OrderRecord | null | undefined) {
  const paymentStatus = detail?.paymentSummary?.paymentStatus?.trim()
  return paymentStatus === 'success'
}

export function needsPaymentConfirmationBeforeDecision(detail: OrderRecord | null | undefined) {
  if (!detail) {
    return false
  }

  const statusCode = typeof detail.status === 'string' ? detail.status.trim() : detail.status?.code
  return statusCode === 'paid' && !isOrderPaymentConfirmedForDecision(detail)
}

export function buildOrderDecisionPlan(options: {
  busy: boolean
  detail: OrderRecord | null
  action: OrderDecisionAction
  reason?: string
}) {
  if (options.busy) {
    return {
      status: 'busy'
    } as const
  }

  if (!options.detail) {
    return {
      status: 'invalid',
      message: '缺少订单详情'
    } as const
  }

  if (needsPaymentConfirmationBeforeDecision(options.detail)) {
    return {
      status: 'payment_unconfirmed',
      message: ORDER_PAYMENT_UNCONFIRMED_MESSAGE
    } as const
  }

  if (!canReviewOrderDecision(options.detail)) {
    return {
      status: 'not_allowed',
      message: '当前订单不支持确认或拒单'
    } as const
  }

  const orderIdOrOrderNo = getOrderListRowId(options.detail)
  const orderNo = typeof options.detail.orderNo === 'string' ? options.detail.orderNo.trim() : ''

  if (!orderIdOrOrderNo || !orderNo) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  const reason = typeof options.reason === 'string' ? options.reason.trim() : ''
  if (options.action === 'reject' && !reason) {
    return {
      status: 'invalid',
      message: '请填写拒单原因'
    } as const
  }

  return {
    status: 'ready',
    action: options.action,
    orderIdOrOrderNo,
    orderNo,
    reason: reason || undefined
  } as const
}
