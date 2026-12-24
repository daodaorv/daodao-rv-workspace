import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { postRentalCommissionAtCompletion } from '../src/services/rental-commission.js'
import { settleOnlineRefund } from '../src/services/online-payment-service.js'
import { consumeWalletCommission } from '../src/services/wallet-funding-service.js'

import { memoryOss } from './fixtures/oss-config-mock.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let app: Awaited<ReturnType<typeof createApp>>
let authorization: string
let adminId: string
let renterId: string
const planId = randomUUID()
const offerIds: string[] = []
let identityVerified = false
const prefix = '/api/admin/v1/commission'
const batches = '/settlement-batches'
const number = () => randomUUID().replaceAll('-', '').slice(0, 28)
async function login(phone: string, remoteAddress = '127.0.0.1') {
  const response = await app.inject({ remoteAddress, method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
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
  identityVerified = true
  console.info('租赁核名', name)
  authorization = await login('13900000000')
  adminId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })).id
  renterId = (await app.prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  await app.prisma.commissionPlan.create({ data: {
    id: planId, scopes: { create: { resourceType: 'vehicle', resourceId: 'vehicle_001' } },
    planNo: randomUUID(), version: 1, businessType: 'vehicle_rental', status: 'approved', basisType: 'fee_items', participants: [],
    settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', createdById: adminId,
    snapshot: { rentalTerms: { sourceType: 'partner', distributionBasis: 'order_distributable' }, serviceRules: { directBps: 0 } }
  } })
})
afterAll(async () => {
  try {
    // 合同测试共用隔离库，即使用例或准备步骤失败也只清理本方案的订单、关联记录和自建特惠。
    if (identityVerified) await app.prisma.$transaction(async tx => {
      const orders = await tx.order.findMany({ where: { commissionPlanId: planId }, select: { id: true } })
      const orderId = { in: orders.map(row => row.id) }
      const allocations = await tx.commissionAllocation.findMany({ where: { orderId, planId }, select: { settlementBatchId: true } })
      const batchIds = allocations.flatMap(row => row.settlementBatchId ? [row.settlementBatchId] : [])
      await tx.commissionAdjustment.deleteMany({ where: { orderId } })
      await tx.commissionAllocation.deleteMany({ where: { orderId, planId } })
      await tx.commissionSettlementBatch.deleteMany({ where: { id: { in: batchIds } } })
      await tx.fileAsset.deleteMany({ where: { kind: { in: batchIds.map(id => 'commission-settlement-' + id) } } })
      await tx.financialPostingLedger.deleteMany({ where: { orderId } })
      await tx.orderStatusLog.deleteMany({ where: { orderId } })
      await tx.paymentRefund.deleteMany({ where: { orderId } })
      await tx.payment.deleteMany({ where: { orderId } })
      await tx.order.deleteMany({ where: { id: orderId, commissionPlanId: planId } })
      await tx.specialOfferProduct.deleteMany({ where: { id: { in: offerIds } } })
      await tx.commissionPlanScope.deleteMany({ where: { planId } })
      await tx.commissionPlan.deleteMany({ where: { id: planId } })
    })
  } finally {
    vi.unstubAllEnvs()
    await app?.close()
  }
})

async function bankPartner() {
  return app.prisma.cooperationPartner.create({ data: {
    partnerNo: randomUUID(), name: '合成供车方', entityType: 'company', entityName: '合成主体', contactName: '测试', contactPhone: '测试',
    status: 'active', createdById: adminId, updatedById: adminId,
    settlementAccounts: { create: { accountType: 'bank', accountName: '合成主体', accountNumber: 'TEST-' + number(), bankName: '模拟银行', isDefault: true } }
  } })
}
async function api(path: string, payload?: Record<string, unknown>, status = 200) {
  const response = await app.inject({ method: payload ? 'POST' : 'GET', url: prefix + path, headers: { authorization }, payload })
  expect(response.statusCode, response.body).toBe(status)
  return response.json().data
}
async function approvedRental(partyId: string, special = false, wallet = false, bankRefund = false) {
  const db = app.prisma
  const store = { id: 'store_hz_001', name: '测试门店', storeType: 'direct', ownerPartnerId: null }
  const vehicleId = 'vehicle_001'
  const offer = special ? await db.specialOfferProduct.create({ data: { id: randomUUID(), vehicleId, pickupStoreId: store.id,
    packagePriceCents: 100, rentalDays: 1, totalQuota: 1, availableStartDate: '2026-11-01', availableEndDate: '2026-11-02', active: false } }) : null
  if (offer) offerIds.push(offer.id)
  const startedAt = '2026-11-01T00:00:00Z', endedAt = '2026-11-02T00:00:00Z'
  const order = await db.order.create({ data: {
    orderNo: number(), accountId: renterId, vehicleId, pickupStoreId: store.id, returnStoreId: store.id, specialOfferId: offer?.id,
    pickupTime: new Date(startedAt), returnTime: new Date(endedAt), status: 'completed', totalAmount: 100, actualAmount: 100,
    ...(bankRefund ? { commissionFeeSnapshot: [rentFee] } : {}),
    contactName: '测试租客', contactPhone: '', commissionPlanId: planId, commissionPlanVersion: 1,
    attributionSnapshot: { rentalSource: { sourceType: 'partner' }, hostingPickup: { vehicleId, pickup: store, dropoff: store },
      rentalFulfillmentSegments: [{ vehicleId, partyId, startedAt, endedAt, sourceType: 'partner', role: 'vehicle_source', basisPoints: 3300 }] }
  } })
  if (wallet) {
    await db.commissionAllocation.create({ data: { orderId: order.id, orderNo: order.orderNo, planId, planVersion: 1, partyId, partyRole: 'user',
      basisCents: 100, amountCents: 33, basisPoints: 3300, status: 'pending_review', feeSnapshot: {}, planSnapshot: { rentalTerms: { distributionBasis: 'order_distributable' } },
      attributionSnapshot: { rentalSource: { sourceType: 'self_operated' } } } })
  } else await db.$transaction(tx => postRentalCommissionAtCompletion(tx, order.id))
  const allocation = await db.commissionAllocation.findFirstOrThrow({ where: { orderId: order.id, partyId } })
  expect(allocation.amountCents).toBe(33)
  const payment = await db.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: 'ON' + number(), paymentMethod: bankRefund ? 'bank_transfer' : 'wechat', amount: 100, status: 'success', paidAt: new Date() } })
  async function notice(amount: number) {
    const refund = await db.paymentRefund.create({ data: { refundNo: 'RF' + number(), paymentId: payment.id, paymentNo: payment.paymentNo,
      orderId: order.id, orderNo: order.orderNo, accountId: renterId, amount, commissionableAmount: amount, reviewedById: adminId,
      refundFeeSnapshot: [{ feeType: 'rental_fee', amountCents: amount }], reason: '合成退款', status: 'processing' } })
    const data = { provider: 'wechat' as const, paymentNo: payment.paymentNo, refundNo: refund.refundNo, amount, channelRefundNo: 'WX' + number(), succeededAt: new Date() }
    return { refund, data, send: (status: 'SUCCESS' | 'PROCESSING' = 'SUCCESS') => settleOnlineRefund({ ...data, status }) }
  }
  await api('/allocations/' + allocation.id + '/approve', {})
  return { order, allocation, notice }
}
async function rental(partyId: string, special = false, wallet = false, bankRefund = false) {
  const db = app.prisma
  const { order, allocation, notice } = await approvedRental(partyId, special, wallet, bankRefund)
  const batch = await api(batches, { allocationIds: [allocation.id] })
  const path = batches + '/' + batch.id
  let approval = batch
  const review = async (expectedTotalCents = batch.totalCents) => {
    approval = await api(path + '/review', { expectedTotalCents })
    return approval
  }
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  const pay = () => app.inject({ method: 'POST', url: prefix + path + '/pay', headers: { authorization }, payload: {
    expectedTotalCents: approval.totalCents, expectedReviewedAt: approval.reviewedAt,
    paymentReference: 'TEST-' + number(), paymentProofAssetIds: wallet ? [] : [proof.id]
  } })
  return { order, allocation, batch, path, review, pay, notice, proof }
}

it('普通、特惠租赁按每次净冲减登记，零额、重复和并发不多记，筛选合计覆盖全部分页', async () => {
  const partner = await bankPartner()
  for (const special of [false, true]) {
    const row = await rental(partner.id, special)
    expect(Boolean(row.order.specialOfferId)).toBe(special)
    await row.review()
    const paid = await row.pay()
    expect(paid.statusCode, paid.body).toBe(200)
    const tiny = await row.notice(1)
    await tiny.send()
    const first = await row.notice(49)
    await first.send('PROCESSING')
    expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 0, pendingRecoveries: [] })
    await Promise.all([first.send(), first.send()])
    expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 16 })
    const second = await row.notice(50)
    await Promise.all([second.send(), first.send()])
    const detail = await api(row.path)
    expect(detail).toMatchObject({ status: 'paid', totalCents: 33, pendingRecoveryCents: 33, paymentReference: paid.json().data.paymentReference })
    expect(detail.pendingRecoveries).toHaveLength(2)
    for (const [refund, amountCents] of [[first.refund, 16], [second.refund, 17]] as const) {
      expect(detail.pendingRecoveries).toContainEqual(expect.objectContaining({ refundId: refund.id, refundNo: refund.refundNo,
        orderNo: row.order.orderNo, orderId: row.order.id, partyId: partner.id, partyRole: 'vehicle_source', allocationId: row.allocation.id, settlementBatchId: row.batch.id, amountCents }))
    }
    const adjustments = await app.prisma.commissionAdjustment.findMany({ where: { allocationId: row.allocation.id } })
    expect(adjustments).toHaveLength(3)
    expect(adjustments.find(a => a.sourceReference === tiny.refund.id)).toMatchObject({ amountCents: 0, pendingRecoveryCents: null, recoveryBatchId: null })
    expect(await app.prisma.walletTransaction.count({ where: { relatedId: { in: [row.allocation.id, ...adjustments.map(a => a.id)] } } })).toBe(0)
    expect(await app.prisma.financialPostingLedger.count({ where: { orderId: row.order.id } })).toBe(3)
  }
  const filter = batches + '?partyId=' + partner.id + '&partyRole=vehicle_source&status=paid&pageSize=1'
  const pages = await Promise.all([1, 2, 3].map(page => api(filter + '&page=' + page)))
  for (const page of pages) expect(page).toMatchObject({ total: 2, pendingRecoveryTotalCents: 66 })
  expect(pages[0].items[0].id).not.toBe(pages[1].items[0].id)
  expect(pages[0].items[0].pendingRecoveryCents).toBe(33)
  expect(pages[2].items).toEqual([])
  expect(await api(filter + '&to=2000-01-01')).toMatchObject({ items: [], pendingRecoveryTotalCents: 0 })
})

it('草稿、已复核未付款均无追偿，付款与退款并发按分录锁决定结果', async () => {
  const partner = await bankPartner()
  const unpaid = await rental(partner.id)
  await (await unpaid.notice(50)).send()
  await unpaid.review(17)
  await (await unpaid.notice(50)).send()
  expect((await unpaid.pay()).statusCode).toBe(409)
  expect(await api(unpaid.path)).toMatchObject({ status: 'no_payment_required', totalCents: 0, paidAt: null, pendingRecoveryCents: 0, pendingRecoveries: [] })
  const row = await rental(partner.id)
  await row.review()
  const event = await row.notice(100)
  const [paid] = await Promise.all([row.pay(), event.send()])
  expect([200, 409]).toContain(paid.statusCode)
  const detail = await api(row.path)
  expect(detail.status).toBe(paid.statusCode === 200 ? 'paid' : 'no_payment_required')
  expect(detail.totalCents).toBe(paid.statusCode === 200 ? 33 : 0)
  expect(detail.pendingRecoveryCents).toBe(paid.statusCode === 200 ? 33 : 0)
  expect(detail.allocations[0].adjustmentCents).toBe(33)
})

it('钱包批次即使登记流水也不产生银行追偿', async () => {
  const account = await app.prisma.account.create({ data: { phone: 'test-' + number(), nickname: '测试钱包', passwordHash: 'test', userType: 'user', roles: [] } })
  const row = await rental(account.id, false, true)
  await row.review()
  expect((await row.pay()).statusCode).toBe(200)
  await (await row.notice(50)).send()
  expect(await api(row.path)).toMatchObject({ status: 'paid', pendingRecoveryCents: 0, pendingRecoveries: [] })
  expect(await app.prisma.commissionAdjustment.findFirstOrThrow({ where: { allocationId: row.allocation.id } })).toMatchObject({ amountCents: 16, recoveryBatchId: null, pendingRecoveryCents: null })
})

it('单条钱包按原资金批次追回，不足部分也不进银行追偿', async () => {
  const db = app.prisma
  const account = await db.account.create({ data: { phone: 'test-' + number(), nickname: '测试用户', passwordHash: 'test', userType: 'user', roles: [] } })
  const row = await approvedRental(account.id, false, true)
  await api('/allocations/' + row.allocation.id + '/settle', {})
  await (await row.notice(50)).send()
  expect((await db.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(17)
  await db.$transaction(tx => consumeWalletCommission(tx, { accountId: account.id, amount: 12, relatedType: 'test_spend', relatedId: row.order.id, description: '模拟已使用' }))
  await (await row.notice(50)).send()
  const adjustments = await db.commissionAdjustment.findMany({ where: { allocationId: row.allocation.id } })
  expect(adjustments.some(row => row.reason.includes('剩余12分待追偿'))).toBe(true)
  expect((await db.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(0)
  expect(adjustments).toHaveLength(2)
  expect(adjustments.every(a => a.pendingRecoveryCents === null && a.recoveryBatchId === null)).toBe(true)
})

it('平台权限、分润开关和参数校验覆盖批次及详情', async () => {
  const admin = await app.prisma.account.findUniqueOrThrow({ where: { id: adminId } })
  const row = await rental((await bankPartner()).id)
  for (const staffScope of ['store', 'headquarters']) {
    const phone = '139' + randomInt(10000000, 99999999)
    await app.prisma.account.create({ data: { phone, passwordHash: admin.passwordHash, nickname: '测试人员', userType: 'staff', staffScope,
      roles: staffScope === 'store' ? [{ id: 1, code: 'store_operator', name: '门店运营', type: 'admin' }] : [],
      ...(staffScope === 'store' ? { staffStores: { create: { storeId: row.order.pickupStoreId } } } : {}) } })
    const headers = { authorization: await login(phone) }
    if (staffScope === 'store') expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId: row.order.pickupStoreId } })).statusCode).toBe(200)
    for (const path of [batches, row.path]) {
      expect((await app.inject({ url: prefix + path })).statusCode).toBe(401)
      expect((await app.inject({ url: prefix + path, headers })).statusCode).toBe(403)
    }
  }
  await api(batches + '?pageSize=101', undefined, 400)
  await api(batches + '/missing', undefined, 404)
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
  try { for (const path of [batches, row.path]) await api(path, undefined, 503) }
  finally { vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true') }
})

it('付款前冲减不追溯，付款后两笔并发退款仅追实际净付额', async () => {
  const partner = await bankPartner()
  const row = await approvedRental(partner.id)
  const prior = await row.notice(40)
  await prior.send()
  const batch = await api(batches, { allocationIds: [row.allocation.id] })
  expect(batch.totalCents).toBe(20)
  const path = batches + '/' + batch.id
  const approved = await api(path + '/review', { expectedTotalCents: batch.totalCents })
  const proof = await app.prisma.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  await api(path + '/pay', { expectedTotalCents: approved.totalCents, expectedReviewedAt: approved.reviewedAt, paymentReference: 'TEST-' + number(), paymentProofAssetIds: [proof.id] })
  const a = await row.notice(30), b = await row.notice(30)
  await Promise.all([a.send(), b.send(), prior.send()])
  const detail = await api(path)
  expect(detail.pendingRecoveryCents).toBe(20)
  expect(detail.pendingRecoveries).toHaveLength(2)
  expect(detail.pendingRecoveries).not.toContainEqual(expect.objectContaining({ refundId: prior.refund.id }))
  expect(await app.prisma.commissionAdjustment.findFirstOrThrow({ where: { allocationId: row.allocation.id, sourceReference: prior.refund.id } })).toMatchObject({ amountCents: 13, pendingRecoveryCents: null })
})

it('只有已付状态和时间而无付款凭证时不登记', async () => {
  const row = await rental((await bankPartner()).id)
  await app.prisma.commissionSettlementBatch.update({ where: { id: row.batch.id }, data: { status: 'paid', paidAt: new Date() } })
  await app.prisma.commissionAllocation.update({ where: { id: row.allocation.id }, data: { status: 'settled', settledAt: new Date() } })
  await (await row.notice(100)).send()
  expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 0, pendingRecoveries: [] })
})

it('退款事务末尾失败时待追偿与冲减一起回滚，重试只登记一次', async () => {
  const row = await rental((await bankPartner()).id)
  await row.review()
  expect((await row.pay()).statusCode).toBe(200)
  const event = await row.notice(100)
  await expect(settleOnlineRefund({ ...event.data, status: 'SUCCESS' }, 'notice', {
    auditResult: async tx => {
      expect(await tx.commissionAdjustment.count({ where: { recoveryBatchId: row.batch.id } })).toBe(1)
      throw new Error('模拟事务失败')
    }
  })).rejects.toThrow('模拟事务失败')
  expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 0, pendingRecoveries: [], allocations: [{ adjustmentCents: 0 }] })
  expect((await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: event.refund.id } })).status).toBe('processing')
  await event.send()
  expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 33, pendingRecoveries: [{ refundNo: event.refund.refundNo }] })
})

it('财务原账户退款审核成功才登记，各银行主体分别按本次净冲减计入原批次', async () => {
  const row = await rental((await bankPartner()).id, true)
  await row.review()
  expect((await row.pay()).statusCode).toBe(200)
  const db = app.prisma
  const partner = await bankPartner()
  const other = await db.commissionAllocation.create({ data: {
    orderId: row.order.id, orderNo: row.order.orderNo, planId, planVersion: 1, partyId: partner.id, partyRole: 'store',
    amountCents: 11, basisCents: 100, basisPoints: 1100, status: 'approved', feeSnapshot: {},
    planSnapshot: { rentalTerms: { distributionBasis: 'order_distributable' } }, attributionSnapshot: { rentalSource: { sourceType: 'partner' } }
  } })
  await db.commissionAllocation.updateMany({ where: { orderId: row.order.id, partyRole: 'platform' }, data: { amountCents: { decrement: 11 } } })
  const batch = await api(batches, { allocationIds: [other.id] })
  const path = batches + '/' + batch.id
  const approved = await api(path + '/review', { expectedTotalCents: batch.totalCents })
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/other.pdf', filename: 'other.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  await api(path + '/pay', { expectedTotalCents: approved.totalCents, expectedReviewedAt: approved.reviewedAt, paymentReference: 'TEST-' + number(), paymentProofAssetIds: [proof.id] })
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: row.order.id } })
  await db.payment.update({ where: { id: payment.id }, data: { paymentMethod: 'bank_transfer' } })
  const fee = { id: 'rent', feeType: 'rental_fee', name: '租金', amountCents: 100, excludeFromCommission: false }
  await db.order.update({ where: { id: row.order.id }, data: { commissionFeeSnapshot: [fee] } })
  const url = '/api/admin/v1/finance/refunds'
  const created = await app.inject({ method: 'POST', url, headers: { authorization }, payload: {
    paymentNo: payment.paymentNo, amount: 0.5, reason: '合成原路退款', feeItems: [{ ...fee, amountCents: 50 }], secondConfirmText: '确认创建退款单'
  } })
  expect(created.statusCode, created.body).toBe(200)
  const refund = created.json().data
  expect((await api(path)).pendingRecoveryCents).toBe(0)
  const reviewed = await app.inject({ method: 'PATCH', url: url + '/' + refund.id + '/review', headers: { authorization }, payload: {
    action: 'approve', bankRefundReference: 'TEST-' + number(), secondConfirmText: '确认通过退款审核'
  } })
  expect(reviewed.statusCode, reviewed.body).toBe(200)
  expect(reviewed.json().data.status).toBe('succeeded')
  expect(await api(path)).toMatchObject({ pendingRecoveryCents: 5, pendingRecoveries: [{ partyId: partner.id, refundNo: refund.refundNo, amountCents: 5 }] })
  expect(await api(row.path)).toMatchObject({ pendingRecoveryCents: 16, pendingRecoveries: [{ partyId: row.allocation.partyId, refundNo: refund.refundNo, amountCents: 16 }] })
  expect(await db.commissionAdjustment.count({ where: { orderId: row.order.id, pendingRecoveryCents: { not: null } } })).toBe(2)
})

const rentFee = { id: 'rent', feeType: 'rental_fee', name: '租金', amountCents: 100, excludeFromCommission: false }

it('未付批次对照：无退款时银行凭证仅可付款一次', async () => {
  const row = await rental((await bankPartner()).id, false, false, true)
  await row.review()
  const paid = await row.pay()
  expect(paid.statusCode, paid.body).toBe(200)
  expect((await row.pay()).statusCode).toBe(409)
  const detail = await api(row.path)
  console.info('付款对照', detail.id, detail.partyId, detail.status, detail.totalCents, detail.reviewedAt, detail.paidAt)
  expect(detail).toMatchObject({ status: 'paid', totalCents: 33, paidAt: expect.any(String), pendingRecoveryCents: 0,
    allocations: [{ id: row.allocation.id, status: 'settled', settledAt: expect.any(String) }] })
  expect(await app.prisma.adminAuditLog.count({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.pay' } })).toBe(1)
})

for (const special of [false, true]) it.each([['draft', 50], ['draft', 100], ['approved', 50], ['approved', 100]] as const)(
  (special ? '特惠' : '普通') + '未付批次 %s 退款 %i 分后不得付旧额，余额可结清', async (stage, cents) => {
    const partner = await bankPartner()
    const row = await rental(partner.id, special, false, true)
    if (stage === 'approved') await row.review()
    expect(await api(row.path)).toMatchObject({ status: stage, totalCents: 33, paidAt: null })
    const db = app.prisma
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: row.order.id } })
    const url = '/api/admin/v1/finance/refunds'
    const created = await app.inject({ method: 'POST', url, headers: { authorization }, payload: {
      paymentNo: payment.paymentNo, amount: cents / 100, reason: '合成未付批次退款', feeItems: [{ ...rentFee, amountCents: cents }], secondConfirmText: '确认创建退款单'
    } })
    expect(created.statusCode, created.body).toBe(200)
    const refund = created.json().data
    const reviewed = await app.inject({ method: 'PATCH', url: `${url}/${refund.id}/review`, headers: { authorization }, payload: {
      action: 'approve', bankRefundReference: 'TEST-' + number(), secondConfirmText: '确认通过退款审核'
    } })
    expect(reviewed.statusCode, reviewed.body).toBe(200)
    expect(reviewed.json().data.status).toBe('succeeded')
    const net = cents === 50 ? 17 : 0
    const allocation = await db.commissionAllocation.findUniqueOrThrow({ where: { id: row.allocation.id } })
    const adjustments = await db.commissionAdjustment.findMany({ where: { allocationId: allocation.id } })
    expect.soft(adjustments).toMatchObject([{ sourceReference: refund.id, amountCents: 33 - net, recoveryBatchId: null, pendingRecoveryCents: null }])
    expect.soft(allocation.amountCents - allocation.adjustmentCents).toBe(net)
    const changed = await api(row.path)
    expect.soft(changed).toMatchObject({ statementNo: row.batch.statementNo, totalCents: net, paidAt: null, paymentReference: null,
      allocations: [{ id: allocation.id, settlementBatchId: row.batch.id, adjustmentCents: 33 - net, settledAt: null }] })
    const status = net ? 'draft' : 'no_payment_required'
    expect(changed).toMatchObject({ status, reviewedAt: null, reviewedById: null, pendingRecoveryCents: 0, pendingRecoveries: [] })
    const history = await db.adminAuditLog.findMany({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.refund' } })
    expect(history).toMatchObject([{ before: { status: stage, totalCents: 33, reviewedAt: stage === 'approved' ? expect.any(String) : null },
      after: { status, totalCents: net, refundId: refund.id } }])
    const phone = '139' + randomInt(10000000, 99999999)
    const admin = await db.account.findUniqueOrThrow({ where: { id: adminId } })
    const account = await db.account.create({ data: { phone, nickname: '合成合作方', userType: 'user', roles: [], passwordHash: admin.passwordHash } })
    await db.cooperationPartnerAccountBinding.create({ data: { accountId: account.id, partnerId: partner.id, createdById: adminId, updatedById: adminId } })
    // 合作方查询与平台管理员使用独立的合成客户端。
    const token = await login(phone, special ? '192.0.2.31' : '192.0.2.30')
    const mine = async (suffix: string) => {
      const response = await app.inject({ url: '/api/v1/commission/my-settlement-batches' + suffix, headers: { authorization: token } })
      expect(response.statusCode, response.body).toBe(200)
      const data = response.json().data
      expect(response.body).not.toMatch(/pendingRecover|settlementAccount|reviewedById|paymentProofAssetIds/)
      return data
    }
    const summary = { id: row.batch.id, statementNo: row.batch.statementNo, status, totalCents: net, paidAt: null, paymentReference: null }
    expect(await api(`${batches}?partyId=${partner.id}&status=${status}`)).toMatchObject({ total: 1, items: [summary], pendingRecoveryTotalCents: 0 })
    expect(await mine(`?status=${status}&partyRole=vehicle_source`)).toMatchObject({ total: 1, items: [summary] })
    expect(await mine('/' + row.batch.id)).toMatchObject({ ...summary, allocations: [{ id: allocation.id, adjustmentCents: 33 - net, settledAt: null }] })
    for (const excluded of net ? ['approved', 'no_payment_required'] : ['draft', 'approved', 'paid']) {
      expect((await api(`${batches}?partyId=${partner.id}&status=${excluded}`)).total).toBe(0)
      expect((await mine(`?status=${excluded}`)).total).toBe(0)
    }
    if (!net) await api(row.path + '/review', { expectedTotalCents: 33 }, 409)
    expect(await db.adminAuditLog.count({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.review' } })).toBe(stage === 'approved' ? 1 : 0)
    const old = await row.pay()
    const retry = await row.pay()
    const rebuild = await app.inject({ method: 'POST', url: prefix + batches, headers: { authorization }, payload: { allocationIds: [allocation.id] } })
    const direct = await app.inject({ method: 'POST', url: `${prefix}/allocations/${allocation.id}/settle`, headers: { authorization }, payload: {} })
    console.info('退款后', stage, cents, partner.id, allocation.status, allocation.settlementBatchId, allocation.settledAt, net,
      ...[old, retry, rebuild, direct].map(r => [r.statusCode, r.json().message]))
    expect.soft(old.statusCode).toBe(409)
    expect.soft(retry.statusCode).toBe(409)
    expect.soft(direct.statusCode).toBe(409)
    expect.soft(rebuild.statusCode).toBe(409)
    if (net) {
      const approved = await row.review(net)
      expect(approved).toMatchObject({ id: row.batch.id, status: 'approved', totalCents: net, reviewedAt: expect.any(String) })
      const paidOnce = await row.pay()
      expect(paidOnce.statusCode, paidOnce.body).toBe(200)
      expect((await row.pay()).statusCode).toBe(409)
      expect(await db.adminAuditLog.count({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.review' } })).toBe(stage === 'approved' ? 2 : 1)
    }
    const detail = await api(row.path)
    expect(await mine('/' + row.batch.id)).toMatchObject({ id: row.batch.id, status: detail.status, totalCents: detail.totalCents, paidAt: detail.paidAt })
    const list = await api(`${batches}?partyId=${partner.id}`)
    const records = await db.commissionSettlementBatch.findMany({ where: { partyId: partner.id } })
    const paid = records.filter(item => item.status === 'paid')
    const active = records.filter(item => ['draft', 'approved'].includes(item.status))
    const audit = await db.adminAuditLog.count({ where: { targetId: { in: records.map(item => item.id) }, action: 'commission.settlement_batch.pay' } })
    console.info('批次汇总', stage, cents, detail.status, detail.totalCents, detail.paidAt, list.pendingRecoveryTotalCents, audit, list.items[0]._count)
    expect.soft(detail).toMatchObject({ paidAt: net ? expect.any(String) : null, paymentReference: net ? expect.any(String) : null, pendingRecoveryCents: 0, pendingRecoveries: [] })
    expect.soft(list.pendingRecoveryTotalCents).toBe(0)
    expect.soft(list.items.find((item: { id: string }) => item.id === row.batch.id)).toMatchObject({ totalCents: detail.totalCents, pendingRecoveryCents: 0 })
    expect.soft(audit).toBe(paid.length)
    expect.soft(paid.map(item => item.totalCents)).toEqual(net ? [net] : [])
    expect.soft(active.reduce((sum, item) => sum + item.totalCents, 0), '结清后不应残留原额待付批次').toBe(0)
  })

it('同批普通和特惠并发退款、重复通知后仅重审净额，零额分录不记付款', async () => {
  const partner = await bankPartner()
  const a = await approvedRental(partner.id)
  const b = await approvedRental(partner.id, true)
  const batch = await api(batches, { allocationIds: [a.allocation.id, b.allocation.id] })
  const path = batches + '/' + batch.id
  expect(batch.totalCents).toBe(66)
  const original = await api(path + '/review', { expectedTotalCents: 66 })
  const first = await a.notice(100), second = await b.notice(50)
  await Promise.all([first.send(), second.send()])
  const detail = await api(path)
  expect(detail).toMatchObject({ status: 'draft', totalCents: 17, paidAt: null, reviewedAt: null, pendingRecoveryCents: 0 })
  expect(detail.allocations).toHaveLength(2)
  const list = await api(`${batches}?partyId=${partner.id}`)
  expect(list).toMatchObject({ total: 1, pendingRecoveryTotalCents: 0, items: [{ totalCents: 17, status: 'draft', _count: { allocations: 2 } }] })
  await api(path + '/pay', { expectedTotalCents: 66, expectedReviewedAt: original.reviewedAt, paymentReference: 'TEST-' + number() }, 409)
  const approved = await api(path + '/review', { expectedTotalCents: 17 })
  await Promise.all([first.send(), second.send()])
  expect(await api(path)).toMatchObject({ status: 'approved', totalCents: 17 })
  const db = app.prisma
  expect(await db.commissionAdjustment.count({ where: { allocationId: { in: [a.allocation.id, b.allocation.id] } } })).toBe(2)
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  const payload = { expectedTotalCents: 17, expectedReviewedAt: approved.reviewedAt, paymentReference: 'TEST-' + number(), paymentProofAssetIds: [proof.id] }
  const paid = await api(path + '/pay', payload)
  await api(path + '/pay', payload, 409)
  expect(paid).toMatchObject({ status: 'paid', totalCents: 17 })
  expect(paid.allocations).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: a.allocation.id, adjustmentCents: 33, settledAt: null }),
    expect.objectContaining({ id: b.allocation.id, adjustmentCents: 16, status: 'settled', settledAt: paid.paidAt })
  ]))
})

it('部分退款和付款竞态只允许旧额先付后追偿或退款先行后重审', async () => {
  const row = await rental((await bankPartner()).id, true)
  await row.review()
  const event = await row.notice(50)
  const [result] = await Promise.all([row.pay(), event.send()])
  expect([200, 409]).toContain(result.statusCode)
  const paidFirst = result.statusCode === 200
  const detail = await api(row.path)
  expect(detail).toMatchObject({ status: paidFirst ? 'paid' : 'draft', totalCents: paidFirst ? 33 : 17,
    pendingRecoveryCents: paidFirst ? 16 : 0, allocations: [{ adjustmentCents: 16 }] })
  if (!paidFirst) {
    await row.review(17)
    expect((await row.pay()).statusCode).toBe(200)
  }
  expect((await row.pay()).statusCode).toBe(409)
  expect(await app.prisma.adminAuditLog.count({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.pay' } })).toBe(1)
})

it('未付已复核批次的零分冲减不撤销审批，重复成功通知不二次扣减', async () => {
  const row = await rental((await bankPartner()).id)
  const approved = await row.review()
  const tiny = await row.notice(1)
  await tiny.send('PROCESSING')
  await tiny.send()
  await tiny.send()
  expect(await api(row.path)).toMatchObject({ totalCents: 33, status: 'approved', reviewedAt: approved.reviewedAt,
    allocations: [{ adjustmentCents: 0 }], pendingRecoveryCents: 0 })
  expect(await app.prisma.commissionAdjustment.count({ where: { allocationId: row.allocation.id, sourceReference: tiny.refund.id } })).toBe(1)
  expect((await row.pay()).statusCode).toBe(200)
})

const conflictMessage = '结算单状态或金额已变化，请刷新后核对'
function batchWrite(path: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: prefix + path, headers: { authorization }, payload })
}
function uploadProof(path: string) {
  const boundary = 'commission-proof-test'
  return app.inject({ method: 'POST', url: prefix + path + '/payment-proofs',
    headers: { authorization, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`),
      Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'), Buffer.from(`\r\n--${boundary}--\r\n`)]) })
}
async function writeSnapshot(id: string) {
  const db = app.prisma
  return {
    batch: await db.commissionSettlementBatch.findUniqueOrThrow({ where: { id }, include: { allocations: true } }),
    audits: await db.adminAuditLog.count({ where: { targetId: id } }),
    assets: await db.fileAsset.count({ where: { kind: 'commission-settlement-' + id } }),
    keys: memoryOss.keys()
  }
}
it('所见净额由33变17，旧复核和缺参均不产生审批', async () => {
  const row = await rental((await bankPartner()).id)
  await (await row.notice(50)).send()
  const before = await writeSnapshot(row.batch.id)
  for (const body of [{ expectedTotalCents: 33 }, {}]) {
    const response = await batchWrite(row.path + '/review', body)
    expect(response.statusCode).toBe(409)
    expect(response.json().message).toBe(conflictMessage)
    expect(await writeSnapshot(row.batch.id)).toEqual(before)
  }
  const accepted = await row.review(17)
  expect(accepted).toMatchObject({ totalCents: 17, status: 'approved' })
  const approved = await writeSnapshot(row.batch.id)
  expect((await batchWrite(row.path + '/review', { expectedTotalCents: 17 })).statusCode).toBe(409)
  expect(await writeSnapshot(row.batch.id)).toEqual(approved)
})
it('所见净额与审批版本必须同时匹配，原样重放旧付款无副作用', async () => {
  const row = await rental((await bankPartner()).id, true)
  const old = await row.review()
  const payment = { paymentReference: 'TEST-' + number(), paymentProofAssetIds: [row.proof.id] }
  const stale = { ...payment, expectedTotalCents: 33, expectedReviewedAt: old.reviewedAt }
  const pay = (body: Record<string, unknown>) => batchWrite(row.path + '/pay', body)
  await (await row.notice(50)).send()
  expect((await pay(stale)).statusCode).toBe(409)
  const current = await row.review(17)
  const fresh = { ...payment, expectedTotalCents: 17, expectedReviewedAt: current.reviewedAt }
  const before = await writeSnapshot(row.batch.id)
  expect(current.reviewedAt).not.toBe(old.reviewedAt)
  for (const body of [stale, { ...fresh, expectedReviewedAt: old.reviewedAt }, { ...fresh, expectedTotalCents: 33 },
    payment, { ...payment, expectedTotalCents: 17 }, { ...payment, expectedReviewedAt: current.reviewedAt }]) {
    const response = await pay(body)
    expect(response.statusCode, response.body).toBe(409)
    expect(response.json().message).toBe(conflictMessage)
    expect(await writeSnapshot(row.batch.id)).toEqual(before)
  }
  expect((await Promise.all([pay(fresh), pay(fresh)])).map(r => r.statusCode).sort()).toEqual([200, 409])
  expect(await api(row.path)).toMatchObject({ status: 'paid', totalCents: 17 })
  expect(await app.prisma.adminAuditLog.count({ where: { targetId: row.batch.id, action: 'commission.settlement_batch.pay' } })).toBe(1)
})
it.each([50, 100])('所见净额在凭证上传中因退款 %i 变化，回收本次对象且不落资产', async amount => {
  const row = await rental((await bankPartner()).id)
  await row.review()
  expect((await uploadProof(row.path)).statusCode).toBe(200)
  const existing = await writeSnapshot(row.batch.id)
  const refund = await row.notice(amount)
  let afterRefund: Awaited<ReturnType<typeof writeSnapshot>> | undefined
  const put = memoryOss.put.bind(memoryOss)
  const spy = vi.spyOn(memoryOss, 'put').mockImplementationOnce(async (...args) => {
    const result = await put(...args)
    await refund.send()
    if (amount === 50) await row.review(17)
    afterRefund = await writeSnapshot(row.batch.id)
    return result
  })
  try {
    const response = await uploadProof(row.path)
    expect(response.statusCode, response.body).toBe(409)
    expect(response.json().message).toBe(conflictMessage)
  } finally { spy.mockRestore() }
  const after = await writeSnapshot(row.batch.id)
  expect(afterRefund).toBeDefined()
  expect(after).toEqual({ ...afterRefund, keys: existing.keys })
  expect(after).toMatchObject({ assets: existing.assets, keys: existing.keys, batch: { status: amount === 50 ? 'approved' : 'no_payment_required', paidAt: null } })
  if (amount === 100) {
    expect((await uploadProof(row.path)).statusCode).toBe(409)
    expect(await writeSnapshot(row.batch.id)).toEqual(after)
  }
})

it('旧客户端无快照的付款请求在退款重审后也必须拒绝', async () => {
  const row = await rental((await bankPartner()).id)
  await row.review()
  const legacy = { paymentReference: 'TEST-' + number(), paymentProofAssetIds: [row.proof.id] }
  await (await row.notice(50)).send()
  await row.review(17)
  const before = await writeSnapshot(row.batch.id)
  const response = await batchWrite(row.path + '/pay', legacy)
  expect(response.statusCode, response.body).toBe(409)
  expect(response.json().message).toBe(conflictMessage)
  expect(await writeSnapshot(row.batch.id)).toEqual(before)
})

it('草稿不可上传付款凭证', async () => {
  const row = await rental((await bankPartner()).id)
  const before = await writeSnapshot(row.batch.id)
  expect((await uploadProof(row.path)).statusCode).toBe(409)
  expect(await writeSnapshot(row.batch.id)).toEqual(before)
})
