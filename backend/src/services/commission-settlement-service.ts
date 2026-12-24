import { hasOrderDistributionBasis } from './rental-distribution-basis.js'
import { reverseWalletFundingSource } from './wallet-funding-service.js'
import type { Prisma } from '@prisma/client'
import { calculateCommissionAllocations, type CommissionFeeItem, type CommissionParticipant } from './commission-calculation.js'
import { resolveActiveCommissionPlan } from './commission-plan-service.js'

type OrderCommissionSource = {
  id: string
  orderNo: string
  actualAmount: number
  commissionPlanId?: string | null
  commissionFeeSnapshot?: unknown
  attributionSnapshot?: unknown
}

function extractFeeItems(snapshot: unknown): unknown[] {
  if (Array.isArray(snapshot)) return snapshot
  if (snapshot && typeof snapshot === 'object' && Array.isArray((snapshot as { feeItems?: unknown }).feeItems)) {
    return (snapshot as { feeItems: unknown[] }).feeItems
  }
  return []
}

function asJsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export type CommissionBookingSource = OrderCommissionSource

/** 服务工单验收后的平台服务费分润；执行人员和材料/维修费用不进入这里。 */
export async function settleServiceWorkOrderCommission(
  tx: Prisma.TransactionClient,
  workOrder: { id: string; workOrderNo: string; platformFeeCents: number; feeSnapshot?: unknown; commissionSnapshot?: unknown; sourceId: string | null; requirementSnapshot: unknown },
  settledAt: Date,
  sourcePartners: Array<{ partnerId: string; basisPoints: number }> = []
) {
  const snapshotItems = extractFeeItems(workOrder.feeSnapshot)
  const feeItems: CommissionFeeItem[] = snapshotItems.length > 0
    ? snapshotItems as CommissionFeeItem[]
    : [{ id: `service-work-order:${workOrder.id}:platform_service_fee`, feeType: 'platform_service_fee', name: '平台服务费', amountCents: workOrder.platformFeeCents }]
  const frozen = workOrder.commissionSnapshot as { version: number; plan: { id: string; version: number; participants: unknown; snapshot: unknown } | null; sourcePartners: Array<{ partnerId: string; basisPoints: number }> } | null | undefined
  if (frozen && frozen.version !== 1) throw new Error('服务工单分润快照版本不支持')
  if (frozen && !frozen.plan) return { created: false, reason: 'commission_plan_missing' as const }
  const resolved = frozen?.plan ? { planId: frozen.plan.id, feeSnapshot: feeItems } : await resolveActiveCommissionPlan(tx, 'service', feeItems, 'service', workOrder.id)
  if (!resolved) return { created: false, reason: 'commission_plan_missing' as const }
  const plan = frozen?.plan ?? await tx.commissionPlan.findUnique({ where: { id: resolved.planId } })
  if (frozen) sourcePartners = frozen.sourcePartners
  if (!plan) throw new Error('服务工单分润方案不存在，不能入账')
  const baseResult = calculateCommissionAllocations({
    feeItems: resolved.feeSnapshot as unknown as CommissionFeeItem[],
    participants: plan.participants as unknown as CommissionParticipant[]
  })
  const platform = baseResult.allocations.find(item => item.partyId === 'platform' && item.role === 'platform')
  const extras = sourcePartners.filter(item => item.basisPoints > 0).map(item => ({ partyId: item.partnerId, role: 'vehicle_source', basisPoints: item.basisPoints }))
  if (extras.length > 0 && !platform) throw new Error('存在车辆来源方分润，但服务方案未配置平台主体')
  const duplicateBase = new Set(baseResult.allocations.map(item => `${item.partyId}:${item.role}`))
  if (extras.some(item => duplicateBase.has(`${item.partyId}:${item.role}`))) throw new Error('同一主体的同一分润角色重复')
  const extraAllocations = extras.map(item => ({ ...item, amountCents: Number(BigInt(baseResult.distributableCents) * BigInt(item.basisPoints) / 10000n) }))
  const extraCents = extraAllocations.reduce((sum, item) => sum + item.amountCents, 0)
  if (extraCents > (platform?.amountCents ?? 0)) throw new Error('车辆来源方分润超过平台可让渡余额，不能入账')
  const result = extras.length === 0 ? baseResult : {
    ...baseResult,
    allocations: baseResult.allocations.map(item => item.partyId === 'platform' && item.role === 'platform' ? { ...item, amountCents: item.amountCents - extraCents } : item).concat(extraAllocations)
  }
  const attributionSnapshot = {
    sourceId: workOrder.sourceId,
    sourceResolution: 'service_work_order_snapshot_only',
    requirementSnapshot: workOrder.requirementSnapshot,
    sourcePartners
  }
  for (const allocation of result.allocations) {
    await tx.commissionAllocation.upsert({
      where: { orderId_partyId_partyRole: { orderId: workOrder.id, partyId: allocation.partyId, partyRole: allocation.role } },
      create: {
        orderId: workOrder.id,
        orderNo: workOrder.workOrderNo,
        planId: plan.id,
        planVersion: plan.version,
        partyId: allocation.partyId,
        partyRole: allocation.role,
        basisCents: result.distributableCents,
        basisPoints: allocation.basisPoints,
        amountCents: allocation.amountCents,
        status: 'pending_review',
        feeSnapshot: result as unknown as Prisma.InputJsonValue,
        planSnapshot: (plan.snapshot ?? {}) as Prisma.InputJsonValue,
        attributionSnapshot: attributionSnapshot as Prisma.InputJsonValue,
        settledAt: allocation.role === 'platform' ? settledAt : null
      },
      update: {}
    })
  }
  return { created: true, distributableCents: result.distributableCents, allocationCount: result.allocations.length }
}

/** 在支付成功后按订单已冻结方案生成分润分录；没有方案时保持草稿，不猜测比例。 */
export async function settleOrderCommission(tx: Prisma.TransactionClient, order: OrderCommissionSource, settledAt: Date, rentalResult?: ReturnType<typeof calculateCommissionAllocations>) {
  if (!order.commissionPlanId) return { created: false, reason: 'commission_plan_missing' as const }
  const plan = await tx.commissionPlan.findUnique({ where: { id: order.commissionPlanId } })
  if (!plan) throw new Error('订单分润方案不存在，不能入账')
  const participants = [...(plan.participants as unknown as CommissionParticipant[])]
  const attribution = order.attributionSnapshot as { partners?: Array<{ partnerId: string; relationRole: string; basisPoints: number }> } | null | undefined
  const extraParticipants = (rentalResult ? [] : attribution?.partners ?? [])
    .filter(partner => (partner.relationRole === 'distributor' || partner.relationRole === 'vehicle_source' || partner.relationRole === 'operator') && partner.basisPoints > 0)
    .map(partner => ({ partyId: partner.partnerId, role: partner.relationRole, basisPoints: partner.basisPoints }))
  const feeItems = (order.commissionFeeSnapshot ?? [
    { id: `order:${order.id}`, feeType: 'order_total', name: '订单可分润收入', amountCents: order.actualAmount }
  ]) as CommissionFeeItem[]
  const baseResult = rentalResult ?? calculateCommissionAllocations({ feeItems, participants })
  const platform = baseResult.allocations.find(allocation => allocation.partyId === 'platform' && allocation.role === 'platform')
  if (extraParticipants.length > 0 && !platform) throw new Error('存在额外来源或渠道分润，但方案未配置平台主体')
  const duplicateBase = new Set(baseResult.allocations.map(allocation => `${allocation.partyId}:${allocation.role}`))
  if (extraParticipants.some(participant => duplicateBase.has(`${participant.partyId}:${participant.role}`))) throw new Error('同一主体的同一分润角色重复')
  const extraAllocations = extraParticipants.map(participant => {
    const weighted = BigInt(baseResult.distributableCents) * BigInt(participant.basisPoints)
    return { ...participant, amountCents: Number(weighted / 10000n), remainder: Number(weighted % 10000n) }
  }).sort((left, right) => right.remainder - left.remainder || left.partyId.localeCompare(right.partyId) || left.role.localeCompare(right.role))
  const extraFloorCents = extraAllocations.reduce((sum, item) => sum + item.amountCents, 0)
  const extraBasisPoints = extraParticipants.reduce((sum, item) => sum + item.basisPoints, 0)
  const extraTargetCents = Math.floor(baseResult.distributableCents * extraBasisPoints / 10000)
  for (let index = 0; index < extraTargetCents - extraFloorCents; index++) extraAllocations[index]!.amountCents++
  const extraCents = extraAllocations.reduce((sum, item) => sum + item.amountCents, 0)
  if (extraCents > (platform?.amountCents ?? 0)) throw new Error('来源或渠道分润超过平台可让渡余额，不能入账')
  const result = extraParticipants.length === 0 ? baseResult : {
    ...baseResult,
    allocations: baseResult.allocations
      .map(allocation => allocation.partyId === 'platform' && allocation.role === 'platform' ? { ...allocation, amountCents: allocation.amountCents - extraCents } : allocation)
      .concat(extraAllocations.map(({ remainder: _remainder, ...participant }) => participant))
  }
  const seen = new Set<string>()
  for (const allocation of result.allocations) {
    const key = `${allocation.partyId}:${allocation.role}`
    if (seen.has(key)) throw new Error('同一主体的同一分润角色重复')
    seen.add(key)
    await tx.commissionAllocation.upsert({
      where: { orderId_partyId_partyRole: { orderId: order.id, partyId: allocation.partyId, partyRole: allocation.role } },
      create: {
        orderId: order.id, orderNo: order.orderNo, planId: plan.id, planVersion: plan.version, partyId: allocation.partyId,
        partyRole: allocation.role, basisCents: result.distributableCents, basisPoints: allocation.basisPoints, amountCents: allocation.amountCents,
        status: 'pending_review', feeSnapshot: result as unknown as Prisma.InputJsonValue, planSnapshot: asJsonObject(plan.snapshot) as Prisma.InputJsonValue, attributionSnapshot: asJsonObject(order.attributionSnapshot) as Prisma.InputJsonValue,
        settledAt: !rentalResult && allocation.role === 'platform' ? settledAt : null
      },
      update: {}
    })
  }
  return { created: true, distributableCents: result.distributableCents, allocationCount: result.allocations.length }
}

async function refreshUnpaidBatch(tx: Prisma.TransactionClient, id: string, refundId: string, actorId: string) {
  // 退款与付款均先锁分录，再锁批次。同批其他订单的退款在批次锁内串行重算。
  await tx.$queryRaw`SELECT \`id\` FROM \`CommissionSettlementBatch\` WHERE \`id\` = ${id} FOR UPDATE`
  const batch = await tx.commissionSettlementBatch.findUniqueOrThrow({ where: { id } })
  if (batch.paidAt || !['draft', 'approved'].includes(batch.status)) return
  const sums = await tx.commissionAllocation.aggregate({ where: { settlementBatchId: id }, _sum: { amountCents: true, adjustmentCents: true } })
  const totalCents = (sums._sum.amountCents ?? 0) - (sums._sum.adjustmentCents ?? 0)
  if (totalCents < 0) throw new Error('分润结算单净额不能为负数')
  if (totalCents === batch.totalCents) return
  const status = totalCents === 0 ? 'no_payment_required' : 'draft'
  await tx.commissionSettlementBatch.update({ where: { id }, data: { totalCents, status, reviewedById: null, reviewedAt: null } })
  await tx.adminAuditLog.create({ data: {
    module: 'commission', action: 'commission.settlement_batch.refund', actorId, targetType: 'commission_settlement_batch', targetId: id,
    before: { status: batch.status, totalCents: batch.totalCents, reviewedById: batch.reviewedById, reviewedAt: batch.reviewedAt?.toISOString() ?? null },
    after: { status, totalCents, refundId }
  } })
}

export async function applyCommissionRefundAdjustment(tx: Prisma.TransactionClient, orderId: string, refundId: string, refundCents: number, actorId: string, commissionableRefundCents = refundCents, context?: { source: 'sale' | 'service'; remainingBasisCents: number } | { rentalRefundNo: string }) {
  if (!Number.isSafeInteger(refundCents) || refundCents <= 0) return { created: 0 }
  if (!Number.isSafeInteger(commissionableRefundCents) || commissionableRefundCents < 0 || commissionableRefundCents > refundCents) throw new Error('退款可分润金额无效')
  // Serialize refund adjustments before reading remaining balances or idempotency records.
  await tx.$queryRaw`SELECT \`id\` FROM \`CommissionAllocation\` WHERE \`orderId\` = ${orderId} ORDER BY \`id\` FOR UPDATE`
  const allocations = await tx.commissionAllocation.findMany({ where: { orderId, status: { in: ['pending_review', 'estimated', 'approved', 'settled', 'adjusted'] } } })
  let created = 0
  const affectedBatches = new Set<string>()
  for (const allocation of allocations) {
    const existing = await tx.commissionAdjustment.findFirst({ where: { allocationId: allocation.id, sourceReference: refundId } })
    if (existing) continue
    const alreadyAdjustedCents = Math.max(0, allocation.adjustmentCents)
    const refundableAllocationCents = Math.max(0, allocation.amountCents - alreadyAdjustedCents)
    const usesOrderBasis = hasOrderDistributionBasis(allocation.planSnapshot)
    let proportionalCents = Number(BigInt(allocation.amountCents) * BigInt(commissionableRefundCents) / BigInt(Math.max(allocation.basisCents, 1)))
    if (context && 'remainingBasisCents' in context) {
      // 首次计提基数已扣此前退款。只按计提后减少的基数计算每方累计目标，最后一笔补齐尾差。
      if (!allocation.basisCents) continue
      const refundedBasis = Math.max(0, allocation.basisCents - context.remainingBasisCents)
      const target = Number(BigInt(allocation.amountCents) * BigInt(refundedBasis) / BigInt(allocation.basisCents))
      proportionalCents = Math.max(0, target - alreadyAdjustedCents)
    } else if (usesOrderBasis) {
      if (!commissionableRefundCents || !allocation.basisCents) continue
      const previous = await tx.commissionAdjustment.aggregate({
        where: { allocationId: allocation.id, kind: 'refund', status: 'approved', refundBasisCents: { not: null } },
        _sum: { refundBasisCents: true, amountCents: true }
      })
      const cumulativeBasis = Math.min(allocation.basisCents, (previous._sum.refundBasisCents ?? 0) + commissionableRefundCents)
      const target = Number(BigInt(allocation.amountCents) * BigInt(cumulativeBasis) / BigInt(allocation.basisCents))
      proportionalCents = Math.max(0, target - (previous._sum.amountCents ?? 0))
    }
    const amountCents = Math.min(refundableAllocationCents, proportionalCents)
    if ((!usesOrderBasis || (context && 'source' in context)) && amountCents <= 0) continue
    const rental = asJsonObject(allocation.attributionSnapshot).rentalSource
    const businessRefund = context && 'source' in context
    const rentalRefund = rental && context && 'rentalRefundNo' in context ? context.rentalRefundNo : undefined
    const bankRefundNo = businessRefund && context.source === 'sale' ? refundId : rentalRefund
    const managedBatch = allocation.settlementBatchId && (businessRefund || rentalRefund)
    if (managedBatch && amountCents > 0 && allocation.status === 'approved' && allocation.settlementBatchId) {
      affectedBatches.add(allocation.settlementBatchId)
    }
    // 只有销售退款登记和租赁成功通知提供银行追偿依据，工单人工冲减和计提回放均不登记。
    let recovery: { recoveryBatchId: string; pendingRecoveryCents: number; recoveryRefundNo: string } | undefined
    if (bankRefundNo && amountCents > 0 && allocation.status === 'settled' && allocation.settlementBatchId) {
      const batch = await tx.commissionSettlementBatch.findUnique({
        where: { id: allocation.settlementBatchId },
        select: { id: true, status: true, paidAt: true, partyId: true, partyRole: true, paymentReference: true, paymentProofAssetIds: true }
      })
      if (batch?.status === 'paid' && batch.paidAt && batch.partyId === allocation.partyId && batch.partyRole === allocation.partyRole &&
          batch.paymentReference?.trim() && Array.isArray(batch.paymentProofAssetIds) && batch.paymentProofAssetIds.length) {
        // 付款时的银行身份由交易内审计固定，不按当前角色、账户是否仍启用或结算时间猜测。
        const bankPayment = await tx.adminAuditLog.findFirst({ where: {
          module: 'commission', action: 'commission.settlement_batch.pay', targetType: 'commission_settlement_batch', targetId: batch.id,
          after: { path: '$.settlementMethod', equals: 'bank_transfer' }
        }, select: { id: true } })
        if (bankPayment) recovery = { recoveryBatchId: batch.id, pendingRecoveryCents: amountCents, recoveryRefundNo: bankRefundNo }
      }
    }
    const adjustment = await tx.commissionAdjustment.create({ data: { ...recovery, allocationId: allocation.id, orderId, kind: 'refund', amountCents, ...(usesOrderBasis ? { refundBasisCents: commissionableRefundCents } : {}), reason: '订单退款自动冲减分润', sourceReference: refundId, status: 'approved', submittedById: actorId, reviewedById: actorId, reviewedAt: new Date() } })
    if (!recovery && usesOrderBasis && allocation.status === 'settled' && amountCents > 0 && ['hosting_owner', 'user'].includes(allocation.partyRole)) {
      const accountId = allocation.partyId
      await tx.$queryRaw`SELECT id FROM Account WHERE id = ${accountId} FOR UPDATE`
      const sourceType = allocation.partyRole === 'hosting_owner' ? 'hosting_order_income' : 'commission_allocation'
      const sourceIds = allocation.partyRole === 'hosting_owner' ? [allocation.id, orderId] : [allocation.id]
      const lots = await tx.walletFundingLot.findMany({ where: { accountId, sourceType, sourceId: { in: sourceIds }, status: 'active', remainingAmount: { gt: 0 } } })
      const available = lots.reduce((sum, lot) => sum + lot.remainingAmount, 0)
      const recovered = Math.min(amountCents, available)
      let remaining = recovered
      const description = '订单退款冲回已入账分润'
      for (const lot of lots) {
        if (!remaining) break
        const amount = Math.min(remaining, lot.remainingAmount)
        const wallet = await reverseWalletFundingSource(tx, { accountId, sourceType, sourceId: lot.sourceId, amount, relatedType: 'commission_refund_recovery', relatedId: adjustment.id, description })
        await tx.walletTransaction.create({ data: { accountId, amount, balanceAfter: wallet.balance, type: 'EXPENSE', source: 'COMMISSION', status: 'success', relatedType: 'commission_refund_recovery', relatedId: adjustment.id, description } })
        remaining -= amount
      }
      if (recovered < amountCents) await tx.commissionAdjustment.update({ where: { id: adjustment.id }, data: { reason: '订单退款，已冲回' + recovered + '分，剩余' + (amountCents - recovered) + '分待追偿' } })
    }

    await tx.commissionAllocation.update({ where: { id: allocation.id }, data: {
      adjustmentCents: { increment: amountCents },
      // A completed payment remains paid. Its reversal is represented by the adjustment, so it cannot be paid again.
      status: rental || managedBatch ? allocation.status : 'adjusted'
    } })
    created++
  }
  for (const id of [...affectedBatches].sort()) await refreshUnpaidBatch(tx, id, refundId, actorId)
  return { created }
}
