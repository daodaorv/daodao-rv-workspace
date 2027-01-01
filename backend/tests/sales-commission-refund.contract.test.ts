import { salesFinance } from './fixtures/sales-staff.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hasOrderDistributionBasis } from '../src/services/rental-distribution-basis.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
let finance: Awaited<ReturnType<typeof salesFinance>>
let app: Awaited<ReturnType<typeof createApp>>
let authorization: string
let buyerAccountId: string
const base = '/api/admin/v1/sales-orders'
const orders: string[] = []
const plans: string[] = []
const vehicles: string[] = []

beforeAll(async () => {
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  app = await createApp()
  finance = await salesFinance(app)
  const expected = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(expected).toMatch(/^daodao_test_run_[a-z0-9_]+$/)
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN! } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(expected)
  console.info('销售回归核名', expected)
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  authorization = `Bearer ${login.json().data.token}`
  buyerAccountId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
})

afterAll(async () => {
  vi.unstubAllEnvs()
  if (!app) return
  try {
    if (orders.length) {
      const where = { orderId: { in: orders } }
      await app.prisma.commissionAdjustment.deleteMany({ where })
      await app.prisma.commissionAllocation.deleteMany({ where })
      await app.prisma.salesTransactionFinancialEvent.deleteMany({ where })
      await app.prisma.salesTransactionOrder.deleteMany({ where: { id: { in: orders } } })
    }
    if (plans.length) await app.prisma.commissionPlanScope.deleteMany({ where: { planId: { in: plans } } })
    if (plans.length) await app.prisma.commissionPlan.deleteMany({ where: { id: { in: plans } } })
    if (vehicles.length) await app.prisma.vehicle.deleteMany({ where: { id: { in: vehicles } } })
  } finally { await finance?.remove(); await app.close() }
})

async function post(path: string, payload: Record<string, unknown>) {
  const response = await app.inject({ method: 'POST', url: base + path, headers: { authorization: path.endsWith('/payment') ? finance.payment : path.endsWith('/refund') ? finance.refund : authorization }, payload })
  expect(response.statusCode, response.body).toBe(200)
  return response.json().data
}

async function makePlan(partnerPoints: number) {
  const plan = await app.prisma.commissionPlan.create({ data: {
    planNo: `SALE-${randomUUID()}`, version: plans.length + 1, businessType: 'used_vehicle_sale', status: 'approved',
    basisType: 'order_fee_items', settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional',
    snapshot: {}, createdById: 'test', scopes: { create: { resourceType: 'product_line', resourceId: 'used_vehicle_sale' } },
    participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 - partnerPoints },
      ...(partnerPoints ? [{ partyId: 'test-partner', role: 'partner', basisPoints: partnerPoints }] : [])]
  } })
  plans.push(plan.id)
  return plan.id
}

async function sale(totalAmountCents: number, planId: string, excluded = 0) {
  const { dimensions: _dims, richContent: _rich, cooperationTerms: _terms, ...template } = await app.prisma.vehicle.findFirstOrThrow()
  const resourceId = `sale-${randomUUID()}`
  await app.prisma.vehicle.create({ data: { ...template, id: resourceId, brandModelProfileId: null, licensePlate: null,
    telematicsDeviceId: null, businessForms: ['used_vehicle_sale'], images: [], features: [], parameters: {}, dimensions: {}, tags: [] } })
  vehicles.push(resourceId)
  const { id } = await post('', { businessType: 'used_vehicle_sale', buyerAccountId, resourceId, totalAmountCents,
    resourceSnapshot: {}, feeSnapshot: [
      { id: 'sale', feeType: 'sale_total', name: '成交价', amountCents: totalAmountCents - excluded, excludeFromCommission: false },
      ...(excluded ? [{ id: 'fee', feeType: 'service_fee', name: '服务费', amountCents: excluded, excludeFromCommission: true }] : [])
    ] })
  orders.push(id)
  const pending = await post(`/${id}/status`, { status: 'pending_payment', message: '冻结测试方案' })
  expect(pending.commissionPlanId).toBe(planId)
  return async (step: string, kind: 'payment' | 'refund', cents: number, retry = false) => {
    const reference = randomUUID()
    const payload = { reference, amountCents: cents, evidence: { channel: 'manual_test' } }
    await post(`/${id}/${kind}`, payload)
    if (retry) {
      const duplicate = await app.inject({ method: 'POST', url: `${base}/${id}/${kind}`, headers: { authorization: finance[kind] }, payload })
      expect(duplicate.statusCode, duplicate.body).toBe(409)
      expect(await app.prisma.salesTransactionFinancialEvent.count({ where: { orderId: id, eventType: kind, reference } })).toBe(1)
    }
    const where = { orderId: id as string }
    const order = await app.prisma.salesTransactionOrder.findUniqueOrThrow({ where: { id } })
    const rows = await app.prisma.commissionAllocation.findMany({ where, orderBy: { partyRole: 'asc' } })
    const adjustments = await app.prisma.commissionAdjustment.findMany({ where })
    const entries = rows.map(row => ({ role: row.partyRole, status: row.status, basis: row.basisCents, amount: row.amountCents,
      marked: hasOrderDistributionBasis(row.planSnapshot), adjusted: row.adjustmentCents, balance: row.amountCents - row.adjustmentCents,
      delta: adjustments.filter(a => a.allocationId === row.id && a.sourceReference === reference).reduce((sum, a) => sum + a.amountCents, 0) }))
    const state = { status: order.status, net: order.paidAmountCents - order.refundedAmountCents, entries, adjustments: adjustments.length }
    console.info(step, JSON.stringify(state))
    return state
  }
}

it('分期销售收齐时计提应反映收齐前已成功的部分退款', async () => {
  const record = await sale(10000, await makePlan(0))
  expect(await record('收60元', 'payment', 6000)).toEqual({ status: 'pending_payment', net: 6000, entries: [], adjustments: 0 })
  expect(await record('退10元', 'refund', 1000)).toEqual({ status: 'pending_payment', net: 5000, entries: [], adjustments: 0 })
  const final = await record('再收40元', 'payment', 4000)
  expect(final.net).toBe(9000)
  expect(final.entries).toHaveLength(1)
  expect(final.entries[0]).toMatchObject({ role: 'platform', balance: final.net })
  expect(final.entries[0]).toMatchObject({ basis: 9000, amount: 9000, adjusted: 0 })
})

it('无订单基数标记的1分分润分两次全退应与一次全退一致', async () => {
  const plan = await makePlan(100)
  const split = await sale(100, plan)
  const once = await sale(100, plan)
  const partner = (state: Awaited<ReturnType<typeof split>>) => state.entries.find(entry => entry.role === 'partner')!
  for (const [label, record] of [['分次', split], ['一次', once]] as const) {
    expect(partner(await record(`${label}收100分`, 'payment', 100))).toMatchObject({ marked: false, basis: 100, amount: 1, balance: 1 })
  }
  const first = await split('首退50分', 'refund', 50)
  const second = await split('再退50分', 'refund', 50)
  const full = await once('一次退100分', 'refund', 100)
  expect([first.net, second.net, full.net]).toEqual([50, 0, 0])
  expect(partner(first)).toMatchObject({ delta: 0, balance: 1 })
  expect(partner(full)).toMatchObject({ delta: 1, adjusted: 1, balance: 0 })
  expect(partner(second)).toMatchObject({ delta: 1, adjusted: 1, balance: partner(full).balance })
  expect(first.entries[1]).toMatchObject({ role: 'platform', amount: 99, delta: 49, balance: 50 })
  expect(second.entries[1]).toMatchObject({ role: 'platform', delta: 50, adjusted: 99, balance: 0 })
  expect(full.entries[1]).toMatchObject({ role: 'platform', delta: 99, adjusted: 99, balance: 0 })
})

it('计提前后连续退款及重复流水不重复扣减，排除费用不参与，最终全退各方归零', async () => {
  const record = await sale(120, await makePlan(2500), 20)
  await record('收70分', 'payment', 70)
  expect(await record('计提前退12分并重放', 'refund', 12, true)).toMatchObject({ net: 58, entries: [], adjustments: 0 })
  expect(await record('再退8分', 'refund', 8)).toMatchObject({ net: 50, entries: [], adjustments: 0 })
  const posted = await record('收齐并重放', 'payment', 50, true)
  expect(posted).toMatchObject({ net: 100, adjustments: 0, entries: [
    { role: 'partner', basis: 80, amount: 20 }, { role: 'platform', basis: 80, amount: 60 }
  ] })
  expect(await record('计提后退17分并重放', 'refund', 17, true)).toMatchObject({ net: 83, adjustments: 2,
    entries: [{ delta: 4, balance: 16 }, { delta: 12, balance: 48 }] })
  expect(await record('再退23分', 'refund', 23)).toMatchObject({ net: 60, adjustments: 4,
    entries: [{ delta: 6, balance: 10 }, { delta: 18, balance: 30 }] })
  expect(await record('退清并重放', 'refund', 60, true)).toMatchObject({ status: 'refunded', net: 0, adjustments: 6,
    entries: [{ delta: 10, balance: 0 }, { delta: 30, balance: 0 }] })
})
