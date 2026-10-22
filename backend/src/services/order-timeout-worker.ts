import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { customAlphabet } from 'nanoid'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)

export async function cancelExpiredRentalOrders(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.order.findMany({
    where: {
      paymentDeadline: { lte: now },
      status: { in: ['pending', 'paid', 'confirmed'] },
      inventoryDecisionStatus: { in: ['pending', 'confirmed'] }
    },
    select: { id: true },
    orderBy: { paymentDeadline: 'asc' },
    take: 100
  })
  let cancelled = 0
  let refundsCreated = 0
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${candidate.id} FOR UPDATE`
      const order = await tx.order.findUnique({ where: { id: candidate.id } })
      if (!order || !order.paymentDeadline || order.paymentDeadline > now || !['pending', 'paid', 'confirmed'].includes(order.status) || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus)) return 'skipped'
      const payments = await tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, include: { refunds: true } })
      const completedRefunds = payments.reduce((sum, payment) => sum + payment.refunds.filter(refund => refund.status === 'succeeded').reduce((total, refund) => total + refund.amount, 0), 0)
      const netPaid = payments.reduce((sum, payment) => sum + payment.amount, 0) - completedRefunds
      if (netPaid >= order.actualAmount) return 'skipped'
      await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled', inventoryDecisionStatus: 'rejected', inventoryDecisionReason: '支付截止时间已到，订单自动取消', inventoryDecisionAt: now } })
      await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: now } })
      await tx.payment.updateMany({ where: { orderId: order.id, status: 'pending' }, data: { status: 'failed' } })
      let refundCreated = false
      for (const payment of payments) {
        const reservedRefund = payment.refunds.filter(refund => ['pending', 'approved', 'succeeded'].includes(refund.status)).reduce((sum, refund) => sum + refund.amount, 0)
        const refundableAmount = Math.max(0, payment.amount - reservedRefund)
        if (refundableAmount > 0) {
          await tx.paymentRefund.create({ data: { refundNo: `RF${Date.now()}${refundNoAlphabet()}`, paymentId: payment.id, paymentNo: payment.paymentNo, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, amount: refundableAmount, reason: '订单支付超时自动取消，原路退款', status: 'pending' } })
          refundCreated = true
        }
      }
      await tx.orderStatusLog.create({ data: { orderId: order.id, status: 'cancelled', message: refundCreated ? '支付超时，订单自动取消并进入原路退款' : '支付超时，订单自动取消' } })
      await tx.adminAuditLog.create({ data: { module: 'orders', action: 'orders.timeout.cancel', actorId: 'system', targetType: 'order', targetId: order.id, reason: 'payment deadline expired', after: { orderNo: order.orderNo, status: 'cancelled', refundCreated } } })
      return refundCreated ? 'refund' : 'cancelled'
    })
    if (result === 'refund') { cancelled++; refundsCreated++ }
    else if (result === 'cancelled') cancelled++
  }
  return { cancelled, refundsCreated }
}

export function startOrderTimeoutWorker(app: FastifyInstance) {
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try { await cancelExpiredRentalOrders(app.prisma) }
    catch { app.log.warn('租赁订单超时取消检查失败，将在下一周期重试') }
    finally { busy = false }
  }, 60000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
