import type { OrderListPayload, OrderRecord, PaymentSummary, TransferProofRecord } from '@/api/types'
import { canCancelOrder, canDeleteOrder } from './order-utils'

export type OrderListAction = 'cancel' | 'delete'

type UnsafeOrderListPayload = Partial<{
  orders: unknown
  list: unknown
}>

type UnsafeRecord = Record<string, unknown>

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

export function normalizeOrderRecord(value: unknown): OrderRecord | null {
  if (!isPlainRecord(value)) {
    return null
  }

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
    transferProofs: normalizeTransferProofs(value.transferProofs)
  }
}

export function normalizeOrderListPayload(payload: UnsafeOrderListPayload | OrderListPayload) {
  const orders = Array.isArray(payload.orders) ? payload.orders : payload.list

  if (!Array.isArray(orders)) {
    return []
  }

  return orders.map(normalizeOrderRecord).filter((order): order is OrderRecord => Boolean(order))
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
