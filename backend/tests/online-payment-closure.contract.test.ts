import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { resolvePendingRentalPayments } from '../src/services/online-payment-closure-service.js'
import * as gateway from '../src/services/online-payment-gateway.js'

vi.mock('../src/services/online-payment-gateway.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/services/online-payment-gateway.js')>()
  return { ...actual, queryOnlinePayment: vi.fn(), closeUnpaidOnlinePayment: vi.fn() }
})

const createdOrders: string[] = []
let accountId: string

async function createPendingWechatAttempt() {
  const order = await prisma.order.create({ data: {
    orderNo: `TEST-CLOSE-${randomUUID()}`, accountId, vehicleId: 'vehicle_001',
    pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
    pickupTime: new Date('2027-01-01'), returnTime: new Date('2027-01-02'),
    status: 'pending', totalAmount: 100, actualAmount: 100,
    contactName: '[TEST]渠道关单', contactPhone: '13800000000'
  } })
  createdOrders.push(order.id)
  const payment = await prisma.payment.create({ data: {
    paymentNo: `ON${randomUUID().replaceAll('-', '').slice(0, 30)}`, orderId: order.id,
    orderNo: order.orderNo, paymentMethod: 'wechat', amount: 100, status: 'pending',
    paymentParams: { mode: 'online' }
  } })
  return { order, payment }
}

beforeAll(async () => {
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
})
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(gateway.queryOnlinePayment).mockResolvedValue(null)
  vi.mocked(gateway.closeUnpaidOnlinePayment).mockResolvedValue(undefined)
})
afterAll(async () => {
  await prisma.payment.deleteMany({ where: { orderId: { in: createdOrders } } })
  await prisma.order.deleteMany({ where: { id: { in: createdOrders } } })
  await prisma.$disconnect()
})

describe('租赁在线支付关单', () => {
  it('渠道确认关单后才将本地待支付单标为失败', async () => {
    const { order, payment } = await createPendingWechatAttempt()
    await resolvePendingRentalPayments(prisma, order.id)
    expect(gateway.closeUnpaidOnlinePayment).toHaveBeenCalledWith('wechat', payment.paymentNo)
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('failed')
  })

  it('渠道结果未知时保持待确认，不允许本地失败终态', async () => {
    const { order, payment } = await createPendingWechatAttempt()
    vi.mocked(gateway.closeUnpaidOnlinePayment).mockRejectedValue(new Error('channel timeout'))
    await expect(resolvePendingRentalPayments(prisma, order.id)).rejects.toThrow('在线支付结果尚未确认')
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('pending')
  })
})

it('微信关单的 204 空响应作为已确认成功处理', async () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  try {
    const result = await gateway.wechatRequest({
      enabled: true, appId: 'wx-test', appSecret: 'test', mchId: 'test-mch', apiV3Key: '1'.repeat(32),
      certSerialNo: 'test-serial', callbackOrigin: 'https://test.example', privateKey: keys.privateKey,
      publicKey: keys.publicKey, publicKeyId: 'test-key-id'
    }, '/v3/pay/transactions/out-trade-no/test/close', { mchid: 'test-mch' })
    expect(result).toEqual({})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
