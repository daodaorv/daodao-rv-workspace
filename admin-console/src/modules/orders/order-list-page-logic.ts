import type { OrderArchiveStatus, OrderListPayload, OrderListQuery, OrderListSummaryPayload, OrderRecord, PaymentSummary, TransferProofRecord } from '@/api/types/orders'
import { canArchiveOrder, canCancelOrder, canUnarchiveOrder, isOrderArchived } from './order-utils'

export type OrderListAction = 'cancel' | 'archive' | 'unarchive'
export type OrderWorkStatusKey = 'all' | 'pending' | 'paid' | 'pickup' | 'return' | 'completed' | 'aftersale'
export type OrderListPaginationState = OrderListPayload['pagination']
export type OrderOperationsOverviewItem = {
  key: 'payment_review' | 'order_confirm' | 'pickup_handover' | 'return_handover' | 'aftersale' | 'overdue'
  label: string
  value: number
  helper: string
  severity: 'normal' | 'warning' | 'danger'
  targetStatus: OrderWorkStatusKey
}

export type OrderRiskQueueItem = {
  orderNo: string
  title: string
  helper: string
  dueAt: string
  severity: 'warning' | 'danger'
  targetStatus: OrderWorkStatusKey
  priority: number
}

export type OrderListSummaryState = {
  statusCounts: Record<OrderWorkStatusKey, number>
  operationsOverview: OrderOperationsOverviewItem[]
  riskQueue: OrderRiskQueueItem[]
}

export const ORDER_WORK_STATUS_TABS: Array<{
  key: OrderWorkStatusKey
  label: string
  helper: string
  status?: string
}> = [
  { key: 'all', label: '全部订单', helper: '查看全部租赁订单' },
  { key: 'pending', label: '待付款', helper: '等待用户支付或提交凭证', status: 'pending' },
  { key: 'paid', label: '已付款', helper: '确认收款后处理订单', status: 'paid' },
  { key: 'pickup', label: '待取车', helper: '订单确认与取车交付', status: 'pickup' },
  { key: 'return', label: '待还车', helper: '使用中订单办理还车', status: 'return' },
  { key: 'completed', label: '已完成', helper: '已完成订单', status: 'completed' },
  { key: 'aftersale', label: '售后订单', helper: '续租、事故、故障与争议' }
]

const orderListPaymentLabels = new Map([
  ['pending', '待支付或待回查'], ['failed', '支付失败'], ['cancelled', '支付取消']
])

export function getOrderListPaymentStatusText(payment?: { paymentStatus?: string | null; reviewStatus?: string | null } | null) {
  const status = payment?.paymentStatus?.trim().toLowerCase()
  if (status === 'success') return '已确认收款'
  if (payment?.reviewStatus === 'pending') return '凭证待审核'
  if (payment?.reviewStatus === 'rejected') return '凭证已驳回'
  return status ? orderListPaymentLabels.get(status) ?? '支付状态待核查' : ''
}

export const ORDER_ARCHIVE_STATUS_OPTIONS: Array<{
  value: OrderArchiveStatus
  label: string
}> = [
  { value: 'active', label: '当前记录' },
  { value: 'archived', label: '已归档' },
  { value: 'all', label: '全部记录' }
]

type UnsafeOrderListPayload = Partial<{
  orders: unknown
  list: unknown
}>

type UnsafeRecord = Record<string, unknown>
type NormalizedAftersaleSummary = NonNullable<OrderRecord['aftersaleSummary']>
type NormalizedAftersaleTimelineItem = NonNullable<OrderRecord['aftersaleTimeline']>[number]

export function createOrderListLoadTracker() {
  let latestRequestId = 0

  return {
    begin() {
      latestRequestId += 1
      return latestRequestId
    },
    isLatest(requestId: number) {
      return requestId === latestRequestId
    }
  }
}

export function buildOrderListRequestQuery(options: {
  activeStatus: OrderWorkStatusKey
  archiveStatus: OrderArchiveStatus
  keyword: unknown
  pagination?: OrderListPaginationState
  page?: unknown
  pageSize?: unknown
  resetPage?: boolean
}): OrderListQuery {
  const activeStatus = normalizeOrderWorkStatusKey(options.activeStatus)
  const status = activeStatus === 'aftersale' ? activeStatus : getOrderWorkStatusCode(activeStatus)
  const keyword = normalizeString(options.keyword)

  return {
    ...(status ? { status } : {}),
    archiveStatus: normalizeOrderArchiveStatus(options.archiveStatus),
    ...(keyword ? { keyword } : {}),
    page: options.resetPage
      ? 1
      : normalizePositiveInteger(options.page ?? options.pagination?.current, 1),
    pageSize: normalizePositiveInteger(options.pageSize ?? options.pagination?.pageSize, 20)
  }
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeOrderArchiveStatus(value: unknown): OrderArchiveStatus {
  const normalized = normalizeString(value)
  return normalized === 'archived' || normalized === 'all' ? normalized : 'active'
}

function normalizeNullableString(value: unknown) {
  if (value === null || value === undefined) {
    return null
  }

  return normalizeString(value)
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

export function normalizeOrderListPagination(
  value: Partial<Record<keyof OrderListPaginationState, unknown>> | null | undefined,
  fallback: OrderListPaginationState,
  orderCount: number
): OrderListPaginationState {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, orderCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim())
    : []
}

function normalizeStatus(value: unknown): OrderRecord['status'] {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (!isPlainRecord(value)) {
    return ''
  }

  return {
    code: normalizeString(value.code),
    name: normalizeString(value.name)
  }
}

function normalizeNamedItem(value: unknown) {
  if (!isPlainRecord(value)) {
    return null
  }

  const item: Record<string, unknown> = {
    id: normalizeString(value.id),
    name: normalizeString(value.name)
  }

  const optionalStringFields = ['brand', 'model', 'image', 'address', 'phone', 'cityId']
  for (const field of optionalStringFields) {
    const normalized = normalizeString(value[field])
    if (normalized) {
      item[field] = normalized
    }
  }

  if (Array.isArray(value.images)) {
    const images = normalizeStringArray(value.images).filter(Boolean)
    if (images.length > 0) {
      item.images = images
    }
  }

  if (isPlainRecord(value.specifications)) {
    const specifications: Record<string, unknown> = {}
    const seats = normalizeNumber(value.specifications.seats)
    const fuelType = normalizeString(value.specifications.fuelType)
    const transmission = normalizeString(value.specifications.transmission)

    if (seats > 0) {
      specifications.seats = seats
    }

    if (fuelType) {
      specifications.fuelType = fuelType
    }

    if (transmission) {
      specifications.transmission = transmission
    }

    if (Object.keys(specifications).length > 0) {
      item.specifications = specifications
    }
  }

  return item
}

function normalizePaymentSummary(value: unknown): PaymentSummary | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    paymentNo: normalizeString(value.paymentNo),
    paymentMethod: normalizeString(value.paymentMethod),
    paymentStatus: normalizeString(value.paymentStatus),
    amount: normalizeNumber(value.amount),
    paidAt: normalizeNullableString(value.paidAt),
    proofCount: normalizeNumber(value.proofCount),
    latestProofAt: normalizeNullableString(value.latestProofAt),
    reviewStatus: normalizeNullableString(value.reviewStatus),
    reviewedAt: normalizeNullableString(value.reviewedAt),
    reviewRemark: normalizeNullableString(value.reviewRemark)
  }
}

export function normalizeTransferProof(value: unknown): TransferProofRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    paymentId: normalizeNullableString(value.paymentId),
    orderNo: normalizeString(value.orderNo),
    assetIds: normalizeStringArray(value.assetIds),
    remark: normalizeNullableString(value.remark),
    reviewStatus: normalizeNullableString(value.reviewStatus),
    reviewRemark: normalizeNullableString(value.reviewRemark),
    reviewedAt: normalizeNullableString(value.reviewedAt),
    reviewedById: normalizeNullableString(value.reviewedById),
    createdAt: normalizeString(value.createdAt)
  }
}

function normalizeTransferProofs(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.map(normalizeTransferProof).filter((proof): proof is TransferProofRecord => Boolean(proof))
}

export function getOrderWorkStatusCode(tabKey: OrderWorkStatusKey) {
  return ORDER_WORK_STATUS_TABS.find((item) => item.key === tabKey)?.status
}

export function normalizeOrderWorkStatusKey(value: unknown): OrderWorkStatusKey {
  if (typeof value !== 'string') {
    return 'all'
  }

  const normalized = value.trim()
  return ORDER_WORK_STATUS_TABS.some((item) => item.key === normalized) ? normalized as OrderWorkStatusKey : 'all'
}

export function buildOrderStatusCounts(orders: OrderRecord[]) {
  const counts: Record<OrderWorkStatusKey, number> = {
    all: orders.length,
    pending: 0,
    paid: 0,
    pickup: 0,
    return: 0,
    completed: 0,
    aftersale: 0
  }

  for (const order of orders) {
    const status = typeof order.status === 'string' ? order.status : order.status?.code || ''
    if (status === 'pending') {
      counts.pending += 1
    }
    if (status === 'paid') {
      counts.paid += 1
    }
    if (['confirmed', 'ready'].includes(status)) {
      counts.pickup += 1
    }
    if (status === 'in_use') {
      counts.return += 1
    }
    if (status === 'completed') {
      counts.completed += 1
    }
    if (order.aftersaleSummary?.hasAftersale) {
      counts.aftersale += 1
    }
  }

  return counts
}

function getOrderStatusCode(order: OrderRecord) {
  return typeof order.status === 'string' ? order.status : order.status?.code || ''
}

function parseTimeValue(value?: string) {
  if (!value) {
    return Number.NaN
  }

  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : Number.NaN
}

function countOrders(orders: OrderRecord[], predicate: (order: OrderRecord) => boolean) {
  return orders.reduce((count, order) => count + (predicate(order) ? 1 : 0), 0)
}

export function buildOrderOperationsOverview(orders: OrderRecord[], now: Date = new Date()): OrderOperationsOverviewItem[] {
  const nowTime = now.getTime()
  const paymentReview = countOrders(
    orders,
    (order) => getOrderStatusCode(order) === 'pending' && order.paymentSummary?.reviewStatus === 'pending'
  )
  const orderConfirm = countOrders(orders, (order) => getOrderStatusCode(order) === 'paid')
  const pickupHandover = countOrders(orders, (order) => ['confirmed', 'ready'].includes(getOrderStatusCode(order)))
  const returnHandover = countOrders(orders, (order) => getOrderStatusCode(order) === 'in_use')
  const aftersale = countOrders(orders, (order) => Boolean(order.aftersaleSummary?.hasAftersale))
  const overdue = countOrders(orders, (order) => {
    const status = getOrderStatusCode(order)
    if (['confirmed', 'ready'].includes(status)) {
      const pickupTime = parseTimeValue(order.pickupTime)
      return Number.isFinite(pickupTime) && pickupTime < nowTime
    }
    if (status === 'in_use') {
      const returnTime = parseTimeValue(order.returnTime)
      return Number.isFinite(returnTime) && returnTime < nowTime
    }
    return false
  })

  return buildOrderOperationsOverviewFromCounts({
    payment_review: paymentReview,
    order_confirm: orderConfirm,
    pickup_handover: pickupHandover,
    return_handover: returnHandover,
    aftersale,
    overdue
  })
}

export function buildOrderOperationsOverviewFromCounts(
  counts: OrderListSummaryPayload['operationCounts']
): OrderOperationsOverviewItem[] {
  return [
    {
      key: 'payment_review',
      label: '收款待审核',
      value: counts.payment_review,
      helper: '线下凭证需先核款，避免未收款交车',
      severity: counts.payment_review > 0 ? 'warning' : 'normal',
      targetStatus: 'pending'
    },
    {
      key: 'order_confirm',
      label: '订单待确认',
      value: counts.order_confirm,
      helper: '确认后生成取车交付记录和执行安排',
      severity: counts.order_confirm > 0 ? 'warning' : 'normal',
      targetStatus: 'paid'
    },
    {
      key: 'pickup_handover',
      label: '取车交付',
      value: counts.pickup_handover,
      helper: '按验车表、照片和签收完成交付',
      severity: counts.pickup_handover > 0 ? 'warning' : 'normal',
      targetStatus: 'pickup'
    },
    {
      key: 'return_handover',
      label: '还车回收',
      value: counts.return_handover,
      helper: '回收检查是发现损伤和费用的第一现场',
      severity: counts.return_handover > 0 ? 'warning' : 'normal',
      targetStatus: 'return'
    },
    {
      key: 'aftersale',
      label: '售后风险',
      value: counts.aftersale,
      helper: '续租、异常、理赔、费用需跟单闭环',
      severity: counts.aftersale > 0 ? 'warning' : 'normal',
      targetStatus: 'aftersale'
    },
    {
      key: 'overdue',
      label: '逾期节点',
      value: counts.overdue,
      helper: '逾期取车或还车会影响车辆周转和下一单',
      severity: counts.overdue > 0 ? 'danger' : 'normal',
      targetStatus: 'all'
    }
  ]
}

export function buildOrderRiskQueue(orders: OrderRecord[], now: Date = new Date()): OrderRiskQueueItem[] {
  const nowTime = now.getTime()

  return orders
    .flatMap((order): OrderRiskQueueItem[] => {
      const status = getOrderStatusCode(order)
      const items: OrderRiskQueueItem[] = []
      const pickupTime = parseTimeValue(order.pickupTime)
      const returnTime = parseTimeValue(order.returnTime)

      if (['confirmed', 'ready'].includes(status) && Number.isFinite(pickupTime) && pickupTime < nowTime) {
        items.push({
          orderNo: order.orderNo,
          title: '取车交付逾期',
          helper: `${order.vehicleName || order.vehicle?.name || '车辆'} 需要补交付验车和签收资料`,
        dueAt: order.pickupTime || '',
        severity: 'danger',
        targetStatus: 'pickup',
        priority: 20
      })
      }

      if (status === 'in_use' && Number.isFinite(returnTime) && returnTime < nowTime) {
        items.push({
          orderNo: order.orderNo,
          title: '还车回收逾期',
          helper: `${order.vehicleName || order.vehicle?.name || '车辆'} 需要确认还车、损伤和费用`,
        dueAt: order.returnTime || '',
        severity: 'danger',
        targetStatus: 'return',
        priority: 10
      })
      }

      if (status === 'pending' && order.paymentSummary?.reviewStatus === 'pending') {
        items.push({
          orderNo: order.orderNo,
          title: '收款凭证待审核',
          helper: '先完成收款审核，再进入订单确认和交付安排',
          dueAt: order.paymentSummary.latestProofAt || order.latestTransferProofSubmittedAt || order.createdAt,
          severity: 'warning',
          targetStatus: 'pending',
          priority: 30
        })
      }

      if (order.aftersaleSummary?.hasAftersale) {
        items.push({
          orderNo: order.orderNo,
          title: '售后事项待跟进',
          helper: '查看续租、异常、理赔、费用或供应商结算详情',
          dueAt: order.updatedAt || order.createdAt,
          severity: 'warning',
          targetStatus: 'aftersale',
          priority: 40
        })
      }

      return items
    })
    .sort((left, right) => {
      if (left.severity !== right.severity) {
        return left.severity === 'danger' ? -1 : 1
      }
      if (left.priority !== right.priority) {
        return left.priority - right.priority
      }
      return parseTimeValue(left.dueAt) - parseTimeValue(right.dueAt)
    })
    .slice(0, 6)
}

function normalizeOrderListRiskQueue(value: unknown): OrderRiskQueueItem[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter(isPlainRecord)
    .flatMap((item): OrderRiskQueueItem[] => {
      const kind = normalizeString(item.kind)
      const orderNo = normalizeString(item.orderNo)
      const vehicleName = normalizeString(item.vehicleName) || '车辆'
      const dueAt = normalizeString(item.dueAt)
      if (!orderNo || !dueAt) {
        return []
      }

      if (kind === 'return_overdue') {
        return [{
          orderNo,
          title: '还车回收逾期',
          helper: `${vehicleName} 需要确认还车、损伤和费用`,
          dueAt,
          severity: 'danger',
          targetStatus: 'return',
          priority: 10
        }]
      }
      if (kind === 'pickup_overdue') {
        return [{
          orderNo,
          title: '取车交付逾期',
          helper: `${vehicleName} 需要补交付验车和签收资料`,
          dueAt,
          severity: 'danger',
          targetStatus: 'pickup',
          priority: 20
        }]
      }
      if (kind === 'payment_review') {
        return [{
          orderNo,
          title: '收款凭证待审核',
          helper: '先完成收款审核，再进入订单确认和交付安排',
          dueAt,
          severity: 'warning',
          targetStatus: 'pending',
          priority: 30
        }]
      }
      if (kind === 'aftersale') {
        return [{
          orderNo,
          title: '售后事项待跟进',
          helper: '查看续租、异常、理赔、费用或供应商结算详情',
          dueAt,
          severity: 'warning',
          targetStatus: 'aftersale',
          priority: 40
        }]
      }
      return []
    })
    .slice(0, 6)
}

export function normalizeOrderListSummary(value: unknown): OrderListSummaryState {
  const summary = isPlainRecord(value) ? value : {}
  const rawStatusCounts = isPlainRecord(summary.statusCounts) ? summary.statusCounts : {}
  const rawOperationCounts = isPlainRecord(summary.operationCounts) ? summary.operationCounts : {}
  const statusCounts: Record<OrderWorkStatusKey, number> = {
    all: normalizeNonNegativeInteger(rawStatusCounts.all, 0),
    pending: normalizeNonNegativeInteger(rawStatusCounts.pending, 0),
    paid: normalizeNonNegativeInteger(rawStatusCounts.paid, 0),
    pickup: normalizeNonNegativeInteger(rawStatusCounts.pickup, 0),
    return: normalizeNonNegativeInteger(rawStatusCounts.return, 0),
    completed: normalizeNonNegativeInteger(rawStatusCounts.completed, 0),
    aftersale: normalizeNonNegativeInteger(rawStatusCounts.aftersale, 0)
  }
  const operationCounts: OrderListSummaryPayload['operationCounts'] = {
    payment_review: normalizeNonNegativeInteger(rawOperationCounts.payment_review, 0),
    order_confirm: normalizeNonNegativeInteger(rawOperationCounts.order_confirm, 0),
    pickup_handover: normalizeNonNegativeInteger(rawOperationCounts.pickup_handover, 0),
    return_handover: normalizeNonNegativeInteger(rawOperationCounts.return_handover, 0),
    aftersale: normalizeNonNegativeInteger(rawOperationCounts.aftersale, 0),
    overdue: normalizeNonNegativeInteger(rawOperationCounts.overdue, 0)
  }

  return {
    statusCounts,
    operationsOverview: buildOrderOperationsOverviewFromCounts(operationCounts),
    riskQueue: normalizeOrderListRiskQueue(summary.riskQueue)
  }
}

export function getOrderPrimaryActionLabel(order: OrderRecord) {
  const status = getOrderStatusCode(order)
  if (status === 'pending') {
    return order.paymentSummary?.reviewStatus === 'pending' ? '确认付款' : '等待付款'
  }
  if (status === 'paid') {
    return '确认订单'
  }
  if (['confirmed', 'ready'].includes(status)) {
    return '取车交付'
  }
  if (status === 'in_use') {
    return '确认还车'
  }
  if (status === 'completed') {
    return '查看详情'
  }
  return '查看详情'
}

export function getOrderNextStepText(order: OrderRecord) {
  const status = getOrderStatusCode(order)
  if (isOrderArchived(order)) {
    return '订单已归档，后续只处理售后、理赔或复盘记录'
  }
  if (status === 'pending') {
    return '用户支付后进入已付款；线下凭证到财务资金审核'
  }
  if (status === 'paid') {
    return '核对款项和用车资料，确认订单后生成取车交付记录'
  }
  if (status === 'confirmed') {
    return '补录或确认执行人，准备门店取车交付'
  }
  if (status === 'ready') {
    return '提交取车验车和签收结果，订单进入使用中'
  }
  if (status === 'in_use') {
    return '办理还车回收、损伤和费用确认'
  }
  if (status === 'suspended') {
    return '履约已暂停，请处理异常后确认后续履约或结算'
  }
  if (status === 'settled_pending_payment') {
    return '等待异常补款结清后完成订单'
  }
  if (status === 'completed') {
    return '订单已完成，可按需归档并保留交易、资金与履约凭证'
  }
  if (status === 'cancelled') {
    return '订单已取消，资金处理回财务链路'
  }
  if (status === 'refunded') {
    return '订单已退款，查看退款和售后记录'
  }
  return '查看订单详情确认下一步'
}

function normalizeOrderInsurancePlan(value: unknown): OrderRecord['insurancePlan'] {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    name: normalizeString(value.name),
    fee: normalizeNumber(value.fee)
  }
}

function normalizeOrderAdditionalServices(value: unknown): NonNullable<OrderRecord['additionalServices']> {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter(isPlainRecord)
    .map((item) => ({
      id: normalizeString(item.id),
      name: normalizeString(item.name),
      quantity: normalizeNumber(item.quantity),
      perDay: normalizeBoolean(item.perDay),
      price: normalizeNumber(item.price),
      totalPrice: normalizeNumber(item.totalPrice)
    }))
    .filter((item) => Boolean(item.id && item.name && item.quantity > 0))
}

function normalizeTimelineMeta(value: unknown): Record<string, string | number | null> | undefined {
  if (!isPlainRecord(value)) {
    return undefined
  }

  const meta: Record<string, string | number | null> = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' || (typeof item === 'number' && Number.isFinite(item)) || item === null) {
      meta[key] = item
    }
  }

  return Object.keys(meta).length > 0 ? meta : undefined
}

function normalizeAftersaleSummary(value: unknown): NormalizedAftersaleSummary | undefined {
  if (!isPlainRecord(value)) {
    return undefined
  }

  const normalizeStatusCounts = (source: unknown): Record<string, number> => {
    if (!isPlainRecord(source)) {
      return {}
    }

    const counts: Record<string, number> = {}
    for (const [key, count] of Object.entries(source)) {
      if (typeof count === 'number' && Number.isFinite(count)) {
        counts[key] = count
      }
    }
    return counts
  }

  const normalizeNestedSummary = (source: unknown) => {
    if (!isPlainRecord(source)) {
      return null
    }

    return {
      total: normalizeNumber(source.total),
      pendingCount: normalizeNumber(source.pendingCount),
      approvedCount: normalizeNumber(source.approvedCount),
      rejectedCount: normalizeNumber(source.rejectedCount),
      latest: isPlainRecord(source.latest) ? source.latest : null
    }
  }

  return {
    hasAftersale: normalizeBoolean(value.hasAftersale),
    renewals: normalizeNestedSummary(value.renewals) ?? {
      total: 0,
      pendingCount: 0,
      approvedCount: 0,
      rejectedCount: 0,
      latest: null
    },
    incidents: {
      total: normalizeNumber(isPlainRecord(value.incidents) ? value.incidents.total : undefined),
      statusCounts: normalizeStatusCounts(isPlainRecord(value.incidents) ? value.incidents.statusCounts : undefined),
      latest: isPlainRecord(value.incidents) && isPlainRecord(value.incidents.latest) ? value.incidents.latest : null
    },
    resolutions: {
      total: normalizeNumber(isPlainRecord(value.resolutions) ? value.resolutions.total : undefined),
      statusCounts: normalizeStatusCounts(isPlainRecord(value.resolutions) ? value.resolutions.statusCounts : undefined),
      totalApprovedClaimAmount: normalizeNumber(isPlainRecord(value.resolutions) ? value.resolutions.totalApprovedClaimAmount : undefined),
      totalCompensationAmount: normalizeNumber(isPlainRecord(value.resolutions) ? value.resolutions.totalCompensationAmount : undefined),
      totalDeductGuaranteeAmount: normalizeNumber(isPlainRecord(value.resolutions) ? value.resolutions.totalDeductGuaranteeAmount : undefined),
      latest: isPlainRecord(value.resolutions) && isPlainRecord(value.resolutions.latest) ? value.resolutions.latest : null
    },
    expenses: {
      total: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.total : undefined),
      pendingCount: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.pendingCount : undefined),
      approvedCount: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.approvedCount : undefined),
      rejectedCount: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.rejectedCount : undefined),
      approvedAmount: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.approvedAmount : undefined),
      taxAmount: normalizeNumber(isPlainRecord(value.expenses) ? value.expenses.taxAmount : undefined),
      statusCounts: normalizeStatusCounts(isPlainRecord(value.expenses) ? value.expenses.statusCounts : undefined),
      latest: isPlainRecord(value.expenses) && isPlainRecord(value.expenses.latest) ? value.expenses.latest : null
    },
    guarantees: {
      total: normalizeNumber(isPlainRecord(value.guarantees) ? value.guarantees.total : undefined),
      frozenAmount: normalizeNumber(isPlainRecord(value.guarantees) ? value.guarantees.frozenAmount : undefined),
      deductedAmount: normalizeNumber(isPlainRecord(value.guarantees) ? value.guarantees.deductedAmount : undefined),
      releasedAmount: normalizeNumber(isPlainRecord(value.guarantees) ? value.guarantees.releasedAmount : undefined),
      statusCounts: normalizeStatusCounts(isPlainRecord(value.guarantees) ? value.guarantees.statusCounts : undefined),
      latest: isPlainRecord(value.guarantees) && isPlainRecord(value.guarantees.latest) ? value.guarantees.latest : null
    },
    vendorSettlements: {
      total: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.total : undefined),
      pendingCount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.pendingCount : undefined),
      confirmedCount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.confirmedCount : undefined),
      paidCount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.paidCount : undefined),
      cancelledCount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.cancelledCount : undefined),
      payableAmount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.payableAmount : undefined),
      paidAmount: normalizeNumber(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.paidAmount : undefined),
      statusCounts: normalizeStatusCounts(isPlainRecord(value.vendorSettlements) ? value.vendorSettlements.statusCounts : undefined),
      latest: isPlainRecord(value.vendorSettlements) && isPlainRecord(value.vendorSettlements.latest) ? value.vendorSettlements.latest : null
    }
  }
}

function normalizeAftersaleTimeline(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

    return value
    .filter(isPlainRecord)
    .map((item): NormalizedAftersaleTimelineItem => ({
      id: normalizeString(item.id),
      category: normalizeString(item.category),
      title: normalizeString(item.title),
      description: normalizeString(item.description),
      status: normalizeString(item.status),
      occurredAt: normalizeString(item.occurredAt),
      amount: normalizeNumber(item.amount),
      meta: normalizeTimelineMeta(item.meta)
    }))
    .filter((item) => Boolean(item.id))
}

export function normalizeOrderRecord(value: unknown): OrderRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  const aftersaleSummary = normalizeAftersaleSummary(value.aftersaleSummary)
  const aftersaleTimeline = normalizeAftersaleTimeline(value.aftersaleTimeline)
  const archiveCapabilities = isPlainRecord(value.archiveCapabilities)
    ? {
        canArchive: normalizeBoolean(value.archiveCapabilities.canArchive),
        canUnarchive: normalizeBoolean(value.archiveCapabilities.canUnarchive)
      }
    : null

  return {
    id: normalizeString(value.id),
    orderNo: normalizeString(value.orderNo),
    ...('specialOfferId' in value ? { specialOfferId: normalizeNullableString(value.specialOfferId) } : {}),
    ...(typeof value.isSpecialOffer === 'boolean' ? { isSpecialOffer: value.isSpecialOffer } : {}),
    ...(isPlainRecord(value.specialOfferWrongReturn) ? { specialOfferWrongReturn: {
      actualReturnStoreId: normalizeString(value.specialOfferWrongReturn.actualReturnStoreId),
      actualReturnStoreName: normalizeString(value.specialOfferWrongReturn.actualReturnStoreName),
      actualReturnedAt: normalizeString(value.specialOfferWrongReturn.actualReturnedAt),
      transportCents: normalizeNumber(value.specialOfferWrongReturn.transportCents),
      transportEvidenceAssetIds: normalizeStringArray(value.specialOfferWrongReturn.transportEvidenceAssetIds).filter(Boolean),
      wrongRouteCents: normalizeNumber(value.specialOfferWrongReturn.wrongRouteCents),
      note: normalizeString(value.specialOfferWrongReturn.note),
      transferCompletedAt: normalizeString(value.specialOfferWrongReturn.transferCompletedAt),
      transferNote: normalizeString(value.specialOfferWrongReturn.transferNote)
    } } : {}),
    ...(isPlainRecord(value.specialOfferReturnSettlement) && (value.specialOfferReturnSettlement.reason === 'overdue' || value.specialOfferReturnSettlement.reason === 'wrong_store') ? { specialOfferReturnSettlement: {
      reason: value.specialOfferReturnSettlement.reason,
      ...(typeof value.specialOfferReturnSettlement.additionalChargeId === 'string' ? { additionalChargeId: value.specialOfferReturnSettlement.additionalChargeId } : {}),
      actualReturnStoreId: normalizeString(value.specialOfferReturnSettlement.actualReturnStoreId),
      actualReturnedAt: normalizeString(value.specialOfferReturnSettlement.actualReturnedAt),
      rentalCents: normalizeNumber(value.specialOfferReturnSettlement.rentalCents),
      paidPackageCents: normalizeNumber(value.specialOfferReturnSettlement.paidPackageCents),
      rentalCreditCents: normalizeNumber(value.specialOfferReturnSettlement.rentalCreditCents),
      scheduledRouteCents: normalizeNumber(value.specialOfferReturnSettlement.scheduledRouteCents),
      wrongRouteCents: normalizeNumber(value.specialOfferReturnSettlement.wrongRouteCents),
      transportCents: normalizeNumber(value.specialOfferReturnSettlement.transportCents),
      amountDueCents: normalizeNumber(value.specialOfferReturnSettlement.amountDueCents),
      ...(isPlainRecord(value.specialOfferReturnSettlement.rentalQuote) && Array.isArray(value.specialOfferReturnSettlement.rentalQuote.days)
        ? { rentalQuote: { days: value.specialOfferReturnSettlement.rentalQuote.days.flatMap((day: unknown) => {
          if (!isPlainRecord(day) || typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
            typeof day.finalDailyPriceCents !== 'number' || !Number.isSafeInteger(day.finalDailyPriceCents) || day.finalDailyPriceCents < 0) return []
          const timestamp = Date.parse(day.date)
          if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day.date) return []
          return [{ date: day.date, finalDailyPriceCents: day.finalDailyPriceCents }]
        }) } } : {})
    } } : {}),
    status: normalizeStatus(value.status),
    statusText: normalizeString(value.statusText),
    ...(typeof value.canReviewInventory === 'boolean' ? { canReviewInventory: value.canReviewInventory } : {}),
    ...(typeof value.canChangeDeliveryVehicle === 'boolean' ? { canChangeDeliveryVehicle: value.canChangeDeliveryVehicle } : {}),
    ...(typeof value.inventoryDecisionStatus === 'string' ? { inventoryDecisionStatus: value.inventoryDecisionStatus } : {}),
    ...('inventoryDecisionReason' in value ? { inventoryDecisionReason: normalizeNullableString(value.inventoryDecisionReason) } : {}),
    ...('inventoryDecisionAt' in value ? { inventoryDecisionAt: normalizeNullableString(value.inventoryDecisionAt) } : {}),
    ...('paymentDeadline' in value ? { paymentDeadline: normalizeNullableString(value.paymentDeadline) } : {}),
    ...(typeof value.pricingVersion === 'number' ? { pricingVersion: value.pricingVersion } : {}),
    ...(isPlainRecord(value.paymentReconciliation) ? { paymentReconciliation: {
      successfulPaymentAmount: normalizeNumber(value.paymentReconciliation.successfulPaymentAmount),
      successfulRefundAmount: normalizeNumber(value.paymentReconciliation.successfulRefundAmount),
      netPaidAmount: normalizeNumber(value.paymentReconciliation.netPaidAmount),
      topUpAmount: normalizeNumber(value.paymentReconciliation.topUpAmount),
      refundAmount: normalizeNumber(value.paymentReconciliation.refundAmount),
      depositAmount: normalizeNumber(value.paymentReconciliation.depositAmount),
      violationDepositAmount: normalizeNumber(value.paymentReconciliation.violationDepositAmount)
    } } : {}),
    vehicleId: normalizeString(value.vehicleId),
    vehicleName: normalizeString(value.vehicleName),
    vehicleBrand: normalizeString(value.vehicleBrand),
    vehicle: normalizeNamedItem(value.vehicle) as OrderRecord['vehicle'],
    pickupStoreId: normalizeString(value.pickupStoreId),
    pickupStoreName: normalizeString(value.pickupStoreName),
    pickupStore: normalizeNamedItem(value.pickupStore) as OrderRecord['pickupStore'],
    returnStoreId: normalizeString(value.returnStoreId),
    returnStoreName: normalizeString(value.returnStoreName),
    returnStore: normalizeNamedItem(value.returnStore) as OrderRecord['returnStore'],
    pickupTime: normalizeString(value.pickupTime),
    returnTime: normalizeString(value.returnTime),
    insuranceType: normalizeString(value.insuranceType),
    insurancePlanId: normalizeNullableString(value.insurancePlanId),
    insurancePlanName: normalizeNullableString(value.insurancePlanName),
    insurancePlan: normalizeOrderInsurancePlan(value.insurancePlan),
    additionalServices: normalizeOrderAdditionalServices(value.additionalServices),
    couponId: normalizeString(value.couponId),
    remarks: normalizeString(value.remarks),
    rentalFee: normalizeNumber(value.rentalFee),
    insuranceFee: normalizeNumber(value.insuranceFee),
    ...(Object.prototype.hasOwnProperty.call(value, 'storeServiceFee') ? { storeServiceFee: normalizeNumber(value.storeServiceFee) } : {}),
    ...(Object.prototype.hasOwnProperty.call(value, 'crossStoreReturnFee') ? { crossStoreReturnFee: normalizeNumber(value.crossStoreReturnFee) } : {}),
    ...(isPlainRecord(value.pricingSnapshot) && isPlainRecord(value.pricingSnapshot.baseFees) ? { pricingSnapshot: {
      baseFees: isPlainRecord(value.pricingSnapshot.baseFees) ? {
        storeServiceFee: isPlainRecord(value.pricingSnapshot.baseFees.storeServiceFee) ? { storeId: normalizeString(value.pricingSnapshot.baseFees.storeServiceFee.storeId), amountCents: normalizeNumber(value.pricingSnapshot.baseFees.storeServiceFee.amountCents), excludeFromCommission: Boolean(value.pricingSnapshot.baseFees.storeServiceFee.excludeFromCommission) } : null,
        crossStoreReturn: isPlainRecord(value.pricingSnapshot.baseFees.crossStoreReturn) ? { distanceKm: normalizeNumber(value.pricingSnapshot.baseFees.crossStoreReturn.distanceKm), perKmFeeCents: normalizeNumber(value.pricingSnapshot.baseFees.crossStoreReturn.perKmFeeCents), amountCents: normalizeNumber(value.pricingSnapshot.baseFees.crossStoreReturn.amountCents), provider: normalizeString(value.pricingSnapshot.baseFees.crossStoreReturn.provider), pickupStoreId: normalizeString(value.pricingSnapshot.baseFees.crossStoreReturn.pickupStoreId), returnStoreId: normalizeString(value.pricingSnapshot.baseFees.crossStoreReturn.returnStoreId), excludeFromCommission: Boolean(value.pricingSnapshot.baseFees.crossStoreReturn.excludeFromCommission) } : null
      } : undefined
    } } : {}),
    serviceFee: normalizeNumber(value.serviceFee),
    depositAmount: normalizeNumber(value.depositAmount),
    ...(typeof value.vehicleDepositAmount === 'number' ? { vehicleDepositAmount: value.vehicleDepositAmount } : {}),
    ...(typeof value.violationDepositAmount === 'number' ? { violationDepositAmount: value.violationDepositAmount } : {}),
    ...(typeof value.guaranteeSnapshotStatus === 'string' ? { guaranteeSnapshotStatus: value.guaranteeSnapshotStatus } : {}),
    ...(Array.isArray(value.guaranteeDetails) ? { guaranteeDetails: value.guaranteeDetails.flatMap((item: unknown) => {
      if (!isPlainRecord(item) || typeof item.guaranteeType !== 'string' || !item.guaranteeType.trim()) return []
      return [{
        guaranteeType: item.guaranteeType,
        requiredAmount: typeof item.requiredAmount === 'number' ? item.requiredAmount : null,
        paidAmount: normalizeNumber(item.paidAmount),
        frozenAmount: normalizeNumber(item.frozenAmount),
        releasedAmount: normalizeNumber(item.releasedAmount),
        deductedAmount: normalizeNumber(item.deductedAmount),
        outstandingAmount: typeof item.outstandingAmount === 'number' ? item.outstandingAmount : null
      }]
    }) } : {}),
    ...(typeof value.outstandingIncidentTopUpAmount === 'number' ? { outstandingIncidentTopUpAmount: value.outstandingIncidentTopUpAmount } : {}),
    ...(isPlainRecord(value.refundSummary) ? { refundSummary: {
      totalAmount: normalizeNumber(value.refundSummary.totalAmount),
      succeededAmount: normalizeNumber(value.refundSummary.succeededAmount),
      processingAmount: normalizeNumber(value.refundSummary.processingAmount),
      latestStatus: normalizeNullableString(value.refundSummary.latestStatus),
      ...(isPlainRecord(value.refundSummary.settlement) ? { settlement: {
        depositAmount: normalizeNumber(value.refundSummary.settlement.depositAmount),
        rateRefundableFeeAmount: normalizeNumber(value.refundSummary.settlement.rateRefundableFeeAmount),
        cashRefundAmount: normalizeNumber(value.refundSummary.settlement.cashRefundAmount),
        benefitRefundAmount: normalizeNumber(value.refundSummary.settlement.benefitRefundAmount),
        benefitRefundStatus: normalizeString(value.refundSummary.settlement.benefitRefundStatus),
        cashRefundStatus: normalizeString(value.refundSummary.settlement.cashRefundStatus),
        settlementStatus: normalizeString(value.refundSummary.settlement.settlementStatus)
      } } : {}),
      items: Array.isArray(value.refundSummary.items) ? value.refundSummary.items.flatMap((item: unknown) => {
        if (!isPlainRecord(item) || typeof item.refundNo !== 'string' || !item.refundNo) return []
        return [{ refundNo: item.refundNo, amount: normalizeNumber(item.amount), status: normalizeString(item.status), reason: normalizeString(item.reason), createdAt: normalizeString(item.createdAt), succeededAt: normalizeNullableString(item.succeededAt) }]
      }) : []
    } } : {}),
    ...(Array.isArray(value.additionalCharges) ? { additionalCharges: value.additionalCharges.flatMap((item: unknown) => {
      if (!isPlainRecord(item) || typeof item.id !== 'string' || !item.id || typeof item.amount !== 'number' || !Number.isSafeInteger(item.amount)) return []
      return [{ id: item.id, amount: item.amount, reason: normalizeString(item.reason), status: normalizeString(item.status),
        confirmedAt: normalizeNullableString(item.confirmedAt), paidAt: normalizeNullableString(item.paidAt) }]
    }) } : {}),
    totalAmount: normalizeNumber(value.totalAmount),
    actualAmount: normalizeNumber(value.actualAmount),
    contactName: normalizeString(value.contactName),
    contactPhone: normalizeString(value.contactPhone),
    ...(isPlainRecord(value.driverLicenseSnapshot) ? { driverLicenseSnapshot: {
      name: normalizeString(value.driverLicenseSnapshot.name),
      licenseNo: normalizeString(value.driverLicenseSnapshot.licenseNo),
      carClass: normalizeString(value.driverLicenseSnapshot.carClass),
      validTo: normalizeString(value.driverLicenseSnapshot.validTo),
      frontAssetId: normalizeString(value.driverLicenseSnapshot.frontAssetId),
      backAssetId: normalizeString(value.driverLicenseSnapshot.backAssetId),
      verifiedAt: normalizeString(value.driverLicenseSnapshot.verifiedAt)
    } } : {}),
    createdAt: normalizeString(value.createdAt),
    updatedAt: normalizeString(value.updatedAt),
    archivedAt: normalizeNullableString(value.archivedAt),
    archivedById: normalizeNullableString(value.archivedById),
    archiveReason: normalizeNullableString(value.archiveReason),
    ...(archiveCapabilities ? { archiveCapabilities } : {}),
    paymentSummary: normalizePaymentSummary(value.paymentSummary),
    transferProofSubmitted: normalizeBoolean(value.transferProofSubmitted),
    transferProofCount: normalizeNumber(value.transferProofCount),
    latestTransferProofSubmittedAt: normalizeNullableString(value.latestTransferProofSubmittedAt),
    latestTransferProofReviewStatus: normalizeNullableString(value.latestTransferProofReviewStatus),
    latestTransferProofReviewedAt: normalizeNullableString(value.latestTransferProofReviewedAt),
    latestTransferProofReviewRemark: normalizeNullableString(value.latestTransferProofReviewRemark),
    transferProofs: normalizeTransferProofs(value.transferProofs),
    ...(aftersaleSummary ? { aftersaleSummary } : {}),
    ...(aftersaleTimeline.length > 0 ? { aftersaleTimeline } : {})
  }
}

export function normalizeOrderListPayload(payload: UnsafeOrderListPayload | OrderListPayload) {
  const orders = Array.isArray(payload.orders) ? payload.orders : payload.list

  if (!Array.isArray(orders)) {
    return []
  }

  return orders.map(normalizeOrderRecord).filter((order): order is OrderRecord => Boolean(order))
}

export function formatOrderBookingExtras(order: OrderRecord | null | undefined) {
  if (!order) {
    return {
      insuranceLabel: '未选择保险',
      servicesLabel: '未选择附加服务',
      servicesCount: 0
    }
  }

  const insuranceName = normalizeString(order.insurancePlan?.name) || normalizeString(order.insurancePlanName)
  const insuranceFee = normalizeNumber(order.insurancePlan?.fee ?? order.insuranceFee)
  const additionalServices = Array.isArray(order.additionalServices) ? order.additionalServices : []
  const servicesLabel = additionalServices.length > 0
    ? additionalServices
        .map((item) => `${item.name} x${item.quantity}`)
        .join('、')
    : '未选择附加服务'

  return {
    insuranceLabel: insuranceName ? `${insuranceName} ${insuranceFee > 0 ? `¥${insuranceFee.toFixed(2)}` : ''}`.trim() : '未选择保险',
    servicesLabel,
    servicesCount: additionalServices.length
  }
}

export function getOrderListRowId(order: Pick<OrderRecord, 'id'>) {
  return normalizeString(order.id)
}

export function isOrderListActionBusy(busyOrderId: string, order: Pick<OrderRecord, 'id'>) {
  const normalizedBusyOrderId = normalizeString(busyOrderId)
  const orderId = getOrderListRowId(order)

  return Boolean(normalizedBusyOrderId && orderId && normalizedBusyOrderId === orderId)
}

export function buildOrderDetailNavigationPlan(order: OrderRecord) {
  const orderIdOrOrderNo = normalizeString(order.orderNo) || getOrderListRowId(order)

  if (!orderIdOrOrderNo) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  return {
    status: 'ready',
    route: {
      name: 'order-detail',
      params: {
        orderIdOrOrderNo
      }
    }
  } as const
}

export function buildOrderFulfillmentNavigationPlan(order: OrderRecord) {
  const orderNo = normalizeString(order.orderNo)
  const orderId = getOrderListRowId(order)

  if (!orderNo && !orderId) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  return {
    status: 'ready',
    route: {
      name: 'order-detail',
      params: {
        orderIdOrOrderNo: orderNo || orderId
      },
      query: {
        tab: 'fulfillment'
      }
    }
  } as const
}

export function buildOrderListActionPlan(options: {
  busyOrderId: string
  order: OrderRecord
  action: OrderListAction
}) {
  if (options.busyOrderId) {
    return {
      status: 'busy'
    } as const
  }

  const orderId = getOrderListRowId(options.order)

  if (!orderId) {
    return {
      status: 'invalid',
      message: '缺少订单标识'
    } as const
  }

  if (options.action === 'cancel' && !canCancelOrder(options.order)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可取消'
    } as const
  }

  if (options.action === 'archive' && !canArchiveOrder(options.order)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可归档'
    } as const
  }

  if (options.action === 'unarchive' && !canUnarchiveOrder(options.order)) {
    return {
      status: 'not_allowed',
      message: '当前订单未归档'
    } as const
  }

  return {
    status: 'ready',
    action: options.action,
    orderId,
    orderNo: normalizeString(options.order.orderNo)
  } as const
}
