import type { OrderRecord } from '@/api/types'

export type OrderStatusTagType = 'primary' | 'success' | 'warning' | 'info' | 'danger'

export function getOrderStatusCode(order: Pick<OrderRecord, 'status'> | string) {
  if (typeof order === 'string') {
    return order
  }

  if (typeof order.status === 'string') {
    return order.status
  }

  return order.status?.code || ''
}

export function getOrderStatusName(order: Pick<OrderRecord, 'status'> | string) {
  if (typeof order === 'string') {
    return order
  }

  if (typeof order.status === 'string') {
    return order.status
  }

  return order.status?.name || ''
}

export function getOrderStatusTagType(order: Pick<OrderRecord, 'status'> | string): OrderStatusTagType | undefined {
  const statusCode = getOrderStatusCode(order)

  if (['pending', 'paid', 'confirmed'].includes(statusCode)) {
    return 'warning'
  }

  if (['ready', 'in_use'].includes(statusCode)) {
    return 'success'
  }

  if (statusCode === 'completed') {
    return 'info'
  }

  if (['cancelled', 'refunded'].includes(statusCode)) {
    return 'danger'
  }

  return undefined
}

export function canCancelOrder(order: OrderRecord) {
  return ['pending', 'paid', 'confirmed', 'ready'].includes(getOrderStatusCode(order))
}

export function canDeleteOrder(order: OrderRecord) {
  return ['cancelled', 'completed', 'refunded'].includes(getOrderStatusCode(order))
}

export function formatAmount(amount?: number) {
  if (typeof amount !== 'number') {
    return '--'
  }

  return `¥${amount.toFixed(2)}`
}

export function formatDateTime(value?: string) {
  if (!value) {
    return '--'
  }

  return value.replace('T', ' ').replace('Z', '').slice(0, 16)
}
