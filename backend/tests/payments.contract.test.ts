import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import type { Prisma } from '@prisma/client'
import { prepareOnlinePayment, queryOnlinePayment, type PaymentNotice, type RefundNotice } from '../src/services/online-payment-gateway.js'
import { settleUnifiedBusinessPayment, settleUnifiedBusinessRefund } from '../src/services/unified-business-payment-service.js'
import { syncFulfillmentOrderAfterTaskCompletion } from '../src/services/fulfillment-service.js'
import { setPaymentPassword } from '../src/services/payment-password-service.js'

vi.mock('../src/services/online-payment-gateway.js', async (importOriginal) => {
  const gateway = await importOriginal<typeof import('../src/services/online-payment-gateway.js')>()
  return {
    ...gateway,
    prepareOnlinePayment: vi.fn(async () => { throw gateway.paymentError('支付渠道未配置', 503) }),
    queryOnlinePayment: vi.fn(async () => null)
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
  await prisma.systemConfig.upsert({ where: { category: 'payment' }, create: { category: 'payment', value: { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' } }, update: { value: { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' } } })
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
        authorization: `Bearer ${adminToken}`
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
        authorization: `Bearer ${adminToken}`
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
