import { describe, expect, it } from 'vitest'
import { canArchiveOrder, canCancelOrder, canUnarchiveOrder, formatDateTime, getOrderStatusName, getOrderStatusTagType } from '@/modules/orders/order-utils'

describe('order utils', () => {
  it('renders suspended and unknown states without enabling cancellation', () => {
    for (const status of ['suspended', 'settled_pending_payment', 'unknown', 'toString']) {
      expect(canCancelOrder({ status } as any)).toBe(false)
    }
    expect(getOrderStatusName('suspended')).toBe('还车异常处理中')
    expect(getOrderStatusName('settled_pending_payment')).toBe('异常费用待补款')
    expect(getOrderStatusName({ status: { code: 'future', name: 'future' } })).toBe('未知状态')
    expect(getOrderStatusName('toString')).toBe('未知状态')
  })
  it('maps canonical order statuses to supported Element Plus tag types', () => {
    expect(getOrderStatusTagType('pending')).toBe('warning')
    expect(getOrderStatusTagType('paid')).toBe('warning')
    expect(getOrderStatusTagType('confirmed')).toBe('warning')
    expect(getOrderStatusTagType('ready')).toBe('success')
    expect(getOrderStatusTagType('in_use')).toBe('success')
    expect(getOrderStatusTagType('completed')).toBe('info')
    expect(getOrderStatusTagType('cancelled')).toBe('danger')
    expect(getOrderStatusTagType('refunded')).toBe('danger')
    expect(getOrderStatusTagType('unknown')).toBeUndefined()
  })

  it('allows only cancellable, archivable, and archived orders for the expected actions', () => {
    expect(canCancelOrder({ status: 'pending' } as any)).toBe(true)
    expect(canCancelOrder({ status: 'ready' } as any)).toBe(true)
    expect(canCancelOrder({ status: 'completed' } as any)).toBe(false)

    expect(canArchiveOrder({ status: 'cancelled', archivedAt: null } as any)).toBe(true)
    expect(canArchiveOrder({ status: 'refunded', archivedAt: null } as any)).toBe(true)
    expect(canArchiveOrder({ status: 'pending', archivedAt: null } as any)).toBe(false)
    expect(canArchiveOrder({ status: 'completed', archivedAt: '2026-07-14T02:30:00.000Z' } as any)).toBe(false)
    expect(canUnarchiveOrder({ archivedAt: '2026-07-14T02:30:00.000Z' } as any)).toBe(true)
    expect(canUnarchiveOrder({ archivedAt: null } as any)).toBe(false)
  })

  it('formats backend UTC timestamps in the China operations timezone', () => {
    expect(formatDateTime('2026-07-14T03:30:00.000Z')).toBe('2026-07-14 11:30')
    expect(formatDateTime('not-a-date')).toBe('not-a-date')
    expect(formatDateTime()).toBe('--')
  })
})
