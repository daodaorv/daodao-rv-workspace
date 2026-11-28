import type { Prisma } from '@prisma/client'

export type ValueFeeAuditAction = 'value-fees.create' | 'value-fees.update' | 'value-fees.disable' | 'value-fees.enable' | 'value-fees.delete'

export async function recordValueFeeAudit(
  tx: Prisma.TransactionClient,
  input: {
    action: ValueFeeAuditAction
    actorId: string
    targetId: string
    before?: unknown
    after?: unknown
    reason?: string
  }
) {
  return tx.adminAuditLog.create({
    data: {
      module: 'value-fees',
      action: input.action,
      actorId: input.actorId,
      targetType: 'value_fee',
      targetId: input.targetId,
      ...(input.before === undefined ? {} : { before: input.before as never }),
      ...(input.after === undefined ? {} : { after: input.after as never }),
      ...(input.reason === undefined ? {} : { reason: input.reason })
    }
  })
}
