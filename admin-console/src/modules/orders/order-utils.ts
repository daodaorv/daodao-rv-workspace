import type { OrderRecord } from '@/api/types/orders'
import { buildRentalLifecycleStatusPayload } from '@/shared/rental-contract'

export type OrderStatusTagType = 'primary' | 'success' | 'warning' | 'info' | 'danger'

const CHINA_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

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
  const code = getOrderStatusCode(order)
  return buildRentalLifecycleStatusPayload(code).name
}

export function getOrderStatusTagType(order: Pick<OrderRecord, 'status'> | string): OrderStatusTagType | undefined {
  const statusCode = getOrderStatusCode(order)

  if (['pending', 'paid', 'confirmed', 'suspended', 'settled_pending_payment'].includes(statusCode)) {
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

export function isOrderArchived(order: Pick<OrderRecord, 'archivedAt'>) {
  return typeof order.archivedAt === 'string' && Boolean(order.archivedAt.trim())
}

export function canArchiveOrder(order: OrderRecord) {
  if (typeof order.archiveCapabilities?.canArchive === 'boolean') {
    return order.archiveCapabilities.canArchive
  }

  return !isOrderArchived(order) && ['cancelled', 'completed', 'refunded'].includes(getOrderStatusCode(order))
}

export function canUnarchiveOrder(order: Pick<OrderRecord, 'archivedAt' | 'archiveCapabilities'>) {
  if (typeof order.archiveCapabilities?.canUnarchive === 'boolean') {
    return order.archiveCapabilities.canUnarchive
  }

  return isOrderArchived(order)
}

export function buildOrderArchiveReasonPlan(value: unknown) {
  const reason = typeof value === 'string' ? value.trim() : ''
  if (!reason) {
    return {
      status: 'invalid',
      message: '请填写归档原因'
    } as const
  }

  if (reason.length > 300) {
    return {
      status: 'invalid',
      message: '归档原因不能超过 300 个字符'
    } as const
  }

  return {
    status: 'ready',
    reason
  } as const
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

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  const parts = Object.fromEntries(
    CHINA_DATE_TIME_FORMATTER.formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  )

  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}
