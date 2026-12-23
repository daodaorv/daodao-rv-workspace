import Fastify from 'fastify'
import { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { registerCooperationPartnerServiceRoutes } from '../src/routes/v1/cooperation-partner-services.js'
import { cooperationBookingSchema } from '../src/services/cooperation-service-booking.js'
import { cooperationExecutionReady, matchesFrozenHandoverAmount, statusAfterCooperationExecution } from '../src/services/cooperation-parking.js'

// 路由依赖的会话模块会导入全局客户端，单测只使用注入的合成数据。
vi.mock('../src/lib/prisma.js', () => ({ prisma: {} }))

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

  it('合作方摘要仅标记有入账记录的已完成或已结算订单，保留原金额和访问范围', async () => {
    const cases = [
      ['completed', true, true], ['completed', false, false],
      ['settled', true, true], ['settled', false, false], ['cancelled', true, false]
    ] as const
    const rows = cases.map((_, index) => ({
      id: `allocation-${index}`, orderId: `order-${index}`, amountCents: 37500 + index, adjustmentCents: 700
    }))
    const partner = { id: 'partner', status: 'active', storeScopeMode: 'selected_stores', stores: [{ storeId: request.storeId }] }
    const account = { status: 'active', phone: request.contactPhone }
    const services = vi.fn(async () => [{ externalOrderNo: request.externalOrderNo, handoverAmountCents: 21300 }])
    const allocations = vi.fn(async () => rows)
    const orders = vi.fn(async ({ where }: { where: { status: string | { in: string[] }; attributionSnapshot: unknown; id: { in: string[] } } }) => {
      expect(where.attributionSnapshot).toEqual({ path: '$.rentalCommissionPostedAt', not: Prisma.AnyNull })
      expect(where.id.in).toEqual(rows.map(row => row.orderId))
      const statuses = typeof where.status === 'string' ? [where.status] : where.status.in
      return cases.flatMap(([status, marked], index) => marked && statuses.includes(status) ? [{ id: rows[index].orderId }] : [])
    })
    const app = Fastify()
    app.decorate('prisma', {
      cooperationPartnerAccountBinding: { findUnique: async ({ where }: { where: { accountId: string } }) =>
        where.accountId === 'member' ? { status: 'active', account, partner } : null },
      account: { findUnique: async () => account },
      cooperationServiceOrder: { findMany: services, count: async () => 1 },
      commissionAllocation: { findMany: allocations }, order: { findMany: orders }
    } as never)
    app.decorate('authenticate', async req => { Object.assign(req, { user: { sub: req.headers.authorization } }) })
    const read = (authorization = 'member') => app.inject({ url: '/v1/cooperation/my-handover', headers: { authorization } })
    try {
      await registerCooperationPartnerServiceRoutes(app)
      vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
      vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
      vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
      expect((await read('unrelated')).statusCode).toBe(403)
      expect(services).not.toHaveBeenCalled()
      const disabled = (await read()).json().data
      expect(disabled).toMatchObject({ items: [{ handoverAmountCents: 21300 }], rental: [] })
      expect(allocations).not.toHaveBeenCalled()
      expect(orders).not.toHaveBeenCalled()
      vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
      const response = await read()
      expect(response.statusCode, response.body).toBe(200)
      expect(services).toHaveBeenLastCalledWith(expect.objectContaining({ where: {
        partnerId: partner.id, orderType: 'external', storeId: { in: [request.storeId] }
      } }))
      expect(allocations).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ partyId: partner.id }) }))
      expect(response.json().data.items).toEqual(disabled.items)
      expect(response.json().data.rental).toEqual(cases.map(([, , posted], index) => ({
        id: `allocation-${index}`, amountCents: 37500 + index, adjustmentCents: 700, posted
      })))
      for (const flag of ['COOPERATION_MANAGEMENT_ENABLED', 'UNIFIED_ACCEPTANCE_ENABLED']) {
        vi.stubEnv(flag, 'false')
        expect((await read()).statusCode).toBe(503)
        vi.stubEnv(flag, 'true')
      }
      expect(allocations).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllEnvs()
      await app.close()
    }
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
