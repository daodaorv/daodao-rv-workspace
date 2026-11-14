import { progressRentalPayment } from './rental-payment-progression-service.js'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { queueOrderGuaranteeRefund } from './unified-business-payment-service.js'
import { resolvePendingRentalPayments } from './online-payment-closure-service.js'
import { cancelRentalOrder } from './rental-order-cancellation-service.js'


export async function cancelExpiredRentalOrders(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.order.findMany({
    where: {
      status: { in: ['pending', 'paid'] },
      inventoryDecisionStatus: { in: ['pending', 'confirmed'] }
    },
    select: { id: true },
    orderBy: { paymentDeadline: 'asc' },
    take: 100
  })
  let cancelled = 0
  let refundsCreated = 0
  for (const candidate of candidates) {
    try {
      await resolvePendingRentalPayments(prisma, candidate.id)
    } catch {
      // Channel uncertainty must not cancel an order or permit a second payment.
      continue
    }
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${candidate.id} FOR UPDATE`
      const order = await tx.order.findUnique({ where: { id: candidate.id } })
      if (!order || !['pending', 'paid'].includes(order.status) || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus)) return { kind: 'skipped' as const }
      if (await tx.payment.count({ where: { orderId: order.id, status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] } } })) return { kind: 'skipped' as const }
      const payments = await tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, include: { refunds: true } })
      const completedRefunds = payments.reduce((sum, payment) => sum + payment.refunds.filter(refund => refund.status === 'succeeded').reduce((total, refund) => total + refund.amount, 0), 0)
      const netPaid = payments.reduce((sum, payment) => sum + payment.amount, 0) - completedRefunds
      const fullyPaid = netPaid >= order.actualAmount
      if (fullyPaid && order.inventoryDecisionStatus === 'confirmed') {
        await progressRentalPayment(tx, order.id)
        return { kind: 'skipped' as const }
      }
      const latestPaidAt = payments.map(payment => payment.paidAt).filter((value): value is Date => value !== null).sort((a, b) => b.getTime() - a.getTime())[0]
      const deadline = fullyPaid && latestPaidAt ? new Date(latestPaidAt.getTime() + 4 * 60 * 60 * 1000) : order.paymentDeadline
      if (!deadline || deadline > now) return { kind: 'skipped' as const }
      const timeoutReason = fullyPaid ? '支付成功后4小时内未确认库存，订单自动取消并原路退款' : '订单创建后30分钟内未完成支付，订单自动取消'
      return { kind: 'cancel', timeoutReason }
    })
    if (result.kind === 'cancel') {
      const settled = await cancelRentalOrder(prisma, { orderId: candidate.id, actorId: 'system', reason: result.timeoutReason, source: 'timeout', now })
      if (settled.created) {
        cancelled++
        if ((settled.settlement?.cashRefundAmount ?? 0) > 0) refundsCreated++
      }
    }
  }
  return { cancelled, refundsCreated }
}

export async function cancelExpiredRenewalRequests(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.orderExtensionRequest.findMany({
    where: { status: 'pending_payment', updatedAt: { lte: new Date(now.getTime() - 30 * 60 * 1000) } },
    select: { id: true, orderId: true, extensionNo: true },
    orderBy: { updatedAt: 'asc' },
    take: 100
  })
  let cancelled = 0
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRawUnsafe('SELECT `id` FROM `OrderExtensionRequest` WHERE `id` = ? FOR UPDATE', candidate.id)
      const renewal = await tx.orderExtensionRequest.findUnique({ where: { id: candidate.id } })
      if (!renewal || renewal.status !== 'pending_payment' || renewal.updatedAt.getTime() + 30 * 60 * 1000 > now.getTime()) return false
      await tx.orderExtensionRequest.update({ where: { id: renewal.id }, data: { status: 'cancelled' } })
      await tx.orderStatusLog.create({ data: { orderId: renewal.orderId, status: 'in_use', message: `续租申请 ${renewal.extensionNo} 超过30分钟未支付，已自动取消` } })
      return true
    })
    if (result) cancelled++
  }
  return { cancelled }
}

export async function releaseExpiredViolationGuarantees(prisma: PrismaClient, now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const candidates = await prisma.orderGuaranteeLedger.findMany({
    where: { guaranteeType: 'violation_deposit', status: 'frozen', createdAt: { lte: cutoff }, order: { status: { in: ['completed', 'settled_pending_payment'] } } },
    select: { id: true, orderId: true, orderNo: true, accountId: true },
    orderBy: { createdAt: 'asc' },
    take: 100
  })
  let released = 0
  for (const candidate of candidates) {
    const done = await prisma.$transaction(async tx => {
      const guarantee = await tx.orderGuaranteeLedger.findUnique({ where: { id: candidate.id } })
      if (!guarantee || guarantee.status !== 'frozen') return false
      const amount = guarantee.frozenAmount
      if (amount <= 0) {
        await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'released' } })
        return false
      }
      const refund = await queueOrderGuaranteeRefund(tx, { guaranteeId: guarantee.id, accountId: candidate.accountId, amount, reason: `订单 ${candidate.orderNo} 违章保证金核查期满原路退款` })
      await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: refund ? 'refund_pending' : 'manual_refund_review', operatedAt: now, operationRemark: refund ? '违章核查期满，已创建原支付渠道退款待审核' : '未找到原支付单，需财务人工核查退款' } })
      return true
    })
    if (done) released++
  }
  return { released }
}

export async function autoSettleExpiredIncidentResolutions(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.orderIncidentResolutionLedger.findMany({ where: { status: { in: ['draft', 'confirmed'] }, agreementDueAt: { lte: now }, agreementSignedAt: null }, select: { id: true }, take: 100, orderBy: { agreementDueAt: 'asc' } })
  let reminded = 0
  for (const candidate of candidates) {
    const done = await prisma.$transaction(async tx => {
      const resolution = await tx.orderIncidentResolutionLedger.findUnique({ where: { id: candidate.id } })
      if (!resolution || !['draft', 'confirmed'].includes(resolution.status) || resolution.agreementSignedAt) return false
      const reminderMessage = `异常处理决定 ${resolution.resolutionNo} 已超过24小时未签署，已生成系统建议并提醒管理员确认；未自动扣款或结算`
      const reminderExists = await tx.orderStatusLog.findFirst({ where: { orderId: resolution.orderId, status: 'settled_pending_payment', message: reminderMessage } })
      if (!reminderExists) await tx.orderStatusLog.create({ data: { orderId: resolution.orderId, status: 'settled_pending_payment', message: reminderMessage } })
      return true
    })
    if (done) reminded++
  }
  return { reminded }
}

export async function expireIncidentTopUps(prisma: PrismaClient, now = new Date()) {
  const result = await prisma.orderIncidentTopUp.updateMany({ where: { status: 'pending', expiresAt: { lte: now } }, data: { status: 'expired' } })
  return { expired: result.count }
}

export function startOrderTimeoutWorker(app: FastifyInstance) {
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try { await cancelExpiredRentalOrders(app.prisma); await cancelExpiredRenewalRequests(app.prisma); await releaseExpiredViolationGuarantees(app.prisma); await autoSettleExpiredIncidentResolutions(app.prisma); await expireIncidentTopUps(app.prisma) }
    catch { app.log.warn('租赁订单超时取消检查失败，将在下一周期重试') }
    finally { busy = false }
  }, 60000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
