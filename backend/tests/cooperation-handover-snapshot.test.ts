import { describe, expect, it } from 'vitest'
import { cooperationBookingSchema } from '../src/services/cooperation-service-booking.js'
import { cooperationExecutionReady, matchesFrozenHandoverAmount } from '../src/services/cooperation-parking.js'

describe('frozen handover charge validation', () => {
  const snapshot = (amount: number) => ({ id: 'rule', version: 2, config: { businessType: 'temporary', handoverPairCents: amount, parkingDayCents: 1500, longStayRule: 'calendar_boundary_eight_hours' } })
  it.each([0, 37500, 42000])('accepts the frozen configured charge %i', amount => {
    expect(matchesFrozenHandoverAmount(snapshot(amount), amount)).toBe(true)
  })
  it('rejects altered amounts, missing amounts and invalid snapshots', () => {
    expect(matchesFrozenHandoverAmount(snapshot(42000), 37500)).toBe(false)
    expect(matchesFrozenHandoverAmount(snapshot(42000), null)).toBe(false)
    expect(matchesFrozenHandoverAmount({}, 42000)).toBe(false)
    expect(matchesFrozenHandoverAmount(snapshot(-1), -1)).toBe(false)
  })
})


describe('combined partner handover', () => {
  const request = {
    requestId: '5906a496-dcc8-4b3e-a66e-41622969fa51',
    orderType: 'external',
    externalOrderNo: 'MOCK-ORDER',
    vehicleId: 'vehicle-1',
    expectedStartAt: '2026-12-11T13:30:00+08:00',
    expectedEndAt: '2026-12-12T15:00:00+08:00',
    services: ['handover', 'parking']
  }

  it('allows both service items on one external order without contact information', () => {
    expect(cooperationBookingSchema.parse(request).services).toEqual(['handover', 'parking'])
  })

  it('rejects mixed order references, duplicate items, and reversed rental times', () => {
    expect(cooperationBookingSchema.safeParse({ ...request, orderId: 'order-1' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, orderType: 'platform', orderId: 'order-1', storeId: 'store-1' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, services: ['parking', 'parking'] }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, expectedEndAt: '2026-12-11T12:00:00+08:00' }).success).toBe(false)
  })

  it('requires both signed handover steps and the actual parking exit before storage', () => {
    const exitedAt = new Date(request.expectedEndAt)
    const pickup = { taskType: 'cooperation_pickup', status: 'completed' }
    const returned = { taskType: 'cooperation_return', status: 'completed' }
    expect(cooperationExecutionReady({ services: request.services, parking: { exitedAt }, tasks: [pickup] })).toBe(false)
    expect(cooperationExecutionReady({ services: request.services, parking: { exitedAt: null }, tasks: [pickup, returned] })).toBe(false)
    expect(cooperationExecutionReady({ services: request.services, parking: { exitedAt }, tasks: [pickup, returned] })).toBe(true)
  })
})
