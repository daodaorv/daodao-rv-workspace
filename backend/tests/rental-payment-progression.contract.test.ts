import { sealSystemConfig } from '../src/services/system-settings-service.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { settleOnlinePayment } from '../src/services/online-payment-service.js'
import { progressRentalPayment } from '../src/services/rental-payment-progression-service.js'
import { cancelExpiredRentalOrders } from '../src/services/order-timeout-worker.js'
import type { Prisma } from '@prisma/client'
import { setTimeout as delay } from 'node:timers/promises'
import * as fulfillment from '../src/services/order-fulfillment-service.js'
import { createBusinessHttpError } from '../src/lib/http-error.js'
import { setPaymentPassword } from '../src/services/payment-password-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let accountId: string
let token: string
let adminToken: string
const vehicleId = `progression-${randomUUID()}`
let previousPassword: Pick<Prisma.AccountUpdateInput, 'paymentPasswordHash' | 'paymentPasswordFailedAttempts' | 'paymentPasswordLockedUntil'> | undefined
const ids: string[] = []
const nos: string[] = []
const extraLockIds: string[] = []
let day = 1
async function order(inventoryDecisionStatus = 'confirmed', status = 'pending') {
  const pickupTime = new Date(Date.UTC(2028, 0, day++ * 3))
  const record = await prisma.order.create({ data: {
    orderNo: `TEST-PROGRESS-${randomUUID()}`, accountId, vehicleId,
    pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime,
    returnTime: new Date(pickupTime.getTime() + 86400000), status, inventoryDecisionStatus,
    actualAmount: 100, totalAmount: 100, contactName: '付款推进测试', contactPhone: '13800000000'
  } })
  ids.push(record.id); nos.push(record.orderNo)
  return record
}
async function artifacts(id: string, orderNo: string) {
  return {
    status: (await prisma.order.findUniqueOrThrow({ where: { id } })).status,
    locks: await prisma.vehicleLock.count({ where: { orderNo, releasedAt: null } }),
    tasks: await prisma.fulfillmentTask.count({ where: { orderId: id, taskType: 'pickup', status: 'pending' } })
  }
}
beforeAll(async () => {
  app = await createApp(); await app.ready()
  for (const phone of ['13800000000', '13900000000']) {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    if (phone === '13800000000') token = response.json().data.token
    else adminToken = response.json().data.token
  }
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const template = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: {
    storeId: true, vehicleType: true, brandModelProfileId: true, brand: true, model: true,
    seats: true, beds: true, transmission: true, fuelType: true, image: true
  } })
  await prisma.vehicle.create({ data: {
    ...template, id: vehicleId, name: '付款推进隔离车辆', status: 'available', businessForms: ['rental'],
    images: [], features: [], tags: [], parameters: { licenseTypes: ['C1'] }
  } })
  previousPassword = await prisma.account.findUniqueOrThrow({
    where: { id: accountId },
    select: { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true }
  })
  await prisma.account.update({ where: { id: accountId }, data: { paymentPasswordHash: null } })
  await setPaymentPassword(prisma, accountId, '123456')
  await prisma.account.update({ where: { id: accountId }, data: { balance: { increment: 10000 } } })
  await prisma.walletFundingLot.create({ data: { accountId, fundingType: 'commission', sourceType: 'progression_test', sourceId: randomUUID(), originalAmount: 10000, remainingAmount: 10000, refundableAmount: 0, withdrawableAmount: 10000, status: 'active' } })
})
afterAll(async () => {
  if (previousPassword) {
    await prisma.account.update({ where: { id: accountId }, data: previousPassword })
  }
  await prisma.fulfillmentTaskLog.deleteMany({ where: { task: { orderId: { in: ids } } } })
  await prisma.fulfillmentTask.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.vehicleLock.deleteMany({ where: { orderNo: { in: nos } } })
  await prisma.vehicleLock.deleteMany({ where: { id: { in: extraLockIds } } })
  await prisma.transferProof.deleteMany({ where: { orderNo: { in: nos } } })
  await prisma.paymentRefund.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.financialPostingLedger.deleteMany({ where: { orderNo: { in: nos } } })
  await prisma.orderStatusLog.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.payment.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.order.deleteMany({ where: { id: { in: ids } } })
  await prisma.vehicle.deleteMany({ where: { id: vehicleId } })
  await app.close()
})
describe('租赁付款统一推进', () => {
  async function paidOrder() {
    const target = await order()
    await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'balance', amount: 100, status: 'success' } })
    return target
  }
  async function inventoryRequest(target: Awaited<ReturnType<typeof order>>, kind: 'public' | 'manual') {
    const response = await app.inject({ method: 'POST',
      url: kind === 'public' ? '/api/v1/vehicles/lock' : `/api/admin/v1/vehicles/${target.vehicleId}/locks`,
      headers: { authorization: `Bearer ${kind === 'public' ? token : adminToken}` },
      payload: { vehicleId: target.vehicleId, startDate: target.pickupTime.toISOString(), endDate: target.returnTime.toISOString(), reason: '并发隔离验证' } })
    if (response.statusCode === 200) extraLockIds.push(response.json().data.lockId ?? response.json().data.id)
    return response
  }
  async function contend<T, U>(vehicleId: string, first: () => Promise<T>, second: () => Promise<U>) {
    // Hold the common serialization row while both independent transactions
    // enter, then release together. Without the protocol both inserts can win.
    let announce!: () => void
    let release!: () => void
    const acquired = new Promise<void>(resolve => { announce = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    const holder = prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${vehicleId} FOR UPDATE`
      announce()
      await gate
    })
    await acquired
    try {
      const operations = Promise.all([first(), second()] as const)
      await delay(150)
      release()
      return await operations
    } finally { release(); await holder }
  }
  async function activeOverlaps(target: Awaited<ReturnType<typeof order>>) {
    return prisma.vehicleLock.count({ where: { vehicleId: target.vehicleId, releasedAt: null, expiresAt: { gt: new Date() }, startDate: { lte: target.returnTime }, endDate: { gte: target.pickupTime } } })
  }
  it.each(['temporary', 'expired', 'short', 'duplicates'])('升级 %s 本订单锁为完整正式租期，重放只有一份有效锁', async kind => {
    const target = await paidOrder()
    const original = await prisma.vehicleLock.create({ data: {
      vehicleId: target.vehicleId, accountId, orderNo: target.orderNo,
      startDate: target.pickupTime, endDate: kind === 'short' ? new Date(target.pickupTime.getTime() + 3600000) : target.returnTime,
      expiresAt: new Date(Date.now() + (kind === 'expired' ? -1000 : 900000)), lockType: 'customer_temporary'
    } })
    if (kind === 'duplicates') await prisma.vehicleLock.create({ data: { vehicleId: target.vehicleId, accountId, orderNo: target.orderNo, startDate: target.pickupTime, endDate: target.returnTime, expiresAt: new Date(Date.now() + 900000), lockType: 'customer_temporary' } })
    await prisma.$transaction(tx => progressRentalPayment(tx, target.id))
    await prisma.$transaction(tx => progressRentalPayment(tx, target.id))
    const locks = await prisma.vehicleLock.findMany({ where: { orderNo: target.orderNo, releasedAt: null } })
    expect(locks).toHaveLength(1)
    expect(locks[0]).toMatchObject({ id: original.id, accountId, startDate: target.pickupTime, endDate: target.returnTime, expiresAt: target.returnTime, lockType: 'customer_order' })
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
    const unlock = await app.inject({ method: 'POST', url: '/api/v1/vehicles/unlock', headers: { authorization: `Bearer ${token}` }, payload: { lockId: original.id } })
    expect(unlock.statusCode).toBe(409)
  })
  it('超时扫描补推进已付款且库存已确认的订单，不生成取消结算', async () => {
    const target = await paidOrder()
    const now = new Date()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'paid', inventoryDecisionStatus: 'confirmed', paymentDeadline: new Date(now.getTime() - 1000) } })
    await Promise.all([cancelExpiredRentalOrders(prisma, now), cancelExpiredRentalOrders(prisma, now)])
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
    expect(await prisma.orderCancellationSettlement.count({ where: { orderId: target.id } })).toBe(0)
    expect(await prisma.paymentRefund.count({ where: { orderId: target.id } })).toBe(0)
  })

  it('公开临时锁拒绝伪造他人订单号', async () => {
    const target = await order()
    const response = await app.inject({ method: 'POST', url: '/api/v1/vehicles/lock', headers: { authorization: `Bearer ${adminToken}` }, payload: { vehicleId: target.vehicleId, orderNo: target.orderNo, startDate: target.pickupTime.toISOString(), endDate: target.returnTime.toISOString() } })
    expect(response.statusCode).toBe(403)
    expect(await activeOverlaps(target)).toBe(0)
  })
  it('同账号无订单号的有效公开临时锁阻止付款推进，原锁保持有效', async () => {
    const target = await paidOrder()
    const response = await inventoryRequest(target, 'public')
    expect(response.statusCode).toBe(200)
    const lockId = response.json().data.lockId
    const original = await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lockId } })
    expect(original).toMatchObject({ accountId, orderNo: null, releasedAt: null, lockType: 'customer_temporary' })
    expect(original.expiresAt.getTime()).toBeGreaterThan(Date.now())

    const result = await prisma.$transaction(tx => progressRentalPayment(tx, target.id))

    expect(result.eligible).toBe(false)
    expect(result.reason).toBe('车辆库存已被其他订单锁定')
    expect(result.pickupTask).toBeNull()
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'pending', locks: 0, tasks: 0 })
    expect(await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lockId } })).toEqual(original)
    expect(await activeOverlaps(target)).toBe(1)
  })
  it('外部交接锁逾期但未真实释放时仍阻止付款推进', async () => {
    const target = await order()
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'wechat', amount: 100, status: 'pending', paymentParams: { mode: 'online', appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer' } } })
    const notice = { provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 100, appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer', paidAt: new Date() }
    const lock = await prisma.vehicleLock.create({ data: { vehicleId: target.vehicleId, accountId, orderNo: 'HANDOFF:payment-overdue',
      startDate: new Date(target.pickupTime.getTime() - 86400000), endDate: new Date(Date.now() - 60000),
      expiresAt: new Date(Date.now() - 60000), lockType: 'handoff_external' } })
    try {
      await settleOnlinePayment(notice)
      const receipt = () => prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
      const ledger = () => prisma.financialPostingLedger.findMany({ where: { orderId: target.id } })
      expect((await receipt()).paymentParams).toMatchObject({ reviewRequired: true })
      expect(await ledger()).toEqual([expect.objectContaining({ status: 'pending_review' })])
      expect(await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lock.id } })).toMatchObject({ releasedAt: null })
      expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'pending', locks: 0, tasks: 0 })
      await prisma.vehicleLock.update({ where: { id: lock.id }, data: { releasedAt: new Date() } })
      await cancelExpiredRentalOrders(prisma)
      expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
      expect((await receipt()).paymentParams).toMatchObject({ reviewRequired: false, transactionId: notice.transactionId })
      expect(await ledger()).toEqual([expect.objectContaining({ status: 'posted', relatedId: payment.id })])
    } finally {
      await prisma.vehicleLock.deleteMany({ where: { id: lock.id } })
    }
  })
  it.each([['public', 'public'], ['manual', 'manual'], ['public', 'manual']] as const)('并发 %s / %s 重叠锁仅一个成功', async (first, second) => {
    const target = await order()
    const responses = await contend(target.vehicleId, () => inventoryRequest(target, first), () => inventoryRequest(target, second))
    expect(responses.map(response => response.statusCode).sort(), responses.map(response => response.body).join('\n')).toEqual([200, 409])
    expect(await activeOverlaps(target)).toBe(1)
  })
  it.each(['public', 'manual'] as const)('付款推进与 %s 锁并发不得产生重叠库存', async kind => {
    const target = await paidOrder()
    const [progress, response] = await contend(target.vehicleId, () => prisma.$transaction(tx => progressRentalPayment(tx, target.id)), () => inventoryRequest(target, kind))
    expect(Number(progress.eligible) + Number(response.statusCode === 200)).toBe(1)
    expect([200, 409]).toContain(response.statusCode)
    expect(await activeOverlaps(target)).toBe(1)
    expect((await artifacts(target.id, target.orderNo)).status).toBe(progress.eligible ? 'ready' : 'pending')
  })
  it('收款账户接口需要登录，缺项关闭转账且不返回编造账号', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/payments/transfer-recipient' })).statusCode).toBe(401)
    const original = await prisma.systemConfig.findUnique({ where: { category: 'payment' } })
    try {
      const value = { enabled: true, bankAccountName: '测试真实配置', bankAccountNo: 'TEST-ONLY', bankName: '测试银行' }
      await prisma.systemConfig.upsert({ where: { category: 'payment' }, create: { category: 'payment', value: sealSystemConfig('payment', value) }, update: { value: sealSystemConfig('payment', value) } })
      const request = { method: 'GET' as const, url: '/api/v1/payments/transfer-recipient', headers: { authorization: `Bearer ${token}` } }
      expect((await app.inject(request)).json().data).toEqual(value)
      await prisma.systemConfig.update({ where: { category: 'payment' }, data: { value: { ...value, bankAccountNo: '' } } })
      expect((await app.inject(request)).json().data).toEqual({ enabled: false, bankAccountName: '', bankAccountNo: '', bankName: '' })
    } finally {
      if (original) await prisma.systemConfig.update({ where: { category: 'payment' }, data: { value: original.value as Prisma.InputJsonValue } })
      else await prisma.systemConfig.deleteMany({ where: { category: 'payment' } })
    }
  })
  it.each(['cancelled', 'suspended', 'unknown'])('%s 不可发起主付款', async status => {
    const target = await order('confirmed', status)
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments', headers: { authorization: `Bearer ${token}` }, payload: { orderId: target.id, paymentMethod: 'balance', amount: 1, paymentPassword: '123456' } })
    expect(response.statusCode).toBe(409)
    expect(await prisma.payment.count({ where: { orderId: target.id } })).toBe(0)
  })
  it.each(['succeeded', 'processing'])('退款 %s 不可用退款前金额推进库存', async status => {
    const target = await order()
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'balance', amount: 100, status: 'success' } })
    await prisma.paymentRefund.create({ data: { refundNo: randomUUID(), orderId: target.id, orderNo: target.orderNo, paymentId: payment.id, paymentNo: payment.paymentNo, accountId, amount: 1, status, reason: '隔离验证' } })
    await prisma.$transaction(tx => progressRentalPayment(tx, target.id))
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'pending', locks: 0, tasks: 0 })
  })
  it('其他订单锁定同一车辆时，付款事实保留但不得抢占库存', async () => {
    const target = await order()
    const conflicting = `TEST-CONFLICT-${randomUUID()}`
    nos.push(conflicting)
    await prisma.vehicleLock.create({ data: { vehicleId: target.vehicleId, accountId, orderNo: conflicting, startDate: target.pickupTime, endDate: target.returnTime, expiresAt: target.returnTime, lockType: 'customer_order' } })
    await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'balance', amount: 100, status: 'success' } })
    const result = await prisma.$transaction(tx => progressRentalPayment(tx, target.id))
    expect(result.reason).toBe('车辆库存已被其他订单锁定')
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'pending', locks: 0, tasks: 0 })
    expect(await prisma.vehicleLock.count({ where: { orderNo: conflicting, releasedAt: null } })).toBe(1)
  })
  it('库存先确认后余额付款，生成 ready、唯一库存锁与取车任务', async () => {
    const target = await order()
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments', headers: { authorization: `Bearer ${token}` }, payload: { orderId: target.id, paymentMethod: 'balance', amount: 1, paymentPassword: '123456' } })
    expect(response.statusCode).toBe(200)
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
  })
  it.each([['confirmed', 'ready'], ['pending', 'paid']])('换车订单在库存 %s 时只允许补足净差额一次', async (inventory, status) => {
    const target = await order(inventory, status)
    await prisma.order.update({ where: { id: target.id }, data: {
      actualAmount: 150, pricingSnapshot: { vehicleSwap: { vehicleId, pricingVersion: target.pricingVersion } }
    } })
    await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'balance', amount: 100, status: 'success' } })
    const pay = (amount: number) => app.inject({ method: 'POST', url: '/api/v1/payments',
      headers: { authorization: `Bearer ${token}` }, payload: { orderId: target.id, paymentMethod: 'balance', amount, paymentPassword: '123456' } })
    expect((await pay(1.5)).statusCode).toBe(409)
    const replies = await Promise.all([pay(0.5), pay(0.5)])
    expect(replies.map(reply => reply.statusCode).sort(), replies.map(reply => reply.body).join('\n')).toEqual([200, 409])
    expect(await prisma.payment.count({ where: { orderId: target.id, status: 'success' } })).toBe(2)
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status, locks: status === 'ready' ? 1 : 0, tasks: status === 'ready' ? 1 : 0 })
  })
  it.each(['confirmed', 'pending'])('在线支付按库存 %s 推进，重放不重复生成', async inventory => {
    const target = await order(inventory)
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'wechat', amount: 100, status: 'pending', paymentParams: { mode: 'online', appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer' } } })
    const notice = { provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 100, appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer', paidAt: new Date() }
    await settleOnlinePayment(notice)
    if (inventory === 'pending') {
      expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'paid', locks: 0, tasks: 0 })
      const decision = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/${target.id}/decision`, headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'approve' } })
      expect(decision.statusCode).toBe(200)
    }
    const logs = await prisma.orderStatusLog.count({ where: { orderId: target.id } })
    await settleOnlinePayment(notice)
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
    expect(await prisma.orderStatusLog.count({ where: { orderId: target.id } })).toBe(logs)
  })
  it('库存先确认后并发审核转账，只有一次审核和履约推进生效', async () => {
    const target = await order()
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'bank_transfer', amount: 100, status: 'pending' } })
    await prisma.transferProof.create({ data: { paymentId: payment.id, orderNo: target.orderNo, assetIds: [], reviewStatus: 'pending' } })
    const review = () => app.inject({ method: 'POST', url: '/api/admin/v1/payments/review', headers: { authorization: `Bearer ${adminToken}` }, payload: { orderNo: target.orderNo, action: 'approve' } })
    const replies = await Promise.all([review(), review()])
    expect(replies.map(reply => reply.statusCode).sort(), replies.map(reply => reply.body).join('\n')).toEqual([200, 409])
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
    expect(await prisma.orderStatusLog.count({ where: { orderId: target.id, message: '转账凭证审核通过，资金已确认' } })).toBe(1)
  })
  it('取消后迟到的在线成功通知记录到账并生成待审核退款，保持订单取消', async () => {
    const target = await order('confirmed', 'cancelled')
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'wechat', amount: 100, status: 'pending', paymentParams: { mode: 'online', appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer' } } })
    await settleOnlinePayment({ provider: 'wechat', paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 100, appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer', paidAt: new Date() })
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'cancelled', locks: 0, tasks: 0 })
    expect(await prisma.paymentRefund.findMany({ where: { paymentId: payment.id } })).toMatchObject([{ status: 'pending', amount: 100 }])
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('success')
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { orderNo: target.orderNo } })).status).toBe('pending_review')
  })
  it('在线到账后履约失败整笔回滚推进，保留待核查到账，重放可恢复', async () => {
    const target = await order()
    const payment = await prisma.payment.create({ data: { orderId: target.id, orderNo: target.orderNo, paymentNo: randomUUID(), paymentMethod: 'wechat', amount: 100, status: 'pending', paymentParams: { mode: 'online', appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer' } } })
    const notice = { provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 100, appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-payer', paidAt: new Date() }
    const failure = vi.spyOn(fulfillment, 'createOrReusePickupTaskForOrder').mockRejectedValueOnce(createBusinessHttpError(409, '隔离测试履约校验失败'))
    try { await settleOnlinePayment(notice) } finally { failure.mockRestore() }
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'pending', locks: 0, tasks: 0 })
    const received = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(received.status).toBe('success')
    expect(received.paymentParams).toMatchObject({ reviewRequired: true, transactionId: notice.transactionId })
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { orderNo: target.orderNo } })).status).toBe('pending_review')
    await settleOnlinePayment(notice)
    expect(await artifacts(target.id, target.orderNo)).toEqual({ status: 'ready', locks: 1, tasks: 1 })
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).paymentParams).toMatchObject({ reviewRequired: false })
    expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo } })).toBe(1)
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { orderNo: target.orderNo } })).status).toBe('posted')
  })
})
