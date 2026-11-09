import { transitionRentalMembershipBenefits } from './rental-membership-benefit-service.js'
import type { PrismaClient } from '@prisma/client'
import { closeUnpaidOnlinePayment, paymentError, queryOnlinePayment, type PaymentProvider } from './online-payment-gateway.js'
import { settleOnlinePayment } from './online-payment-service.js'

/** Resolve every in-flight rental channel attempt before changing or closing its order. */
export async function resolvePendingRentalPayments(prisma: PrismaClient, orderId: string): Promise<void> {
  const pending = await prisma.payment.findMany({
    where: { orderId, status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] } },
    select: { id: true, paymentNo: true, paymentMethod: true },
    orderBy: { createdAt: 'asc' }
  })
  for (const payment of pending) {
    const provider = payment.paymentMethod as PaymentProvider
    try {
      const notice = await queryOnlinePayment(provider, payment.paymentNo)
      if (notice) {
        await settleOnlinePayment(notice)
        continue
      }
      await closeUnpaidOnlinePayment(provider, payment.paymentNo)
      await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
        const changed = await tx.payment.updateMany({ where: { id: payment.id, status: 'pending' }, data: { status: 'failed' } })
        if (changed.count) await transitionRentalMembershipBenefits(tx, orderId, 'release')
      })
    } catch (error) {
      // A close race can mean the customer paid after the first query. Confirm that
      // outcome before reporting an unresolved attempt; never mark it failed here.
      try {
        const lateNotice = await queryOnlinePayment(provider, payment.paymentNo)
        if (lateNotice) {
          await settleOnlinePayment(lateNotice)
          continue
        }
      } catch { /* Preserve the original uncertainty. */ }
      throw paymentError('在线支付结果尚未确认，暂不能变更或关闭订单，请稍后重试', 409)
    }
  }
}
