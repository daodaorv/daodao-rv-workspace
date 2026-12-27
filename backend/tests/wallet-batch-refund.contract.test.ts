import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { settleOnlineRefund } from '../src/services/online-payment-service.js'
import { consumeWalletCommission, calculateWalletFundingSummary } from '../src/services/wallet-funding-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let authorization: string
let adminId: string
let renterId: string
let planId: string
const vehicleId = `wallet-refund-${randomUUID()}`
const prefix = '/api/admin/v1/commission'
const batches = '/settlement-batches'
const number = () => randomUUID().replaceAll('-', '').slice(0, 28)
async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode, response.body).toBe(200)
  return 'Bearer ' + response.json().data.token
}
beforeAll(async () => {
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(name)
  console.info('钱包专项首写前核名', identity.statusCode, identity.json().data.databaseName)
  authorization = await login('13900000000')
  adminId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id
  renterId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  await app.prisma.vehicle.create({ data: {
    id: vehicleId, storeId: 'store_hz_001', name: '钱包退款测试车', brand: '测试', model: '测试', status: 'offline',
    seats: 4, beds: 2, transmission: '自动', fuelType: '汽油', image: '', images: [], features: [], tags: []
  } })
  planId = (await app.prisma.commissionPlan.create({ data: {
    scopes: { create: { resourceType: 'vehicle', resourceId: vehicleId } },
    planNo: randomUUID(), version: 1, businessType: 'vehicle_rental', status: 'approved', basisType: 'fee_items', participants: [],
    settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', createdById: adminId,
    snapshot: { rentalTerms: { sourceType: 'partner', distributionBasis: 'order_distributable' }, serviceRules: { directBps: 0 } }
  } })).id
})
afterAll(async () => { vi.unstubAllEnvs(); await app?.close() })

async function api(path: string, payload?: Record<string, unknown>, status = 200) {
  const response = await app.inject({ method: payload ? 'POST' : 'GET', url: prefix + path, headers: { authorization }, payload })
  expect(response.statusCode, response.body).toBe(status)
  return response.json().data
}
async function rental(partyId: string) {
  const db = app.prisma
  const store = { id: 'store_hz_001', name: '测试门店', storeType: 'direct', ownerPartnerId: null }
  const startedAt = '2026-11-01T00:00:00Z', endedAt = '2026-11-02T00:00:00Z'
  const order = await db.order.create({ data: {
    orderNo: number(), accountId: renterId, vehicleId, pickupStoreId: store.id, returnStoreId: store.id,
    pickupTime: new Date(startedAt), returnTime: new Date(endedAt), status: 'completed', totalAmount: 100, actualAmount: 100,
    contactName: '测试租客', contactPhone: '', commissionPlanId: planId, commissionPlanVersion: 1,
    attributionSnapshot: { rentalSource: { sourceType: 'partner' }, hostingPickup: { vehicleId, pickup: store, dropoff: store },
      rentalFulfillmentSegments: [{ vehicleId, partyId, startedAt, endedAt, sourceType: 'partner', role: 'vehicle_source', basisPoints: 3300 }] }
  } })
  const allocation = await db.commissionAllocation.create({ data: { orderId: order.id, orderNo: order.orderNo, planId, planVersion: 1, partyId, partyRole: 'user',
      basisCents: 100, amountCents: 33, basisPoints: 3300, status: 'pending_review', feeSnapshot: {}, planSnapshot: { rentalTerms: { distributionBasis: 'order_distributable' } },
      attributionSnapshot: { rentalSource: { sourceType: 'self_operated' } } } })
  expect(allocation.amountCents).toBe(33)
  const payment = await db.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: 'ON' + number(), paymentMethod: 'wechat', amount: 100, status: 'success', paidAt: new Date() } })
  async function notice(amount: number) {
    const refund = await db.paymentRefund.create({ data: { refundNo: 'RF' + number(), paymentId: payment.id, paymentNo: payment.paymentNo,
      orderId: order.id, orderNo: order.orderNo, accountId: renterId, amount, commissionableAmount: amount, reviewedById: adminId,
      refundFeeSnapshot: [{ feeType: 'rental_fee', amountCents: amount }], reason: '合成退款', status: 'processing' } })
    const data = { provider: 'wechat' as const, paymentNo: payment.paymentNo, refundNo: refund.refundNo, amount, channelRefundNo: 'WX' + number(), succeededAt: new Date() }
    return { refund, send: (status: 'SUCCESS' | 'PROCESSING' = 'SUCCESS') => settleOnlineRefund({ ...data, status }) }
  }
  await api('/allocations/' + allocation.id + '/approve', {})
  return { order, allocation, notice }
}

async function reviewedBatch(allocationIds: string[]) {
  const batch = await api(batches, { allocationIds })
  const path = batches + '/' + batch.id
  const approved = await api(path + '/review', { expectedTotalCents: batch.totalCents })
  const paymentReference = 'TEST-' + number()
  return () => app.inject({ method: 'POST', url: prefix + path + '/pay', headers: { authorization }, payload: { expectedTotalCents: approved.totalCents, expectedReviewedAt: approved.reviewedAt, paymentReference, paymentProofAssetIds: [] } })
}

function walletAccount() {
  return app.prisma.account.create({ data: { phone: 'test-' + number(), nickname: '测试用户', passwordHash: 'test', userType: 'user', roles: [] } })
}

async function checkBalance(accountId: string, expected: number) {
  const db = app.prisma
  expect((await db.account.findUniqueOrThrow({ where: { id: accountId } })).balance).toBe(expected)
  expect(await calculateWalletFundingSummary(db, accountId)).toMatchObject({ balance: expected, withdrawableCommission: expected })
}

it('批次分润按原资金批次冲回，重复付款和退款通知不重复记账，余额不足仅记差额', async () => {
  const db = app.prisma
  const account = await walletAccount()
  const accountId = account.id
  const row = await rental(accountId)
  const allocationId = row.allocation.id
  const pay = await reviewedBatch([allocationId])
  const payments = await Promise.all([pay(), pay()])
  expect(payments.map(p => p.statusCode).sort()).toEqual([200, 409])
  await checkBalance(accountId, 33)
  const first = await row.notice(50)
  await first.send()
  expect((await db.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(17)
  await first.send()
  await checkBalance(accountId, 17)
  await db.$transaction(tx => consumeWalletCommission(tx, { accountId: account.id, amount: 12, relatedType: 'test_spend', relatedId: row.order.id, description: '模拟已使用' }))
  await checkBalance(accountId, 5)
  const second = await row.notice(50)
  await second.send()
  await second.send()
  const adjustments = await db.commissionAdjustment.findMany({ where: { allocationId } })
  expect(adjustments).toHaveLength(2)
  const a = adjustments.find(item => item.sourceReference === first.refund.id)
  const b = adjustments.find(item => item.sourceReference === second.refund.id)
  expect(a).toMatchObject({ amountCents: 16, refundBasisCents: 50, status: 'approved' })
  expect(b).toMatchObject({ amountCents: 17, refundBasisCents: 50, status: 'approved', reason: '订单退款，已冲回5分，剩余12分待追偿' })
  expect((await db.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(0)
  await checkBalance(accountId, 0)
  expect(await db.commissionAllocation.findUniqueOrThrow({ where: { id: allocationId } })).toMatchObject({ adjustmentCents: 33, status: 'settled' })
  const lots = await db.walletFundingLot.findMany({ where: { accountId } })
  expect(lots).toMatchObject([{ sourceType: 'commission_allocation', sourceId: allocationId, originalAmount: 33, consumedAmount: 12, remainingAmount: 0, withdrawableAmount: 0, status: 'depleted' }])
  const movements = await db.walletFundingMovement.findMany({ where: { accountId }, orderBy: { id: 'asc' } })
  expect(movements.map(m => [m.lotId, m.movementType, m.amount, m.relatedId])).toEqual([
    [lots[0].id, 'credit', 33, allocationId], [lots[0].id, 'reversal', -16, a!.id],
    [lots[0].id, 'consume', -12, row.order.id], [lots[0].id, 'reversal', -5, b!.id]
  ])
  const entries = await db.walletTransaction.findMany({ where: { accountId }, orderBy: { id: 'asc' } })
  expect(entries.map(t => [t.type, t.amount, t.balanceAfter, t.relatedId])).toEqual([
    ['INCOME', 33, 33, allocationId], ['EXPENSE', 16, 17, a!.id], ['EXPENSE', 5, 0, b!.id]
  ])
})

it('同一批次按各分录净额入账，退款只冲原分录，其他分录资金和可提额不变', async () => {
  const db = app.prisma
  const { id: accountId } = await walletAccount()
  const first = await rental(accountId)
  const other = await rental(accountId)
  await (await first.notice(50)).send()
  const pay = await reviewedBatch([first.allocation.id, other.allocation.id])
  expect((await pay()).statusCode).toBe(200)
  expect((await pay()).statusCode).toBe(409)
  await checkBalance(accountId, 50)
  const lots = await db.walletFundingLot.findMany({ where: { accountId } })
  expect(lots).toHaveLength(2)
  const entries = await db.walletTransaction.findMany({ where: { accountId }, orderBy: { id: 'asc' } })
  expect(entries).toHaveLength(2)
  expect(entries.map(t => t.balanceAfter)).toEqual([entries[0].amount, 50])
  for (const [sourceId, amount] of [[first.allocation.id, 17], [other.allocation.id, 33]] as const) {
    expect(lots.find(lot => lot.sourceId === sourceId)).toMatchObject({ fundingType: 'commission', sourceType: 'commission_allocation', originalAmount: amount, remainingAmount: amount, withdrawableAmount: amount, refundableAmount: 0 })
    expect(entries.find(t => t.relatedId === sourceId)).toMatchObject({ relatedType: 'commission_allocation', type: 'INCOME', amount })
  }
  await (await first.notice(50)).send()
  await checkBalance(accountId, 33)
  const untouched = lots.find(lot => lot.sourceId === other.allocation.id)!
  expect(await db.walletFundingLot.findUniqueOrThrow({ where: { id: untouched.id } })).toEqual(untouched)
  expect(await db.walletFundingMovement.findMany({ where: { lotId: untouched.id } })).toMatchObject([{ movementType: 'credit', amount: 33 }])
  expect(await db.walletTransaction.findMany({ where: { accountId, type: 'EXPENSE' } })).toMatchObject([{ amount: 17, balanceAfter: 33 }])
})
