import type { Prisma, ServiceRefundReceipt } from '@prisma/client'
import { z } from 'zod'
import { createHttpError } from '../routes/admin-helpers.js'

export const receiptConflict = () => createHttpError(409, '退款凭据冲突或付款时序不明，已暂停登记，请刷新核对')
const adjustmentAudit = z.object({ refundId: z.string(), refundCents: z.number().int().positive(), created: z.number().int().nonnegative() })
export async function refundHistory(tx: Prisma.TransactionClient, workOrderId: string) {
  const logs = await tx.adminAuditLog.findMany({ where: {
    targetType: 'service_work_order', targetId: workOrderId, module: 'commission', action: 'service_work_order.refund_adjustment'
  }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { after: true, id: true, createdAt: true } })
  const seen = new Set<string>()
  return logs.map(log => {
    const parsed = adjustmentAudit.safeParse(log.after)
    if (!parsed.success || seen.has(parsed.data.refundId)) throw receiptConflict()
    seen.add(parsed.data.refundId)
    return { ...parsed.data, auditId: log.id, createdAt: log.createdAt }
  })
}

export async function matchRefund(tx: Prisma.TransactionClient, input: { workOrderId: string; refundId: string; refundCents: number }) {
  await tx.$queryRaw`SELECT id FROM ServiceWorkOrder WHERE id = ${input.workOrderId} FOR UPDATE`
  const order = await tx.serviceWorkOrder.findUnique({ where: { id: input.workOrderId } })
  if (!order || order.id !== input.workOrderId || order.status !== 'completed') throw createHttpError(404, '未找到已完成的服务工单')
  const refund = (await refundHistory(tx, order.id)).find(row => row.refundId === input.refundId)
  if (!refund || refund.refundCents !== input.refundCents) throw createHttpError(400, '工单、内部退款编号与客户退款总额不匹配')
  return { ...refund, workOrderNo: order.workOrderNo }
}

const paymentAudit = z.object({ status: z.literal('paid'), settlementMethod: z.enum(['bank_transfer', 'wallet']), totalCents: z.number().int().positive(),
  paymentReference: z.string().trim().min(1), settlementAccountId: z.string().nullable(), paymentProofAssetIds: z.array(z.string()) })

// 只给原冲减行补追偿标记。付款与冲减均先锁分录，付款审计和冲减创建时间均由数据库生成。
export async function verifyRecovery(tx: Prisma.TransactionClient, receipt: ServiceRefundReceipt) {
  const { workOrderId, refundId } = receipt
  const refund = await matchRefund(tx, receipt)
  const records = await tx.adminAuditLog.findMany({ where: { module: 'finance', action: 'service_refund_receipt.record', targetType: 'service_refund_receipt', targetId: receipt.id } })
  const binding = z.object({ workOrderId: z.literal(workOrderId), refundId: z.literal(refundId), refundCents: z.literal(receipt.refundCents),
    bankReference: z.literal(receipt.bankReference), adjustmentAuditId: z.literal(refund.auditId), assetId: z.literal(receipt.assetId), digest: z.literal(receipt.digest) })
  if (records.length !== 1 || records[0]?.actorId !== receipt.recordedById || !binding.safeParse(records[0]?.after).success) throw receiptConflict()
  await tx.$queryRaw`SELECT id FROM CommissionAllocation WHERE orderId = ${workOrderId} ORDER BY id FOR UPDATE`
  const adjustments = await tx.commissionAdjustment.findMany({ where: { orderId: workOrderId, sourceReference: refundId } })
  if (adjustments.length !== refund.created) throw receiptConflict()
  const recoveries: { adjustmentId: string; allocationId: string; batchId: string; amountCents: number }[] = []
  for (const row of adjustments) {
    if (row.sourceReference !== refundId || row.kind !== 'refund' || row.status !== 'approved' || row.amountCents < 0 || row.createdAt > refund.createdAt ||
        row.recoveryBatchId !== null || row.pendingRecoveryCents !== null || row.recoveryRefundNo !== null) throw receiptConflict()
    if (!row.amountCents) continue
    const line = await tx.commissionAllocation.findUnique({ where: { id: row.allocationId } })
    if (!line || line.orderId !== workOrderId || line.orderNo !== refund.workOrderNo || line.adjustmentCents < row.amountCents || line.adjustmentCents > line.amountCents) throw receiptConflict()
    if (!line.settlementBatchId) {
      if (line.partyRole !== 'platform' && (line.status === 'settled' || line.settledAt)) throw receiptConflict()
      continue
    }
    const batch = await tx.commissionSettlementBatch.findUnique({ where: { id: line.settlementBatchId } })
    if (!batch || batch.partyId !== line.partyId || batch.partyRole !== line.partyRole) throw receiptConflict()
    if (batch.status !== 'paid') {
      if (batch.paidAt || line.settledAt || line.status === 'settled' || !['draft', 'approved', 'no_payment_required'].includes(batch.status)) throw receiptConflict()
      continue
    }
    const logs = await tx.adminAuditLog.findMany({ where: { module: 'commission', action: 'commission.settlement_batch.pay', targetType: 'commission_settlement_batch', targetId: batch.id } })
    const audit = paymentAudit.safeParse(logs[0]?.after)
    if (logs.length !== 1 || !audit.success || !batch.paidAt || audit.data.totalCents !== batch.totalCents || audit.data.paymentReference !== batch.paymentReference ||
        audit.data.settlementAccountId !== batch.settlementAccountId || JSON.stringify(audit.data.paymentProofAssetIds) !== JSON.stringify(batch.paymentProofAssetIds)) throw receiptConflict()
    if (audit.data.settlementMethod === 'wallet' && !batch.settlementAccountId) continue
    const proofs = audit.data.paymentProofAssetIds
    if (audit.data.settlementMethod !== 'bank_transfer' || !batch.settlementAccountId || !proofs.length ||
        await tx.fileAsset.count({ where: { id: { in: proofs }, kind: `commission-settlement-${batch.id}` } }) !== proofs.length) throw receiptConflict()
    if (receipt.bankReference.toLowerCase() === audit.data.paymentReference.toLowerCase()) throw receiptConflict()
    const creation = await tx.adminAuditLog.findMany({ where: { module: 'commission', action: 'commission.settlement_batch.create', targetType: 'commission_settlement_batch', targetId: batch.id } })
    const members = z.object({ allocationIds: z.array(z.string()) }).safeParse(creation[0]?.after)
    if (creation.length !== 1 || !members.success || !members.data.allocationIds.includes(line.id)) throw receiptConflict()
    const paid = logs[0]!.createdAt.getTime()
    if (paid === row.createdAt.getTime()) throw receiptConflict()
    if (paid > row.createdAt.getTime()) {
      if (batch.paidAt <= row.createdAt) throw receiptConflict()
      continue
    }
    if (line.status !== 'settled' || line.settledAt?.getTime() !== batch.paidAt.getTime() || batch.paidAt >= row.createdAt || line.partyRole === 'platform') throw receiptConflict()
    const changed = await tx.commissionAdjustment.updateMany({ where: {
      id: row.id, recoveryBatchId: null, recoveryRefundNo: null, pendingRecoveryCents: null, amountCents: row.amountCents
    }, data: { recoveryBatchId: batch.id, recoveryRefundNo: receipt.bankReference, pendingRecoveryCents: row.amountCents } })
    if (changed.count !== 1) throw receiptConflict()
    recoveries.push({ adjustmentId: row.id, allocationId: line.id, batchId: batch.id, amountCents: row.amountCents })
  }
  return { adjustmentAuditId: refund.auditId, recoveries, pendingRecoveryCents: recoveries.reduce((sum, item) => sum + item.amountCents, 0) }
}
