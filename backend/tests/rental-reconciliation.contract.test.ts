import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { postRentalCommissionAtCompletion, resolveRentalCommissionAtBooking } from '../src/services/rental-commission.js'

let app: Awaited<ReturnType<typeof createApp>>
let authorization: string

beforeAll(async () => {
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  const databaseName = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(databaseName)
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode, login.body).toBe(200)
  authorization = 'Bearer ' + login.json().data.token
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

  it('托管新方案保留合同来源并拒绝方案级固定车主比例或经营方', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const endpoint = '/api/admin/v1/commission/plans'
    const base = {
      planNo: '托管门店测试-' + randomUUID(), businessType: 'vehicle_rental', basisType: 'fee_items',
      participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }],
      settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', refundWindowDays: 0,
      scopes: [{ resourceType: 'vehicle', resourceId: '测试车-' + randomUUID() }],
      rentalTerms: { sourceType: 'hosting', hostingBasis: 'order_distributable' }, serviceRules: { directBps: 1000 }
    }
    const post = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: endpoint, headers: { authorization }, payload })
    const created = await post(base)
    expect(created.statusCode, created.body).toBe(200)
    expect(created.json().data.snapshot.rentalTerms).toEqual(base.rentalTerms)
    const approved = await app.inject({ method: 'POST', url: endpoint + '/' + created.json().data.id + '/approve', headers: { authorization }, payload: { reason: '核对测试托管新方案' } })
    expect(approved.statusCode, approved.body).toBe(200)
    expect((await post({ ...base, rentalTerms: { ...base.rentalTerms, ownerBasisPoints: 7000 } })).statusCode).toBe(400)
    expect((await post({ ...base, participants: [{ partyId: 'platform', role: 'platform', basisPoints: 9000 }, { partyId: 'fixed', role: 'operator', basisPoints: 1000 }] })).statusCode).toBe(400)
    for (const sourceType of ['partner', 'self_operated']) {
      const rentalTerms = { sourceType, distributionBasis: 'order_distributable' }
      expect((await post({ ...base, rentalTerms })).statusCode).toBe(200)
      expect((await post({ ...base, rentalTerms: { sourceType } })).statusCode).toBe(400)
      expect((await post({ ...base, rentalTerms: { ...rentalTerms, ownerBasisPoints: 5000 } })).statusCode).toBe(400)
      expect((await post({ ...base, rentalTerms, participants: [{ partyId: 'platform', role: 'platform', basisPoints: 9000 }, { partyId: 'fixed', role: 'operator', basisPoints: 1000 }] })).statusCode).toBe(400)
    }
  })

  it('按版本删除草稿和未用批准方案，冻结版本停用后可追溯且不再匹配', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const endpoint = '/api/admin/v1/commission/plans'
    const vehicle = await app.prisma.vehicle.findFirstOrThrow({ where: { sourceType: 'self_operated' } })
    const account = await app.prisma.account.findFirstOrThrow({ where: { userType: 'customer' } })
    const planNo = '生命周期-' + randomUUID()
    const makePlan = (version: number, status: string) => app.prisma.commissionPlan.create({ data: {
      planNo, version, businessType: 'vehicle_rental', status, effectiveFrom: new Date(), createdById: account.id,
      basisType: 'fee_items', settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }],
      snapshot: { rentalTerms: { sourceType: 'self_operated', distributionBasis: 'order_distributable' }, serviceRules: { directBps: 0 } }, scopes: { create: { resourceType: 'vehicle', resourceId: vehicle.id } }
    } })
    const remove = (id: string, expectedAction = 'deleted') => app.inject({ method: 'DELETE', url: `${endpoint}/${id}?expectedAction=${expectedAction}`, headers: { authorization } })
    const list = async (status = '') => (await app.inject({ url: `${endpoint}?businessType=vehicle_rental&pageSize=100${status && `&status=${status}`}`, headers: { authorization } })).json().data.items
    const draft = await makePlan(1, 'draft')
    const unused = await makePlan(2, 'approved')
    const used = await makePlan(3, 'approved')
    for (const plan of [draft, unused]) {
      expect((await remove(plan.id)).json().data).toEqual({ action: 'deleted' })
      expect(await app.prisma.commissionPlan.findUnique({ where: { id: plan.id } })).toBeNull()
      expect(await app.prisma.commissionPlanScope.count({ where: { planId: plan.id } })).toBe(0)
    }
    // An unfinished booking can acquire the version after the operator has loaded the list.
    expect(await list()).toContainEqual(expect.objectContaining({ id: used.id, isReferenced: false }))
    const order = await app.prisma.$transaction(async tx => {
      const booking = await resolveRentalCommissionAtBooking(tx, vehicle.id, new Date(), [])
      expect(booking.commissionPlanId).toBe(used.id)
      const store = { id: vehicle.storeId, name: '直营店', storeType: 'direct', ownerPartnerId: null }
      return tx.order.create({ data: { orderNo: randomUUID(), accountId: account.id, vehicleId: vehicle.id, pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId,
        pickupTime: new Date(), returnTime: new Date(), status: 'pending_payment', totalAmount: 1000, actualAmount: 1000, contactName: '测试用户', contactPhone: '',
        commissionPlanId: booking.commissionPlanId, commissionPlanVersion: booking.commissionPlanVersion,
        attributionSnapshot: { rentalSource: { sourceType: 'self_operated' }, hostingPickup: { vehicleId: vehicle.id, pickup: store, dropoff: store },
          rentalFulfillmentSegments: [{ vehicleId: vehicle.id, sourceType: 'self_operated', role: null, partyId: null, startedAt: '2026-11-01T00:00:00Z', endedAt: '2026-11-02T00:00:00Z' }] } } })
    })
    expect(await list()).toContainEqual(expect.objectContaining({ id: used.id, isReferenced: true }))
    expect((await remove(used.id)).statusCode).toBe(409)
    expect((await remove(used.id, 'disabled')).json().data).toEqual({ action: 'disabled' })
    expect(await list()).not.toContainEqual(expect.objectContaining({ id: used.id }))
    expect(await list('disabled')).toContainEqual(expect.objectContaining({ id: used.id, version: 3, snapshot: used.snapshot }))
    expect((await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).commissionPlanId).toBe(used.id)
    const next = await app.prisma.$transaction(tx => resolveRentalCommissionAtBooking(tx, vehicle.id, new Date(), []))
    expect(next.commissionPlanId).not.toBe(used.id)
    await app.prisma.$transaction(async tx => {
      await tx.order.update({ where: { id: order.id }, data: { status: 'completed' } })
      await postRentalCommissionAtCompletion(tx, order.id)
    })
    expect(await app.prisma.commissionAllocation.findMany({ where: { orderId: order.id } })).toContainEqual(expect.objectContaining({ planId: used.id, planVersion: 3, amountCents: 1000 }))
    expect((await remove(used.id)).statusCode).toBe(409)
    expect((await remove(used.id, 'disabled')).json().data).toEqual({ action: 'disabled' })
    expect(await app.prisma.adminAuditLog.count({ where: { targetId: used.id, action: 'commission.plan.disable' } })).toBe(1)
  })

  it('托管车主与直营门店禁止经通用打款路径重复付款', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const prefix = '/api/admin/v1/commission'
    for (const role of ['hosting_owner', 'store']) {
      const partyId = '测试主体-' + randomUUID()
      const allocation = await app.prisma.commissionAllocation.create({ data: {
        orderId: randomUUID(), planId: 'test-plan', planVersion: 1, partyId, partyRole: role,
        basisCents: 10000, amountCents: 1000, basisPoints: 1000, status: 'approved',
        feeSnapshot: { stores: [{ id: partyId, name: '直营测试门店', storeType: 'direct' }] }, planSnapshot: {}
      } })
      const single = await app.inject({ method: 'POST', url: prefix + '/allocations/' + allocation.id + '/settle', headers: { authorization } })
      const batch = await app.inject({ method: 'POST', url: prefix + '/settlement-batches', headers: { authorization }, payload: { allocationIds: [allocation.id] } })
      expect(single.statusCode, single.body).toBe(409)
      expect(batch.statusCode, batch.body).toBe(409)
      expect(await app.prisma.walletTransaction.count({ where: { relatedType: 'commission_allocation', relatedId: allocation.id } })).toBe(0)
    }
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
