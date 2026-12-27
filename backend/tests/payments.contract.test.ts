import { sealSystemConfig } from '../src/services/system-settings-service.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import type { Prisma } from '@prisma/client'
import { closeUnpaidOnlinePayment, prepareOnlinePayment, queryOnlinePayment, type PaymentNotice, type RefundNotice } from '../src/services/online-payment-gateway.js'
import { settleUnifiedBusinessPayment, settleUnifiedBusinessRefund } from '../src/services/unified-business-payment-service.js'
import { syncFulfillmentOrderAfterTaskCompletion } from '../src/services/fulfillment-service.js'
import { setPaymentPassword } from '../src/services/payment-password-service.js'
import { reserveMembershipEntitlement, consumeMembershipEntitlement } from '../src/services/membership-entitlement-service.js'
import { expireIncidentTopUps } from '../src/services/order-timeout-worker.js'

vi.mock('../src/services/online-payment-gateway.js', async (importOriginal) => {
  const gateway = await importOriginal<typeof import('../src/services/online-payment-gateway.js')>()
  return {
    ...gateway,
    prepareOnlinePayment: vi.fn(async () => { throw gateway.paymentError('支付渠道未配置', 503) }),
    queryOnlinePayment: vi.fn(async () => null),
    closeUnpaidOnlinePayment: vi.fn(async () => { throw gateway.paymentError('关单结果不确定', 409) })
  }
})

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''
let adminToken = ''
let originalPaymentConfig: Awaited<ReturnType<typeof prisma.systemConfig.findUnique>>

async function createOcrToken(name = '张三') {
  const ids = await Promise.all(['front', 'back'].map(async side => (await prisma.fileAsset.create({ data: { kind: 'image', url: `https://example.com/${side}-${randomUUID()}.jpg`, path: `${side}-${randomUUID()}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 100, uploadedBy: customerAccountId, storageProvider: 'oss', objectKey: `private/users/${customerAccountId}/driver-license/${side}-${randomUUID()}.jpg` } })).id))
  const session = await prisma.driverLicenseOcrSession.create({ data: { accountId: customerAccountId, frontAssetId: ids[0]!, backAssetId: ids[1]!, licenseNo: '330102199001011234', name, carClass: 'C1', validTo: new Date('2030-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupOrdersForAccount(accountId: string) {
  const orders = await prisma.order.findMany({
    where: { accountId, orderNo: { not: { startsWith: 'TEST-ACCEPTANCE-' } } },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length > 0) {
    const orderIds = orders.map((order) => order.id)
    const orderNos = orders.map((order) => order.orderNo)
    const guarantees = await prisma.orderGuaranteeLedger.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } })
    const guaranteeScope = { businessType: 'order_guarantee', businessId: { in: guarantees.map(row => row.id) } }
    const payments = await prisma.businessOnlinePayment.findMany({ where: guaranteeScope, include: { refunds: { select: { id: true } } } })
    await prisma.financialPostingLedger.deleteMany({ where: { relatedId: { in: payments.flatMap(payment => [payment.id, ...payment.refunds.map(refund => refund.id)]) } } })
    await prisma.businessOnlineRefund.deleteMany({ where: guaranteeScope })
    await prisma.businessOnlinePayment.deleteMany({ where: guaranteeScope })
    await prisma.orderGuaranteeLedger.deleteMany({ where: { orderId: { in: orderIds } } })

    await prisma.fulfillmentTaskLog.deleteMany({
      where: {
        task: {
          orderId: {
            in: orderIds
          }
        }
      }
    })

    await prisma.fulfillmentTask.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.transferProof.deleteMany({
      where: {
        orderNo: {
          in: orderNos
        }
      }
    })

    await prisma.paymentRefund.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.rentalBenefitRefund.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.orderCancellationSettlement.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.payment.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.orderStatusLog.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await prisma.order.deleteMany({
      where: {
        id: {
          in: orderIds
        }
      }
    })
  }

  await prisma.vehicleLock.deleteMany({
    where: { accountId }
  })
}

async function resetWalletBalance(accountId: string, balance = 500000) {
  await prisma.account.update({
    where: { id: accountId },
    data: { balance }
  })
  if (balance > 0) {
    const lot = await prisma.walletFundingLot.create({ data: { accountId, fundingType: 'commission', sourceType: 'payments_contract_fixture', sourceId: `fixture-${Date.now()}-${Math.random()}`, originalAmount: balance, remainingAmount: balance, refundableAmount: 0, withdrawableAmount: balance, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId, lotId: lot.id, movementType: 'credit', amount: balance, relatedType: 'payments_contract_fixture', relatedId: lot.id, description: '支付合同测试资金' } })
  }
}

async function cleanupWalletArtifacts(accountId: string) {
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.walletFundingLot.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletWithdrawal\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletTransaction\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
}

async function createPendingOrder(pickupTime = '2026-04-20 10:00:00', returnTime = '2026-04-22 10:00:00') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: {
      authorization: `Bearer ${accessToken}`
    },
    payload: {
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime,
      returnTime,
      insuranceType: 'basic',
      rentalNoticeVersion: '2026.04.17',
      rentalNoticeAccepted: true,
      insurancePlanName: '测试租赁基础险',
      additionalServices: [{ id: 'gps_navigation', name: 'GPS导航', quantity: 1, perDay: true, price: 20 }],
      remarks: 'payments contract order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: await createOcrToken()
      }
    }
  })

  expect(response.statusCode, response.body).toBe(200)
  const payload = response.json()
  expect(payload).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      id: expect.any(String),
      orderNo: expect.any(String),
      actualAmount: expect.any(Number),
      status: {
        code: 'pending'
      }
    }
  })

  return payload.data as {
    id: string
    orderNo: string
    actualAmount: number
  }
}

async function createTransferProofAsset(orderId: string) {
  const objectKey = `private/payments/${orderId}/transfer-proof/${randomUUID()}.png`
  const asset = await prisma.fileAsset.create({
    data: {
      kind: 'transfer-proof',
      url: '',
      path: objectKey,
      objectKey,
      filename: 'transfer-proof.png',
      mimeType: 'image/png',
      size: 1,
      uploadedBy: customerAccountId,
      storageProvider: 'oss',
      mirrorStatus: 'synced'
    }
  })
  return asset.id
}

beforeAll(async () => {
  originalPaymentConfig = await prisma.systemConfig.findUnique({ where: { category: 'payment' } })
  app = await createApp()
  await app.ready()

  // 每个租赁契约套件独占当前规则集合，避免全量运行时跨套件残留造成同日 vehicle_add 重叠。
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { OR: [{ id: { startsWith: 'orders-' } }, { id: { startsWith: 'payments-' } }, { id: { startsWith: 'fulfillment-' } }, { id: { startsWith: 'pub-' } }] } })

  const rentalVehicles = await prisma.vehicle.findMany({ where: { businessForms: { array_contains: ['rental'] } }, include: { store: true, brandModelProfile: true } })
  const cityIds = [...new Set(rentalVehicles.map(vehicle => vehicle.store.cityId))]
  const cityModels = [...new Map(rentalVehicles.map(vehicle => [`${vehicle.store.cityId}:${vehicle.brandModelProfileId}`, { cityId: vehicle.store.cityId, brandModelProfileId: vehicle.brandModelProfileId! }])).values()]
  const shared = { active: true, reason: '支付隔离测试', createdById: 'test' }
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-time', name: '支付时段', kind: 'time_factor', factorBasisPoints: 10000, amountCents: null, startDate: '2026-01-01', endDate: '2028-12-31', ...shared } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-city', name: '支付城市', kind: 'city_factor', factorBasisPoints: 10000, amountCents: null, startDate: null, endDate: null, ...shared, targets: { create: cityIds.map((cityId, index) => ({ id: `payments-city-target-${index}`, targetKey: `payments-city-${index}`, cityId })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-add', name: '支付车型调整', kind: 'city_add', factorBasisPoints: null, amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared, targets: { create: cityModels.map((target, index) => ({ id: `payments-add-target-${index}`, targetKey: `payments-add-${index}`, ...target })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-vehicle', name: '支付车辆差额', kind: 'vehicle_add', factorBasisPoints: null, amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared, targets: { create: rentalVehicles.map((vehicle, index) => ({ id: `payments-vehicle-target-${index}`, targetKey: `payments-vehicle-${index}`, vehicleId: vehicle.id })) } } })

  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
  await setPaymentPassword(prisma, customerAccountId, '123456', account.paymentPasswordHash ? '123456' : undefined)
  await prisma.vehicle.updateMany({ where: { businessForms: { array_contains: ['rental'] } }, data: { parameters: { licenseTypes: ['C1'] } } })
  accessToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await prisma.systemConfig.upsert({ where: { category: 'payment' }, create: { category: 'payment', value: sealSystemConfig('payment', { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' }) }, update: { value: sealSystemConfig('payment', { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' }) } })
  await cleanupOrdersForAccount(customerAccountId)
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterAll(async () => {
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['payments-time', 'payments-city', 'payments-add', 'payments-vehicle'] } } })
  if (originalPaymentConfig) await prisma.systemConfig.update({ where: { category: 'payment' }, data: { value: originalPaymentConfig.value as Prisma.InputJsonValue } })
  else await prisma.systemConfig.deleteMany({ where: { category: 'payment' } })
  await cleanupOrdersForAccount(customerAccountId)
  await cleanupWalletArtifacts(customerAccountId)
  await app.close()
})

describe('租赁保证金在线支付', () => {
  const identity = { appId: 'fixture-app', merchantId: 'fixture-merchant', payerId: 'fixture-customer' }

  async function walletSnapshot() {
    const where = { accountId: customerAccountId }
    return {
      account: await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId }, select: { balance: true } }),
      transactions: await prisma.walletTransaction.findMany({ where, orderBy: { id: 'asc' } }),
      lots: await prisma.walletFundingLot.findMany({ where, orderBy: { id: 'asc' } }),
      movements: await prisma.walletFundingMovement.findMany({ where, orderBy: { id: 'asc' } })
    }
  }

  function payGuarantee(orderId: string, guaranteeType = 'rental_deposit', extra = {}) {
    return app.inject({
      method: 'POST', url: `/api/v1/orders/${orderId}/guarantees/pay-online`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { guaranteeType, provider: 'wechat', authCode: 'fixture-auth', ...extra }
    })
  }

  function paymentNotice(paymentNo: string, amount: number): PaymentNotice {
    return { provider: 'wechat', paymentNo, transactionId: `fixture-${randomUUID()}`, amount, paidAt: new Date(), ...identity }
  }

  beforeEach(() => {
    vi.mocked(prepareOnlinePayment).mockClear().mockResolvedValue({ provider: 'wechat', ...identity, create: async () => ({ package: 'fixture-prepay' }) })
  })

  afterEach(() => {
    vi.mocked(prepareOnlinePayment).mockReset()
    vi.mocked(queryOnlinePayment).mockReset()
  })

  it.each(['wechat', 'alipay'] as const)('组合支付 %s 重取原渠道单且只扣一次余额', async provider => {
    const created = await createPendingOrder()
    await prisma.order.update({ where: { id: created.id }, data: { actualAmount: 19995 } })
    const create = vi.fn(async (_no: string, _amount: number): Promise<Record<string, string>> =>
      provider === 'wechat' ? { package: 'prepay_id=fixture' } : { tradeNO: 'fixture' })
    vi.mocked(prepareOnlinePayment).mockResolvedValue({ provider, ...identity, create })
    const payload = { orderId: created.id, orderNo: created.orderNo, paymentMethod: provider, amount: 199.95,
      splitPayment: [{ method: 'balance', amount: 120.03 }, { method: provider, amount: 79.92 }], paymentPassword: '123456', authCode: 'fixture' }
    const pay = (changes: object = {}, token = accessToken) => app.inject({ method: 'POST', url: '/api/v1/payments',
      headers: { authorization: 'Bearer ' + token }, payload: { ...payload, ...changes } })
    await cleanupWalletArtifacts(customerAccountId)
    await resetWalletBalance(customerAccountId, 12003)
    const before = await walletSnapshot()
    const detail = (token: string) => app.inject({ url: '/api/v1/orders/' + created.orderNo, headers: { authorization: 'Bearer ' + token } })
    expect((await detail(accessToken)).json().data.bankTransferAllowed).toBe(true)
    expect((await pay({ retryPaymentNo: 'missing' })).statusCode).toBe(400)
    expect(await walletSnapshot()).toEqual(before)
    const first = await pay()
    expect(first.statusCode, first.body).toBe(200)
    const original = first.json().data.channelPayment
    expect(original).toMatchObject({ paymentNo: expect.any(String), orderNo: created.orderNo, amount: 79.92, paymentMethod: provider,
      paymentParams: provider === 'wechat' ? { package: 'prepay_id=fixture' } : { tradeNO: 'fixture' } })
    const after = await walletSnapshot()
    expect(after.account.balance).toBe(before.account.balance - 12003)
    expect(after.account.balance).toBe(0)
    const summary = (await detail(accessToken)).json().data
    expect(summary.bankTransferAllowed).toBe(false)
    const split = summary.pendingSplitPayment
    expect(split).toEqual({ paymentNo: original.paymentNo, paymentMethod: provider, balanceCents: 12003, channelCents: 7992 })
    expect((await detail(adminToken)).json().data?.pendingSplitPayment).toBeUndefined()
    expect((await pay({ retryPaymentNo: 'other-order' })).statusCode).toBe(400)
    const retry = await pay({ authCode: 'fresh', retryPaymentNo: split.paymentNo })
    expect(retry.statusCode, retry.body).toBe(200)
    expect(retry.json().data).toMatchObject({ balanceAmount: 120.03, channelPayment: original })
    expect((await pay({ orderNo: 'other' })).statusCode).toBe(400)
    expect((await pay({}, adminToken)).statusCode).toBe(404)
    expect((await pay({ splitPayment: [{ method: 'balance', amount: 120 }, { method: provider, amount: 79.95 }] })).statusCode).toBe(400)
    vi.mocked(prepareOnlinePayment).mockResolvedValueOnce({ provider, ...identity, payerId: 'other-payer', create })
    expect((await pay()).statusCode).not.toBe(200)
    expect(create.mock.calls).toEqual([[original.paymentNo, 7992], [original.paymentNo, 7992]])
    expect(await walletSnapshot()).toEqual(after)
    expect(await prisma.payment.count({ where: { orderId: created.id } })).toBe(2)
  })

  it('非库存已确认阶段不能生成保证金台账或调用渠道', async () => {
    const created = await createPendingOrder()
    for (const status of ['pending', 'paid', 'in_use', 'suspended', 'settled_pending_payment', 'cancelled', 'completed', 'unknown_fixture']) {
      await prisma.order.update({ where: { id: created.id }, data: { status } })
      const response = await payGuarantee(created.id)
      expect(response.statusCode, response.body).toBe(409)
      expect(await prisma.orderGuaranteeLedger.count({ where: { orderId: created.id } })).toBe(0)
    }
    expect(prepareOnlinePayment).not.toHaveBeenCalled()
  })

  it('保留配置变更前的订单快照，并仅在核验后冻结两类保证金', async () => {
    const original = await prisma.systemConfig.findUnique({ where: { category: 'store_fee' } })
    const member = await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId }, select: { memberTagName: true, memberStartedAt: true, memberEndsAt: true } })
    const config = (vehicleDepositCents: number, violationDepositCents: number) => {
      const value = { ...original?.value as Prisma.JsonObject, vehicleDepositCents, violationDepositCents }
      return prisma.systemConfig.upsert({ where: { category: 'store_fee' }, create: { category: 'store_fee', value }, update: { value } })
    }
    try {
      await config(1_000_000, 500_000)
      await prisma.account.update({ where: { id: customerAccountId }, data: { memberTagName: 'PLUS会员', memberStartedAt: new Date(Date.now() - 86_400_000), memberEndsAt: new Date(Date.now() + 86_400_000) } })
      const created = await createPendingOrder()
      await config(1_100_000, 600_000)
      const later = await createPendingOrder('2026-04-24 10:00:00', '2026-04-26 10:00:00')
      await expect(prisma.order.findUnique({ where: { id: later.id } })).resolves.toMatchObject({
        pricingSnapshot: { guarantees: { vehicleDepositCents: 1_100_000, violationDepositCents: 600_000 } }
      })
      const before = await walletSnapshot()
      expect((await payGuarantee(created.id)).statusCode).toBe(409)
      expect(prepareOnlinePayment).not.toHaveBeenCalled()
      const ready = await prisma.order.update({ where: { id: created.id }, data: { status: 'ready' } })
      expect((await payGuarantee(created.id, 'rental_deposit', { amount: 1 })).statusCode).toBe(400)
      expect((await app.inject({ method: 'POST', url: `/api/v1/orders/${created.id}/guarantees/pay`, headers: { authorization: `Bearer ${accessToken}` }, payload: {} })).statusCode).toBe(404)
      const attempts = await Promise.all([payGuarantee(created.id), payGuarantee(created.id)])
      for (const attempt of attempts) expect(attempt.statusCode, attempt.body).toBe(200)
      const paymentNo = attempts[0]!.json().data.paymentNo as string
      expect(attempts[1]!.json().data.paymentNo).toBe(paymentNo)
      const ledger = await prisma.orderGuaranteeLedger.findMany({ where: { orderId: created.id } })
      expect(ledger).toMatchObject([{ status: 'pending', amount: 1_000_000, frozenAmount: 0 }])
      const payment = await prisma.businessOnlinePayment.findMany({ where: { businessType: 'order_guarantee', businessId: ledger[0]!.id } })
      expect(payment).toMatchObject([{ status: 'pending', amount: 1_000_000 }])
      const receipt = paymentNotice(paymentNo, 1_000_000)
      await expect(settleUnifiedBusinessPayment({ ...receipt, amount: 1 })).rejects.toMatchObject({ statusCode: 409 })
      await expect(settleUnifiedBusinessPayment({ ...receipt, payerId: 'different-payer' })).rejects.toMatchObject({ statusCode: 409 })
      await expect(Promise.all([settleUnifiedBusinessPayment(receipt), settleUnifiedBusinessPayment(receipt)])).resolves.toEqual([true, true])
      await expect(prisma.orderGuaranteeLedger.findUnique({ where: { id: ledger[0]!.id } })).resolves.toMatchObject({ status: 'frozen', frozenAmount: 1_000_000 })
      expect(await prisma.financialPostingLedger.count({ where: { relatedId: payment[0]!.id } })).toBe(1)
      expect((await payGuarantee(created.id)).statusCode).toBe(409)

      const completePickup = () => prisma.$transaction(tx => syncFulfillmentOrderAfterTaskCompletion(tx, { taskType: 'pickup', order: ready }))
      await expect(completePickup()).rejects.toMatchObject({ statusCode: 409 })
      await expect(prisma.order.findUnique({ where: { id: created.id } })).resolves.toMatchObject({ status: 'ready' })
      const violation = await payGuarantee(created.id, 'violation_deposit')
      expect(violation.statusCode, violation.body).toBe(200)
      const violationPaymentNo = violation.json().data.paymentNo as string
      vi.mocked(queryOnlinePayment).mockResolvedValueOnce(paymentNotice(violationPaymentNo, 500_000))
      const checked = await app.inject({ method: 'GET', url: `/api/v1/orders/${created.id}/guarantees/payments/${violationPaymentNo}/status`, headers: { authorization: `Bearer ${accessToken}` } })
      expect(checked.statusCode, checked.body).toBe(200)
      expect(checked.json().data.status).toBe('success')
      const guarantees = await app.inject({ method: 'GET', url: `/api/v1/orders/${created.id}/guarantees`, headers: { authorization: `Bearer ${accessToken}` } })
      const adminDetail = await app.inject({ method: 'GET', url: `/api/admin/v1/orders/${created.id}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(adminDetail.statusCode).toBe(200)
      expect(adminDetail.json().data.guaranteeDetails).toEqual([
        { guaranteeType: 'rental_deposit', requiredAmount: 10_000, paidAmount: 10_000, frozenAmount: 10_000, releasedAmount: 0, deductedAmount: 0, outstandingAmount: 0 },
        { guaranteeType: 'violation_deposit', requiredAmount: 5_000, paidAmount: 5_000, frozenAmount: 5_000, releasedAmount: 0, deductedAmount: 0, outstandingAmount: 0 }
      ])
      expect(adminDetail.json().data.outstandingIncidentTopUpAmount).toBe(0)
      expect(guarantees.json().data.items).toMatchObject([
        { guaranteeType: 'rental_deposit', requiredAmount: 10_000, frozenAmount: 10_000, outstandingAmount: 0 },
        { guaranteeType: 'violation_deposit', requiredAmount: 5_000, frozenAmount: 5_000, outstandingAmount: 0 }
      ])
      await prisma.electronicContract.create({ data: { businessType: 'rental', businessId: created.id, accountId: customerAccountId, storeId: ready.pickupStoreId, templateId: 'rental-pdf-v1', version: 1, title: '支付合同测试已签署合同', html: '{}', contentHash: 'payment-contract-test', status: 'signed', signers: [], createdBy: customerAccountId } })
      const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: ready.vehicleId }, select: { status: true } })
      try {
        await completePickup()
        await expect(prisma.order.findUnique({ where: { id: created.id } })).resolves.toMatchObject({ status: 'in_use' })
        expect(await walletSnapshot()).toEqual(before)
      } finally {
        await prisma.vehicle.update({ where: { id: ready.vehicleId }, data: vehicle })
      }
    } finally {
      await prisma.account.update({ where: { id: customerAccountId }, data: member })
      if (original) await prisma.systemConfig.update({ where: { category: 'store_fee' }, data: { value: original.value as Prisma.InputJsonValue } })
      else await prisma.systemConfig.deleteMany({ where: { category: 'store_fee' } })
    }
  })

  it('取消后迟到到账只建立一次原路退款，回调后释放台账且不改变钱包', async () => {
    const created = await createPendingOrder()
    await prisma.order.update({ where: { id: created.id }, data: { status: 'confirmed' } })
    const before = await walletSnapshot()
    const initiated = await payGuarantee(created.id)
    expect(initiated.statusCode, initiated.body).toBe(200)
    const payment = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo: initiated.json().data.paymentNo } })
    const violation = await payGuarantee(created.id, 'violation_deposit')
    expect(violation.statusCode, violation.body).toBe(200)
    const paid = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo: violation.json().data.paymentNo } })
    await settleUnifiedBusinessPayment(paymentNotice(paid.paymentNo, paid.amount))
    const cancelled = await app.inject({ method: 'POST', url: `/api/v1/orders/${created.id}/cancel`, headers: { authorization: `Bearer ${accessToken}` }, payload: { reason: '测试取消保证金订单' } })
    expect(cancelled.statusCode, cancelled.body).toBe(200)
    expect(cancelled.json().data.cancellationRequestStatus).toBe('pending')
    const approved = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/${created.id}/cancel`, headers: { authorization: `Bearer ${adminToken}` }, payload: {} })
    expect(approved.statusCode, approved.body).toBe(200)
    await expect(prisma.businessOnlineRefund.findMany({ where: { paymentId: paid.id } })).resolves.toMatchObject([{ status: 'PENDING_REVIEW', provider: 'wechat', amount: paid.amount }])
    expect((await payGuarantee(created.id, 'violation_deposit')).statusCode).toBe(409)
    const receipt = paymentNotice(payment.paymentNo, payment.amount)
    await expect(Promise.all([settleUnifiedBusinessPayment(receipt), settleUnifiedBusinessPayment(receipt)])).resolves.toEqual([true, true])
    await expect(prisma.orderGuaranteeLedger.findUnique({ where: { id: payment.businessId } })).resolves.toMatchObject({ status: 'refund_pending', frozenAmount: payment.amount, releasedAmount: 0 })
    const refunds = await prisma.businessOnlineRefund.findMany({ where: { paymentId: payment.id } })
    expect(refunds).toMatchObject([{ status: 'PENDING_REVIEW', provider: 'wechat', amount: payment.amount }])
    const refund = refunds[0]!
    const notice: RefundNotice = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: payment.amount, totalAmount: payment.amount, status: 'SUCCESS', channelRefundNo: 'fixture-refund' }
    await expect(settleUnifiedBusinessRefund(notice)).rejects.toMatchObject({ statusCode: 409 })
    await prisma.businessOnlineRefund.update({ where: { id: refund.id }, data: { status: 'PROCESSING' } })
    await expect(settleUnifiedBusinessRefund({ ...notice, status: 'ABNORMAL' })).resolves.toBe(true)
    await expect(prisma.orderGuaranteeLedger.findUnique({ where: { id: payment.businessId } })).resolves.toMatchObject({
      status: 'manual_refund_review', frozenAmount: payment.amount, releasedAmount: 0
    })
    await expect(Promise.all([settleUnifiedBusinessRefund(notice), settleUnifiedBusinessRefund(notice)])).resolves.toEqual([true, true])
    await expect(prisma.businessOnlineRefund.findUnique({ where: { id: refund.id } })).resolves.toMatchObject({ status: 'SUCCEEDED', channelRefundNo: 'fixture-refund' })
    await expect(prisma.orderGuaranteeLedger.findUnique({ where: { id: payment.businessId } })).resolves.toMatchObject({ status: 'released', frozenAmount: 0, releasedAmount: payment.amount })
    await expect(prisma.order.findUnique({ where: { id: created.id } })).resolves.toMatchObject({ status: 'cancelled' })
    expect(await walletSnapshot()).toEqual(before)
  })

  it('库存拒绝全额退租金，双保证金分别匹配原渠道且重试不重复退款', async () => {
    const created = await createPendingOrder()
    const rent = await app.inject({ method: 'POST', url: '/api/v1/payments', headers: { authorization: `Bearer ${accessToken}` },
      payload: { orderId: created.id, paymentMethod: 'balance', amount: created.actualAmount, paymentPassword: '123456' } })
    expect(rent.statusCode, rent.body).toBe(200)
    const order = await prisma.order.update({ where: { id: created.id }, data: { status: 'confirmed', inventoryDecisionStatus: 'pending' } })
    const pickup = await prisma.fulfillmentTask.create({ data: {
      taskNo: `TK-${randomUUID()}`, orderId: order.id, taskType: 'pickup', status: 'pending', createdById: customerAccountId
    } })
    const lock = await prisma.vehicleLock.create({ data: {
      vehicleId: order.vehicleId, accountId: customerAccountId, orderNo: order.orderNo, startDate: order.pickupTime,
      endDate: order.returnTime, expiresAt: new Date(Date.now() + 600000), lockType: 'customer_order'
    } })
    const before = await walletSnapshot()
    const deposits = []
    for (const [guaranteeType, provider] of [['rental_deposit', 'wechat'], ['violation_deposit', 'alipay']] as const) {
      vi.mocked(prepareOnlinePayment).mockResolvedValueOnce({ provider, ...identity, create: async () => ({ package: 'fixture-prepay' }) })
      const initiated = await payGuarantee(created.id, guaranteeType, { provider })
      expect(initiated.statusCode, initiated.body).toBe(200)
      const payment = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo: initiated.json().data.paymentNo } })
      await settleUnifiedBusinessPayment({ ...paymentNotice(payment.paymentNo, payment.amount), provider })
      deposits.push({ paymentId: payment.id, provider, amount: payment.amount, status: 'PENDING_REVIEW' })
    }
    const reject = () => app.inject({ method: 'POST', url: `/api/admin/v1/orders/${created.orderNo}/decision`, headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'reject', reason: '车辆库存不足' } })
    const responses = await Promise.all([reject(), reject()])
    expect(responses.map(response => response.statusCode).sort(), responses.map(response => response.body).join('\n')).toEqual([200, 409])
    expect(responses.find(response => response.statusCode === 200)?.json().data.cancelledFulfillmentTaskCount).toBe(1)
    await expect(prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: pickup.id } })).resolves.toMatchObject({ status: 'cancelled' })
    await expect(prisma.vehicleLock.findUniqueOrThrow({ where: { id: lock.id } })).resolves.toMatchObject({ releasedAt: expect.any(Date) })
    const rentPayment = await prisma.payment.findFirstOrThrow({ where: { orderId: created.id, status: 'success' } })
    expect(await prisma.paymentRefund.findMany({ where: { orderId: created.id }, select: { paymentId: true, amount: true, status: true } })).toEqual([
      { paymentId: rentPayment.id, amount: rentPayment.amount, status: 'pending' }
    ])
    expect(await prisma.businessOnlineRefund.findMany({ where: { paymentId: { in: deposits.map(deposit => deposit.paymentId) } }, select: { paymentId: true, provider: true, amount: true, status: true } })).toEqual(expect.arrayContaining(deposits))
    expect(await prisma.businessOnlineRefund.count({ where: { paymentId: { in: deposits.map(deposit => deposit.paymentId) } } })).toBe(2)
    expect(await walletSnapshot()).toEqual(before)
  })

  it.each([['在线', false], ['在线', true], ['余额', false], ['余额', true]] as const)('%s补款防重并按还车结果推进（已还车：%s）', async (method, returned) => {
    const created = await createPendingOrder()
    const order = await prisma.order.update({ where: { id: created.id }, data: { status: 'settled_pending_payment' } })
    const incident = await prisma.orderIncidentReport.create({ data: { orderId: order.id, reportNo: randomUUID(), reportType: 'accident', description: '补款回归', imageUrls: [], contactPhone: order.contactPhone, address: '测试地点' } })
    const decision = await prisma.orderIncidentResolutionLedger.create({ data: { incidentId: incident.id, reportNo: incident.reportNo, resolutionNo: randomUUID(), orderId: order.id, orderNo: order.orderNo, accountId: customerAccountId, responsibility: 'customer', resolution: '补款回归', attachments: [], status: 'confirmed' } })
    const topUp = await prisma.orderIncidentTopUp.create({ data: { topUpNo: randomUUID(), orderId: order.id, orderNo: order.orderNo, resolutionId: decision.id, accountId: customerAccountId, amount: 5000, reason: '补款回归', expiresAt: new Date(Date.now() + 60000) } })
    const scope = { businessType: 'incident_top_up', businessId: topUp.id }
    try {
      if (returned) await prisma.fulfillmentTask.create({ data: { taskNo: randomUUID(), orderId: order.id, taskType: 'return', status: 'completed' } })
      const headers = { authorization: `Bearer ${accessToken}` }
      const url = `/api/v1/orders/incident-top-ups/${topUp.id}`
      const before = await walletSnapshot()
      if (method === '在线' && !returned) {
        const gatewayCalls = vi.mocked(prepareOnlinePayment).mock.calls.length
        for (const status of ['pending', 'in_use', 'completed', 'cancelled', 'refunded', 'unknown_status']) {
          await prisma.order.update({ where: { id: order.id }, data: { status } })
          for (const [channel, payload] of [
            ['wallet', { paymentPassword: '123456' }],
            ['online', { provider: 'wechat', authCode: 'fixture-auth' }]
          ] as const) {
            const reply = await app.inject({ method: 'POST', url: `${url}/pay-${channel}`, headers, payload })
            expect(reply.statusCode, `${status}/${channel}: ${reply.body}`).toBe(409)
            expect(reply.json().message).toBe('当前订单状态不能支付异常补款')
          }
          await expect(prisma.order.findUnique({ where: { id: order.id } })).resolves.toMatchObject({ status })
        }
        expect(vi.mocked(prepareOnlinePayment).mock.calls).toHaveLength(gatewayCalls)
        expect(await walletSnapshot()).toEqual(before)
        expect(await prisma.walletTransaction.count({ where: { relatedType: 'order_incident_top_up', relatedId: topUp.id } })).toBe(0)
        expect(await prisma.businessOnlinePayment.count({ where: scope })).toBe(0)
        await expect(prisma.orderIncidentTopUp.findUnique({ where: { id: topUp.id } })).resolves.toMatchObject({ status: 'pending', paidAt: null })
        await prisma.order.update({ where: { id: order.id }, data: { status: 'settled_pending_payment' } })
        const create = vi.fn(async () => ({ package: 'must-not-be-created' }))
        vi.mocked(prepareOnlinePayment).mockImplementationOnce(async () => {
          await prisma.order.update({ where: { id: order.id }, data: { status: 'completed' } })
          return { provider: 'wechat', ...identity, create }
        })
        const raced = await app.inject({ method: 'POST', url: `${url}/pay-online`, headers, payload: { provider: 'wechat', authCode: 'fixture-auth' } })
        expect(raced.statusCode, raced.body).toBe(409)
        expect(raced.json().message).toBe('当前订单状态不能支付异常补款')
        expect(create).not.toHaveBeenCalled()
        expect(await prisma.businessOnlinePayment.count({ where: scope })).toBe(0)
        await prisma.order.update({ where: { id: order.id }, data: { status: 'settled_pending_payment' } })
      }
      if (method === '余额') {
        const pay = (paymentPassword: string) => app.inject({ method: 'POST', url: `${url}/pay-wallet`, headers, payload: { paymentPassword } })
        expect((await pay('000000')).statusCode).not.toBe(200)
        expect(await walletSnapshot()).toEqual(before)
        const replies = await Promise.all([pay('123456'), pay('123456')])
        for (const reply of replies) expect(reply.statusCode, reply.body).toBe(200)
        await expect(prisma.order.findUnique({ where: { id: order.id } })).resolves.toMatchObject({ status: returned ? 'completed' : 'in_use' })
        const contractAtCompletion = await prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId: order.id } })
        // 补款不生成交车合同依据。
      expect(contractAtCompletion).toBeNull()
        const after = await walletSnapshot()
        const replay = await pay('123456')
        expect(replay.statusCode, replay.body).toBe(200)
        expect(replay.json().data.status).toBe('paid')
        expect(await walletSnapshot()).toEqual(after)
        expect(await prisma.walletTransaction.count({ where: { relatedType: 'order_incident_top_up', relatedId: topUp.id } })).toBe(1)
        expect(await prisma.businessOnlinePayment.count({ where: scope })).toBe(0)
        return
      }
      const online = await app.inject({ method: 'POST', url: `${url}/pay-online`, headers, payload: { provider: 'wechat', authCode: 'fixture-auth' } })
      expect(online.statusCode, online.body).toBe(200)
      const paymentNo = online.json().data.paymentNo as string
      const wallet = await app.inject({ method: 'POST', url: `${url}/pay-wallet`, headers, payload: { paymentPassword: '123456' } })
      expect(wallet.statusCode, wallet.body).toBe(409)
      expect(await walletSnapshot()).toEqual(before)
      const list = await app.inject({ url: `/api/v1/orders/${order.id}/incident-top-ups`, headers })
      expect(list.json().data.items).toContainEqual(expect.objectContaining({ id: topUp.id, pendingPaymentNo: paymentNo }))
      expect((await app.inject({ url: `${url}/payment-status`, headers: { authorization: `Bearer ${adminToken}` } })).statusCode).toBe(404)
      const scanAt = new Date(Date.now() + 120000)
      vi.mocked(queryOnlinePayment).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
      await expireIncidentTopUps(prisma, scanAt)
      await expect(prisma.orderIncidentTopUp.findUnique({ where: { id: topUp.id } })).resolves.toMatchObject({ status: 'pending', paidAt: null })
      await expect(prisma.order.findUnique({ where: { id: order.id } })).resolves.toMatchObject({ status: 'settled_pending_payment' })
      vi.mocked(queryOnlinePayment).mockResolvedValueOnce(null).mockResolvedValueOnce(paymentNotice(paymentNo, 5000))
      await expireIncidentTopUps(prisma, scanAt)
      expect(closeUnpaidOnlinePayment).toHaveBeenCalledWith('wechat', paymentNo)
      expect((await app.inject({ url: `${url}/payment-status`, headers })).json().data.status).toBe('paid')
      await expect(prisma.order.findUnique({ where: { id: order.id } })).resolves.toMatchObject({ status: returned ? 'completed' : 'in_use' })
      const contractAtCompletion = await prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId: order.id } })
      // 补款不生成交车合同依据。
      expect(contractAtCompletion).toBeNull()
      expect(await prisma.businessOnlinePayment.count({ where: { ...scope, status: 'success' } })).toBe(1)
      const original = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo } })
      const refund = await prisma.businessOnlineRefund.create({ data: {
        refundNo: randomUUID(), idempotencyKey: randomUUID(), paymentId: original.id, ...scope,
        accountId: customerAccountId, provider: 'wechat', amount: 1200, reason: '异常补款退款回归', status: 'PROCESSING'
      } })
      const notice: RefundNotice = { provider: 'wechat', refundNo: refund.refundNo, paymentNo, amount: 1200, totalAmount: original.amount, status: 'SUCCESS', channelRefundNo: randomUUID() }
      await expect(Promise.all([settleUnifiedBusinessRefund(notice), settleUnifiedBusinessRefund(notice)])).resolves.toEqual([true, true])
      await expect(prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: refund.id } })).resolves.toMatchObject({ status: 'SUCCEEDED' })
      expect(await prisma.financialPostingLedger.count({ where: { relatedId: refund.id, postingType: 'refund_channel', amount: 1200 } })).toBe(1)
      expect(await walletSnapshot()).toEqual(before)
    } finally {
      const payments = await prisma.businessOnlinePayment.findMany({ where: scope, select: { id: true } })
      const refunds = await prisma.businessOnlineRefund.findMany({ where: scope, select: { id: true } })
      await prisma.financialPostingLedger.deleteMany({ where: { relatedId: { in: [...payments, ...refunds].map(row => row.id) } } })
      await prisma.businessOnlineRefund.deleteMany({ where: scope })
      await prisma.businessOnlinePayment.deleteMany({ where: scope })
      await prisma.orderIncidentTopUp.delete({ where: { id: topUp.id } })
      await prisma.orderIncidentResolutionLedger.delete({ where: { id: decision.id } })
      await prisma.orderIncidentReport.delete({ where: { id: incident.id } })
    }
  })

  it('库存拒绝时只返还一次已预占的日租抵扣天数', async () => {
    const created = await createPendingOrder()
    const coupon = await prisma.coupon.create({ data: { id: randomUUID(), name: '日租抵扣测试券', type: 'discount', amount: 0, couponKind: 'daily_rental_day', unit: 'day', quantity: 3, scope: '房车租赁', categoryCode: 'vehicle', categoryName: '房车', applicableProducts: ['vehicle'] } })
    const owned = await prisma.userCoupon.create({ data: { accountId: customerAccountId, couponId: coupon.id, orderId: created.id, orderNo: created.orderNo, status: 'available', remainingUnits: 1, reservedUnits: 2 } })
    try {
      await prisma.order.update({ where: { id: created.id }, data: { couponId: coupon.id, pricingSnapshot: { dailyRentalRedeemedDays: 2, couponDiscountCents: 20000 } } })
      const reject = () => app.inject({ method: 'POST', url: `/api/admin/v1/orders/${created.orderNo}/decision`, headers: { authorization: `Bearer ${adminToken}` }, payload: { action: 'reject', reason: '档期不足，返还日租券' } })
      const replies = await Promise.all([reject(), reject()])
      expect(replies.map(reply => reply.statusCode).sort(), replies.map(reply => reply.body).join('\n')).toEqual([200, 409])
      await expect(prisma.userCoupon.findUnique({ where: { id: owned.id } })).resolves.toMatchObject({ remainingUnits: 3, reservedUnits: 0, orderId: null, orderNo: null })
      expect(await prisma.rentalBenefitRefund.findMany({ where: { orderId: created.id }, select: { sourceId: true, quantity: true, status: true } })).toEqual([{ sourceId: coupon.id, quantity: 2, status: 'completed' }])
    } finally {
      await prisma.coupon.delete({ where: { id: coupon.id } })
    }
  })

  it('取消仅使用会员权益的订单时返还一次并完成权益结算', async () => {
    const created = await createPendingOrder()
    const benefit = await prisma.membershipBenefit.create({ data: { id: randomUUID(), name: '取消权益测试', description: '取消权益测试', icon: 'gift', type: 'DISCOUNT' } })
    const entitlement = await prisma.membershipEntitlement.create({ data: { benefitId: benefit.id, accountId: customerAccountId, sourceType: 'test', reason: '取消权益测试', remainingQuantity: 1 } })
    try {
      const usage = { entitlementId: entitlement.id, accountId: customerAccountId, quantity: 1, businessType: 'rental_order', businessId: created.id, reason: '租赁使用会员权益' }
      const reserved = await reserveMembershipEntitlement(prisma, { ...usage, idempotencyKey: `${created.id}:reserve`, expectedVersion: entitlement.version })
      await consumeMembershipEntitlement(prisma, { ...usage, idempotencyKey: `${created.id}:consume`, expectedVersion: reserved.version })
      await prisma.order.update({ where: { id: created.id }, data: { pricingSnapshot: { membershipBenefits: [{ entitlementId: entitlement.id, quantity: 1, amountCents: 1000, state: 'consumed' }] } } })
      const cancel = () => app.inject({ method: 'POST', url: `/api/v1/orders/${created.id}/cancel`, headers: { authorization: `Bearer ${accessToken}` }, payload: { reason: '取消会员权益测试订单' } })
      const replies = await Promise.all([cancel(), cancel()])
      expect(replies.some(reply => reply.statusCode === 200), replies.map(reply => reply.body).join('\n')).toBe(true)
      await expect(prisma.membershipEntitlement.findUnique({ where: { id: entitlement.id } })).resolves.toMatchObject({ usedQuantity: 0, remainingQuantity: 1 })
      const settlement = await prisma.orderCancellationSettlement.findUniqueOrThrow({ where: { orderId: created.id }, include: { benefitRefunds: true } })
      expect(settlement.benefitRefundStatus).toBe('completed')
      expect(settlement.benefitRefunds).toEqual([expect.objectContaining({ sourceId: entitlement.id, benefitType: 'membership_entitlement', quantity: 1 })])
      const detail = await app.inject({ url: `/api/admin/v1/orders/${created.id}`, headers: { authorization: `Bearer ${adminToken}` } })
      expect(detail.statusCode, detail.body).toBe(200)
      expect(detail.json().data.refundSummary).toMatchObject({ items: [], settlement: { benefitRefundStatus: 'completed', cashRefundAmount: 0, settlementStatus: 'completed' } })
    } finally {
      await prisma.membershipEntitlementEvent.deleteMany({ where: { entitlementId: entitlement.id } })
      await prisma.membershipEntitlement.delete({ where: { id: entitlement.id } })
      await prisma.membershipBenefit.delete({ where: { id: benefit.id } })
    }
  })

  it('取消与支付到账并发时仍只登记一次原路退款', async () => {
    const created = await createPendingOrder()
    await prisma.order.update({ where: { id: created.id }, data: { status: 'confirmed' } })
    const before = await walletSnapshot()
    const initiated = await payGuarantee(created.id)
    expect(initiated.statusCode, initiated.body).toBe(200)
    const payment = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo: initiated.json().data.paymentNo } })
    const [cancelled, settled] = await Promise.all([
      app.inject({ method: 'POST', url: `/api/v1/orders/${created.id}/cancel`, headers: { authorization: `Bearer ${accessToken}` }, payload: { reason: '测试并发取消' } }),
      settleUnifiedBusinessPayment(paymentNotice(payment.paymentNo, payment.amount))
    ])
    expect(cancelled.statusCode, cancelled.body).toBe(200)
    expect(settled).toBe(true)
    if (cancelled.json().data.cancellationRequestStatus === 'pending') {
      const approved = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/${created.id}/cancel`, headers: { authorization: `Bearer ${adminToken}` }, payload: {} })
      expect(approved.statusCode, approved.body).toBe(200)
    }
    await expect(prisma.order.findUnique({ where: { id: created.id } })).resolves.toMatchObject({ status: 'cancelled' })
    await expect(prisma.businessOnlineRefund.findMany({ where: { paymentId: payment.id } })).resolves.toMatchObject([{ status: 'PENDING_REVIEW', amount: payment.amount, provider: 'wechat' }])
    await expect(prisma.orderGuaranteeLedger.findUnique({ where: { id: payment.businessId } })).resolves.toMatchObject({ status: 'refund_pending', frozenAmount: payment.amount })
    expect(await walletSnapshot()).toEqual(before)
  })
})

it('confirms inventory before payment without requiring a successful payment', async () => {
  const createdOrder = await createPendingOrder()

  const decisionResponse = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { action: 'approve' }
  })

  expect(decisionResponse.statusCode).toBe(200)
  expect(decisionResponse.json()).toMatchObject({
    code: 0,
    data: { orderNo: createdOrder.orderNo, action: 'approve', status: 'pending' }
  })

  const order = await prisma.order.findUniqueOrThrow({ where: { id: createdOrder.id } })
  expect(order.inventoryDecisionStatus).toBe('confirmed')
  expect(order.status).toBe('pending')
})

describe('payments contract', () => {
  it('returns wallet balance for the payment page', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users/wallet',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        balance: 5000,
        frozenAmount: expect.any(Number),
        totalIncome: expect.any(Number),
        totalExpense: expect.any(Number)
      }
    })
  })

  it('marks the order as paid when creating a balance payment', async () => {
    const createdOrder = await createPendingOrder()

    const createPaymentResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderId: createdOrder.id,
        paymentMethod: 'balance',
        amount: createdOrder.actualAmount,
        paymentPassword: '123456'
      }
    })

    expect(createPaymentResponse.statusCode).toBe(200)
    const createPaymentPayload = createPaymentResponse.json()
    expect(createPaymentPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo: expect.any(String),
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance',
        paidAt: expect.any(String)
      }
    })

    const paymentStatusResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${createPaymentPayload.data.paymentNo}/status`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(paymentStatusResponse.statusCode).toBe(200)
    expect(paymentStatusResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo: createPaymentPayload.data.paymentNo,
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance',
        amount: createdOrder.actualAmount,
        paidAt: expect.any(String)
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'paid'
        }
      }
    })

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/users/wallet',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        balance: 5000 - createdOrder.actualAmount,
        totalExpense: createdOrder.actualAmount
      }
    })

    const transactionsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(transactionsResponse.statusCode).toBe(200)
    expect(transactionsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          expect.objectContaining({
            type: 'EXPENSE',
            source: 'ORDER_PAYMENT',
            amount: createdOrder.actualAmount,
            status: 'success',
            relatedType: 'order',
            relatedId: createdOrder.id
          })
        ]
      }
    })
  })

  it('does not persist an online payment when the gateway rejects its configuration', async () => {
    const order = await createPendingOrder()
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { orderId: order.id, paymentMethod: 'wechat', amount: order.actualAmount } })
    expect(response.statusCode).toBe(503)
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(0)
  })

  it.each(['expired', 'cancelling'])('拒绝不符合资格的转账并保持详情一致 %s', async state => {
    const order = await createPendingOrder()
    const headers = { authorization: 'Bearer ' + accessToken }
    const detail = () => app.inject({ url: '/api/v1/orders/' + order.orderNo, headers })
    expect((await detail()).json().data.bankTransferAllowed).toBe(true)
    const asset = await createTransferProofAsset(order.id)
    await prisma.order.update({ where: { id: order.id }, data: state === 'expired'
      ? { paymentDeadline: new Date(Date.now() - 1000) } : { cancellationRequestStatus: 'pending' } })
    expect((await detail()).json().data.bankTransferAllowed).toBe(false)
    const result = await app.inject({ method: 'POST', url: '/api/v1/payments/transfer-proof', headers,
      payload: { orderNo: order.orderNo, assetIds: [asset] } })
    expect(result.statusCode, result.body).toBe(409)
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(0)
    expect(await prisma.transferProof.count({ where: { orderNo: order.orderNo } })).toBe(0)
  })

  it('submits transfer proof and exposes a pending bank transfer payment summary', async () => {
    const createdOrder = await createPendingOrder()

    const transferProofResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'bank transfer submitted from contract test'
      }
    })

    expect(transferProofResponse.statusCode).toBe(200)
    expect(transferProofResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        proofId: expect.any(String),
        paymentNo: expect.any(String),
        orderNo: createdOrder.orderNo,
        status: 'submitted',
        assetIds: expect.any(Array),
        submittedAt: expect.any(String)
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'pending'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'pending',
          proofCount: 1,
          reviewStatus: 'pending'
        },
        transferProofs: [
          {
            assetIds: expect.any(Array),
            remark: 'bank transfer submitted from contract test',
            reviewStatus: 'pending'
          }
        ]
      }
    })
  })

  it('rejects transfer proofs that contain legacy public image URLs without private asset IDs', async () => {
    const createdOrder = await createPendingOrder()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        orderNo: createdOrder.orderNo,
        imageUrls: ['https://example.invalid/legacy-proof.jpg'],
        remark: 'legacy URL must be rejected'
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toBe('请求参数不符合要求')
  })

  it('rejects order navigation metadata from the transfer proof submission contract', async () => {
    const createdOrder = await createPendingOrder()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        orderType: 'removed_domain',
        projectId: 'project-navigation-only',
        remark: 'navigation metadata must not be part of submission'
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toBe('请求参数不符合要求')
  })

  it('keeps payment approval in finance review and lets order confirmation create the pickup task handoff', async () => {
    const createdOrder = await createPendingOrder()
    const approvedRemark = 'payment verified'

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'approve this proof'
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        remark: approvedRemark
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    const reviewPayload = reviewResponse.json()
    expect(reviewPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        paymentNo: expect.any(String),
        paymentStatus: 'success',
        orderStatus: 'paid',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: null,
        fulfillmentTaskNo: null
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'paid'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'success',
          reviewStatus: 'approved',
          reviewRemark: approvedRemark
        },
        transferProofs: [
          {
            reviewStatus: 'approved',
            reviewRemark: approvedRemark,
            reviewedAt: expect.any(String)
          }
        ]
      }
    })

    const orderListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderListResponse.statusCode).toBe(200)
    const orderListPayload = orderListResponse.json()
    expect(orderListPayload.code).toBe(0)

    const approvedOrder = Array.isArray(orderListPayload.data?.orders)
      ? orderListPayload.data.orders.find((order: { orderNo?: string }) => order.orderNo === createdOrder.orderNo)
      : null

    expect(approvedOrder).toMatchObject({
      orderNo: createdOrder.orderNo,
      status: {
        code: 'paid'
      },
      paymentSummary: {
        paymentMethod: 'bank_transfer',
        paymentStatus: 'success',
        reviewStatus: 'approved',
        reviewRemark: approvedRemark
      },
      latestTransferProofReviewStatus: 'approved',
      latestTransferProofReviewRemark: approvedRemark
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toBeNull()

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    const decisionPayload = decisionResponse.json()
    expect(decisionPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        status: 'ready',
        fulfillmentTaskCreated: true,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })

    const confirmedTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(confirmedTaskListResponse.statusCode).toBe(200)
    const confirmedTaskListPayload = confirmedTaskListResponse.json()
    expect(confirmedTaskListPayload.code).toBe(0)

    const confirmedPickupTask = Array.isArray(confirmedTaskListPayload.data?.tasks)
      ? confirmedTaskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(confirmedPickupTask).toMatchObject({
      id: decisionPayload.data.fulfillmentTaskId,
      taskNo: decisionPayload.data.fulfillmentTaskNo,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      assigneeId: null,
      status: {
        code: 'pending'
      },
      orderStatus: {
        code: 'ready'
      }
    })
  })

  it('reuses an existing open pickup task when confirming a paid order', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'approve against an existing pickup task'
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        remark: 'payment verified before order confirmation'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        paymentNo: expect.any(String),
        paymentStatus: 'success',
        orderStatus: 'paid',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: null,
        fulfillmentTaskNo: null
      }
    })

    const existingTask = await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKPAYMENT${Date.now()}`,
        orderId: createdOrder.id,
        taskType: 'pickup',
        status: 'pending',
        createdById: customerAccountId
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        status: 'ready',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: existingTask.id,
        fulfillmentTaskNo: existingTask.taskNo
      }
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTasks = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.filter((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        )
      : []

    expect(pickupTasks).toHaveLength(1)
    expect(pickupTasks[0]).toMatchObject({
      id: existingTask.id,
      taskNo: existingTask.taskNo,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      assigneeId: null,
      status: {
        code: 'pending'
      },
      orderStatus: {
        code: 'ready'
      }
    })
  })

  it('confirms inventory before a bank transfer proof is approved', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'submit proof but do not approve yet'
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: { orderNo: createdOrder.orderNo, action: 'approve', status: 'pending' }
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toBeNull()
  })

  it('rejects inventory before a bank transfer proof is reviewed', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'submit proof but do not reject order before finance review'
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        reason: '车辆库存不足'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: { orderNo: createdOrder.orderNo, action: 'reject', status: 'cancelled' }
    })

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id }
    })
    expect(order.status).toBe('cancelled')
    expect(order.inventoryDecisionStatus).toBe('rejected')
  })

  it('confirms a balance-paid rental order before creating the pickup task handoff', async () => {
    const createdOrder = await createPendingOrder()

    const paymentResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderId: createdOrder.id,
        paymentMethod: 'balance',
        amount: createdOrder.actualAmount,
        paymentPassword: '123456'
      }
    })

    expect(paymentResponse.statusCode).toBe(200)
    expect(paymentResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance'
      }
    })

    const preConfirmTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(preConfirmTaskListResponse.statusCode).toBe(200)
    const preConfirmTaskListPayload = preConfirmTaskListResponse.json()
    const preConfirmPickupTask = Array.isArray(preConfirmTaskListPayload.data?.tasks)
      ? preConfirmTaskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(preConfirmPickupTask).toBeNull()

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: 'ready',
        fulfillmentTaskCreated: true,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })
  })

  it('allows pc admin to reject the latest pending bank transfer proof and move the order back to pending', async () => {
    const createdOrder = await createPendingOrder()
    const rejectedRemark = '到账金额不匹配'

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'reject this proof'
      }
    })

    const pickupTaskBeforeReject = await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKREJECT${Date.now()}`,
        orderId: createdOrder.id,
        taskType: 'pickup',
        status: 'pending',
        createdById: customerAccountId
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'reject',
        remark: rejectedRemark
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'reject',
        paymentNo: expect.any(String),
        paymentStatus: 'failed',
        orderStatus: 'pending',
        cancelledFulfillmentTaskCount: 1
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'pending'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'failed',
          reviewStatus: 'rejected',
          reviewRemark: rejectedRemark
        },
        transferProofs: [
          {
            reviewStatus: 'rejected',
            reviewRemark: rejectedRemark,
            reviewedAt: expect.any(String)
          }
        ]
      }
    })

    const orderListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderListResponse.statusCode).toBe(200)
    const orderListPayload = orderListResponse.json()
    expect(orderListPayload.code).toBe(0)

    const rejectedOrder = Array.isArray(orderListPayload.data?.orders)
      ? orderListPayload.data.orders.find((order: { orderNo?: string }) => order.orderNo === createdOrder.orderNo)
      : null

    expect(rejectedOrder).toMatchObject({
      orderNo: createdOrder.orderNo,
      status: {
        code: 'pending'
      },
      paymentSummary: {
        paymentMethod: 'bank_transfer',
        paymentStatus: 'failed',
        reviewStatus: 'rejected',
        reviewRemark: rejectedRemark
      },
      latestTransferProofReviewStatus: 'rejected',
      latestTransferProofReviewRemark: rejectedRemark
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toMatchObject({
      id: pickupTaskBeforeReject.id,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      status: {
        code: 'cancelled'
      }
    })
  })
})

describe('托管成本在线支付', () => {
  it('冻结成本单金额，拦截余额并行支付，仅在校验原渠道回执后推进待安排', async () => {
    const identity = { appId: 'fixture-app', merchantId: 'fixture-merchant', payerId: 'fixture-owner' }
    vi.mocked(prepareOnlinePayment).mockClear().mockResolvedValue({
      provider: 'wechat', ...identity, create: async () => ({ package: 'fixture-cost-prepay' })
    })
    const owner = await prisma.account.create({
      data: { phone: '13800008896', roles: [], userType: 'customer', nickname: '托管成本测试车主', passwordHash: 'unused', balance: 10000 }
    })
    const binding = await prisma.hostingVehicleBinding.create({
      data: { accountId: owner.id, vehicleId: 'vehicle_002', sourceType: 'hosting_cost_test', status: 'active', plateNumber: '沪A-COST' }
    })
    let chargeId: string | undefined
    try {
      const issue = await app.inject({
        method: 'POST', url: `/api/admin/v1/hosting/bindings/${binding.id}/cost-charges`,
        headers: { authorization: `Bearer ${adminToken}` }, payload: { costType: '保养', amount: 12.34, reason: '更换滤芯' }
      })
      expect(issue.statusCode, issue.body).toBe(200)
      chargeId = issue.json().data.id
      const url = `/api/v1/hosting/cost-charges/${chargeId}/pay`
      const headers = { authorization: 'Bearer ' + await issueTestCustomerToken(app, owner.id) }
      const payload = { method: 'wechat', authCode: 'fixture-code' }
      expect((await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${accessToken}` }, payload })).statusCode).toBe(404)
      expect(prepareOnlinePayment).not.toHaveBeenCalled()
      const response = await app.inject({ method: 'POST', url, headers, payload })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.paymentParams).toEqual({ package: 'fixture-cost-prepay' })
      const paymentNo = response.json().data.paymentNo
      const payment = await prisma.businessOnlinePayment.findUniqueOrThrow({ where: { paymentNo } })
      expect(payment).toMatchObject({ businessType: 'hosting_cost', businessId: chargeId, accountId: owner.id, amount: 1234, status: 'pending' })
      expect((await app.inject({ method: 'POST', url, headers, payload })).json().data.paymentNo).toBe(paymentNo)
      await setPaymentPassword(prisma, owner.id, '123456')
      expect((await app.inject({ method: 'POST', url, headers, payload: { method: 'balance', paymentPassword: '123456' } })).statusCode).toBe(409)
      const notice: PaymentNotice = {
        ...identity, provider: 'wechat', paymentNo, transactionId: `fixture-cost-${randomUUID()}`, amount: 1234, paidAt: new Date()
      }
      await expect(settleUnifiedBusinessPayment({ ...notice, amount: 1 })).rejects.toMatchObject({ statusCode: 409 })
      await expect(settleUnifiedBusinessPayment({ ...notice, payerId: 'different-owner' })).rejects.toMatchObject({ statusCode: 409 })
      expect((await prisma.hostingCostCharge.findUniqueOrThrow({ where: { id: chargeId } })).status).toBe('pending')
      await expect(Promise.all([settleUnifiedBusinessPayment(notice), settleUnifiedBusinessPayment(notice)])).resolves.toEqual([true, true])
      expect(await prisma.hostingCostCharge.findUniqueOrThrow({ where: { id: chargeId } })).toMatchObject({
        status: 'paid', serviceStatus: 'pending', paymentMethod: 'wechat', paidAt: notice.paidAt
      })
      expect(await prisma.financialPostingLedger.count({ where: { relatedId: payment.id, amount: 1234 } })).toBe(1)
      expect(await prisma.walletTransaction.count({ where: { accountId: owner.id } })).toBe(0)
      expect(await prisma.account.findUniqueOrThrow({ where: { id: owner.id }, select: { balance: true } })).toEqual({ balance: 10000 })
    } finally {
      const payments = await prisma.businessOnlinePayment.findMany({ where: { accountId: owner.id }, select: { id: true } })
      await prisma.financialPostingLedger.deleteMany({ where: { relatedId: { in: payments.map(row => row.id) } } })
      await prisma.businessOnlinePayment.deleteMany({ where: { accountId: owner.id } })
      await prisma.adminAuditLog.deleteMany({ where: { targetId: chargeId ?? 'missing' } })
      await prisma.notificationMessage.deleteMany({ where: { metadata: { path: '$.chargeId', equals: chargeId ?? 'missing' } } })
      await prisma.hostingVehicleBinding.delete({ where: { id: binding.id } })
      await prisma.account.delete({ where: { id: owner.id } })
      vi.mocked(prepareOnlinePayment).mockReset()
    }
  })
})
