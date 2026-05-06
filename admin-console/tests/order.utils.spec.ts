import { describe, expect, it } from 'vitest'
import { canCancelOrder, canDeleteOrder, getOrderStatusTagType } from '@/modules/orders/order-utils'

describe('order utils', () => {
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

  it('allows only cancellable and terminal statuses for the expected actions', () => {
    expect(canCancelOrder({ status: 'pending' } as any)).toBe(true)
    expect(canCancelOrder({ status: 'ready' } as any)).toBe(true)
    expect(canCancelOrder({ status: 'completed' } as any)).toBe(false)

    expect(canDeleteOrder({ status: 'cancelled' } as any)).toBe(true)
    expect(canDeleteOrder({ status: 'refunded' } as any)).toBe(true)
    expect(canDeleteOrder({ status: 'pending' } as any)).toBe(false)
  })
})
