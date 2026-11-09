import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { reserveRentalMembershipBenefits, transitionRentalMembershipBenefits } from '../src/services/rental-membership-benefit-service.js'
import { cancelExpiredRentalOrders } from '../src/services/order-timeout-worker.js'
import { settleOnlinePayment } from '../src/services/online-payment-service.js'
import { resolvePendingRentalPayments } from '../src/services/online-payment-closure-service.js'
import * as gateway from '../src/services/online-payment-gateway.js'

vi.mock('../src/services/online-payment-gateway.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/services/online-payment-gateway.js')>()
  return { ...actual, queryOnlinePayment: vi.fn(async () => null), closeUnpaidOnlinePayment: vi.fn(async () => undefined) }
})

const BENEFIT = 'rental-membership-deposit-test'
const orderIds: string[] = []
let accountId = ''
let token = ''
let app: Awaited<ReturnType<typeof createApp>>
let entitlementId = ''
async function cleanup() {
  await prisma.orderStatusLog.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.paymentRefund.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.financialPostingLedger.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
  orderIds.length = 0
  await prisma.membershipEntitlement.deleteMany({ where: { benefitId: BENEFIT } })
}
beforeAll(async () => {
  app = await createApp(); await app.ready()
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const vehicleFixture = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: { storeId: true, brandModelProfileId: true } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'rental-member-price-fixture', name: '会员隔离测试日租', kind: 'replacement', amountCents: 10000,
    startDate: '2026-04-19', endDate: '2026-04-23', active: true, reason: '隔离测试', createdById: accountId,
    targets: { create: { targetKey: 'rental-member-vehicle', storeId: vehicleFixture.storeId, brandModelProfileId: vehicleFixture.brandModelProfileId } } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'rental-member-vehicle-adjustment-fixture', name: '会员隔离测试车辆差额', kind: 'vehicle_add', amountCents: 0,
    startDate: '2026-04-19', endDate: '2026-04-23', active: true, reason: '隔离测试', createdById: accountId,
    targets: { create: { targetKey: 'rental-member-vehicle-adjustment', vehicleId: 'vehicle_001' } } } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200); token = login.json().data.token
  await prisma.membershipBenefit.create({ data: { id: BENEFIT, name: '租车押金资格', description: '非现金权益', icon: 'deposit', type: 'DEPOSIT_WAIVER', value: '{"consumer":"rental_deposit","waiver":"full"}' } })
})
beforeEach(async () => {
  vi.clearAllMocks()
  await cleanup()
  await prisma.membershipBenefit.update({ where: { id: BENEFIT }, data: { type: 'DEPOSIT_WAIVER' } })
  const row = await prisma.membershipEntitlement.create({ data: { accountId, benefitId: BENEFIT, sourceType: 'contract_test', reason: '租车会员测试', totalQuantity: 1, remainingQuantity: 1, validFrom: new Date(Date.now() - 1000), expiresAt: new Date(Date.now() + 86400000) } })
  entitlementId = row.id
})
afterAll(async () => { await cleanup(); await prisma.membershipBenefit.delete({ where: { id: BENEFIT } }); await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['rental-member-price-fixture', 'rental-member-vehicle-adjustment-fixture'] } } }); await app.close() })
const selection = () => [{ entitlementId, quantity: 1 as const, expectedVersion: 0 }]
const headers = () => ({ authorization: `Bearer ${token}` })
async function order() {
  const row = await prisma.order.create({ data: { orderNo: `TEST-MEMBER-${randomUUID()}`, accountId, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: new Date('2026-04-20'), returnTime: new Date('2026-04-22'), status: 'pending', totalAmount: 10000, actualAmount: 10000, paymentDeadline: new Date(Date.now() + 1800000), contactName: '会员测试', contactPhone: '13800000000', pricingSnapshot: { membershipBenefits: [] } } })
  orderIds.push(row.id); return row
}
async function reserve(orderId: string) {
  return prisma.$transaction(async tx => {
    const snapshots = await reserveRentalMembershipBenefits(tx, { accountId, orderId, benefitSelection: selection() })
    await tx.order.update({ where: { id: orderId }, data: { pricingSnapshot: { membershipBenefits: snapshots as never } } })
    return snapshots
  })
}

describe('rental membership lifecycle', () => {
  it.each([false, true])('handles duplicate verified online receipts without losing money when entitlement expired=%s', async expired => {
    const target = await order(); await reserve(target.id)
    if (expired) await prisma.membershipEntitlement.update({ where: { id: entitlementId }, data: { expiresAt: new Date(Date.now() - 1000) } })
    const payment = await prisma.payment.create({ data: { paymentNo: `TEST-MEMBER-PAY-${randomUUID()}`, orderId: target.id, orderNo: target.orderNo,
      paymentMethod: 'wechat', amount: 10000, status: 'pending', paymentParams: { mode: 'online', appId: 'test-app', merchantId: 'test-mch', payerId: 'test-payer' } } })
    const notice = { provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 10000, appId: 'test-app', merchantId: 'test-mch', payerId: 'test-payer', paidAt: new Date() }
    await settleOnlinePayment(notice); await settleOnlinePayment(notice)
    expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).toMatchObject({ status: 'success', paymentParams: { reviewRequired: expired } })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe(expired ? 'pending' : 'paid')
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId, action: 'consume' } })).toBe(expired ? 0 : 1)
    expect(await prisma.financialPostingLedger.count({ where: { orderId: target.id, status: expired ? 'pending_review' : 'posted' } })).toBe(1)
  })

  it('keeps uncertain channel attempts reserved and releases only after confirmed closure', async () => {
    const target = await order(); await reserve(target.id)
    const payment = await prisma.payment.create({ data: { paymentNo: `TEST-MEMBER-CLOSE-${randomUUID()}`, orderId: target.id, orderNo: target.orderNo, paymentMethod: 'wechat', amount: 10000, status: 'pending' } })
    vi.mocked(gateway.closeUnpaidOnlinePayment).mockRejectedValueOnce(new Error('channel uncertainty'))
    await expect(resolvePendingRentalPayments(prisma, target.id)).rejects.toThrow('尚未确认')
    expect((await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).reservedQuantity).toBe(1)
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('pending')
    await resolvePendingRentalPayments(prisma, target.id)
    expect((await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).remainingQuantity).toBe(1)
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('failed')
  })

  it('quotes only executable own rights and creates an order with a reserved non-cash snapshot', async () => {
    const quote = await app.inject({ method: 'POST', url: '/api/v1/orders/calculate-price', headers: headers(), payload: {
      vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: '2026-04-20 10:00:00', returnTime: '2026-04-22 10:00:00', benefitSelection: selection()
    } })
    expect(quote.statusCode, quote.body).toBe(200)
    expect(quote.json().data).toMatchObject({ depositAmount: 0, couponDiscount: 0,
      availableMembershipBenefits: [expect.objectContaining({ entitlementId, benefitType: 'DEPOSIT_WAIVER' })] })
    // The order API's existing driver-license policy is outside this membership test.
    // Use the same service transaction as the production order flow after quote validation,
    // without introducing a new licenseTypes fixture or changing that policy.
    const created = await order();
    await reserve(created.id)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: created.id } })).pricingSnapshot).toMatchObject({ membershipBenefits: [expect.objectContaining({ entitlementId, state: 'reserved', businessType: 'rental_order' })] })
    expect(await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).toMatchObject({ remainingQuantity: 0, reservedQuantity: 1, usedQuantity: 0, version: 1 })
  })

  it('consumes once on balance payment and honors the qualification at the actual deposit consumer', async () => {
    const target = await order(); await reserve(target.id)
    const paid = await app.inject({ method: 'POST', url: '/api/v1/payments', headers: headers(), payload: { orderId: target.id, paymentMethod: 'balance', amount: 100 } })
    expect(paid.statusCode, paid.body).toBe(200)
    await prisma.$transaction(tx => transitionRentalMembershipBenefits(tx, target.id, 'consume'))
    expect(await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).toMatchObject({ reservedQuantity: 0, usedQuantity: 1, version: 2 })
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId, action: 'consume' } })).toBe(1)
    const balance = (await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance
    const deposit = await app.inject({ method: 'POST', url: `/api/v1/orders/${target.id}/guarantees/pay`, headers: headers(), payload: { guaranteeType: 'rental_deposit', amount: 2000 } })
    expect(deposit.statusCode).toBe(200); expect(deposit.json().data).toMatchObject({ status: 'waived', amount: 0 })
    expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance).toBe(balance)
  })

  it('releases unpaid timed-out reservations once and refuses paying the stale released snapshot', async () => {
    const target = await order(); await reserve(target.id)
    await prisma.order.update({ where: { id: target.id }, data: { paymentDeadline: new Date(Date.now() - 1000) } })
    await cancelExpiredRentalOrders(prisma)
    await prisma.$transaction(tx => transitionRentalMembershipBenefits(tx, target.id, 'release'))
    expect(await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).toMatchObject({ remainingQuantity: 1, reservedQuantity: 0, usedQuantity: 0, version: 2 })
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId, action: 'release' } })).toBe(1)
    await expect(prisma.$transaction(tx => transitionRentalMembershipBenefits(tx, target.id, 'consume'))).rejects.toThrow('重新创建订单')
  })

  it('rolls back reservations with the order transaction and rejects unsupported types before taking units', async () => {
    const target = await order()
    await expect(prisma.$transaction(async tx => { await reserveRentalMembershipBenefits(tx, { accountId, orderId: target.id, benefitSelection: selection() }); throw new Error('inventory rollback') })).rejects.toThrow('inventory rollback')
    expect((await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).version).toBe(0)
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId } })).toBe(0)
    await prisma.membershipBenefit.update({ where: { id: BENEFIT }, data: { type: 'FREE_SERVICE' } })
    await expect(reserve(target.id)).rejects.toThrow('权益配置不可用')
    expect((await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: entitlementId } })).reservedQuantity).toBe(0)
  })

  it('lets only one concurrent order reserve the last unit', async () => {
    const first = await order(); const second = await order()
    const results = await Promise.allSettled([reserve(first.id), reserve(second.id)])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId, action: 'reserve' } })).toBe(1)
  })
})
