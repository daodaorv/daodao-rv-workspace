import { transitionRentalMembershipBenefits } from './rental-membership-benefit-service.js'
import type { FastifyInstance } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { customAlphabet } from 'nanoid'
import { createWalletTransaction } from './wallet-service.js'
import { creditWalletFunding, FUNDING_TYPES } from './wallet-funding-service.js'
import { allocateRentalGuaranteeDeduction } from './rental-order-rules.js'
import { resolvePendingRentalPayments } from './online-payment-closure-service.js'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)
const topUpNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)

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
      if (!order || !['pending', 'paid'].includes(order.status) || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus)) return 'skipped'
      if (await tx.payment.count({ where: { orderId: order.id, status: 'pending', paymentMethod: { in: ['wechat', 'alipay'] } } })) return 'skipped'
      const payments = await tx.payment.findMany({ where: { orderId: order.id, status: 'success' }, include: { refunds: true } })
      const completedRefunds = payments.reduce((sum, payment) => sum + payment.refunds.filter(refund => refund.status === 'succeeded').reduce((total, refund) => total + refund.amount, 0), 0)
      const netPaid = payments.reduce((sum, payment) => sum + payment.amount, 0) - completedRefunds
      const fullyPaid = netPaid >= order.actualAmount
      if (fullyPaid && order.inventoryDecisionStatus === 'confirmed') return 'skipped'
      const latestPaidAt = payments.map(payment => payment.paidAt).filter((value): value is Date => value !== null).sort((a, b) => b.getTime() - a.getTime())[0]
      const deadline = fullyPaid && latestPaidAt ? new Date(latestPaidAt.getTime() + 4 * 60 * 60 * 1000) : order.paymentDeadline
      if (!deadline || deadline > now) return 'skipped'
      const timeoutReason = fullyPaid ? '支付成功后4小时内未确认库存，订单自动取消并原路退款' : '订单创建后30分钟内未完成支付，订单自动取消'
      await tx.order.update({ where: { id: order.id }, data: { status: 'cancelled', inventoryDecisionStatus: 'rejected', inventoryDecisionReason: timeoutReason, inventoryDecisionAt: now } })
      await transitionRentalMembershipBenefits(tx, order.id, 'release')
      await tx.vehicleLock.updateMany({ where: { orderNo: order.orderNo, releasedAt: null }, data: { releasedAt: now } })
      await tx.payment.updateMany({ where: { orderId: order.id, status: 'pending' }, data: { status: 'failed' } })
      let refundCreated = false
      for (const payment of payments) {
        const reservedRefund = payment.refunds.filter(refund => ['pending', 'approved', 'processing', 'succeeded'].includes(refund.status)).reduce((sum, refund) => sum + refund.amount, 0)
        const refundableAmount = Math.max(0, payment.amount - reservedRefund)
        if (refundableAmount > 0) {
          await tx.paymentRefund.create({ data: { refundNo: `RF${Date.now()}${refundNoAlphabet()}`, paymentId: payment.id, paymentNo: payment.paymentNo, orderId: order.id, orderNo: order.orderNo, accountId: order.accountId, amount: refundableAmount, reason: timeoutReason, status: 'pending' } })
          refundCreated = true
        }
      }
      await tx.orderStatusLog.create({ data: { orderId: order.id, status: 'cancelled', message: refundCreated ? `${timeoutReason}，进入原路退款` : timeoutReason } })
      await tx.adminAuditLog.create({ data: { module: 'orders', action: 'orders.timeout.cancel', actorId: 'system', targetType: 'order', targetId: order.id, reason: timeoutReason, after: { orderNo: order.orderNo, status: 'cancelled', refundCreated } } })
      return refundCreated ? 'refund' : 'cancelled'
    })
    if (result === 'refund') { cancelled++; refundsCreated++ }
    else if (result === 'cancelled') cancelled++
  }
  return { cancelled, refundsCreated }
}

export async function cancelExpiredRenewalRequests(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.orderExtensionRequest.findMany({
    where: { status: 'pending_payment', createdAt: { lte: new Date(now.getTime() - 30 * 60 * 1000) } },
    select: { id: true, orderId: true, extensionNo: true },
    orderBy: { createdAt: 'asc' },
    take: 100
  })
  let cancelled = 0
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRawUnsafe('SELECT `id` FROM `OrderExtensionRequest` WHERE `id` = ? FOR UPDATE', candidate.id)
      const renewal = await tx.orderExtensionRequest.findUnique({ where: { id: candidate.id } })
      if (!renewal || renewal.status !== 'pending_payment' || renewal.createdAt.getTime() + 30 * 60 * 1000 > now.getTime()) return false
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
      const amount = guarantee.frozenAmount - guarantee.deductedAmount - guarantee.releasedAmount
      if (amount <= 0) {
        await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'released' } })
        return false
      }
      const freeze = await tx.walletFreezeLedger.findFirst({ where: { accountId: candidate.accountId, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id, status: 'active' }, orderBy: { createdAt: 'desc' } })
      if (freeze) await tx.walletFreezeLedger.update({ where: { id: freeze.id }, data: { status: 'released', remainingAmount: 0, releasedAmount: { increment: amount }, releaseReason: '违章核查期满30个自然日自动释放', operatedAt: now } })
      await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { status: 'released', releasedAmount: { increment: amount }, operatedAt: now, operationRemark: '违章核查期满30个自然日自动释放' } })
      await creditWalletFunding(tx, { accountId: candidate.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, amount, sourceType: 'order_guarantee_release', sourceId: guarantee.id, refundable: false, description: `订单 ${candidate.orderNo} 违章保证金30日释放`, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id })
      const account = await tx.account.findUniqueOrThrow({ where: { id: candidate.accountId }, select: { balance: true } })
      await createWalletTransaction(tx, { accountId: candidate.accountId, type: 'INCOME', source: 'REFUND', status: 'success', amount, balanceAfter: account.balance, description: `订单 ${candidate.orderNo} 违章保证金30日释放`, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id })
      return true
    })
    if (done) released++
  }
  return { released }
}

export async function autoSettleExpiredIncidentResolutions(prisma: PrismaClient, now = new Date()) {
  const candidates = await prisma.orderIncidentResolutionLedger.findMany({ where: { status: { in: ['draft', 'confirmed'] }, agreementDueAt: { lte: now }, agreementSignedAt: null }, select: { id: true }, take: 100, orderBy: { agreementDueAt: 'asc' } })
  let settled = 0
  for (const candidate of candidates) {
    const done = await prisma.$transaction(async tx => {
      const resolution = await tx.orderIncidentResolutionLedger.findUnique({ where: { id: candidate.id } })
      if (!resolution || !['draft', 'confirmed'].includes(resolution.status) || resolution.agreementSignedAt) return false
      const requestedDeduction = Math.max(0, resolution.deductGuaranteeAmount)
      let deduction = 0
      if (requestedDeduction > 0) {
        const guarantees = await tx.orderGuaranteeLedger.findMany({ where: { orderId: resolution.orderId, accountId: resolution.accountId, status: { in: ['frozen', 'partially_deducted'] } }, orderBy: [{ createdAt: 'asc' }] })
        const allocation = allocateRentalGuaranteeDeduction(requestedDeduction, guarantees.map(item => ({
          guaranteeType: item.guaranteeType === 'rental_deposit' ? 'rental_deposit' as const : 'violation_deposit' as const,
          availableAmount: Math.max(0, item.frozenAmount - item.deductedAmount - item.releasedAmount)
        })))
        const byType = new Map(allocation.allocations.map(item => [item.guaranteeType, item.amount]))
        for (const guarantee of guarantees.sort((a, b) => (a.guaranteeType === 'rental_deposit' ? -1 : b.guaranteeType === 'rental_deposit' ? 1 : a.createdAt.getTime() - b.createdAt.getTime()))) {
          const type = guarantee.guaranteeType === 'rental_deposit' ? 'rental_deposit' : 'violation_deposit'
          const requestedForType = byType.get(type) ?? 0
          const available = Math.max(0, guarantee.frozenAmount - guarantee.deductedAmount - guarantee.releasedAmount)
          const amount = Math.min(requestedForType, available)
          if (amount <= 0) continue
          byType.set(type, requestedForType - amount)
          deduction += amount
          const freeze = await tx.walletFreezeLedger.findFirst({ where: { accountId: resolution.accountId, relatedType: 'order_guarantee_ledger', relatedId: guarantee.id, status: 'active' } })
          if (freeze) await tx.walletFreezeLedger.update({ where: { id: freeze.id }, data: { remainingAmount: { decrement: amount }, deductedAmount: { increment: amount }, status: freeze.remainingAmount <= amount ? 'deducted' : 'active', deductReason: '异常协议24小时未签署自动处理', operatedAt: now } })
          const nextFrozenAmount = guarantee.frozenAmount - amount
          await tx.orderGuaranteeLedger.update({ where: { id: guarantee.id }, data: { frozenAmount: { decrement: amount }, deductedAmount: { increment: amount }, status: nextFrozenAmount > 0 ? 'partially_deducted' : 'deducted', operatedAt: now, operationRemark: '异常协议24小时未签署自动处理' } })
        }
      }
      const topUpAmount = Math.max(0, requestedDeduction - deduction)
      if (topUpAmount > 0) await tx.orderIncidentTopUp.create({ data: { topUpNo: `TU${Date.now()}${topUpNoAlphabet()}`, orderId: resolution.orderId, resolutionId: resolution.id, orderNo: resolution.orderNo, accountId: resolution.accountId, amount: topUpAmount, reason: '异常协议24小时未签署，保证金不足自动生成客户补款', evidence: [], status: 'pending', expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) } })
      await tx.orderIncidentResolutionLedger.update({ where: { id: resolution.id }, data: { status: topUpAmount > 0 ? 'confirmed' : 'settled', settledAt: topUpAmount > 0 ? null : now, agreementSignedAt: now, agreementSignedById: null } })
      await tx.orderStatusLog.create({ data: { orderId: resolution.orderId, status: topUpAmount > 0 ? 'settled_pending_payment' : 'settled_pending_payment', message: topUpAmount > 0 ? `异常处理决定 ${resolution.resolutionNo} 超过24小时未签署，保证金不足，已生成客户补款` : `异常处理决定 ${resolution.resolutionNo} 超过24小时未签署，已自动结算并处理保证金` } })
      return true
    })
    if (done) settled++
  }
  return { settled }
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
