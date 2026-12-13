import { readHostingOrderPayables } from './hosting-order-payables.js'
import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { calculateHostingNetIncome, calculateHostingOwnerShare } from './hosting-income-service.js'
import { centsToYuan } from './hosting-service.js'

type Client = Prisma.TransactionClient

export async function hostingOrderSettlementBasis(tx: Client, orderId: string, lock: boolean) {
  if (lock) {
    await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
    await tx.$queryRaw`SELECT id FROM CommissionAllocation WHERE orderId = ${orderId} AND partyRole = 'hosting_owner' ORDER BY id FOR UPDATE`
  }
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderNo: true, commissionPlanId: true, attributionSnapshot: true, actualAmount: true, commissionFeeSnapshot: true, vehicleId: true, status: true } })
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
  const payables = await readHostingOrderPayables(tx, [order])
  const payable = payables.get(order.id)
  const frozen = order.attributionSnapshot as { hostingPickup?: unknown; rentalCommissionPostedAt?: string; rentalSource?: { sourceType?: string } } | null
  const usesOrderBasis = payables.has(order.id) || (!order.commissionPlanId && frozen?.rentalSource?.sourceType === 'hosting')
  const feeBase = usesOrderBasis ? payable?.basisCents ?? 0 : calculateHostingNetIncome(order)
  const percent = snapshot?.revenueSharePercent ?? null
  const amount = usesOrderBasis
    ? payable && payable.ownerId === snapshot?.ownerAccountId ? Math.max(0, payable.amountCents - payable.adjustmentCents) : null
    : snapshot?.status === 'eligible' ? calculateHostingOwnerShare(order, percent) : null
  const pickup = frozen?.hostingPickup
  const canReviewContract = !posted && ['completed','settled','in_use'].includes(order.status) && (!snapshot || snapshot.status !== 'eligible' || !pickup)
  const blockers: string[] = []
  if (!['completed','settled'].includes(order.status)) blockers.push('订单尚未完成结算')
  else if (!snapshot) blockers.push('缺少订单履约时锁定的托管合同记录，请核对交车凭证')
  else if (snapshot.status !== 'eligible' || !bindingId || !owner || amount == null || snapshot.vehicleId !== order.vehicleId) blockers.push('托管合同快照中的车主、比例或实际交付车辆需要核对')
  if (!posted && snapshot && !pickup) blockers.push('缺少实际交车合同凭证，请先复核签约归档')
  if (usesOrderBasis && (!payable || !frozen?.rentalCommissionPostedAt)) blockers.push('统一分账尚待核对，暂未生成车主应付')
  if (bindingId && !binding) blockers.push('原托管关系不存在，无法核验付款状态')
  const completedBeforeTermination = Boolean(binding?.terminatedAt && snapshot?.capturedAt && snapshot.capturedAt.getTime() <= binding.terminatedAt.getTime())
  if (binding?.terminatedAt && !completedBeforeTermination) blockers.push('合同快照时间晚于托管终止时间')
  if (binding && binding.incomePayoutPaused && !completedBeforeTermination) blockers.push('托管收益付款已暂停')
  if (feeBase <= 0) blockers.push('订单没有可参加分成的费用')
  else if (amount === 0) blockers.push('合同分成金额为零，无需入账')
  const [refund, topUp, cost] = await Promise.all([
    tx.paymentRefund.findFirst({ where: { orderId, status: { in: usesOrderBasis ? ['pending','approved','submitting','processing'] : ['pending','approved','submitting','processing','succeeded'] } }, select: { status: true } }),
    tx.orderIncidentTopUp.findFirst({ where: { orderId, status: { in: ['pending','expired'] } }, select: { id: true } }),
    tx.hostingCostCharge.findFirst({ where: { orderId, status: 'pending' }, select: { id: true } })
  ])
  if (refund) blockers.push(refund.status === 'succeeded' ? '订单已有退款，请先核对净实收' : '订单退款仍在处理')
  if (topUp) blockers.push('订单异常费用尚未补齐')
  if (cost) blockers.push('此订单有待结托管成本')
  return { order, snapshot, posted, feeBase, amount, allocationId: payable?.allocationId, review: {
    orderNo: order.orderNo, canReviewContract, ownerName: posted?.account.nickname ?? (owner ? owner.nickname : null), registeredSharePercent: percent,
    contractCapturedAt: snapshot?.capturedAt ?? null, rentalFeeBase: centsToYuan(feeBase), ownerShareAmount: posted ? centsToYuan(posted.amount) : amount == null ? null : centsToYuan(amount),
    canSettle: !posted && blockers.length === 0, blockers: posted ? [] : blockers, posted: posted ? { id: posted.id, amount: centsToYuan(posted.amount), createdAt: posted.createdAt } : null
  } }
}
