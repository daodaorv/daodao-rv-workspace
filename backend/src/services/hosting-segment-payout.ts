import { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { centsToYuan } from './hosting-service.js'
import { creditWalletFunding } from './wallet-funding-service.js'
import { createWalletTransaction, getWalletAvailability } from './wallet-service.js'
import type { RentalSupplySegment } from './rental-segment-distribution.js'

type OwnerSegment = RentalSupplySegment & { amountCents: number; bindingId?: string }

export async function reviewSegmentedHostingPayout(tx: Prisma.TransactionClient, orderId: string, actorId?: string) {
  if (actorId) await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { orderNo: true, status: true, attributionSnapshot: true } })
  const evidence = order?.attributionSnapshot as { rentalCommissionSegments?: OwnerSegment[]; rentalCommissionPostedAt?: string } | null
  if (!order || !Array.isArray(evidence?.rentalCommissionSegments)) return null
  if (actorId) await tx.$queryRaw`SELECT id FROM CommissionAllocation WHERE orderId = ${orderId} AND partyRole = 'hosting_owner' ORDER BY id FOR UPDATE`
  const segments = evidence.rentalCommissionSegments.filter(segment => segment.role === 'hosting_owner')
  const bindings = [...new Set(segments.flatMap(segment => segment.bindingId ? [segment.bindingId] : []))].sort()
  if (actorId && bindings.length) await tx.$queryRaw(Prisma.sql`SELECT id FROM HostingVehicleBinding WHERE id IN (${Prisma.join(bindings)}) ORDER BY id FOR UPDATE`)
  const blocks: string[] = []
  const owners = await tx.commissionAllocation.findMany({ where: { orderId, partyRole: 'hosting_owner' }, orderBy: { partyId: 'asc' } })
  const contracts = await tx.hostingVehicleBinding.findMany({ where: { id: { in: bindings } } })
  const accounts = await tx.account.findMany({ where: { id: { in: owners.map(row => row.partyId) } }, select: { id: true, nickname: true } })
  if (!['completed', 'settled'].includes(order.status) || !evidence.rentalCommissionPostedAt) blocks.push('订单尚未完成分账')
  if (!owners.length || segments.some(segment => !owners.some(row => row.partyId === segment.partyId))) blocks.push('履约段缺少对应车主应付')
  for (const segment of segments) {
    const binding = contracts.find(row => row.id === segment.bindingId)
    if (!binding || !segment.partyId || !(Date.parse(segment.startedAt) < Date.parse(segment.endedAt))) blocks.push('履约段合同或时间待核对')
    else if (binding.terminatedAt && binding.terminatedAt.getTime() < Date.parse(segment.startedAt)) blocks.push('履约段开始时合同已终止')
    else if (binding.incomePayoutPaused && !binding.terminatedAt) blocks.push('托管收益付款已暂停')
  }
  const pending = await Promise.all([tx.paymentRefund.count({ where: { orderId, status: { in: ['pending','approved','submitting','processing'] } } }), tx.orderIncidentTopUp.count({ where: { orderId, status: { in: ['pending','expired'] } } }), tx.hostingCostCharge.count({ where: { orderId, status: 'pending' } })])
  if (pending.some(Boolean)) blocks.push('订单仍有退款、异常补款或待结托管成本')
  const beneficiaries = owners.map(row => {
    const own = segments.filter(segment => segment.partyId === row.partyId)
    if (!own.length || own.reduce((sum, segment) => sum + segment.amountCents, 0) !== row.amountCents) blocks.push('车主应付与履约段合计不一致')
    return { row, name: accounts.find(account => account.id === row.partyId)?.nickname || row.partyId, amount: Math.max(0, row.amountCents - row.adjustmentCents), own }
  })
  const unpaid = beneficiaries.filter(owner => owner.row.status !== 'settled' && owner.amount > 0)
  const total = beneficiaries.reduce((sum, owner) => sum + owner.amount, 0)
  const outstanding = unpaid.reduce((sum, owner) => sum + owner.amount, 0)
  const postedAt = owners.find(row => row.settledAt)?.settledAt
  const review = { orderNo: order.orderNo, canReviewContract: false, ownerName: beneficiaries.map(owner => `${owner.name}（${centsToYuan(owner.amount)}元）`).join('、'), registeredSharePercent: null, contractCapturedAt: segments[0]?.startedAt ?? null, rentalFeeBase: centsToYuan(owners[0]?.basisCents), ownerShareAmount: centsToYuan(unpaid.length ? outstanding : total), canSettle: unpaid.length > 0 && !blocks.length, blockers: [...new Set(blocks)], posted: !unpaid.length && postedAt ? { id: orderId, amount: centsToYuan(total), createdAt: postedAt } : null }
  if (actorId && unpaid.length) {
    if (blocks.length) throw createBusinessHttpError(409, review.blockers.join('、'))
    for (const { row, amount, own } of unpaid) {
      const description = `托管订单 ${order.orderNo} 分段收益结算`
      await creditWalletFunding(tx, { accountId: row.partyId, fundingType: 'commission', amount, sourceType: 'hosting_order_income', sourceId: row.id, refundable: false, withdrawable: true, description, relatedType: 'hosting_order_income', relatedId: orderId })
      const wallet = await getWalletAvailability(tx, row.partyId)
      await createWalletTransaction(tx, { accountId: row.partyId, amount, balanceAfter: wallet?.balance ?? amount, type: 'INCOME', source: 'COMMISSION', status: 'success', description, relatedType: 'hosting_order_income', relatedId: orderId })
      await tx.commissionAllocation.update({ where: { id: row.id }, data: { status: 'settled', settledAt: new Date() } })
      await tx.adminAuditLog.create({ data: { module: 'hosting', action: 'income_payout.settle', actorId, targetType: 'HostingVehicleBinding', targetId: own[0].bindingId, after: { orderId, allocationId: row.id, amountCents: amount, ownerId: row.partyId, bindings: own.map(s => s.bindingId!) } } })
    }
  }
  if (actorId && !unpaid.length && !review.posted) throw createBusinessHttpError(409, review.blockers.join('、') || '本次无可结算金额')
  return { review, amount: unpaid.length ? outstanding : total }
}
