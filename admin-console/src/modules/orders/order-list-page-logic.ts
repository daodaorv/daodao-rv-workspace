import type { OrderListPayload, OrderRecord, PaymentSummary, TransferProofRecord } from '@/api/types'
import { canCancelOrder, canDeleteOrder } from './order-utils'

export type OrderListAction = 'cancel' | 'delete'

type UnsafeOrderListPayload = Partial<{
  orders: unknown
  list: unknown
}>

type UnsafeRecord = Record<string, unknown>
type NormalizedAftersaleSummary = NonNullable<OrderRecord['aftersaleSummary']>
type NormalizedAftersaleTimelineItem = NonNullable<OrderRecord['aftersaleTimeline']>[number]

export function evaluateOrderListLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isPlainRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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

function normalizeTransferProof(value: unknown): TransferProofRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    paymentId: normalizeNullableString(value.paymentId),
    orderNo: normalizeString(value.orderNo),
    imageUrls: normalizeStringArray(value.imageUrls),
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

function normalizeHostingSelfUseRequestSummary(value: unknown) {
  if (!isPlainRecord(value)) {
    return undefined
  }

  return {
    applicationNo: normalizeString(value.applicationNo),
    serviceFee: normalizeNumber(value.serviceFee),
    insuranceFee: normalizeNumber(value.insuranceFee),
    crossCityFee: normalizeNumber(value.crossCityFee)
  }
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

  const hostingSelfUseRequest = normalizeHostingSelfUseRequestSummary(value.hostingSelfUseRequest)
  const aftersaleSummary = normalizeAftersaleSummary(value.aftersaleSummary)
  const aftersaleTimeline = normalizeAftersaleTimeline(value.aftersaleTimeline)

  return {
    id: normalizeString(value.id),
    orderNo: normalizeString(value.orderNo),
    status: normalizeStatus(value.status),
    statusText: normalizeString(value.statusText),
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
    serviceFee: normalizeNumber(value.serviceFee),
    depositAmount: normalizeNumber(value.depositAmount),
    totalAmount: normalizeNumber(value.totalAmount),
    actualAmount: normalizeNumber(value.actualAmount),
    contactName: normalizeString(value.contactName),
    contactPhone: normalizeString(value.contactPhone),
    createdAt: normalizeString(value.createdAt),
    updatedAt: normalizeString(value.updatedAt),
    paymentSummary: normalizePaymentSummary(value.paymentSummary),
    transferProofSubmitted: normalizeBoolean(value.transferProofSubmitted),
    transferProofCount: normalizeNumber(value.transferProofCount),
    latestTransferProofSubmittedAt: normalizeNullableString(value.latestTransferProofSubmittedAt),
    latestTransferProofReviewStatus: normalizeNullableString(value.latestTransferProofReviewStatus),
    latestTransferProofReviewedAt: normalizeNullableString(value.latestTransferProofReviewedAt),
    latestTransferProofReviewRemark: normalizeNullableString(value.latestTransferProofReviewRemark),
    transferProofs: normalizeTransferProofs(value.transferProofs),
    ...(hostingSelfUseRequest ? { hostingSelfUseRequest } : {}),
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

  if (order.hostingSelfUseRequest) {
    const hostingSelfUseRequest = order.hostingSelfUseRequest
    return {
      status: 'ready',
      route: {
        name: 'hosting-self-use-requests',
        query: {
          orderNo: orderNo || orderId || undefined,
          applicationNo: hostingSelfUseRequest.applicationNo,
          source: 'order'
        }
      }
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

  if (options.action === 'delete' && !canDeleteOrder(options.order)) {
    return {
      status: 'not_allowed',
      message: '当前订单不可删除'
    } as const
  }

  return {
    status: 'ready',
    action: options.action,
    orderId,
    orderNo: normalizeString(options.order.orderNo)
  } as const
}
