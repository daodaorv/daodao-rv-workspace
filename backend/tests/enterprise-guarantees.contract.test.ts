import bcrypt from 'bcryptjs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { creditWalletFunding, consumeWalletFunds } from '../src/services/wallet-funding-service.js'
import { getWalletAvailability } from '../src/services/wallet-service.js'

const uuid = () => crypto.randomUUID()
const storeId = 'store_hz_001'
const password = 'Passw0rd!'
const paymentPassword = '123456'
let app: Awaited<ReturnType<typeof createApp>>
let pc: string, reviewer: string, store: string, other: string
const users: string[] = []
const login = async (phone: string) => {
  const res = await app.inject({
    remoteAddress: `192.0.2.${users.length + 1}`,
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password }
  })
  expect(res.statusCode, res.body).toBe(200)
  return res.json().data.token as string
}
const post = async (token: string, url: string, payload: Record<string, unknown>, status = 200) => {
  const response = await app.inject({
    method: 'POST',
    url,
    headers: { authorization: `Bearer ${token}` },
    payload: { idempotencyKey: uuid(), ...payload }
  })
  expect(response.statusCode, response.body).toBe(status)
  return response.json().data
}
const pcPath = (id: string, action: string) => `/api/admin/v1/enterprise-guarantees/${id}/${action}`
const ownerPath = (id: string, action = 'pay-wallet') => `/api/v1/enterprise-guarantees/${id}/${action}`
const evidencePath = (id: string) => `/api/ops/v1/enterprise-sub-orders/${id}/guarantee-evidence`
const pcDetail = async (id: string) =>
  (
    await app.inject({
      url: `/api/admin/v1/enterprise-master-orders/${id}`,
      headers: { authorization: `Bearer ${pc}` }
    })
  ).json().data
async function user(kind: 'customer' | 'pc' | 'store') {
  const account = await prisma.account.create({
    data: {
      phone: `176${uuid().replace(/\D/g, '').padEnd(8, '0').slice(0, 8)}`,
      nickname: '保证金隔离测试',
      passwordHash: await bcrypt.hash(password, 4),
      paymentPasswordHash: await bcrypt.hash(paymentPassword, 4),
      userType: kind === 'customer' ? 'customer' : 'staff',
      roles:
        kind === 'customer'
          ? []
          : [
              {
                id: kind === 'pc' ? 2 : 3,
                code: kind === 'pc' ? 'pc_admin' : 'mobile_admin',
                type: 'admin',
                name: '保证金测试'
              }
            ],
      ...(kind === 'pc'
        ? { staffScope: 'headquarters' }
        : kind === 'store'
          ? { staffScope: 'store', staffStores: { create: { storeId } } }
          : {})
    }
  })
  users.push(account.id)
  return { id: account.id, token: await login(account.phone) }
}
beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const identity = await app.inject({
    url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN }
  })
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(name)
  console.info('保证金隔离库身份核验通过', name)
  pc = await login('13900000000')
  reviewer = (await user('pc')).token
  other = (await user('customer')).token
  store = (await user('store')).token
  const res = await app.inject({
    method: 'PUT',
    url: '/api/v1/auth/workspace',
    headers: { authorization: `Bearer ${store}` },
    payload: { storeId }
  })
  expect(res.statusCode, res.body).toBe(200)
})
afterAll(async () => {
  const accountId = { in: users }
  await prisma.financialPostingLedger.deleteMany({ where: { accountId } })
  await prisma.enterpriseGuaranteeEvent.deleteMany({ where: { masterOrder: { accountId } } })
  await prisma.enterpriseGuaranteeAllocation.deleteMany({ where: { ledger: { accountId } } })
  await prisma.enterpriseMasterOrder.deleteMany({ where: { accountId } })
  await prisma.enterpriseBookingRequest.deleteMany({ where: { accountId } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId } })
  await prisma.businessOnlinePayment.deleteMany({ where: { accountId } })
  await prisma.account.deleteMany({ where: { id: accountId } })
  await app.close()
})
async function recharge(accountId: string, amount: number) {
  const payment = await prisma.businessOnlinePayment.create({
    data: {
      paymentNo: uuid(),
      businessType: 'wallet',
      businessId: uuid(),
      accountId,
      amount,
      provider: 'wechat',
      status: 'success',
      paidAt: new Date(),
      channelTransactionId: uuid()
    }
  })
  return prisma.$transaction((tx) =>
    creditWalletFunding(tx, {
      accountId,
      amount,
      fundingType: 'recharge_principal',
      sourceType: 'wallet_recharge',
      sourceId: payment.id,
      description: '隔离本金',
      relatedType: 'business_online_payment',
      relatedId: payment.id
    })
  )
}
async function fixture(
  vehicleAmount: number,
  trafficAmount = 0,
  createdAt = new Date(Date.now() - 40 * 86400000)
) {
  const { id: accountId, token } = await user('customer')
  const request = await prisma.enterpriseBookingRequest.create({
    data: {
      accountId,
      requestNo: uuid(),
      companyName: '保证金测试',
      contactPhone: '13800000000',
      contactName: '负责人',
      businessScenario: 'enterprise_rental',
      vehicleCount: 1,
      attendeeCount: 1,
      startTime: new Date(),
      endTime: new Date(),
      returnStoreId: storeId
    }
  })
  const master = await prisma.enterpriseMasterOrder.create({
    data: {
      accountId,
      masterOrderNo: uuid(),
      enterpriseRequestId: request.id,
      subOrders: {
        create: { createdAt, subOrderNo: uuid(), status: 'fulfilled', inventoryStatus: 'confirmed' }
      }
    },
    include: { subOrders: true }
  })
  const url = `/api/admin/v1/enterprise-master-orders/${master.id}/guarantees`
  expect((await pcDetail(master.id)).canCreateGuarantees).toBe(true)
  const { guaranteeLedgers } = await post(pc, url, { vehicleAmount, trafficAmount })
  await post(pc, url, { vehicleAmount, trafficAmount }, 409)
  return {
    accountId,
    token,
    master,
    request,
    subOrderId: master.subOrders[0].id,
    vehicle: guaranteeLedgers[0].id as string,
    traffic: guaranteeLedgers[vehicleAmount ? 1 : 0]?.id as string
  }
}
const self = (confirmedAmount: number) => ({
  version: 1,
  confirmedAmount,
  paymentPassword,
  idempotencyKey: uuid()
})
const returnedAt = new Date(Date.now() - 31 * 86400000).toISOString()
const vehicleRecord = {
  guaranteeType: 'vehicle',
  returnedAt,
  checkedAt: returnedAt,
  recordNo: '验车凭证一',
  disputesClosed: true
}

describe('企业钱包保证金', () => {
  it('并发迟到的旧结案不能冲掉较新争议，同一时间不同凭证互斥', async () => {
    const { accountId, token, vehicle, subOrderId, master } = await fixture(10000)
    const lot = await recharge(accountId, 10000)
    await post(token, ownerPath(vehicle), self(10000))
    const submit = (checkedAt: string, disputesClosed: boolean) =>
      app.inject({
        method: 'POST',
        url: evidencePath(subOrderId),
        headers: { authorization: `Bearer ${store}` },
        payload: { ...vehicleRecord, recordNo: uuid(), checkedAt, disputesClosed, idempotencyKey: uuid() }
      })
    const newer = new Date(Date.now() - 86400000).toISOString()
    const responses = await Promise.all([submit(newer, false), submit(returnedAt, true)])
    expect(responses[0].statusCode).toBe(200)
    expect([200, 409]).toContain(responses[1].statusCode)
    const current = await prisma.enterpriseRentalSubOrder.findUniqueOrThrow({ where: { id: subOrderId } })
    expect(current.vehicleEvidence).toMatchObject({ checkedAt: newer, disputesClosed: false })
    const pool = (await pcDetail(master.id)).guaranteeLedgers[0]
    expect(pool.settlementBlockers[0]).toContain('争议尚未结案')
    await post(pc, pcPath(vehicle, 'settle'), { version: pool.version }, 409)
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(0)
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lot.id } })).toMatchObject({
      remainingAmount: 0,
      consumedAmount: 10000
    })
    const same = new Date().toISOString()
    const race = await Promise.all([submit(same, false), submit(same, true)])
    expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409])
    expect((await pcDetail(master.id)).guaranteeLedgers[0].version).toBe(pool.version + 1)
  })
  it('交车任务及出车日志分别作为下界，已存凭证结清时复验', async () => {
    const { accountId, token, traffic, subOrderId, master } = await fixture(0, 10000)
    const lot = await recharge(accountId, 10000)
    await post(token, ownerPath(traffic), self(10000))
    const vehicle = await prisma.vehicle.findFirstOrThrow({ where: { storeId } })
    const pickupTime = new Date(Date.now() - 35 * 86400000)
    const order = await prisma.order.create({
      data: {
        orderNo: uuid(),
        accountId,
        vehicleId: vehicle.id,
        pickupStoreId: storeId,
        returnStoreId: storeId,
        pickupTime,
        returnTime: new Date(returnedAt),
        createdAt: pickupTime,
        status: 'completed',
        totalAmount: 10000,
        actualAmount: 10000,
        contactName: '门店核验',
        contactPhone: '13800000000'
      }
    })
    const orderId = order.id
    try {
      await prisma.enterpriseRentalSubOrder.update({ where: { id: subOrderId }, data: { orderId } })
      const payload = {
        ...vehicleRecord,
        guaranteeType: 'traffic',
        checkedAt: new Date(Date.parse(returnedAt) + 30 * 86400000).toISOString()
      }
      const later = new Date(Date.parse(returnedAt) + 1000)
      const task = await prisma.fulfillmentTask.create({
        data: { orderId, taskNo: uuid(), taskType: 'pickup', status: 'completed', completedAt: later }
      })
      await post(store, evidencePath(subOrderId), payload, 409)
      await prisma.fulfillmentTask.update({ where: { id: task.id }, data: { completedAt: pickupTime } })
      await post(store, evidencePath(subOrderId), payload)
      await prisma.orderStatusLog.create({ data: { orderId, status: 'in_use', createdAt: later } })
      await post(store, evidencePath(subOrderId), { ...payload, checkedAt: new Date().toISOString() }, 409)
      const pool = (await pcDetail(master.id)).guaranteeLedgers[0]
      expect(pool.settlementBlockers[0]).toContain('早于建单或交车')
      await post(pc, pcPath(traffic, 'settle'), { version: 3 }, 409)
      expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(0)
      expect(await prisma.walletFundingLot.findUnique({ where: { id: lot.id } })).toMatchObject({
        remainingAmount: 0,
        consumedAmount: 10000
      })
    } finally {
      await prisma.orderStatusLog.deleteMany({ where: { orderId } })
      await prisma.fulfillmentTask.deleteMany({ where: { orderId } })
      await prisma.order.delete({ where: { id: orderId } })
    }
  })
  it.each(['backdate', 'stale'])('仅违章池拒绝不可信凭证 %s，阻断结清且资金不动', async (kind) => {
    const day = 86400000
    const now = Date.now()
    const at = (days: number) => new Date(now - days * day).toISOString()
    const { accountId, token, master, traffic, subOrderId } = await fixture(
      0,
      10000,
      kind === 'backdate' ? new Date() : undefined
    )
    const lot = await recharge(accountId, 10000)
    await post(token, ownerPath(traffic), self(10000))
    const debit = await prisma.walletFundingLot.findUniqueOrThrow({ where: { id: lot.id } })
    const path = evidencePath(subOrderId)
    const closed = {
      guaranteeType: 'traffic',
      returnedAt: at(34),
      checkedAt: at(2),
      disputesClosed: true,
      recordNo: '较早终查'
    }
    const open = {
      ...closed,
      checkedAt: at(1),
      disputesClosed: false,
      recordNo: '后续未结争议',
      idempotencyKey: uuid()
    }
    if (kind === 'stale') {
      const first = await post(store, path, open)
      expect(await post(store, path, open)).toEqual(first)
    }
    const attempt = await app.inject({
      method: 'POST',
      url: path,
      headers: { authorization: `Bearer ${store}` },
      payload: { ...closed, idempotencyKey: uuid() }
    })
    const pool = (await pcDetail(master.id)).guaranteeLedgers[0]
    console.info('仅违章池校验', kind, attempt.statusCode, pool.allowedActions, pool.settlementBlockers)
    expect.soft(attempt.statusCode).toBe(409)
    expect.soft(pool.settlementBlockers.length).toBeGreaterThan(0)
    expect.soft(pool.allowedActions).not.toContain('settle')
    await post(pc, pcPath(traffic, 'settle'), { version: pool.version }, 409)
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lot.id } })).toEqual(debit)
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(0)
    expect(await prisma.walletTransaction.count({ where: { accountId } })).toBe(1)
    expect(await prisma.financialPostingLedger.count({ where: { accountId } })).toBe(1)
    const sub = await prisma.enterpriseRentalSubOrder.findUniqueOrThrow({ where: { id: subOrderId } })
    if (kind === 'stale') {
      expect(sub.trafficEvidence).toMatchObject({ disputesClosed: false, checkedAt: open.checkedAt })
      await post(store, path, { ...closed, checkedAt: open.checkedAt }, 409)
      await post(store, path, { ...closed, checkedAt: at(0), recordNo: '后续有效结案' })
      await post(pc, pcPath(traffic, 'settle'), { version: 4 })
      expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(10000)
    } else {
      expect(sub.actualReturnedAt).toBeNull()
      expect(sub.trafficEvidence).toBeNull()
    }
  })
  it('本人并发只交一次，净可用不重复占用，原批次退余且重复结清不二退', async () => {
    const { accountId, token, vehicle, subOrderId, master } = await fixture(30000)
    const first = await recharge(accountId, 10000)
    const last = await recharge(accountId, 90000)
    const payload = self(30000)
    await post(other, ownerPath(vehicle), payload, 404)
    await post(token, ownerPath(vehicle), self(29999), 409)
    const pay = () => post(token, ownerPath(vehicle), payload)
    const results = await Promise.all([pay(), pay()])
    expect(results[0]).toEqual(results[1])
    expect(results[0]).toMatchObject({ status: 'held', remainingAmount: 30000 })
    await post(token, ownerPath(vehicle), { ...payload, confirmedAmount: 29999 }, 409)
    expect(await getWalletAvailability(prisma, accountId)).toMatchObject({
      balance: 70000,
      availableBalance: 70000,
      frozenAmount: 0
    })
    expect(await prisma.walletFreezeLedger.count({ where: { accountId } })).toBe(0)
    await prisma.$transaction((tx) =>
      consumeWalletFunds(tx, {
        accountId,
        amount: 60000,
        relatedType: 'test',
        relatedId: uuid(),
        description: '验证剩余可用'
      })
    )
    await post(pc, pcPath(vehicle, 'settle'), { version: 2 }, 409)
    const deduct = { version: 2, amount: 8000, reason: '车损', subOrderId, idempotencyKey: uuid() }
    const penalties = await Promise.all([1, 2].map(() => post(pc, pcPath(vehicle, 'deduct'), deduct)))
    expect(penalties[0]).toMatchObject({ deductedAmount: 8000, remainingAmount: 22000 })
    await post(store, evidencePath(subOrderId), vehicleRecord)
    const settle = { version: 4, idempotencyKey: uuid() }
    const finish = () => post(pc, pcPath(vehicle, 'settle'), settle)
    const refunds = await Promise.all([finish(), finish()])
    expect(refunds[0]).toEqual(refunds[1])
    expect(refunds[0]).toMatchObject({ status: 'settled', releasedAmount: 22000, remainingAmount: 0 })
    expect(await getWalletAvailability(prisma, accountId)).toMatchObject({
      availableBalance: 32000,
      principalBalance: 32000
    })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: first.id } })).toMatchObject({
      consumedAmount: 8000,
      remainingAmount: 2000,
      refundableAmount: 2000
    })
    expect(await prisma.walletFundingLot.findUnique({ where: { id: last.id } })).toMatchObject({
      remainingAmount: 30000,
      refundableAmount: 30000
    })
    expect(await prisma.walletTransaction.count({ where: { accountId } })).toBe(2)
    expect((await pcDetail(master.id)).guaranteeLedgers[0].allowedActions).toEqual(['report'])
    const late = { ...deduct, idempotencyKey: uuid(), version: 5 }
    await post(store, pcPath(vehicle, 'deduct'), late, 403)
    const record = await post(pc, pcPath(vehicle, 'deduct'), late)
    expect(record).toMatchObject({
      manualReview: true,
      version: 5,
      message: '超出本池余额或已结清，已记录并转人工处理'
    })
    expect(await post(pc, pcPath(vehicle, 'deduct'), late)).toEqual(record)
    expect(await post(store, evidencePath(subOrderId), vehicleRecord)).toMatchObject({ manualReview: true })
    expect((await pcDetail(master.id)).guaranteeManualCases).toHaveLength(2)
    expect(await prisma.walletTransaction.count({ where: { accountId } })).toBe(2)
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(32000)
  })
  it.each(['revoke', 'pay-wallet', 'self-first'])('待复核时本人 %s 与异人复核互斥', async (action) => {
    const { accountId, token, vehicle, master } = await fixture(150001)
    await recharge(accountId, 300002)
    const { authorizationId } = await post(token, ownerPath(vehicle, 'authorize'), self(150001))
    const application = { authorizationId, confirmedAmount: 150001, version: 2 }
    await post(pc, pcPath(vehicle, 'pay-wallet'), application)
    const detail = await app.inject({
      url: `/api/v1/enterprise-master-orders/${master.id}`,
      headers: { authorization: `Bearer ${token}` }
    })
    expect(detail.json().data.guaranteeLedgers[0]).toMatchObject({
      version: 3,
      authorizationStatus: 'pending_review',
      allowedActions: ['revoke', 'pay-wallet']
    })
    const owner = () =>
      app.inject({
        method: 'POST',
        url: ownerPath(vehicle, action === 'revoke' ? 'revoke' : 'pay-wallet'),
        headers: { authorization: `Bearer ${token}` },
        payload:
          action === 'revoke'
            ? { version: 3, authorizationId, idempotencyKey: uuid() }
            : { ...self(150001), version: 3 }
      })
    const review = () =>
      app.inject({
        method: 'POST',
        url: pcPath(vehicle, 'review'),
        headers: { authorization: `Bearer ${reviewer}` },
        payload: { ...application, version: 3, approved: true, idempotencyKey: uuid() }
      })
    const results =
      action === 'self-first' ? [await owner(), await review()] : await Promise.all([owner(), review()])
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409])
    const revoked = action === 'revoke' && results[0].statusCode === 200
    const pool = await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: vehicle } })
    expect(pool).toMatchObject({
      version: 4,
      status: revoked ? 'pending' : 'held',
      paidAmount: revoked ? 0 : 150001,
      authorizationStatus: results[0].statusCode === 200 ? 'revoked' : 'used'
    })
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(revoked ? 300002 : 150001)
    expect(await prisma.walletTransaction.count({ where: { accountId } })).toBe(revoked ? 0 : 1)
    expect(await prisma.financialPostingLedger.count({ where: { accountId } })).toBe(revoked ? 0 : 1)
    expect(await prisma.enterpriseGuaranteeAllocation.count({ where: { ledgerId: vehicle } })).toBe(
      revoked ? 0 : 1
    )
  })
  it('代付临界金额直接交款，超一分待第二人复核，撤销后不可执行', async () => {
    const { accountId, token, vehicle, traffic, master } = await fixture(150000, 150001)
    await recharge(accountId, 400000)
    for (const [id, amount] of [
      [vehicle, 150000],
      [traffic, 150001]
    ] as const) {
      const auth = await post(token, ownerPath(id, 'authorize'), self(amount))
      const payload = { version: 2, confirmedAmount: amount, authorizationId: auth.authorizationId }
      await post(store, pcPath(id, 'pay-wallet'), payload, 403)
      const result = await post(pc, pcPath(id, 'pay-wallet'), payload)
      if (amount === 150000) expect(result.status).toBe('held')
      else {
        expect(result.authorizationStatus).toBe('pending_review')
        expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(250000)
        const detail = await pcDetail(master.id)
        expect(detail.guaranteeLedgers.find((p: { id: string }) => p.id === id).allowedActions).not.toContain(
          'review'
        )
        await post(pc, pcPath(id, 'review'), { ...payload, version: 3, approved: true }, 403)
        await post(token, ownerPath(id, 'revoke'), { version: 3, authorizationId: auth.authorizationId })
        await post(reviewer, pcPath(id, 'review'), { ...payload, version: 4, approved: true }, 409)
        const next = await post(token, ownerPath(id, 'authorize'), { ...self(amount), version: 4 })
        const renewed = { ...payload, authorizationId: next.authorizationId, version: 5 }
        await post(pc, pcPath(id, 'pay-wallet'), renewed)
        const review = { ...renewed, version: 6, approved: true, idempotencyKey: uuid() }
        await Promise.all([1, 2].map(() => post(reviewer, pcPath(id, 'review'), review)))
        expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(99999)
      }
    }
  })
  it('超额本人自付免复核，混资不足原子回滚，历史证据不足不动账', async () => {
    const { accountId, token, vehicle, master } = await fixture(150001)
    const lot = await recharge(accountId, 150000)
    for (const fundingType of ['recharge_bonus', 'commission', 'recharge_principal'] as const)
      await prisma.$transaction((tx) =>
        creditWalletFunding(tx, {
          accountId,
          amount: 10000,
          fundingType,
          sourceType: 'legacy_reconciled_balance',
          sourceId: uuid(),
          description: '不可用于保证金'
        })
      )
    const body = self(150001)
    await post(token, ownerPath(vehicle), body, 409)
    expect(await prisma.walletFundingLot.findUnique({ where: { id: lot.id } })).toEqual(lot)
    expect(await prisma.enterpriseGuaranteeAllocation.count({ where: { ledgerId: vehicle } })).toBe(0)
    await recharge(accountId, 1)
    expect((await post(token, ownerPath(vehicle), body)).status).toBe('held')
    const old = await prisma.enterpriseGuaranteeLedger.create({
      data: {
        accountId,
        masterOrderId: master.id,
        guaranteeType: 'traffic',
        status: 'frozen',
        guaranteeNo: uuid(),
        amount: 1000,
        frozenAmount: 1000,
        reason: '旧账'
      }
    })
    await post(pc, pcPath(old.id, 'settle'), { version: 1 }, 409)
    expect(await prisma.enterpriseGuaranteeLedger.findUnique({ where: { id: old.id } })).toEqual(old)
  })
  it('跨店、未履约、争议、未满三十日阻断，两个池各自结清', async () => {
    const { accountId, token, vehicle, traffic, subOrderId, request } = await fixture(10000, 10000)
    await recharge(accountId, 20000)
    for (const id of [vehicle, traffic]) await post(token, ownerPath(id), self(10000))
    expect(
      (await post(pc, pcPath(vehicle, 'deduct'), { version: 2, amount: 10001, subOrderId, reason: '超额' }))
        .manualReview
    ).toBe(true)
    await prisma.enterpriseBookingRequest.update({
      where: { id: request.id },
      data: { returnStoreId: 'store_hz_002' }
    })
    await post(store, evidencePath(subOrderId), vehicleRecord, 404)
    await prisma.enterpriseBookingRequest.update({
      where: { id: request.id },
      data: { returnStoreId: storeId }
    })
    await prisma.enterpriseRentalSubOrder.update({ where: { id: subOrderId }, data: { status: 'ready' } })
    await post(store, evidencePath(subOrderId), vehicleRecord, 409)
    await prisma.enterpriseRentalSubOrder.update({ where: { id: subOrderId }, data: { status: 'fulfilled' } })
    await post(store, evidencePath(subOrderId), { ...vehicleRecord, disputesClosed: false })
    await post(pc, pcPath(vehicle, 'settle'), { version: 3 }, 409)
    await post(store, evidencePath(subOrderId), {
      ...vehicleRecord,
      checkedAt: new Date(Date.parse(returnedAt) + 1).toISOString()
    })
    await post(pc, pcPath(vehicle, 'settle'), { version: 4 })
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(10000)
    const trafficRecord = { ...vehicleRecord, guaranteeType: 'traffic', recordNo: '官方终查一' }
    await post(
      store,
      evidencePath(subOrderId),
      { ...trafficRecord, checkedAt: new Date(Date.parse(returnedAt) + 30 * 86400000 - 1).toISOString() },
      409
    )
    await post(pc, pcPath(traffic, 'settle'), { version: 2 }, 409)
    await post(store, evidencePath(subOrderId), {
      ...trafficRecord,
      checkedAt: new Date(Date.parse(returnedAt) + 30 * 86400000).toISOString()
    })
    await post(pc, pcPath(traffic, 'settle'), { version: 3 })
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(20000)
  })
  it('同户两池并发竞争不得透支，失败池无分摊或财务分录', async () => {
    const { accountId, token, vehicle, traffic } = await fixture(10000, 10000)
    await recharge(accountId, 15000)
    const responses = await Promise.all(
      [vehicle, traffic].map((id) =>
        app.inject({
          method: 'POST',
          url: ownerPath(id),
          headers: { authorization: `Bearer ${token}` },
          payload: self(10000)
        })
      )
    )
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409])
    expect((await getWalletAvailability(prisma, accountId))?.availableBalance).toBe(5000)
    expect(
      await prisma.enterpriseGuaranteeAllocation.count({ where: { ledgerId: { in: [vehicle, traffic] } } })
    ).toBe(1)
    expect(await prisma.financialPostingLedger.count({ where: { accountId } })).toBe(1)
  })
  it('退回中途遇原批次预留回滚，解除后并行扣退仅一次成功，缺取消凭证不放款', async () => {
    const { accountId, token, vehicle, subOrderId } = await fixture(20000)
    const first = await recharge(accountId, 10000)
    const second = await recharge(accountId, 10000)
    await post(token, ownerPath(vehicle), self(20000))
    await prisma.enterpriseRentalSubOrder.update({ where: { id: subOrderId }, data: { status: 'cancelled' } })
    await post(pc, pcPath(vehicle, 'settle'), { version: 2 }, 409)
    await prisma.enterpriseRentalSubOrder.update({ where: { id: subOrderId }, data: { status: 'fulfilled' } })
    await post(store, evidencePath(subOrderId), vehicleRecord)
    await prisma.walletFundingLot.update({ where: { id: first.id }, data: { status: 'reserved' } })
    await post(pc, pcPath(vehicle, 'settle'), { version: 3 }, 409)
    expect(await prisma.walletFundingLot.findUnique({ where: { id: second.id } })).toMatchObject({
      remainingAmount: 0,
      consumedAmount: 10000
    })
    expect(
      await prisma.walletFundingMovement.count({ where: { accountId, movementType: 'reverse_consume' } })
    ).toBe(0)
    await prisma.walletFundingLot.update({ where: { id: first.id }, data: { status: 'depleted' } })
    const calls = [
      ['settle', {}],
      ['deduct', { amount: 5000, reason: '车损', subOrderId }]
    ] as const
    const results = await Promise.all(
      calls.map(([action, args]) =>
        app.inject({
          method: 'POST',
          url: pcPath(vehicle, action),
          headers: { authorization: `Bearer ${pc}` },
          payload: { ...args, idempotencyKey: uuid(), version: 3 }
        })
      )
    )
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409])
    if (results[1].statusCode === 200) await post(pc, pcPath(vehicle, 'settle'), { version: 4 })
    const final = await prisma.enterpriseGuaranteeLedger.findUniqueOrThrow({ where: { id: vehicle } })
    expect(final.deductedAmount + final.releasedAmount).toBe(20000)
    expect((await getWalletAvailability(prisma, accountId))?.balance).toBe(final.releasedAmount)
  })
})
