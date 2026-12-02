import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let authorization: string

beforeAll(async () => {
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  const databaseName = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(databaseName)
  const account = await app.prisma.account.findFirstOrThrow({
    where: { userType: 'pc_admin', status: 'active', roles: { path: '$[0].code', equals: 'pc_admin' } }
  })
  authorization = 'Bearer ' + app.jwt.sign({ sub: account.id, phone: account.phone, userType: account.userType, roles: [] })
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await app?.close()
})

describe('租赁结算总表', () => {
  const url = '/api/admin/v1/commission/rental-reconciliation'

  it('分润开关关闭时拒绝读取总表', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
    const response = await app.inject({ url, headers: { authorization } })
    expect(response.statusCode).toBe(503)
  })

  it('导出单个带固定科目列的总表，科目筛选不影响导出', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const request = (suffix: string) => app.inject({ url: url + suffix, headers: { authorization } })
    const list = await request('?subject=__nonexistent__')
    expect(list.statusCode).toBe(200)
    expect(list.json().data).toEqual({ items: [], total: 0 })
    const exportWithFilter = await request('/export?subject=__nonexistent__')
    const exportWithoutFilter = await request('/export')
    expect(exportWithFilter.statusCode).toBe(200)
    expect(exportWithFilter.headers['content-disposition']).toContain('attachment')
    expect(exportWithFilter.payload).toBe(exportWithoutFilter.payload)
    expect(exportWithFilter.payload.split('\r\n')[0]).toContain('"托管应付","合作商分润应付","底价应付"')
    expect(exportWithFilter.payload.split('\r\n')[0]).toContain('"门店服务费","异地还车费","保险费"')
  })

  it('按完单冻结快照列出补收费用，并按分录参与方筛选订单', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const prisma = app.prisma
    const account = await prisma.account.findFirstOrThrow({ where: { userType: 'customer' } })
    const vehicle = await prisma.vehicle.findFirstOrThrow()
    const orderNo = '测试完单-' + randomUUID()
    const fee = { id: 'test-route-reprice', feeType: 'cross_store_return_fee', name: '特惠异地还车及调回费用', amountCents: 12345, excludeFromCommission: true }
    const order = await prisma.order.create({ data: {
      orderNo, accountId: account.id, vehicleId: vehicle.id, pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId,
      pickupTime: new Date(), returnTime: new Date(), status: 'completed', actualAmount: 50000, totalAmount: 50000,
      contactName: '测试租客', contactPhone: '', commissionFeeSnapshot: [],
      attributionSnapshot: { rentalSource: { sourceType: 'self_operated' }, rentalCommissionPostedAt: new Date().toISOString() }
    } })
    const partyId = 'test-store-' + randomUUID()
    await prisma.commissionAllocation.create({ data: {
      orderId: order.id, orderNo, planId: 'test-plan', planVersion: 1, partyId, partyRole: 'store',
      basisCents: 50000, basisPoints: 1000, amountCents: 5000, status: 'pending_review',
      feeSnapshot: { orderTotalCents: 62345, distributableCents: 50000, excludedItems: [fee] }, planSnapshot: {}
    } })
    const list = await app.inject({ url: url + '?keyword=' + encodeURIComponent(orderNo), headers: { authorization } })
    expect(list.statusCode, list.body).toBe(200)
    expect(list.json().data.items).toContainEqual(expect.objectContaining({ subjectLabel: fee.name, amountCents: fee.amountCents, inPool: false }))
    const csv = await app.inject({ url: url + '/export?keyword=' + encodeURIComponent(orderNo), headers: { authorization } })
    expect(csv.statusCode).toBe(200)
    expect(csv.payload).toContain('"特惠异地还车及调回费用","123.45","对照","否"')
    const splits = await app.inject({ url: '/api/admin/v1/commission/rental-orders?partyId=' + partyId, headers: { authorization } })
    expect(splits.statusCode, splits.body).toBe(200)
    expect(splits.json().data).toMatchObject({ total: 1, items: [{ id: order.id }] })
  })
})
