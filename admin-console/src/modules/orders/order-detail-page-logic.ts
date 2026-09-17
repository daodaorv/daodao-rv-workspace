import type { FulfillmentTaskQuery, OrderRecord } from '@/api/types'
import { canArchiveOrder, canCancelOrder, canUnarchiveOrder } from './order-utils'
import { getOrderListRowId, normalizeOrderRecord } from './order-list-page-logic'

export type OrderDetailAction = 'cancel' | 'archive' | 'unarchive'
export type OrderDetailActionSnapshot = Readonly<{
  action: OrderDetailAction
  orderId: string
  orderNo: string
}>
export type OrderRouteTarget = string | string[] | null | undefined
export type OrderDecisionAction = 'approve' | 'reject'
export type OrderDetailFulfillmentSnapshot = Readonly<{
  orderNo: string
  order: Readonly<{
    id: string
    orderNo: string
    pickupTime: string
    createdAt: string
  }>
  store: Readonly<{
    id: string
    name: string
  }>
  vehicle: Readonly<{
    id: string
    name: string
    brand: string
  }>
  query: Readonly<FulfillmentTaskQuery> | null
}>
export type OrderLifecycleStep = {
  currentStatus: string
  currentLabel: string
  nextLabel: string
  helper: string
  severity: 'primary' | 'success' | 'warning' | 'info'
}
export const ORDER_PAYMENT_UNCONFIRMED_MESSAGE =
  '订单支付尚未完成财务资金确认，请先到财务资金的支付审核确认款项，再进行订单确认或拒单'

export function createOrderDetailActionSnapshot(snapshot: OrderDetailActionSnapshot): OrderDetailActionSnapshot {
  return Object.freeze({
    action: snapshot.action,
    orderId: snapshot.orderId.trim(),
    orderNo: snapshot.orderNo.trim()
  })
}

export function createOrderDetailActionCoordinator() {
  let sequence = 0

  return {
    invalidate() {
      sequence += 1
    },
    async run<T>(options: {
      snapshot: OrderDetailActionSnapshot
      execute: () => Promise<T> | T
      onSuccess?: (value: T, snapshot: OrderDetailActionSnapshot) => unknown
      onError?: (error: unknown, snapshot: OrderDetailActionSnapshot) => unknown
      onFinally?: (snapshot: OrderDetailActionSnapshot) => unknown
    }): Promise<'success' | 'stale'> {
      const activeSequence = ++sequence
      const isCurrent = () => activeSequence === sequence

      try {
        const value = await options.execute()
        if (!isCurrent()) return 'stale'
        await options.onSuccess?.(value, options.snapshot)
      } catch (error) {
        if (!isCurrent()) return 'stale'
        await options.onError?.(error, options.snapshot)
      }

      if (!isCurrent()) return 'stale'
      await options.onFinally?.(options.snapshot)
      return isCurrent() ? 'success' : 'stale'
    }
  }
}

const ORDER_LIFECYCLE_LABELS: Record<string, string> = {
  pending: '待支付',
  paid: '已支付',
  confirmed: '已确认',
  ready: '待取车',
  in_use: '使用中',
  completed: '已完成',
  cancelled: '已取消',
  refunded: '已退款'
}

const ORDER_LIFECYCLE_HELPERS: Record<string, Pick<OrderLifecycleStep, 'nextLabel' | 'helper' | 'severity'>> = {
  pending: {
    nextLabel: '等待用户完成支付',
    helper: '用户完成小程序支付或提交线下转账凭证后，订单会进入已支付；线下转账仍需财务资金审核。',
    severity: 'warning'
  },
  paid: {
    nextLabel: '确认订单并生成取车交付记录',
    helper: '款项确认后，由门店或运营确认订单；确认后后端自动生成或衔接取车交付记录。',
    severity: 'primary'
  },
  confirmed: {
    nextLabel: '补录执行人并准备交车',
    helper: '订单已确认，现场执行记录承接具体交车人员、车辆交接和验车证据。',
    severity: 'primary'
  },
  ready: {
    nextLabel: '完成取车交付验车',
    helper: '小程序、移动管理端或 PC 管理端可提交取车验车结果；完成后订单进入使用中。',
    severity: 'primary'
  },
  in_use: {
    nextLabel: '办理还车回收验车',
    helper: '用户用车中如有事故、故障、救援、违章或争议，先走售后异常；还车验车将完成订单，进入终态后由运营按需归档。',
    severity: 'warning'
  },
  completed: {
    nextLabel: '订单已完成',
    helper: '还车回收和结算已完成，后续仅处理售后、理赔、费用或复盘记录。',
    severity: 'success'
  },
  cancelled: {
    nextLabel: '订单已取消',
    helper: '取消订单不再进入交车或还车履约，退款与资金处理回到财务资金链路。',
    severity: 'info'
  },
  refunded: {
    nextLabel: '订单已退款',
    helper: '退款结果来自财务资金链路，不通过现场执行记录推进。',
    severity: 'info'
  }
}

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

export function getOrderDetailStatusCode(detail: OrderRecord | null | undefined) {
  const status = detail?.status
  if (typeof status === 'string') {
    return status.trim()
  }

  return typeof status?.code === 'string' ? status.code.trim() : ''
}

export function buildOrderLifecycleStep(detail: OrderRecord | null | undefined): OrderLifecycleStep {
  const currentStatus = getOrderDetailStatusCode(detail)
  const currentLabel =
    (typeof detail?.status === 'object' && typeof detail.status.name === 'string' && detail.status.name.trim()) ||
    ORDER_LIFECYCLE_LABELS[currentStatus] ||
    currentStatus ||
    '--'

  if (!currentStatus) {
    return {
      currentStatus: '',
      currentLabel,
      nextLabel: '等待订单数据',
      helper: '订单详情加载完成后展示下一步业务节点。',
      severity: 'info'
    }
  }

  if (needsPaymentConfirmationBeforeDecision(detail)) {
    return {
      currentStatus,
      currentLabel,
      nextLabel: '财务资金确认款项',
      helper: ORDER_PAYMENT_UNCONFIRMED_MESSAGE,
      severity: 'warning'
    }
  }

  return {
    currentStatus,
    currentLabel,
    ...(ORDER_LIFECYCLE_HELPERS[currentStatus] ?? {
      nextLabel: '按业务单据推进',
      helper: '当前状态没有可直接推进的租赁主流程节点，请查看支付、现场执行或售后记录。',
      severity: 'info'
    })
  }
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

function normalizeFulfillmentSnapshotString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function createOrderDetailFulfillmentSnapshot(
  detail: OrderRecord
): OrderDetailFulfillmentSnapshot {
  const orderNo = normalizeFulfillmentSnapshotString(detail.orderNo)
  const queryPlan = buildOrderDetailFulfillmentQuery(detail)
  const order = Object.freeze({
    id: normalizeFulfillmentSnapshotString(detail.id),
    orderNo,
    pickupTime: normalizeFulfillmentSnapshotString(detail.pickupTime),
    createdAt: normalizeFulfillmentSnapshotString(detail.createdAt)
  })
  const store = Object.freeze({
    id: normalizeFulfillmentSnapshotString(detail.pickupStoreId || detail.pickupStore?.id),
    name: normalizeFulfillmentSnapshotString(detail.pickupStoreName || detail.pickupStore?.name)
  })
  const vehicle = Object.freeze({
    id: normalizeFulfillmentSnapshotString(detail.vehicleId || detail.vehicle?.id),
    name: normalizeFulfillmentSnapshotString(detail.vehicleName || detail.vehicle?.name),
    brand: normalizeFulfillmentSnapshotString(detail.vehicleBrand || detail.vehicle?.brand)
  })
  const query = queryPlan.status === 'ready'
    ? Object.freeze({ ...queryPlan.query })
    : null

  return Object.freeze({
    orderNo,
    order,
    store,
    vehicle,
    query
  })
}

export function createOrderDetailFulfillmentLoadCoordinator() {
  let latestRequestId = 0

  return {
    invalidate() {
      latestRequestId += 1
    },
    async run<T>(options: {
      snapshot: OrderDetailFulfillmentSnapshot
      load: (snapshot: OrderDetailFulfillmentSnapshot) => Promise<T>
      onSuccess: (value: T, snapshot: OrderDetailFulfillmentSnapshot) => void
      onError: (error: unknown, snapshot: OrderDetailFulfillmentSnapshot) => void
      onFinally: (snapshot: OrderDetailFulfillmentSnapshot) => void
    }) {
      const requestId = ++latestRequestId

      try {
        let value: T
        try {
          value = await options.load(options.snapshot)
        } catch (error) {
          if (requestId !== latestRequestId) {
            return 'stale' as const
          }
          options.onError(error, options.snapshot)
          return 'error' as const
        }

        if (requestId !== latestRequestId) {
          return 'stale' as const
        }
        options.onSuccess(value, options.snapshot)
        return 'success' as const
      } finally {
        if (requestId === latestRequestId) {
          options.onFinally(options.snapshot)
        }
      }
    }
  }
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

  if (options.action === 'archive' && !canArchiveOrder(options.detail)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可归档'
    } as const
  }

  if (options.action === 'unarchive' && !canUnarchiveOrder(options.detail)) {
    return {
      status: 'not_allowed',
      message: '当前订单未归档'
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
