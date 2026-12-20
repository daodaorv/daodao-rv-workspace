import type { Order, Payment, Prisma } from '@prisma/client'
import { rentalWindowLock } from './rental-inventory.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createOrReusePickupTaskForOrder } from './order-fulfillment-service.js'
import { createPlatformHandoffPlan } from './handoff-platform-plan.js'

export function rentalPaymentProgressionDecision(input: {
  status: string; inventoryDecisionStatus: string; actualAmount: number;
  pricingSnapshot?: unknown
  payments: Array<{ amount: number }>; refunds: Array<{ amount: number; status: string }>
}): { eligible: boolean; fullyPaid: boolean; nextStatus: string; reason: string | null } {
  const netPaid = input.payments.reduce((sum, payment) => sum + payment.amount, 0) -
    input.refunds.filter(refund => refund.status === 'succeeded').reduce((sum, refund) => sum + refund.amount, 0)
  const snapshot = input.pricingSnapshot && typeof input.pricingSnapshot === 'object' && !Array.isArray(input.pricingSnapshot) ? input.pricingSnapshot as Record<string, unknown> : null
  const validZeroQuote = snapshot && Number.isInteger(snapshot.couponDiscountCents) && Number(snapshot.couponDiscountCents) >= 0 && Number.isInteger(snapshot.dailyRentalRedeemedDays) && Number(snapshot.dailyRentalRedeemedDays) >= 0
  const fullyPaid = netPaid === input.actualAmount && (input.actualAmount > 0 || (input.actualAmount === 0 && Boolean(validZeroQuote)))
  let reason: string | null = null
  if (!['pending', 'paid', 'confirmed', 'ready'].includes(input.status) || !['pending', 'confirmed'].includes(input.inventoryDecisionStatus)) reason = '当前订单状态不可推进付款'
  else if (input.refunds.some(refund => ['pending', 'approved', 'submitting', 'processing'].includes(refund.status))) reason = '订单存在待完成退款，暂不可推进付款'
  else if (!fullyPaid) reason = '订单净实付金额与应付金额不一致'
  return { eligible: reason === null, fullyPaid, nextStatus: input.inventoryDecisionStatus === 'confirmed' ? 'ready' : 'paid', reason }
}

// Order-associated inventory writers take Order → Payment (when applicable) → Vehicle locks.
export async function lockRentalOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${orderId} FOR UPDATE`
  return tx.order.findUniqueOrThrow({ where: { id: orderId } })
}

const blockingRefundStatuses = ['pending', 'approved', 'submitting', 'processing']

function primaryPaymentBlock(order: Pick<Order, 'status' | 'cancellationRequestStatus' | 'inventoryDecisionStatus' | 'paymentDeadline'>) {
  if (order.status !== 'pending' || order.cancellationRequestStatus === 'pending' || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus)) return '当前订单状态不可支付'
  if (order.paymentDeadline && order.paymentDeadline.getTime() <= Date.now()) return '订单支付期限已过，请联系平台'
  return null
}

export function rentalTransferBlock(order: Order, payments: Pick<Payment, 'paymentMethod' | 'status'>[], refunds: { status: string }[]) {
  const reason = primaryPaymentBlock(order)
  if (reason) return reason
  if (order.actualAmount <= 0) return '当前订单无需转账'
  if (refunds.some(refund => blockingRefundStatuses.includes(refund.status))) return '订单退款处理中，暂不可支付'
  if (payments.some(payment => payment.paymentMethod !== 'bank_transfer' && ['success', 'pending'].includes(payment.status))) return '当前订单已存在在线支付记录'
  if (payments.some(payment => payment.status === 'success')) return '当前订单的转账凭证已审核通过'
  return null
}

export async function assertRentalPrimaryPaymentAllowed(tx: Prisma.TransactionClient, orderId: string) {
  const order = await lockRentalOrder(tx, orderId)
  const reason = primaryPaymentBlock(order)
  if (reason) throw createBusinessHttpError(409, reason)
  if (await tx.paymentRefund.count({ where: { orderId, status: { in: blockingRefundStatuses } } })) throw createBusinessHttpError(409, '订单退款处理中，暂不可支付')
  return order
}

export function isRentalVehicleChange(snapshot: unknown): boolean {
  return Boolean(snapshot && typeof snapshot === 'object' && 'vehicleSwap' in snapshot && snapshot.vehicleSwap)
}

export async function rentalPaidNetAmount(tx: Prisma.TransactionClient, orderId: string) {
  const paid = await tx.payment.aggregate({ where: { orderId, status: 'success' }, _sum: { amount: true } })
  const refunded = await tx.paymentRefund.aggregate({ where: { orderId, status: 'succeeded' }, _sum: { amount: true } })
  return (paid._sum.amount ?? 0) - (refunded._sum.amount ?? 0)
}

export async function assertRentalVehicleChangePaymentAllowed(tx: Prisma.TransactionClient, orderId: string, accountId: string, amount: number) {
  const order = await lockRentalOrder(tx, orderId)
  if (order.accountId !== accountId || !['paid', 'ready'].includes(order.status) || !['pending', 'confirmed'].includes(order.inventoryDecisionStatus) ||
    order.cancellationRequestStatus === 'pending' || !isRentalVehicleChange(order.pricingSnapshot)) {
    throw createBusinessHttpError(409, '当前订单不可补付换车差价')
  }
  if (await tx.paymentRefund.count({ where: { orderId, status: { in: ['pending', 'approved', 'submitting', 'processing'] } } })) {
    throw createBusinessHttpError(409, '订单退款处理中，暂不可补付换车差价')
  }
  const outstanding = order.actualAmount - await rentalPaidNetAmount(tx, order.id)
  if (outstanding <= 0 || outstanding !== amount) throw createBusinessHttpError(409, '换车差价已变化，请刷新订单')
  return order
}

export async function progressRentalPayment(tx: Prisma.TransactionClient, orderId: string, operatorId?: string) {
  const { transitionRentalMembershipBenefits } = await import('./rental-membership-benefit-service.js')
  const { settleFirstOrderInviteReward } = await import('./invite-reward-service.js')
  const order = await lockRentalOrder(tx, orderId)
  await tx.$queryRaw`SELECT \`id\` FROM \`Payment\` WHERE \`orderId\` = ${orderId} ORDER BY \`id\` FOR UPDATE`
  const payments = await tx.payment.findMany({ where: { orderId, status: 'success' } })
  const refunds = await tx.paymentRefund.findMany({ where: { orderId, status: { in: ['pending', 'approved', 'submitting', 'processing', 'succeeded'] } } })
  const decision = rentalPaymentProgressionDecision({ ...order, payments, refunds })
  const blocked = (reason: string) => ({ order, ...decision, eligible: false, reason, pickupTask: null, pickupTaskCreated: false })
  if (!decision.eligible) return blocked(decision.reason!)
  if (decision.nextStatus === 'ready') {
    await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${order.vehicleId} FOR UPDATE`
    const conflict = await tx.vehicleLock.findFirst({ where: { vehicleId: order.vehicleId,
      AND: [rentalWindowLock(new Date(), order.pickupTime, order.returnTime),
        { OR: [{ orderNo: null }, { orderNo: { not: order.orderNo } }, { accountId: { not: order.accountId } }] }]
    } })
    if (conflict) return blocked('车辆库存已被其他订单锁定')
  }
  // The channel callback and timeout worker must commit the receipt and fulfillment together.
  for (const payment of payments) {
    const params = payment.paymentParams
    if (!params || typeof params !== 'object' || Array.isArray(params) || params.mode !== 'online' || params.reviewRequired !== true) continue
    if (params.closedOrderReceipt === true || typeof params.transactionId !== 'string' || !['wechat', 'alipay'].includes(payment.paymentMethod)) {
      throw createBusinessHttpError(409, '在线收款信息不完整，请核查后再推进')
    }
    const posted = await tx.financialPostingLedger.updateMany({
      where: { idempotencyKey: 'online_payment:' + payment.paymentMethod + ':' + params.transactionId, orderId, relatedType: 'order_payment',
        relatedId: payment.id, amount: payment.amount, postingType: 'online_payment', status: 'pending_review' },
      data: { status: 'posted', description: '小程序在线支付到账' }
    })
    if (posted.count !== 1) throw createBusinessHttpError(409, '在线收款流水不匹配，请核查后再推进')
    await tx.payment.update({ where: { id: payment.id }, data: { paymentParams: { ...params, reviewRequired: false } } })
  }
  await transitionRentalMembershipBenefits(tx, orderId, 'consume')
  const saved = order.status === decision.nextStatus ? order : await tx.order.update({ where: { id: orderId }, data: { status: decision.nextStatus } })
  let pickupTask: { id: string; taskNo: string } | null = null
  let pickupTaskCreated = false
  if (decision.nextStatus === 'ready') {
    const ownLocks = await tx.vehicleLock.findMany({ where: { orderNo: order.orderNo, accountId: order.accountId, vehicleId: order.vehicleId, releasedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    const lockData = { vehicleId: order.vehicleId, accountId: order.accountId, orderNo: order.orderNo, startDate: order.pickupTime, endDate: order.returnTime, expiresAt: order.returnTime, lockType: 'customer_order', reason: '支付成功且库存已确认锁定' }
    if (ownLocks.length) {
      await tx.vehicleLock.update({ where: { id: ownLocks[0].id }, data: lockData })
      if (ownLocks.length > 1) await tx.vehicleLock.updateMany({ where: { id: { in: ownLocks.slice(1).map(lock => lock.id) } }, data: { releasedAt: new Date() } })
    } else await tx.vehicleLock.create({ data: lockData })
    const task = await createOrReusePickupTaskForOrder(tx, { orderId, pickupTime: order.pickupTime, operatorId: operatorId ?? order.accountId, note: '付款与库存确认完成，生成取车交付记录' })
    pickupTask = { id: task.task.id, taskNo: task.task.taskNo }
    pickupTaskCreated = task.created
    if (order.status !== 'ready') await createPlatformHandoffPlan(tx, saved)
  }
  if (order.status !== saved.status) await tx.orderStatusLog.create({ data: { orderId, status: saved.status, message: saved.status === 'ready' ? '付款与库存确认完成，已锁定车辆并生成取车交付记录' : '付款已到账，待平台确认库存' } })
  await settleFirstOrderInviteReward(tx, { invitedAccountId: order.accountId, orderId, orderNo: order.orderNo, orderAmountCents: order.actualAmount, settledAt: payments.find(payment => payment.paidAt)?.paidAt ?? new Date() })
  return { order: saved, ...decision, pickupTask, pickupTaskCreated }
}
