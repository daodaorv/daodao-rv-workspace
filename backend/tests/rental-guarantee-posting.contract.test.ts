import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { settleUnifiedBusinessPayment, settleUnifiedBusinessRefund } from '../src/services/unified-business-payment-service.js'

it('keeps guarantee freeze and release separate from cash, including repeated callbacks', async () => {
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const vehicle = await prisma.vehicle.findFirstOrThrow()
  const order = await prisma.order.create({ data: { orderNo: randomUUID(), accountId: account.id, vehicleId: vehicle.id, pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId, pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 10000, actualAmount: 10000, contactName: '测试', contactPhone: account.phone } })
  const guarantee = await prisma.orderGuaranteeLedger.create({ data: { guaranteeNo: randomUUID(), orderId: order.id, orderNo: order.orderNo, accountId: account.id, guaranteeType: 'rental_deposit', status: 'pending', amount: 1000, frozenAmount: 0, reason: '测试保证金' } })
  const identity = { appId: 'test-app', merchantId: 'test-merchant', payerId: 'test-customer' }
  const payment = await prisma.businessOnlinePayment.create({ data: { paymentNo: randomUUID(), businessType: 'order_guarantee', businessId: guarantee.id, accountId: account.id, provider: 'wechat', amount: 1000, status: 'pending', paymentParams: identity } })
  const paid = { ...identity, provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: randomUUID(), amount: 1000, paidAt: new Date() }
  await expect(Promise.all([settleUnifiedBusinessPayment(paid), settleUnifiedBusinessPayment(paid)])).resolves.toEqual([true, true])
  expect(await prisma.orderGuaranteeLedger.findUnique({ where: { id: guarantee.id } })).toMatchObject({ status: 'frozen', frozenAmount: 1000 })
  await prisma.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'refund_pending' } })
  const refund = await prisma.businessOnlineRefund.create({ data: { refundNo: randomUUID(), paymentId: payment.id, businessType: 'order_guarantee', businessId: guarantee.id, accountId: account.id, provider: 'wechat', amount: 1000, reason: '测试原路退回', idempotencyKey: randomUUID(), status: 'PROCESSING' } })
  const refunded = { provider: 'wechat' as const, refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: 1000, totalAmount: 1000, status: 'SUCCESS' as const, channelRefundNo: randomUUID() }
  await expect(Promise.all([settleUnifiedBusinessRefund(refunded), settleUnifiedBusinessRefund(refunded)])).resolves.toEqual([true, true])
  expect(await prisma.orderGuaranteeLedger.findUnique({ where: { id: guarantee.id } })).toMatchObject({ status: 'released', frozenAmount: 0, releasedAmount: 1000 })
  const postings = await prisma.financialPostingLedger.findMany({ where: { relatedId: { in: [guarantee.id, payment.id, refund.id] } } })
  expect(postings).toHaveLength(4)
  expect(postings).toEqual(expect.arrayContaining([
    expect.objectContaining({ postingType: 'online_payment', direction: 'inbound', amount: 1000 }),
    expect.objectContaining({ postingType: 'refund_channel', direction: 'outbound', amount: 1000 }),
    expect.objectContaining({ postingType: 'guarantee_freeze', direction: 'internal', amount: 1000, description: '租赁保证金到账并冻结', channel: null }),
    expect.objectContaining({ postingType: 'guarantee_release', direction: 'internal', amount: 1000, description: '租赁保证金原路退款到账并释放', channel: null })
  ]))
  expect(await prisma.account.findUnique({ where: { id: account.id } })).toMatchObject({ balance: account.balance })
})
