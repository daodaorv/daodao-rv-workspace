import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { postRentalCommissionAtCompletion } from '../src/services/rental-commission.js'
import { settleOnlineRefund } from '../src/services/online-payment-service.js'
import { consumeWalletCommission } from '../src/services/wallet-funding-service.js'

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
  identityVerified = true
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
async function approvedRental(partyId: string, special = false, wallet = false) {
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
  const payment = await db.payment.create({ data: { orderId: order.id, orderNo: order.orderNo, paymentNo: 'ON' + number(), paymentMethod: 'wechat', amount: 100, status: 'success', paidAt: new Date() } })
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
async function rental(partyId: string, special = false, wallet = false) {
  const db = app.prisma
  const { order, allocation, notice } = await approvedRental(partyId, special, wallet)
  const batch = await api(batches, { allocationIds: [allocation.id] })
  const path = batches + '/' + batch.id
  const review = () => api(path + '/review', {})
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  const pay = () => app.inject({ method: 'POST', url: prefix + path + '/pay', headers: { authorization }, payload: {
    paymentReference: 'TEST-' + number(), paymentProofAssetIds: wallet ? [] : [proof.id]
  } })
  return { order, allocation, batch, path, review, pay, notice }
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
  await unpaid.review()
  await (await unpaid.notice(50)).send()
  expect((await unpaid.pay()).statusCode).toBe(409)
  expect(await api(unpaid.path)).toMatchObject({ status: 'approved', pendingRecoveryCents: 0, pendingRecoveries: [] })
  const row = await rental(partner.id)
  await row.review()
  const event = await row.notice(100)
  const [paid] = await Promise.all([row.pay(), event.send()])
  expect([200, 409]).toContain(paid.statusCode)
  const detail = await api(row.path)
  expect(detail.status).toBe(paid.statusCode === 200 ? 'paid' : 'approved')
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
  await api(path + '/review', {})
  const proof = await app.prisma.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/fixture.pdf', filename: 'fixture.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  await api(path + '/pay', { paymentReference: 'TEST-' + number(), paymentProofAssetIds: [proof.id] })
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
  await api(path + '/review', {})
  const proof = await db.fileAsset.create({ data: { kind: 'commission-settlement-' + batch.id, url: '', path: 'test/other.pdf', filename: 'other.pdf', mimeType: 'application/pdf', size: 12, uploadedBy: adminId } })
  await api(path + '/pay', { paymentReference: 'TEST-' + number(), paymentProofAssetIds: [proof.id] })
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
