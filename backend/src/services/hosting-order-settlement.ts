import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { calculateHostingNetIncome, calculateHostingOwnerShare } from './hosting-income-service.js'
import { centsToYuan } from './hosting-service.js'

type Client = Prisma.TransactionClient

export async function hostingOrderSettlementBasis(tx: Client, orderId: string, lock: boolean) {
  if (lock) await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true, vehicleId: true, status: true } })
  if (!order) throw createBusinessHttpError(404, '未找到租赁订单')
  const [snapshot, posted] = await Promise.all([
    tx.hostingOrderCompletionSnapshot.findUnique({ where: { orderId } }),
    tx.walletTransaction.findFirst({ where: { relatedType: 'hosting_order_income', relatedId: orderId }, select: { id: true, amount: true, accountId: true, createdAt: true, account: { select: { nickname: true } } } })
  ])
  if (!posted && !snapshot?.bindingId && !await tx.hostingVehicleBinding.findFirst({ where: { vehicleId: order.vehicleId }, select: { id: true } })) throw createBusinessHttpError(404, '未找到该订单对应的托管车辆记录')
  // 只读快照决定归属。原绑定只用于复核付款暂停，不采用其当前车主或比例。
  const bindingId = snapshot?.bindingId
  const binding = bindingId ? (lock
    ? (await tx.$queryRaw<Array<{ incomePayoutPaused: number | boolean, terminatedAt: Date | null }>>`SELECT incomePayoutPaused, terminatedAt FROM HostingVehicleBinding WHERE id = ${bindingId} FOR UPDATE`)[0]
    : await tx.hostingVehicleBinding.findUnique({ where: { id: bindingId }, select: { incomePayoutPaused: true, terminatedAt: true } })) : null
  const owner = snapshot?.ownerAccountId && await tx.account.findUnique({ where: { id: snapshot.ownerAccountId }, select: { nickname: true } })
  const feeBase = calculateHostingNetIncome(order)
  const percent = snapshot?.revenueSharePercent ?? null
  const amount = snapshot?.status === 'eligible' ? calculateHostingOwnerShare(order, percent) : null
  const blockers: string[] = []
  if (!['completed','settled'].includes(order.status)) blockers.push('订单尚未完成结算')
  else if (!snapshot) blockers.push('缺少订单完成时的托管合同快照，不能按当前合同入账')
  else if (snapshot.status !== 'eligible' || !bindingId || !owner || amount == null || snapshot.vehicleId !== order.vehicleId) blockers.push('订单完成时没有可核实的唯一有效合同、车主或分成比例')
  if (bindingId && !binding) blockers.push('原托管关系不存在，无法核验付款状态')
  const completedBeforeTermination = Boolean(binding?.terminatedAt && snapshot?.capturedAt && snapshot.capturedAt.getTime() <= binding.terminatedAt.getTime())
  if (binding?.terminatedAt && !completedBeforeTermination) blockers.push('订单完成时间晚于托管终止时间')
  if (binding && binding.incomePayoutPaused && !completedBeforeTermination) blockers.push('托管收益付款已暂停')
  if (feeBase <= 0) blockers.push('订单没有可参加分成的费用')
  else if (amount === 0) blockers.push('合同分成金额为零，无需入账')
  const [refund, topUp, cost] = await Promise.all([
    tx.paymentRefund.findFirst({ where: { orderId, status: { in: ['pending','approved','submitting','processing','succeeded'] } }, select: { status: true } }),
    tx.orderIncidentTopUp.findFirst({ where: { orderId, status: { in: ['pending','expired'] } }, select: { id: true } }),
    tx.hostingCostCharge.findFirst({ where: { orderId, status: 'pending' }, select: { id: true } })
  ])
  if (refund) blockers.push(refund.status === 'succeeded' ? '订单已有退款，请先核对净实收' : '订单退款仍在处理')
  if (topUp) blockers.push('订单异常费用尚未补齐')
  if (cost) blockers.push('此订单有待结托管成本')
  return { order, snapshot, posted, feeBase, amount, review: {
    orderNo: order.orderNo, ownerName: posted?.account.nickname ?? (owner ? owner.nickname : null), registeredSharePercent: percent,
    completedAt: snapshot?.capturedAt ?? null, rentalFeeBase: centsToYuan(feeBase), ownerShareAmount: posted ? centsToYuan(posted.amount) : amount == null ? null : centsToYuan(amount),
    canSettle: !posted && blockers.length === 0, blockers: posted ? [] : blockers, posted: posted ? { id: posted.id, amount: centsToYuan(posted.amount), createdAt: posted.createdAt } : null
  } }
}
