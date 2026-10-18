import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let partnerId = ''
let planId = ''
const previousCooperationEnabled = process.env.COOPERATION_MANAGEMENT_ENABLED

beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  const accountId = login.json().data.user.id as string
  const existing = await app.prisma.cooperationPartner.findFirst({ where: { accountBindings: { some: { accountId } } } })
  const partner = existing ?? await app.prisma.cooperationPartner.create({ data: { partnerNo: 'TEST-EARNINGS-PARTNER', name: '收益测试合作方', entityType: 'company', entityName: '收益测试合作方', contactName: '测试联系人', contactPhone: '13800000000', status: 'active', createdById: accountId, updatedById: accountId, accountBindings: { create: { accountId, createdById: 'test', updatedById: 'test' } }, roles: { create: [{ role: 'distributor' }, { role: 'store' }] } } })
  if (partner.status !== 'active') await app.prisma.cooperationPartner.update({ where: { id: partner.id }, data: { status: 'active' } })
  partnerId = partner.id
  const plan = await app.prisma.commissionPlan.create({ data: { planNo: `TEST-EARNINGS-${Date.now()}`, version: 1, businessType: 'vehicle_rental', status: 'approved', basisType: 'order_fee_items', participants: [{ partyId: partner.id, role: 'distributor', basisPoints: 1000 }], settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', snapshot: {}, createdById: accountId, scopes: { create: { resourceType: 'vehicle', resourceId: 'commission-earnings-test-only' } } } })
  planId = plan.id
  await app.prisma.commissionAllocation.createMany({ data: [
    { orderId: `self-${Date.now()}`, orderNo: 'SELF-EARNINGS-001', planId: plan.id, planVersion: 1, partyId: partner.id, partyRole: 'distributor', basisCents: 100000, basisPoints: 1000, amountCents: 10000, adjustmentCents: 1000, status: 'approved', feeSnapshot: [{ id: 'service', name: '服务费', feeType: 'service', amountCents: 10000, excludeFromCommission: true }], planSnapshot: {}, attributionSnapshot: { privateCostSnapshot: { supplierCostCents: 50000 } } },
    { orderId: `other-${Date.now()}`, orderNo: 'OTHER-EARNINGS-001', planId: plan.id, planVersion: 1, partyId: 'unrelated-party', partyRole: 'distributor', basisCents: 100000, basisPoints: 1000, amountCents: 10000, status: 'approved', feeSnapshot: [], planSnapshot: {}, attributionSnapshot: { privateCostSnapshot: { supplierCostCents: 50000 } } }
  ] })
})

afterAll(async () => {
  if (previousCooperationEnabled === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previousCooperationEnabled
  if (planId) {
    await app.prisma.commissionAllocation.deleteMany({ where: { planId } })
    await app.prisma.commissionPlanScope.deleteMany({ where: { planId } })
    await app.prisma.commissionPlan.deleteMany({ where: { id: planId } })
  }
  await app?.close()
})

describe('commission earnings', () => {
  it('returns only the current user earnings and hides private cost fields', async () => {
    await app.prisma.commissionAllocation.updateMany({ where: { planId, partyId: partnerId }, data: { feeSnapshot: {
      excludedCents: 10000, excludedItems: [{ id: 'service', name: '服务费', feeType: 'service', amountCents: 10000 }],
      allocations: [], privateCostSnapshot: { supplierCostCents: 50000 }
    } } })
    const response = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?page=1&pageSize=5', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).not.toContain('platformBalance')
    expect(response.json().data.items[0]).toMatchObject({ excludedCents: 10000, excludedItems: [{ name: '服务费', amountCents: 10000 }] })
    expect(response.json().data).toHaveProperty('summary')
    expect(response.json().data).toMatchObject({ settlements: expect.any(Array), withdrawals: expect.any(Array) })
    expect(response.json().data).not.toHaveProperty('privateCostSnapshot')
    expect(response.json().data).not.toHaveProperty('settlements[0].privateCostSnapshot')
  })

  it('supports restricted business and accounting-period queries', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?businessType=vehicle_rental&from=2026-01-01T00:00:00.000Z&to=2026-12-31T23:59:59.999Z&page=1&pageSize=5', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toMatchObject({ items: expect.any(Array), summary: expect.any(Object) })

    const invalid = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?from=2026-12-31&to=2026-01-01', headers: { authorization: `Bearer ${token}` } })
    expect(invalid.statusCode, invalid.body).toBe(400)
  })

  it('supports role-scoped earnings without exposing another role allocation', async () => {
    const distributor = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?partyRole=distributor&page=1&pageSize=5', headers: { authorization: `Bearer ${token}` } })
    expect(distributor.statusCode, distributor.body).toBe(200)
    expect(distributor.json().data.items.every((item: { partyRole: string }) => item.partyRole === 'distributor')).toBe(true)
    const invalid = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?partyRole=platform', headers: { authorization: `Bearer ${token}` } })
    expect(invalid.statusCode, invalid.body).toBe(400)
  })

  it('grants the linked active partner self-service permission', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/users/profile', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.permissions).toContain('commission.earnings.self')
  })

  it('exports only the current partner public settlement fields', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings/export?businessType=vehicle_rental', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.headers['content-type']).toContain('text/csv')
    expect(response.body).toContain('SELF-EARNINGS-001')
    expect(response.body).not.toContain('OTHER-EARNINGS-001')
    expect(response.body).not.toContain('privateCostSnapshot')
    expect(response.body).not.toContain('supplierCostCents')
    expect(response.body).not.toContain(partnerId)
  })

  it('returns only the linked partner settlement batches and public fields', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/commission/my-settlement-batches?partyRole=distributor', headers: { authorization: `Bearer ${token}` } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toMatchObject({ items: expect.any(Array), total: expect.any(Number) })
    expect(response.body).not.toContain('privateCostSnapshot')
    expect(response.body).not.toContain('accountNumber')
    const store = await app.inject({ method: 'GET', url: '/api/v1/commission/my-settlement-batches?partyRole=store', headers: { authorization: `Bearer ${token}` } })
    expect(store.statusCode, store.body).toBe(200)
    const invalid = await app.inject({ method: 'GET', url: '/api/v1/commission/my-settlement-batches?partyRole=platform', headers: { authorization: `Bearer ${token}` } })
    expect(invalid.statusCode, invalid.body).toBe(400)
  })
})
