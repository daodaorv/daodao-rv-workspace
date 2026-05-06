import type { OrderRecord } from '@/api/types'
import { canCancelOrder, canDeleteOrder } from './order-utils'
import { getOrderListRowId, normalizeOrderRecord } from './order-list-page-logic'

export type OrderDetailAction = 'cancel' | 'delete'
export type OrderRouteTarget = string | string[] | null | undefined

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
