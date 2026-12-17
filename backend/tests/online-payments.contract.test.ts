import { constants, createCipheriv, generateKeyPairSync, privateDecrypt, publicEncrypt, randomUUID, sign, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { AlipaySdk } from 'alipay-sdk'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import * as gateway from '../src/services/online-payment-gateway.js'
import * as postings from '../src/services/financial-posting-service.js'
import { cancelRentalOrder, cancelRentalOrderInTransaction } from '../src/services/rental-order-cancellation-service.js'
import { settleOnlinePayment, settleOnlineRefund } from '../src/services/online-payment-service.js'
import { reconcileOnlineRefunds } from '../src/services/online-payment-reconciliation-worker.js'

const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })
const config = { enabled: true, appId: 'wx-test-app', appSecret: 'test-secret', mchId: 'test-mch', certSerialNo: 'test-serial',
  apiV3Key: '12345678901234567890123456789012', privateKey: keys.privateKey,
  publicKey: keys.publicKey, publicKeyId: 'PUB_KEY_ID_TEST', callbackOrigin: 'https://test.example' }
const sdk = new AlipaySdk({ appId: config.appId, privateKey: keys.privateKey, alipayPublicKey: keys.publicKey, keyType: 'PKCS8' })
let app: Awaited<ReturnType<typeof createApp>>
let accountId: string
let token: string
const orderIds: string[] = []
const orderNos: string[] = []
const campsiteIds: string[] = []
const tourIds: string[] = []

async function order() {
  const record = await prisma.order.create({ data: {
    orderNo: `TEST-ONLINE-${randomUUID()}`, accountId, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
    pickupTime: new Date('2027-01-01'), returnTime: new Date('2027-01-02'), status: 'pending', totalAmount: 1234, actualAmount: 1234,
    contactName: '[TEST]正式支付协议', contactPhone: '13800000000'
  } })
  orderIds.push(record.id); orderNos.push(record.orderNo)
  return record
}
async function createPayment(provider: 'wechat' | 'alipay' = 'wechat') {
  const target = await order()
  const response = await app.inject({ method: 'POST', url: '/api/v1/payments', headers: { authorization: `Bearer ${token}` },
    payload: { orderId: target.id, paymentMethod: provider, amount: 12.34, authCode: 'one-use-code' } })
  expect(response.statusCode).toBe(200)
  return { target, payment: response.json().data }
}
function notice(paymentNo: string, extra: Partial<gateway.PaymentNotice> = {}): gateway.PaymentNotice {
  return { provider: 'wechat', paymentNo, transactionId: randomUUID(), amount: 1234,
    appId: config.appId, merchantId: config.mchId, payerId: 'payer-test', paidAt: new Date('2026-09-17T10:00:00+08:00'), ...extra }
}
function signedWechat(value: gateway.PaymentNotice, timestamp = `${Math.floor(Date.now() / 1000)}`) {
  const plaintext = JSON.stringify({ appid: value.appId, mchid: value.merchantId, out_trade_no: value.paymentNo,
    transaction_id: value.transactionId, amount: { total: value.amount, currency: 'CNY' }, payer: { openid: value.payerId },
    trade_state: 'SUCCESS', trade_type: 'JSAPI', success_time: value.paidAt.toISOString() })
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.apiV3Key), '123456789012')
  cipher.setAAD(Buffer.from('transaction'))
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
  const raw = JSON.stringify({ event_type: 'TRANSACTION.SUCCESS', resource: {
    algorithm: 'AEAD_AES_256_GCM', ciphertext: encrypted.toString('base64'), nonce: '123456789012', associated_data: 'transaction'
  } })
  return { raw, headers: { 'content-type': 'application/json', 'wechatpay-serial': config.publicKeyId,
    'wechatpay-timestamp': timestamp, 'wechatpay-nonce': 'test-nonce',
    'wechatpay-signature': sign('RSA-SHA256', Buffer.from(`${timestamp}\ntest-nonce\n${raw}\n`), keys.privateKey).toString('base64') } }
}
function signedAlipay(paymentNo: string, overrides: Record<string, string> = {}) {
  const fields: Record<string, string> = { app_id: config.appId, seller_id: config.mchId, buyer_open_id: 'payer-test',
    out_trade_no: paymentNo, trade_no: randomUUID(), trade_status: 'TRADE_SUCCESS', total_amount: '12.34',
    gmt_payment: '2026-09-17 10:00:00', subject: '叨叨+房车 & 测试', ...overrides }
  const canonical = Object.keys(fields).sort().map(key => `${key}=${fields[key]}`).join('&')
  return new URLSearchParams({ ...fields, sign_type: 'RSA2', sign: sign('RSA-SHA256', Buffer.from(canonical), keys.privateKey).toString('base64') }).toString()
}
let financeToken: string
beforeAll(async () => {
  app = await createApp(); await app.ready()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  token = login.json().data.token
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const financeLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(financeLogin.statusCode).toBe(200)
  financeToken = financeLogin.json().data.token
})
beforeEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.spyOn(gateway, 'prepareOnlinePayment').mockImplementation(async provider => ({
    provider, appId: config.appId, merchantId: config.mchId, payerId: 'payer-test',
    create: async (): Promise<Record<string, string>> => provider === 'wechat' ? { timeStamp: '1', nonceStr: 'nonce', package: 'prepay_id=test', signType: 'RSA', paySign: 'test' } : { tradeNO: 'alipay-trade' }
  }))
  vi.spyOn(gateway, 'wechatConfig').mockResolvedValue(config)
  vi.spyOn(gateway, 'alipayConfig').mockResolvedValue({ enabled: true, appId: config.appId, signType: 'RSA2', merchantPrivateKey: '', alipayPublicKey: '', notifyUrl: '', merchantId: config.mchId, sdk })
  vi.spyOn(gateway, 'queryOnlinePayment').mockResolvedValue(null)
})
afterAll(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await prisma.financialPostingLedger.deleteMany({ where: { orderNo: { in: orderNos } } })
  await prisma.orderStatusLog.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.paymentRefund.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.orderCancellationSettlement.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
  await prisma.campsiteBookingPayment.deleteMany({ where: { bookingId: { in: campsiteIds } } })
  await prisma.campsiteBooking.deleteMany({ where: { id: { in: campsiteIds } } })
  await prisma.tourBookingPayment.deleteMany({ where: { bookingId: { in: tourIds } } })
  await prisma.tourBooking.deleteMany({ where: { id: { in: tourIds } } })
  await app.close()
})

describe('正式小程序支付协议与持久化', () => {
  it('keeps a split cancellation pending until both original-channel refunds succeed and handles duplicate notices', async () => {
    const target = await order()
    const settlement = await prisma.orderCancellationSettlement.create({ data: {
      orderId: target.id, cancelledAt: new Date(), actorId: accountId, lossBasisPoints: 0,
      cashRefundAmount: 1234, reason: '组合付款取消', idempotencyKey: `test:${target.id}`
    } })
    const legs = await Promise.all((['wechat', 'alipay'] as const).map(async (provider, index) => {
      const amount = index ? 834 : 400
      const payment = await prisma.payment.create({ data: { paymentNo: `PAY-${randomUUID()}`, orderId: target.id,
        orderNo: target.orderNo, paymentMethod: provider, amount, status: 'success', paidAt: new Date() } })
      const refund = await prisma.paymentRefund.create({ data: { refundNo: `REF-${randomUUID()}`, paymentId: payment.id,
        paymentNo: payment.paymentNo, orderId: target.id, orderNo: target.orderNo, accountId, amount,
        settlementId: settlement.id, reason: '组合付款取消' } })
      return { provider, amount, paymentNo: payment.paymentNo, refundNo: refund.refundNo, channelRefundNo: randomUUID(), status: 'SUCCESS' as const }
    }))
    const current = () => prisma.orderCancellationSettlement.findUniqueOrThrow({ where: { id: settlement.id } })
    const backfill = () => prisma.$executeRawUnsafe(readFileSync(new URL('../prisma/migrations/20261120000100_reconcile_completed_rental_cancellations/migration.sql', import.meta.url), 'utf8'))
    await settleOnlineRefund({ ...legs[0], status: 'PROCESSING' })
    expect(await current()).toMatchObject({ cashRefundStatus: 'processing', settlementStatus: 'processing' })
    await settleOnlineRefund(legs[0])
    await backfill()
    expect(await current()).toMatchObject({ cashRefundStatus: 'processing', settlementStatus: 'processing' })
    await Promise.all([settleOnlineRefund(legs[0]), settleOnlineRefund(legs[1])])
    expect(await current()).toMatchObject({ cashRefundStatus: 'completed', settlementStatus: 'completed' })
    // Existing fully refunded orders may still carry the old pending snapshot.
    await prisma.orderCancellationSettlement.update({ where: { id: settlement.id }, data: { cashRefundStatus: 'pending', settlementStatus: 'pending' } })
    await backfill()
    expect(await current()).toMatchObject({ cashRefundStatus: 'completed', settlementStatus: 'completed' })
    await prisma.orderCancellationSettlement.update({ where: { id: settlement.id }, data: { cashRefundStatus: 'pending', settlementStatus: 'pending' } })
    await settleOnlineRefund(legs[1])
    expect(await current()).toMatchObject({ cashRefundStatus: 'completed', settlementStatus: 'completed' })
    expect(await prisma.financialPostingLedger.count({ where: { orderId: target.id, postingType: 'refund_channel' } })).toBe(2)
  })
  it('starts both pure online channels without an installed or unlocked platform payment password', async () => {
    const where = { id: accountId }
    const select = { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true, balance: true } as const
    const { balance, ...previous } = await prisma.account.findUniqueOrThrow({ where, select })
    try {
      for (const passwordState of [
        { paymentPasswordHash: null, paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null },
        { paymentPasswordHash: 'locked-test-hash', paymentPasswordFailedAttempts: 3, paymentPasswordLockedUntil: new Date(Date.now() + 600000) }
      ]) {
        await prisma.account.update({ where, data: passwordState })
        for (const provider of ['wechat', 'alipay'] as const) {
          const { target, payment } = await createPayment(provider)
          expect(await prisma.payment.findUniqueOrThrow({ where: { paymentNo: payment.paymentNo } })).toMatchObject({
            orderId: target.id, paymentMethod: provider, amount: 1234, status: 'pending'
          })
          expect(await prisma.payment.count({ where: { orderId: target.id, paymentMethod: 'balance' } })).toBe(0)
        }
        expect(await prisma.account.findUniqueOrThrow({ where, select })).toEqual({ balance, ...passwordState })
      }
    } finally {
      await prisma.account.update({ where, data: previous })
    }
  })

  it('微信安全回显仅验证连接，不创建订单或传入回调地址', async () => {
    const fetchMock = vi.fn(async (_url: unknown, options: RequestInit | undefined) => {
      expect(_url).toBe('https://api.mch.weixin.qq.com/v3/security/echo')
      const request = JSON.parse(String(options?.body)) as { echo_message: string; encrypted_echo_message: string; notify_url?: string }
      expect(request).not.toHaveProperty('notify_url')
      expect(privateDecrypt({ key: keys.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(request.encrypted_echo_message, 'base64')).toString('utf8')).toBe(request.echo_message)
      const raw = JSON.stringify({ echo_message: request.echo_message,
        encrypted_echo_message: publicEncrypt({ key: keys.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(request.echo_message)).toString('base64') })
      const timestamp = `${Math.floor(Date.now() / 1000)}`
      return new Response(raw, { status: 200, headers: {
        'wechatpay-timestamp': timestamp, 'wechatpay-nonce': 'echo-reply', 'wechatpay-serial': config.publicKeyId,
        'wechatpay-signature': sign('RSA-SHA256', Buffer.from(`${timestamp}\necho-reply\n${raw}\n`), keys.privateKey).toString('base64')
      } })
    })
    vi.stubGlobal('fetch', fetchMock)
    expect((await gateway.checkWechatConnection(config)).available).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it.each(['campsite', 'tour'] as const)('%s 正式下单、到账回调和状态回查共享资金规则', async business => {
    const common = { orderNo: `TEST-ONLINE-${randomUUID()}`, accountId, guests: 1, contactName: '[TEST]在线支付',
      contactPhone: '13800000000', additionalServices: [], totalAmount: 1234, actualAmount: 1234,
      status: 'pending_payment', paymentDeadline: new Date(Date.now() + 600000) }
    let booking: { id: string; orderNo: string }
    if (business === 'campsite') {
      const site = await prisma.campsiteSiteType.findFirstOrThrow()
      booking = await prisma.campsiteBooking.create({ data: { ...common, campsiteId: site.campsiteId, siteTypeId: site.id,
        checkInDate: new Date('2027-01-01'), checkOutDate: new Date('2027-01-02'), nights: 1, siteFee: 1234, cleaningFee: 0 } })
      campsiteIds.push(booking.id)
    } else {
      const batch = await prisma.tourBatch.findFirstOrThrow()
      booking = await prisma.tourBooking.create({ data: { ...common, tourId: batch.tourId, batchId: batch.id,
        adults: 1, children: 0, idCard: 'TEST-ID', emergencyContact: '测试联系人', emergencyPhone: '13800000000', adultFee: 1234, childFee: 0 } })
      tourIds.push(booking.id)
    }
    orderNos.push(booking.orderNo)
    const path = business === 'tour' ? 'tours' : 'campsites'
    const response = await app.inject({ method: 'POST', url: `/api/v1/${path}/bookings/${booking.orderNo}/payments`, headers: { authorization: `Bearer ${token}` },
      payload: { paymentMethod: 'wechat', amount: 12.34, authCode: 'one-time-code' } })
    expect(response.statusCode).toBe(200)
    const paymentNo = response.json().data.paymentNo
    const { raw, headers } = signedWechat(notice(paymentNo))
    expect((await app.inject({ method: 'POST', url: '/api/v1/payments/notify/wechat', headers, payload: raw })).statusCode).toBe(204)
    const status = await app.inject({ method: 'GET', url: `/api/v1/${path}/payments/${paymentNo}/status`, headers: { authorization: `Bearer ${token}` } })
    expect(status.json().data.status).toBe('success')
    expect(status.json().data.paymentParams).not.toHaveProperty('payerId')
  })
  it('微信下单使用正确请求签名，且渠道应答必须验签', async () => {
    const responseBody = JSON.stringify({ prepay_id: 'wx-real-format' })
    const timestamp = `${Math.floor(Date.now() / 1000)}`
    const headers = { 'wechatpay-timestamp': timestamp, 'wechatpay-nonce': 'reply-nonce', 'wechatpay-serial': config.publicKeyId,
      'wechatpay-signature': sign('RSA-SHA256', Buffer.from(`${timestamp}\nreply-nonce\n${responseBody}\n`), keys.privateKey).toString('base64') }
    const fetchMock = vi.fn(async (_url: unknown, options: RequestInit | undefined) => {
      const auth = (options?.headers as Record<string, string>).Authorization
      const timestamp = /timestamp="([^"]+)"/.exec(auth)![1]
      const nonce = /nonce_str="([^"]+)"/.exec(auth)![1]
      const signature = /signature="([^"]+)"/.exec(auth)![1]
      expect(verify('RSA-SHA256', Buffer.from(`POST\n/v3/pay/transactions/jsapi\n${timestamp}\n${nonce}\n${options?.body}\n`), keys.publicKey, Buffer.from(signature, 'base64'))).toBe(true)
      return new Response(responseBody, { status: 200, headers })
    })
    vi.stubGlobal('fetch', fetchMock)
    expect(await gateway.wechatRequest(config, '/v3/pay/transactions/jsapi', { amount: { total: 1234 } })).toEqual({ prepay_id: 'wx-real-format' })
    fetchMock.mockResolvedValueOnce(new Response(responseBody, { status: 200, headers: { ...headers, 'wechatpay-signature': 'forged' } }))
    await expect(gateway.wechatRequest(config, '/v3/pay/transactions/jsapi', {})).rejects.toThrow('签名')
  })
  it('微信原始报文验签解密、并发通知只入账一次，返回原生 204', async () => {
    const { target, payment } = await createPayment()
    expect(payment.paymentParams).not.toHaveProperty('payerId')
    const { raw, headers } = signedWechat(notice(payment.paymentNo))
    const responses = await Promise.all([1, 2, 3].map(() => app.inject({ method: 'POST', url: '/api/v1/payments/notify/wechat', headers, payload: raw })))
    expect(responses.map(value => value.statusCode)).toEqual([204, 204, 204])
    expect(responses[0].body).toBe('')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('paid')
    expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo } })).toBe(1)
    expect(await prisma.orderStatusLog.count({ where: { orderId: target.id } })).toBe(1)
  })
  it('余额已付部分租金后，微信尾款到账按整单净实收推进订单', async () => {
    const { target, payment } = await createPayment()
    await prisma.payment.update({ where: { paymentNo: payment.paymentNo }, data: { amount: 934 } })
    await prisma.payment.create({ data: { paymentNo: `TEST-BALANCE-${randomUUID()}`, orderId: target.id, orderNo: target.orderNo,
      paymentMethod: 'balance', amount: 300, status: 'success', paidAt: new Date() } })
    const { raw, headers } = signedWechat(notice(payment.paymentNo, { amount: 934 }))
    expect((await app.inject({ method: 'POST', url: '/api/v1/payments/notify/wechat', headers, payload: raw })).statusCode).toBe(204)
    const saved = await prisma.payment.findUniqueOrThrow({ where: { paymentNo: payment.paymentNo } })
    expect(saved.status).toBe('success')
    expect((saved.paymentParams as { reviewRequired: boolean }).reviewRequired).toBe(false)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('paid')
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { relatedId: saved.id } })).status).toBe('posted')
  })
  it('已有余额收款导致微信到账超出应付时，保留渠道入账但不推进订单', async () => {
    const { target, payment } = await createPayment()
    await prisma.payment.create({ data: { paymentNo: `TEST-BALANCE-${randomUUID()}`, orderId: target.id, orderNo: target.orderNo,
      paymentMethod: 'balance', amount: 100, status: 'success', paidAt: new Date() } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const saved = await prisma.payment.findUniqueOrThrow({ where: { paymentNo: payment.paymentNo } })
    expect((saved.paymentParams as { reviewRequired: boolean }).reviewRequired).toBe(true)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('pending')
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { relatedId: saved.id } })).status).toBe('pending_review')
  })
  it('余额退款处理中时，微信尾款不把订单误判为已结清', async () => {
    const { target, payment } = await createPayment()
    await prisma.payment.update({ where: { paymentNo: payment.paymentNo }, data: { amount: 934 } })
    const balance = await prisma.payment.create({ data: { paymentNo: `TEST-BALANCE-${randomUUID()}`, orderId: target.id, orderNo: target.orderNo,
      paymentMethod: 'balance', amount: 300, status: 'success', paidAt: new Date() } })
    await prisma.paymentRefund.create({ data: { refundNo: `TEST-REFUND-${randomUUID()}`, paymentId: balance.id,
      paymentNo: balance.paymentNo, orderId: target.id, orderNo: target.orderNo, accountId, amount: 100,
      reason: '测试在途退款', status: 'processing' } })
    await settleOnlinePayment(notice(payment.paymentNo, { amount: 934 }))
    const saved = await prisma.payment.findUniqueOrThrow({ where: { paymentNo: payment.paymentNo } })
    expect((saved.paymentParams as { reviewRequired: boolean }).reviewRequired).toBe(true)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('pending')
  })
  it.each(['amount', 'merchantId', 'appId', 'payerId'] as const)('拒绝签名正确但 %s 不匹配的通知', async field => {
    const { payment, target } = await createPayment()
    const data = notice(payment.paymentNo, field === 'amount' ? { amount: 999 } : { [field]: 'wrong' })
    const { raw, headers } = signedWechat(data)
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments/notify/wechat', headers, payload: raw })
    expect(response.statusCode).toBe(500)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('pending')
  })
  it('拒绝伪造签名、过期时间戳、未知公钥和篡改报文', async () => {
    const value = notice('unknown')
    const { raw, headers } = signedWechat(value)
    expect(() => gateway.decodeWechatNotification(config, headers, raw + ' ')).toThrow()
    expect(() => gateway.decodeWechatNotification(config, { ...headers, 'wechatpay-signature': 'WECHATPAY/SIGNTEST/test' }, raw)).toThrow()
    expect(() => gateway.decodeWechatNotification(config, { ...headers, 'wechatpay-serial': 'other' }, raw)).toThrow()
    const expired = signedWechat(value, '1')
    expect(() => gateway.decodeWechatNotification(config, expired.headers, expired.raw)).toThrow()
    expect(() => gateway.decodeWechatNotification({ ...config, apiV3Key: '0'.repeat(32) }, headers, raw)).toThrow()
  })
  it('支付宝 RSA2 表单验签，只解码一次并返回纯文本 success', async () => {
    const { target, payment } = await createPayment('alipay')
    const raw = signedAlipay(payment.paymentNo)
    for (let i = 0; i < 2; i++) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/payments/notify/alipay', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: raw })
      expect(response.statusCode).toBe(200); expect(response.body).toBe('success')
    }
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('paid')
    expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo } })).toBe(1)
  })
  it('支付宝拒绝伪造、重复参数、错误商家和错误金额', async () => {
    expect(() => gateway.parseAlipayForm('a=1&a=2')).toThrow()
    expect(() => gateway.alipayAmountToCents('1e2')).toThrow()
    expect(() => gateway.alipayAmountToCents('1.001')).toThrow()
    expect(gateway.alipayAmountToCents('0.29')).toBe(29)
    const { payment } = await createPayment('alipay')
    for (const raw of [signedAlipay(payment.paymentNo).replace('total_amount=12.34', 'total_amount=1.00'), signedAlipay(payment.paymentNo, { seller_id: 'wrong' }), signedAlipay(payment.paymentNo, { total_amount: '1.00' })]) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/payments/notify/alipay', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: raw })
      expect(response.statusCode).toBe(500); expect(response.body).toBe('failure')
    }
  })
  it('重复下单复用支付单；切换渠道或余额被拒绝', async () => {
    const { payment, target } = await createPayment()
    const request = { method: 'POST' as const, url: '/api/v1/payments', headers: { authorization: `Bearer ${token}` },
      payload: { orderId: target.id, amount: 12.34, paymentMethod: 'wechat', authCode: 'new-code' } }
    const response = await app.inject(request)
    expect(response.json().data.paymentNo).toBe(payment.paymentNo)
    expect((await app.inject({ ...request, payload: { ...request.payload, paymentMethod: 'alipay' } })).statusCode).toBe(409)
    expect((await app.inject({ ...request, payload: { ...request.payload, paymentMethod: 'balance' } })).statusCode).not.toBe(200)
    expect(await prisma.payment.count({ where: { orderId: target.id } })).toBe(1)
  })
  it.each(['取消', '支付'])('%s先取得订单锁，另一方并发提交和重放后只有一张退款单', async first => {
    const { target, payment } = await createPayment()
    const received = notice(payment.paymentNo)
    const input = { orderId: target.id, actorId: accountId, reason: '库存拒绝', source: 'inventory_refusal' as const }
    if (first === '取消') {
      let receipt: Promise<void> | undefined
      await prisma.$transaction(async tx => {
        await cancelRentalOrderInTransaction(tx, input)
        receipt = settleOnlinePayment(received)
      })
      await receipt
    } else {
      let cancellation: ReturnType<typeof cancelRentalOrder> | undefined
      const write = postings.createFinancialPosting
      const posting = vi.spyOn(postings, 'createFinancialPosting').mockImplementationOnce(async (tx, data) => {
        const result = await write(tx, data)
        cancellation = cancelRentalOrder(prisma, input)
        return result
      })
      try {
        await settleOnlinePayment(received)
        await cancellation
      } finally { posting.mockRestore() }
    }
    await settleOnlinePayment(received)
    const where = { orderId: target.id }
    expect(await prisma.paymentRefund.findMany({ where })).toMatchObject([{
      amount: 1234, status: 'pending', settlementId: first === '取消' ? null : expect.any(String)
    }])
    expect(await prisma.financialPostingLedger.count({ where: { ...where, postingType: 'online_payment' } })).toBe(1)
    expect(await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ status: 'cancelled' })
    expect(await prisma.fulfillmentTask.count({ where })).toBe(0)
    expect(await prisma.vehicleLock.count({ where: { orderNo: target.orderNo, releasedAt: null } })).toBe(0)
  })
  it.each(['财务流水', '退款单'])('迟到收款在%s写入失败时整体回滚，重放后支付、流水和退款同时落库', async step => {
    const { payment, target } = await createPayment()
    const where = { orderId: target.id }
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await prisma.payment.updateMany({ where, data: { status: 'failed' } })
    const received = notice(payment.paymentNo)
    const write = postings.createFinancialPosting
    const failure = vi.spyOn(postings, 'createFinancialPosting').mockImplementationOnce(async (tx, input) => {
      const result = await write(tx, input)
      if (step === '财务流水') throw new Error('模拟财务流水写入失败')
      vi.spyOn(tx.paymentRefund, 'upsert').mockRejectedValueOnce(new Error('模拟退款单写入失败'))
      return result
    })
    try {
      await expect(settleOnlinePayment(received)).rejects.toThrow(`模拟${step}写入失败`)
      expect(await prisma.payment.findFirstOrThrow({ where })).toMatchObject({ status: 'failed', paidAt: null })
      expect(await prisma.financialPostingLedger.count({ where })).toBe(0)
      expect(await prisma.paymentRefund.count({ where })).toBe(0)
    } finally { failure.mockRestore() }
    await settleOnlinePayment(received)
    expect(await prisma.payment.findFirstOrThrow({ where })).toMatchObject({ status: 'success', paymentParams: { closedOrderReceipt: true } })
    expect(await prisma.financialPostingLedger.count({ where })).toBe(1)
    expect(await prisma.paymentRefund.findMany({ where })).toMatchObject([{ amount: 1234, status: 'pending' }])
    expect(await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).toMatchObject({ status: 'cancelled' })
    expect(await prisma.fulfillmentTask.count({ where })).toBe(0)
  })
  it('取消后迟到到账只生成一笔可审核原路退款，退款完成后保持取消', async () => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    const received = notice(payment.paymentNo)
    await Promise.all([settleOnlinePayment(received), settleOnlinePayment(received)])
    const refunds = await prisma.paymentRefund.findMany({ where: { orderId: target.id } })
    expect(refunds).toMatchObject([{ status: 'pending', amount: 1234 }])
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockResolvedValueOnce({ provider: 'wechat', channelRefundNo: randomUUID(), status: 'SUCCESS' })
    try {
      const review = () => app.inject({ method: 'PATCH', url: '/api/admin/v1/finance/refunds/' + refunds[0]!.id + '/review',
        headers: { authorization: 'Bearer ' + login.json().data.token },
        payload: { action: 'approve', secondConfirmText: '确认通过退款审核' } })
      const results = await Promise.all([review(), review()])
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      expect(submit).toHaveBeenCalledOnce()
      await settleOnlinePayment(received)
      expect(await prisma.paymentRefund.findMany({ where: { orderId: target.id } })).toMatchObject([{ status: 'succeeded' }])
      expect(await prisma.fulfillmentTask.count({ where: { orderId: target.id } })).toBe(0)
    } finally { submit.mockRestore() }
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('cancelled')
    expect((await prisma.financialPostingLedger.findFirstOrThrow({ where: { orderNo: target.orderNo, postingType: 'online_payment' } })).status).toBe('pending_review')
  })
  it.each(['CLOSED', 'ABNORMAL', 'SUCCESS', 'CLOSED_BEFORE_SUCCESS'] as const)('迟到退款失败后财务核查 %s，重复恢复不会重复出款', async scenario => {
    const status = scenario === 'CLOSED_BEFORE_SUCCESS' ? 'CLOSED' : scenario
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    const received = notice(payment.paymentNo)
    await settleOnlinePayment(received)
    const original = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const admin = login.json().data.token
    const review = (id: string, action: 'approve' | 'recover', auth = admin, text = action === 'approve' ? '确认通过退款审核' : '确认核查并恢复迟到退款') =>
      app.inject({ method: 'PATCH', url: '/api/admin/v1/finance/refunds/' + id + '/review',
        headers: { authorization: 'Bearer ' + auth }, payload: { action, secondConfirmText: text } })
    const channel = { provider: 'wechat' as const, channelRefundNo: randomUUID(), refundNo: original.refundNo,
      paymentNo: payment.paymentNo, amount: original.amount, totalAmount: original.amount }
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockResolvedValueOnce({ ...channel, status: status === 'CLOSED' ? 'CLOSED' : 'ABNORMAL' })
    const query = vi.spyOn(gateway, 'queryOnlineRefund').mockResolvedValue({ ...channel, status })
    try {
      expect((await review(original.id, 'approve')).json().data.status).toBe('failed')
      expect((await review(original.id, 'recover', token)).statusCode).toBe(403)
      expect((await review(original.id, 'recover', admin, '错误确认')).statusCode).toBe(400)
      expect(query).not.toHaveBeenCalled()
      query.mockResolvedValueOnce(null)
      expect((await review(original.id, 'recover')).statusCode).toBe(502)
      query.mockResolvedValueOnce({ ...channel, status: 'CLOSED', amount: original.amount - 1 })
      expect((await review(original.id, 'recover')).statusCode).toBe(409)
      const results = await Promise.all([review(original.id, 'recover'), review(original.id, 'recover')])
      expect(results.some(row => row.statusCode === 200), results.map(row => row.body).join('\n')).toBe(true)
      expect(submit).toHaveBeenCalledOnce()
      await settleOnlinePayment(received)
      const rows = () => prisma.paymentRefund.findMany({ where: { paymentId: original.paymentId } })
      if (status === 'ABNORMAL') {
        expect(await rows()).toMatchObject([{ status: 'processing', channelStatus: 'ABNORMAL' }])
        query.mockResolvedValue({ ...channel, status: 'CLOSED' })
        expect((await review(original.id, 'recover')).statusCode).toBe(200)
      }
      if (status !== 'SUCCESS') {
        const refunds = await rows()
        expect(refunds).toHaveLength(2)
        const pending = refunds.find(row => row.status === 'pending')!
        expect(pending.refundNo).not.toBe(original.refundNo)
        expect((await review(original.id, 'recover')).statusCode).toBe(409)
        if (scenario === 'CLOSED_BEFORE_SUCCESS') {
          await settleOnlineRefund({ ...channel, status: 'SUCCESS' })
          expect((await review(pending.id, 'approve')).statusCode).toBe(409)
          expect(submit).toHaveBeenCalledOnce()
        } else {
          submit.mockResolvedValueOnce({ provider: 'wechat', channelRefundNo: randomUUID(), status: 'SUCCESS' })
          const approvals = await Promise.all([review(pending.id, 'approve'), review(pending.id, 'approve')])
          expect(approvals.map(row => row.statusCode).sort()).toEqual([200, 409])
          expect(submit).toHaveBeenCalledTimes(2)
        }
      }
      await settleOnlinePayment(received)
      expect((await rows()).filter(row => row.status === 'succeeded')).toHaveLength(1)
      expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo, postingType: 'refund_channel' } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { action: 'finance.refund.recover', targetId: original.id } })).toBe(status === 'ABNORMAL' ? 2 : 1)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('cancelled')
    } finally { submit.mockRestore(); query.mockRestore() }
  })
  it('财务恢复期间在途的旧异常查单不能中断退款补偿', async () => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const headers = { authorization: 'Bearer ' + login.json().data.token }
    const recover = () => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refund.id}/review`, headers,
      payload: { action: 'recover', secondConfirmText: '确认核查并恢复迟到退款' } })
    const channel = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: refund.amount,
      totalAmount: refund.amount, channelRefundNo: randomUUID(), status: 'ABNORMAL' } as const
    await prisma.paymentRefund.update({ where: { id: refund.id }, data: { status: 'processing', channelStatus: 'PROCESSING', provider: 'wechat' } })
    let release!: () => void
    let entered!: () => void
    const enteredQuery = new Promise<void>(resolve => { entered = resolve })
    const oldResult = new Promise<typeof channel>(resolve => { release = () => resolve(channel) })
    let firstQuery = true
    const query = vi.spyOn(gateway, 'queryOnlineRefund').mockImplementation(async (_provider, refundNo) => {
      if (refundNo !== refund.refundNo) return null
      if (firstQuery) {
        firstQuery = false
        entered()
        return oldResult
      }
      return channel
    })
    const worker = reconcileOnlineRefunds(prisma)
    try {
      await enteredQuery
      await settleOnlineRefund(channel)
      expect((await recover()).json().data.status).toBe('processing')
      release()
      await worker
      const current = () => prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })
      expect(await current()).toMatchObject({ status: 'processing', channelStatus: 'ABNORMAL' })
      const manual = await app.inject({ method: 'POST', url: `/api/admin/v1/finance/refunds/${refund.id}/query`, headers })
      expect(manual.json().data.status).toBe('processing')
      await settleOnlineRefund(channel)
      expect(await current()).toMatchObject({ status: 'processing', channelStatus: 'ABNORMAL' })
      query.mockResolvedValueOnce({ ...channel, status: 'CLOSED' })
      expect((await recover()).json().data).toMatchObject({ status: 'pending' })
      await settleOnlineRefund(channel)
      expect(await current()).toMatchObject({ status: 'failed', channelStatus: 'CLOSED' })
    } finally { release(); await worker; query.mockRestore() }
  })

  it.each(['ABNORMAL', 'PROCESSING'] as const)('财务恢复查到 %s 后，迟到人工查单和轮询异常不会中断自动退款补偿', async recoveryStatus => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const headers = { authorization: 'Bearer ' + financeToken }
    const url = `/api/admin/v1/finance/refunds/${refund.id}`
    const channel = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: refund.amount,
      channelRefundNo: randomUUID(), status: 'ABNORMAL' } as const
    await settleOnlineRefund(channel)
    let enterManual!: () => void
    let releaseManual!: () => void
    const entered = new Promise<void>(resolve => { enterManual = resolve })
    const staleResult = new Promise<gateway.RefundNotice>(resolve => {
      releaseManual = () => resolve({ ...channel, status: 'PROCESSING' })
    })
    let calls = 0
    const query = vi.spyOn(gateway, 'queryOnlineRefund').mockImplementation(async (_provider, refundNo) => {
      if (refundNo !== refund.refundNo) return null
      calls++
      if (calls === 1) { enterManual(); return staleResult }
      if (calls === 2) return { ...channel, status: recoveryStatus }
      return { ...channel, status: calls === 3 ? 'ABNORMAL' : 'SUCCESS' }
    })
    const manual = app.inject({ method: 'POST', url: url + '/query', headers })
    try {
      await entered
      const recovered = await app.inject({ method: 'PATCH', url: url + '/review', headers,
        payload: { action: 'recover', secondConfirmText: '确认核查并恢复迟到退款' } })
      expect(recovered.json().data.status).toBe('processing')
      releaseManual()
      expect((await manual).statusCode).toBe(200)
      const pollAt = Date.now() + 10 * 60_000
      await reconcileOnlineRefunds(prisma, new Date(pollAt))
      const current = () => prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })
      expect(await current()).toMatchObject({ status: 'processing', channelStatus: 'ABNORMAL' })
      const list = await app.inject({ url: `/api/admin/v1/finance/refunds?paymentNo=${payment.paymentNo}`, headers })
      expect(list.json().data.refunds).toMatchObject([{ canRecoverLateReceipt: true, channelStatus: 'ABNORMAL' }])
      await reconcileOnlineRefunds(prisma, new Date(pollAt + 10 * 60_000))
      expect(await current()).toMatchObject({ status: 'succeeded', channelStatus: 'SUCCESS' })
      expect(calls).toBe(4)
      expect(await prisma.adminAuditLog.count({ where: { action: 'finance.refund.recover', targetId: refund.id } })).toBe(1)
    } finally { releaseManual(); await manual; query.mockRestore() }
  })

  it.each(['SUCCESS', 'ABNORMAL'] as const)('恢复查单等待通知先到账，渠道返回 %s 仍为同一操作人审计一次', async status => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const phone = '13900000000'
    const actor = await prisma.account.findUniqueOrThrow({ where: { phone } })
    const channel = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: refund.amount,
      channelRefundNo: randomUUID(), status: 'ABNORMAL' } as const
    await settleOnlineRefund(channel)
    let enter!: () => void
    let release!: () => void
    const entered = new Promise<void>(resolve => { enter = resolve })
    const pendingResult = new Promise<void>(resolve => { release = resolve })
    let calls = 0
    const query = vi.spyOn(gateway, 'queryOnlineRefund').mockImplementation(async () => {
      if (++calls === 2) enter()
      await pendingResult
      return { ...channel, status }
    })
    const recover = () => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refund.id}/review`,
      headers: { authorization: 'Bearer ' + financeToken },
      payload: { action: 'recover', secondConfirmText: '确认核查并恢复迟到退款' } })
    const requests = [recover(), recover()]
    try {
      await entered
      await settleOnlineRefund({ ...channel, status: 'SUCCESS' })
      release()
      for (const result of await Promise.all(requests)) expect(result.json().data.status).toBe('succeeded')
      expect((await recover()).statusCode).toBe(409)
      const audit = await prisma.adminAuditLog.findMany({ where: { action: 'finance.refund.recover', targetId: refund.id } })
      expect(audit).toHaveLength(1)
      expect(audit[0]).toMatchObject({ actorId: actor.id, actorPhone: phone, after: { status: 'succeeded', channelStatus: 'SUCCESS' },
        metadata: { refundNo: refund.refundNo, highRiskSecondConfirm: true, secondConfirmText: '确认核查并恢复迟到退款' } })
      expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo, postingType: 'refund_channel' } })).toBe(1)
    } finally { release(); await Promise.all(requests); query.mockRestore() }
  })

  it.each(['SUBMISSION_UNKNOWN', 'SUBMITTING'] as const)('迟到退款 %s 仅凭已验签的退款不存在响应并发重提原号一次', async state => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const url = `/api/admin/v1/finance/refunds/${refund.id}/review`
    const review = (action: 'approve' | 'recover', auth = financeToken) => app.inject({ method: 'PATCH', url,
      headers: { authorization: 'Bearer ' + auth }, payload: { action, secondConfirmText: action === 'approve' ? '确认通过退款审核' : '确认核查并恢复迟到退款' } })
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockRejectedValueOnce(new Error('提交中断'))
    const response = (status: number, code: string, signed: boolean) => {
      const body = JSON.stringify({ code })
      const timestamp = `${Math.floor(Date.now() / 1000)}`
      const nonce = 'refund-test'
      return new Response(body, { status, headers: signed ? { 'wechatpay-serial': config.publicKeyId, 'wechatpay-timestamp': timestamp,
        'wechatpay-nonce': nonce, 'wechatpay-signature': sign('RSA-SHA256', Buffer.from(`${timestamp}\n${nonce}\n${body}\n`), keys.privateKey).toString('base64') } : {} })
    }
    const lookup = vi.fn<typeof fetch>().mockImplementation(async () => response(404, 'RESOURCE_NOT_EXISTS', true))
    vi.stubGlobal('fetch', lookup)
    try {
      expect((await review('approve')).statusCode).toBe(502)
      if (state === 'SUBMITTING') {
        await prisma.paymentRefund.update({ where: { id: refund.id }, data: { channelStatus: state, submittedAt: new Date() } })
        expect((await review('recover')).statusCode).toBe(409)
        await prisma.paymentRefund.update({ where: { id: refund.id }, data: { submittedAt: new Date(Date.now() - 120_000) } })
      }
      expect((await review('recover', token)).statusCode).toBe(403)
      expect(lookup).not.toHaveBeenCalled()
      lookup.mockRejectedValueOnce(new Error('查询超时'))
      expect((await review('recover')).statusCode).toBe(502)
      lookup.mockResolvedValueOnce(response(404, 'RESOURCE_NOT_EXISTS', false))
      expect((await review('recover')).statusCode).toBe(502)
      lookup.mockResolvedValueOnce(response(503, 'SYSTEM_ERROR', true))
      expect((await review('recover')).statusCode).toBe(502)
      expect(submit).toHaveBeenCalledOnce()
      let concurrent = 0
      let release!: () => void
      const bothLooking = new Promise<void>(resolve => { release = resolve })
      lookup.mockImplementation(async () => {
        if (++concurrent === 2) release()
        await bothLooking
        return response(404, 'RESOURCE_NOT_EXISTS', true)
      })
      submit.mockResolvedValueOnce({ provider: 'wechat', status: 'SUCCESS', channelRefundNo: randomUUID() })
      const results = await Promise.all([review('recover'), review('recover')])
      expect(results.some(result => result.statusCode === 200), results.map(result => result.body).join('\n')).toBe(true)
      expect(submit).toHaveBeenCalledTimes(2)
      expect(submit.mock.calls[0][0]).toEqual(submit.mock.calls[1][0])
      expect(submit.mock.calls[1][1]).toBe(config.mchId)
      expect(await prisma.paymentRefund.findMany({ where: { paymentId: refund.paymentId } })).toMatchObject([{ refundNo: refund.refundNo, status: 'succeeded' }])
      expect(await prisma.adminAuditLog.count({ where: { action: 'finance.refund.resubmit_channel', targetId: refund.id } })).toBe(1)
      expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo, postingType: 'refund_channel' } })).toBe(1)
    } finally { submit.mockRestore(); vi.unstubAllGlobals() }
  })

  it('支付宝原交易不存在或退款状态空缺不能授权重提，确认成功后仅入账', async () => {
    const { payment, target } = await createPayment('alipay')
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo, { provider: 'alipay' }))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const review = (action: 'approve' | 'recover') => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refund.id}/review`,
      headers: { authorization: 'Bearer ' + financeToken }, payload: { action, secondConfirmText: action === 'approve' ? '确认通过退款审核' : '确认核查并恢复迟到退款' } })
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockRejectedValue(new Error('提交中断'))
    const recorded = { code: '10000', msg: 'Success', outTradeNo: payment.paymentNo, outRequestNo: refund.refundNo, refundAmount: '12.34' }
    const lookup = vi.spyOn(sdk, 'exec').mockResolvedValueOnce({ code: '40004', msg: 'Business Failed', subCode: 'ACQ.TRADE_NOT_EXIST' })
      .mockResolvedValueOnce(recorded).mockResolvedValueOnce({ ...recorded, refundStatus: 'REFUND_SUCCESS' })
    try {
      expect((await review('approve')).statusCode).toBe(502)
      expect((await review('recover')).statusCode).toBe(502)
      expect((await review('recover')).statusCode).toBe(502)
      expect(await prisma.paymentRefund.findUnique({ where: { id: refund.id } })).toMatchObject({ status: 'processing', channelStatus: 'SUBMISSION_UNKNOWN' })
      const settled = await review('recover')
      expect(settled.statusCode, settled.body).toBe(200)
      expect(settled.json().data.status).toBe('succeeded')
      expect(lookup).toHaveBeenCalledWith('alipay.trade.fastpay.refund.query',
        { bizContent: { outRequestNo: refund.refundNo, outTradeNo: payment.paymentNo } }, { validateSign: true })
      expect(submit).toHaveBeenCalledOnce()
      expect(await prisma.adminAuditLog.count({ where: { action: 'finance.refund.resubmit_channel', targetId: refund.id } })).toBe(0)
      expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo, postingType: 'refund_channel' } })).toBe(1)
    } finally { submit.mockRestore(); lookup.mockRestore() }
  })

  it.each(['ABNORMAL', 'PROCESSING', 'SUCCESS', 'NOTICE_FIRST', 'WORKER_ABNORMAL_FIRST'] as const)('未知结果首次恢复 %s 并发只审计一次且可继续结算', async scenario => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const actor = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const status = scenario === 'NOTICE_FIRST' ? 'SUCCESS' : scenario === 'WORKER_ABNORMAL_FIRST' ? 'ABNORMAL' : scenario
    const channel = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo,
      amount: refund.amount, channelRefundNo: randomUUID(), status } as const
    const review = (action: 'approve' | 'recover') => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refund.id}/review`,
      headers: { authorization: 'Bearer ' + financeToken }, payload: { action, secondConfirmText: action === 'approve' ? '确认通过退款审核' : '确认核查并恢复迟到退款' } })
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockRejectedValueOnce(new Error('提交结果未知'))
    let enter!: () => void
    let release!: () => void
    const entered = new Promise<void>(resolve => { enter = resolve })
    const proceed = new Promise<void>(resolve => { release = resolve })
    let calls = 0
    const lookup = vi.spyOn(gateway, 'queryOnlineRefundForRecovery').mockImplementation(async () => {
      if (++calls === 2) enter()
      await proceed
      return channel
    })
    let requests: ReturnType<typeof review>[] = []
    try {
      expect((await review('approve')).statusCode).toBe(502)
      requests = [review('recover'), review('recover')]
      await entered
      if (scenario === 'NOTICE_FIRST') await settleOnlineRefund(channel)
      if (scenario === 'WORKER_ABNORMAL_FIRST') {
        const poll = vi.spyOn(gateway, 'queryOnlineRefund').mockImplementation(async (_provider, refundNo) =>
          refundNo === refund.refundNo ? channel : null)
        try { await reconcileOnlineRefunds(prisma) } finally { poll.mockRestore() }
        expect(await prisma.paymentRefund.findUnique({ where: { id: refund.id } })).toMatchObject({ status: 'failed', channelStatus: 'ABNORMAL' })
      }
      release()
      const results = await Promise.all(requests)
      const expected = status === 'SUCCESS' ? 'succeeded' : 'processing'
      for (const result of results) {
        expect(result.statusCode, result.body).toBe(200)
        expect(result.json().data).toMatchObject({ status: expected, channelStatus: status })
      }
      const audit = await prisma.adminAuditLog.findMany({ where: { action: 'finance.refund.recover', targetId: refund.id } })
      expect(audit).toHaveLength(1)
      expect(audit[0]).toMatchObject({ actorId: actor.id, actorPhone: actor.phone, after: { status: expected, channelStatus: status },
        metadata: { refundNo: refund.refundNo, highRiskSecondConfirm: true, secondConfirmText: '确认核查并恢复迟到退款' } })
      if (status !== 'SUCCESS') {
        const poll = vi.spyOn(gateway, 'queryOnlineRefund').mockImplementation(async (_provider, refundNo) =>
          refundNo === refund.refundNo ? { ...channel, status: 'SUCCESS' } : null)
        try { await reconcileOnlineRefunds(prisma, new Date(Date.now() + 10 * 60_000)) }
        finally { poll.mockRestore() }
        expect(await prisma.paymentRefund.findUnique({ where: { id: refund.id } })).toMatchObject({ status: 'succeeded' })
      }
      expect((await review('recover')).statusCode).toBe(409)
      expect(await prisma.adminAuditLog.count({ where: { action: 'finance.refund.recover', targetId: refund.id } })).toBe(1)
      expect(await prisma.financialPostingLedger.count({ where: { orderNo: target.orderNo, postingType: 'refund_channel' } })).toBe(1)
      expect(submit).toHaveBeenCalledOnce()
    } finally { release(); await Promise.all(requests); lookup.mockRestore(); submit.mockRestore() }
  })

  it.each(['ABNORMAL', 'SUCCESS'] as const)('两个财务账号恢复同一退款 %s 时只审计后发先完成的账号', async status => {
    const { payment, target } = await createPayment()
    await prisma.order.update({ where: { id: target.id }, data: { status: 'cancelled' } })
    await settleOnlinePayment(notice(payment.paymentNo))
    const refund = await prisma.paymentRefund.findFirstOrThrow({ where: { orderId: target.id } })
    const originalActor = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const phone = status === 'ABNORMAL' ? '13900009561' : '13900009562'
    const winner = await prisma.account.create({ data: { phone, nickname: '并发财务审核员', userType: 'staff', staffScope: 'headquarters',
      passwordHash: originalActor.passwordHash, roles: [{ id: 6, code: 'finance_admin', type: 'admin', name: '财务管理员' }] } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(login.statusCode, login.body).toBe(200)
    const channel = { provider: 'wechat', refundNo: refund.refundNo, paymentNo: payment.paymentNo,
      amount: refund.amount, channelRefundNo: randomUUID(), status } as const
    const review = (action: 'approve' | 'recover', auth = financeToken) => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refund.id}/review`,
      headers: { authorization: 'Bearer ' + auth }, payload: { action, secondConfirmText: action === 'approve' ? '确认通过退款审核' : '确认核查并恢复迟到退款' } })
    const submit = vi.spyOn(gateway, 'submitOnlineRefund').mockRejectedValueOnce(new Error('提交结果未知'))
    let enter!: () => void
    let release!: () => void
    const entered = new Promise<void>(resolve => { enter = resolve })
    const proceed = new Promise<void>(resolve => { release = resolve })
    const lookup = vi.spyOn(gateway, 'queryOnlineRefundForRecovery').mockResolvedValue(channel).mockImplementationOnce(async () => {
      enter()
      await proceed
      return channel
    })
    let first: ReturnType<typeof review> | undefined
    try {
      expect((await review('approve')).statusCode).toBe(502)
      first = review('recover')
      await entered
      const second = await review('recover', login.json().data.token)
      expect(second.statusCode, second.body).toBe(200)
      release()
      expect((await first).statusCode).toBe(200)
      const audits = () => prisma.adminAuditLog.findMany({ where: { action: 'finance.refund.recover', targetId: refund.id } })
      expect(await audits()).toMatchObject([{ actorId: winner.id, actorPhone: phone,
        after: { status: status === 'SUCCESS' ? 'succeeded' : 'processing', channelStatus: status },
        metadata: { secondConfirmText: '确认核查并恢复迟到退款' } }])
      if (status === 'ABNORMAL') {
        const laterQuery = vi.spyOn(gateway, 'queryOnlineRefund').mockResolvedValue({ ...channel, status: 'CLOSED' })
        try {
          const later = await review('recover')
          expect(later.statusCode, later.body).toBe(200)
          expect(later.json().data).toMatchObject({ status: 'pending' })
        } finally { laterQuery.mockRestore() }
        expect(await audits()).toEqual(expect.arrayContaining([
          expect.objectContaining({ actorId: winner.id, after: { status: 'processing', channelStatus: 'ABNORMAL' } }),
          expect.objectContaining({ actorId: originalActor.id, after: { status: 'failed', channelStatus: 'CLOSED' } })
        ]))
        expect(await audits()).toHaveLength(2)
      }
    } finally { release(); await first; lookup.mockRestore(); submit.mockRestore() }
  })

  it('同一渠道交易号不能给第二笔订单入账', async () => {
    const first = await createPayment(); const second = await createPayment()
    const value = notice(first.payment.paymentNo)
    await settleOnlinePayment(value)
    await expect(settleOnlinePayment({ ...value, paymentNo: second.payment.paymentNo })).rejects.toThrow('其他支付单')
  })
  it('回调丢失时通过服务端查单补记；查询失败保持待确认', async () => {
    const { payment, target } = await createPayment()
    vi.mocked(gateway.queryOnlinePayment).mockRejectedValueOnce(new Error('timeout'))
    const request = { method: 'GET' as const, url: `/api/v1/payments/${payment.paymentNo}/status`, headers: { authorization: `Bearer ${token}` } }
    expect((await app.inject(request)).json().data.status).toBe('pending')
    vi.mocked(gateway.queryOnlinePayment).mockResolvedValue(notice(payment.paymentNo))
    expect((await app.inject(request)).json().data.status).toBe('success')
    expect((await prisma.order.findUniqueOrThrow({ where: { id: target.id } })).status).toBe('paid')
  })
})
