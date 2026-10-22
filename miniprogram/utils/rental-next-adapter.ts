import type { CreateOrderParams, OrderRecord, PriceDetail } from '@/types/order'

type RentalNextPayload = Record<string, unknown>

export function canUseNextRentalCreate(input: RentalNextPayload) {
  return Boolean(input.priceVersion && input.idempotencyKey && Number.isFinite(Number(input.totalAmount)))
}

export function normalizeNextRentalPrice(input: RentalNextPayload): PriceDetail {
  return {
    rentalFee: Number(input.subtotalAmount ?? input.rentalFee ?? 0),
    insuranceFee: Number(input.insuranceFee ?? 0),
    serviceFee: Number(input.serviceFee ?? 0),
    depositAmount: Number(input.depositAmount ?? 0),
    totalAmount: Number(input.totalAmount ?? 0),
    priceVersion: input.priceVersion == null ? undefined : String(input.priceVersion),
    actualAmount: Number(input.actualAmount ?? input.totalAmount ?? 0),
    additionalServices: Array.isArray(input.additionalServices) ? input.additionalServices as PriceDetail['additionalServices'] : [],
    insurancePlan: input.insurancePlan == null ? null : input.insurancePlan as PriceDetail['insurancePlan']
  }
}

export function normalizeNextRentalOrder(input: RentalNextPayload): OrderRecord {
  const totalAmount = Number(input.totalAmount ?? input.actualAmount ?? 0)
  return {
    ...(input as Partial<OrderRecord>),
    id: String(input.id ?? input.orderNo ?? ''),
    orderNo: String(input.orderNo ?? input.id ?? ''),
    totalAmount,
    actualAmount: Number(input.actualAmount ?? totalAmount),
    status: String(input.status ?? 'pending_payment'),
    createdAt: String(input.createdAt ?? new Date().toISOString())
  }
}

export function normalizeNextRentalList(input: RentalNextPayload): { orders: OrderRecord[]; list: OrderRecord[]; pagination: { current: number; pageSize: number; total: number; pages: number } } {
  const rows = Array.isArray(input.rows) ? input.rows : Array.isArray(input.list) ? input.list : []
  const orders = rows.filter((row): row is RentalNextPayload => Boolean(row && typeof row === 'object')).map(normalizeNextRentalOrder)
  const pageSize = Number(input.pageSize ?? 20) || 20
  const total = Number(input.total ?? orders.length) || 0
  return { orders, list: orders, pagination: { current: Number(input.pageNum ?? 1) || 1, pageSize, total, pages: Math.ceil(total / pageSize) } }
}

export function buildNextRentalCreatePayload(input: CreateOrderParams, totalAmount: number, priceVersion: string, idempotencyKey: string) {
  return { ...input, totalAmount, priceVersion, idempotencyKey }
}
