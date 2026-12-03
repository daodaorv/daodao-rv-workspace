import { describe, expect, it } from 'vitest'
import { cooperationBookingSchema } from '../src/services/cooperation-service-booking.js'
import { cooperationExecutionReady, matchesFrozenHandoverAmount, statusAfterCooperationExecution } from '../src/services/cooperation-parking.js'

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
    storeId: 'store-1',
    contactName: '测试租客',
    contactPhone: '13912345678',
    externalOrderNo: 'MOCK-ORDER',
    vehicleId: 'vehicle-1',
    expectedStartAt: '2026-12-11T13:30:00+08:00',
    expectedEndAt: '2026-12-12T15:00:00+08:00',
    services: ['handover', 'parking']
  }

  it('allows both service items on one application with the required contact information', () => {
    expect(cooperationBookingSchema.parse(request).services).toEqual(['handover', 'parking'])
  })

  it('rejects mixed order references, duplicate items, and reversed rental times', () => {
    expect(cooperationBookingSchema.safeParse({ ...request, orderId: 'order-1' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, orderType: 'platform', orderId: 'order-1', storeId: 'store-1' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, services: ['parking', 'parking'] }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, expectedEndAt: '2026-12-11T12:00:00+08:00' }).success).toBe(false)
  })

  it('requires exactly one vehicle scenario and never accepts vehicle archives or extra renter fields', () => {
    const { vehicleId, ...common } = request
    expect(cooperationBookingSchema.safeParse({ ...request, disposition: 'return_to_partner' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, contactName: '' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...common, licensePlate: '粤a12345' }).success).toBe(false)
    expect(cooperationBookingSchema.parse({ ...common, licensePlate: '粤a12345', disposition: 'intake_to_store' }).licensePlate).toBe('粤A12345')
    expect(cooperationBookingSchema.safeParse({ ...common, licensePlate: '粤a12345', disposition: 'return_to_partner', vehicleName: '房车' }).success).toBe(false)
    expect(cooperationBookingSchema.safeParse({ ...request, identityNo: 'extra' }).success).toBe(false)
  })

  it('uses the recorded vehicle disposition to select the step after signed service', () => {
    expect(statusAfterCooperationExecution({ vehicleCase: 'in_library', disposition: null })).toBe('completed')
    expect(statusAfterCooperationExecution({ vehicleCase: 'outside_library', disposition: 'return_to_partner' })).toBe('pending_partner_handover')
    expect(statusAfterCooperationExecution({ vehicleCase: 'outside_library', disposition: 'intake_to_store' })).toBe('pending_intake')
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
