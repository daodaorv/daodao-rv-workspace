import { reviewRentalSchedule } from './rental-inventory-risk.js'
import { advanceRentalAfterIncidentTopUp } from './rental-incident-top-up.js'
import { progressRentalPayment } from './rental-payment-progression-service.js'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { queueOrderGuaranteeRefund, settleUnifiedBusinessPayment } from './unified-business-payment-service.js'
import { closeUnpaidOnlinePayment, queryOnlinePayment } from './online-payment-gateway.js'
import { resolvePendingRentalPayments } from './online-payment-closure-service.js'
import { cancelRentalOrderInTransaction } from './rental-order-cancellation-service.js'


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
      const settled = await cancelRentalOrderInTransaction(tx, { orderId: order.id, actorId: 'system', reason: timeoutReason, source: 'timeout', now })
      return { kind: 'cancelled' as const, settled }
    })
    if (result.kind === 'cancelled') {
      const { settled } = result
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
  const candidates = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT r.id FROM OrderIncidentResolutionLedger r
    WHERE r.status IN ('draft', 'confirmed') AND r.agreementDueAt <= ${now} AND r.agreementSignedAt IS NULL
    AND NOT EXISTS (SELECT 1 FROM NotificationMessage n WHERE n.id = CONCAT('incident-overdue-', r.id))
    AND NOT EXISTS (SELECT 1 FROM OrderIncidentTopUp t WHERE t.resolutionId = r.id)
    ORDER BY r.agreementDueAt, r.id LIMIT 100`
  let reminded = 0
  for (const candidate of candidates) {
    const done = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`OrderIncidentResolutionLedger\` WHERE id = ${candidate.id} FOR UPDATE`
      const resolution = await tx.orderIncidentResolutionLedger.findUnique({ where: { id: candidate.id }, include: { order: { select: { status: true, pickupStoreId: true } }, topUps: { select: { id: true }, take: 1 } } })
      if (!resolution || !['draft', 'confirmed'].includes(resolution.status) || resolution.agreementSignedAt || !resolution.agreementDueAt || resolution.agreementDueAt > now) return false
      if (resolution.topUps.length > 0) return false
      const reminderPrefix = `异常处理决定 ${resolution.resolutionNo} 已超过24小时未签署`
      const reminderMessage = `${reminderPrefix}，请管理员在售后台账核对拟扣保证金；未自动扣款或结算`
      const reminderExists = await tx.orderStatusLog.findFirst({ where: { orderId: resolution.orderId, message: { startsWith: reminderPrefix } } })
      const notificationId = `incident-overdue-${resolution.id}`
      const notificationExists = await tx.notificationMessage.findUnique({ where: { id: notificationId }, select: { id: true } })
      if (notificationExists) return false
      await tx.notificationMessage.create({ data: {
        id: notificationId, storeId: resolution.order.pickupStoreId, type: 'rental_incident_agreement_overdue',
        title: '异常协议逾期待处理', content: reminderMessage, sentAt: now,
        metadata: { orderNo: resolution.orderNo, resolutionId: resolution.id, resolutionNo: resolution.resolutionNo }
      } })
      if (!reminderExists) await tx.orderStatusLog.create({ data: { orderId: resolution.orderId, status: resolution.order.status, message: reminderMessage } })
      return true
    })
    if (done) reminded++
  }
  return { reminded }
}

export async function expireIncidentTopUps(prisma: PrismaClient, now = new Date()) {
  const due = await prisma.orderIncidentTopUp.findMany({ where: { status: 'pending', expiresAt: { lte: now } }, select: { id: true, orderId: true, accountId: true } })
  let expired = 0
  for (const item of due) {
    const paymentScope = { businessType: 'incident_top_up', businessId: item.id, accountId: item.accountId }
    const payments = await prisma.businessOnlinePayment.findMany({ where: { ...paymentScope, status: 'pending' } })
    for (const payment of payments) {
      const provider = payment.provider
      if (provider !== 'wechat' && provider !== 'alipay') continue
      try {
        const notice = await queryOnlinePayment(provider, payment.paymentNo)
        if (notice) { await settleUnifiedBusinessPayment(notice); continue }
        await closeUnpaidOnlinePayment(provider, payment.paymentNo)
        await prisma.businessOnlinePayment.updateMany({ where: { id: payment.id, status: 'pending' }, data: { status: 'failed' } })
      } catch {
        try {
          const notice = await queryOnlinePayment(provider, payment.paymentNo)
          if (notice) await settleUnifiedBusinessPayment(notice)
        } catch { /* Unknown results remain queryable and cannot unlock a second payment. */ }
      }
    }
    expired += await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${item.orderId} FOR UPDATE`
      if (await tx.businessOnlinePayment.count({ where: { ...paymentScope, status: { in: ['pending', 'success'] } } })) return 0
      return (await tx.orderIncidentTopUp.updateMany({ where: { id: item.id, status: 'pending', expiresAt: { lte: now } }, data: { status: 'expired' } })).count
    })
  }
  return { expired }
}

export async function expireDeliveryAdditionalCharges(prisma: PrismaClient, now = new Date()) {
  const expired = { expiresAt: { lte: now }, status: { in: ['pending_confirmation', 'pending_payment'] } }
  const orders = await prisma.rentalAdditionalCharge.findMany({ where: expired, select: { orderId: true }, distinct: ['orderId'], take: 100 })
  let count = 0
  for (const { orderId } of orders) {
    count += await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
      const changed = await tx.rentalAdditionalCharge.updateMany({ where: { orderId, ...expired }, data: { status: 'cancelled' } })
      const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
      if (changed.count && order.status === 'settled_pending_payment') await advanceRentalAfterIncidentTopUp(tx, orderId)
      return changed.count
    })
  }
  return { count }
}

export function startOrderTimeoutWorker(app: FastifyInstance) {
  const jobs = [
    ['订单取消', cancelExpiredRentalOrders],
    ['续租过期', cancelExpiredRenewalRequests],
    ['违章保证金释放', releaseExpiredViolationGuarantees],
    ['异常协议逾期', autoSettleExpiredIncidentResolutions],
    ['异常补款过期', expireIncidentTopUps],
    ['配送附加费用过期', expireDeliveryAdditionalCharges],
    ['租赁排期风险', reviewRentalSchedule],
  ] as const
  const running = new Set<string>()
  const timer = setInterval(() => {
    for (const [name, run] of jobs) {
      if (running.has(name)) continue
      running.add(name)
      void run(app.prisma)
        .catch(err => app.log.warn({ err, job: name }, '租赁定时任务执行失败，将在下一周期重试'))
        .finally(() => running.delete(name))
    }
  }, 60000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
