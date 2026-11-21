import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { createRentalIncidentCorrection } from '../src/services/rental-incident-correction.js'
import { consumeWalletFunds, creditWalletFunding, FUNDING_TYPES } from '../src/services/wallet-funding-service.js'
import { createWalletTransaction } from '../src/services/wallet-service.js'
import { reviewUnifiedBusinessRefund, settleUnifiedBusinessRefund } from '../src/services/unified-business-payment-service.js'

it('creates immutable corrections by original wallet and guarantee channels without duplicate refunds', async () => {
  const nonce = randomUUID()
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const vehicle = await prisma.vehicle.findFirstOrThrow()
  const order = await prisma.order.create({ data: { orderNo: `TEST-CORR-${nonce}`, accountId: account.id, vehicleId: vehicle.id, pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId, pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'completed', totalAmount: 10000, actualAmount: 10000, contactName: '测试承租人', contactPhone: account.phone } })
  const incident = await prisma.orderIncidentReport.create({ data: { orderId: order.id, reportNo: `TEST-IR-${nonce}`, reportType: 'damage', description: '测试异常', imageUrls: [], contactPhone: order.contactPhone, address: '测试地址' } })
  const resolution = await prisma.orderIncidentResolutionLedger.create({ data: { resolutionNo: `TEST-RES-${nonce}`, incidentId: incident.id, reportNo: incident.reportNo, orderId: order.id, orderNo: order.orderNo, accountId: account.id, responsibility: 'customer', resolution: '测试结算', attachments: [], status: 'settled', settledAt: new Date(), deductGuaranteeAmount: 800 } })
  const guarantee = await prisma.orderGuaranteeLedger.create({ data: { guaranteeNo: `TEST-G-${nonce}`, orderId: order.id, orderNo: order.orderNo, accountId: account.id, guaranteeType: 'rental_deposit', amount: 1000, frozenAmount: 600, deductedAmount: 400, reason: '测试保证金' } })
  const payment = await prisma.businessOnlinePayment.create({ data: { paymentNo: `TEST-P-${nonce}`, businessType: 'order_guarantee', businessId: guarantee.id, accountId: account.id, provider: 'wechat', amount: 1000, status: 'success' } })
  await prisma.financialPostingLedger.create({ data: { postingNo: `TEST-F-${nonce}`, postingType: 'guarantee_deduct', direction: 'outbound', amount: 400, orderId: order.id, orderNo: order.orderNo, accountId: account.id, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id, idempotencyKey: `order_incident_resolution_ledger:${resolution.id}:guarantee_deduct:${guarantee.id}`, description: '测试保证金扣除' } })
  const topUp = await prisma.orderIncidentTopUp.create({ data: { topUpNo: `TEST-TU-${nonce}`, orderId: order.id, orderNo: order.orderNo, accountId: account.id, resolutionId: resolution.id, amount: 400, reason: '测试余额补款', status: 'paid', paidAt: new Date() } })
  const balance = await prisma.$transaction(async tx => {
    await creditWalletFunding(tx, { accountId: account.id, amount: 400, fundingType: FUNDING_TYPES.BONUS, sourceType: 'test', sourceId: nonce, description: '测试余额' })
    const result = await consumeWalletFunds(tx, { accountId: account.id, amount: topUp.amount, relatedType: 'order_incident_top_up', relatedId: topUp.id, description: '测试余额补款' })
    await createWalletTransaction(tx, { accountId: account.id, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', amount: topUp.amount, balanceAfter: result.balanceAfter, description: '测试余额补款', relatedType: 'order_incident_top_up', relatedId: topUp.id })
    return (await tx.account.findUniqueOrThrow({ where: { id: account.id } })).balance
  })
  const input = { resolutionId: resolution.id, amount: 600, reason: '核减部分费用', operatorId: account.id, idempotencyKey: nonce }
  const [first, retry] = await Promise.all([createRentalIncidentCorrection(prisma, input), createRentalIncidentCorrection(prisma, input)])
  expect(retry.id).toBe(first.id)
  expect(first.lines).toEqual(expect.arrayContaining([
    expect.objectContaining({ method: 'wallet', sourceId: topUp.id, amount: 300, walletTransactionId: expect.any(String), refund: null }),
    expect.objectContaining({ method: 'wechat', sourceId: guarantee.id, amount: 300, refund: expect.objectContaining({ paymentId: payment.id, status: 'PENDING_REVIEW' }) })
  ]))
  expect(await prisma.walletTransaction.count({ where: { relatedType: 'rental_incident_correction', relatedId: first.id } })).toBe(1)
  expect((await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(balance + 300)
  expect(await prisma.orderIncidentResolutionLedger.findUnique({ where: { id: resolution.id } })).toMatchObject(resolution)
  expect(await prisma.orderGuaranteeLedger.findUnique({ where: { id: guarantee.id } })).toMatchObject(guarantee)
  await expect(createRentalIncidentCorrection(prisma, { ...input, amount: 601 })).rejects.toMatchObject({ statusCode: 409 })
  await expect(createRentalIncidentCorrection(prisma, { ...input, amount: 201, idempotencyKey: `next-${nonce}` })).rejects.toMatchObject({ statusCode: 409 })
  const refund = first.lines.find(line => line.method === 'wechat')!.refund!
  await expect(reviewUnifiedBusinessRefund({ refundNo: refund.refundNo, approved: false, reviewerId: account.id })).rejects.toMatchObject({ statusCode: 409 })
  await prisma.businessOnlineRefund.update({ where: { id: refund.id }, data: { status: 'PROCESSING' } })
  const notice = { provider: 'wechat' as const, refundNo: refund.refundNo, paymentNo: payment.paymentNo, amount: 300, totalAmount: 1000, status: 'SUCCESS' as const, channelRefundNo: randomUUID() }
  await expect(Promise.all([settleUnifiedBusinessRefund(notice), settleUnifiedBusinessRefund(notice)])).resolves.toEqual([true, true])
  expect(await prisma.businessOnlineRefund.findUnique({ where: { id: refund.id } })).toMatchObject({ status: 'SUCCEEDED' })
  expect(await prisma.financialPostingLedger.count({ where: { relatedId: refund.id, postingType: 'refund_channel', amount: 300 } })).toBe(1)
  expect((await prisma.account.findUniqueOrThrow({ where: { id: account.id } })).balance).toBe(balance + 300)
  expect(await prisma.orderGuaranteeLedger.findUnique({ where: { id: guarantee.id } })).toMatchObject(guarantee)
})
