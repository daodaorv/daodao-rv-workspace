import type { Prisma } from '@prisma/client'

export function deriveCancellationCashStatus(expected: number, refunds: readonly { status: string; amount: number }[]) {
  const succeeded = refunds.filter(row => row.status === 'succeeded').reduce((sum, row) => sum + row.amount, 0)
  if (succeeded >= expected) return 'completed'
  if (refunds.some(row => ['approved', 'processing', 'submitting'].includes(row.status))) return 'processing'
  if (refunds.some(row => row.status === 'pending')) return succeeded > 0 ? 'processing' : 'pending'
  return 'failed'
}

// Call with the rental order already locked in a READ COMMITTED transaction.
export async function syncCancellationRefundStatus(tx: Prisma.TransactionClient, settlementId: string | null) {
  if (!settlementId) return
  const settlement = await tx.orderCancellationSettlement.findUniqueOrThrow({ where: { id: settlementId }, select: { cashRefundAmount: true } })
  const refunds = await tx.paymentRefund.findMany({ where: { settlementId }, select: { status: true, amount: true } })
  const status = deriveCancellationCashStatus(settlement.cashRefundAmount, refunds)
  await tx.orderCancellationSettlement.updateMany({ where: { id: settlementId, OR: [{ cashRefundStatus: { not: status } }, { settlementStatus: { not: status } }] }, data: { cashRefundStatus: status, settlementStatus: status } })
}
