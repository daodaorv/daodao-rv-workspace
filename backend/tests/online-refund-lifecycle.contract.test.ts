import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { settleOnlineRefund } from '../src/services/online-payment-service.js'

const ids: string[] = []
let accountId: string

beforeAll(async () => {
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
})

afterAll(async () => {
  await prisma.financialPostingLedger.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.orderStatusLog.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.paymentRefund.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.payment.deleteMany({ where: { orderId: { in: ids } } })
  await prisma.order.deleteMany({ where: { id: { in: ids } } })
  await prisma.$disconnect()
})

describe('微信退款通知与租赁履约状态', () => {
  it('已完成订单全额退款仅更新退款与出账，重复通知不改写履约状态', async () => {
    const order = await prisma.order.create({ data: {
      orderNo: `TEST-REFUND-${randomUUID()}`, accountId, vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
      pickupTime: new Date('2027-01-01'), returnTime: new Date('2027-01-02'),
      status: 'completed', totalAmount: 100, actualAmount: 100,
      contactName: '[TEST]退款履约状态', contactPhone: '13800000000'
    } })
    ids.push(order.id)
    const payment = await prisma.payment.create({ data: {
      paymentNo: `ON${randomUUID().replaceAll('-', '').slice(0, 30)}`, orderId: order.id,
      orderNo: order.orderNo, paymentMethod: 'wechat', amount: 100,
      status: 'success', paidAt: new Date()
    } })
    const refund = await prisma.paymentRefund.create({ data: {
      refundNo: `RF${randomUUID().replaceAll('-', '').slice(0, 30)}`,
      paymentId: payment.id, paymentNo: payment.paymentNo, orderId: order.id,
      orderNo: order.orderNo, accountId, amount: 100, reason: '履约后补偿', status: 'processing'
    } })
    const notice = { provider: 'wechat' as const, refundNo: refund.refundNo,
      paymentNo: payment.paymentNo, amount: 100, status: 'SUCCESS' as const,
      channelRefundNo: `WX${randomUUID()}`, succeededAt: new Date() }
    await settleOnlineRefund(notice)
    await settleOnlineRefund(notice)
    await settleOnlineRefund({ ...notice, status: 'PROCESSING' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('completed')
    expect((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('succeeded')
    expect(await prisma.financialPostingLedger.count({ where: { relatedType: 'payment_refund', relatedId: refund.id } })).toBe(1)
  })
})
