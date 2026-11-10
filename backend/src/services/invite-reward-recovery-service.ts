import type { Prisma } from '@prisma/client'
import { createWalletTransaction } from './wallet-service.js'
import { consumeWalletCommission } from './wallet-funding-service.js'

type RecoveryInput = {
  orderType: string
  orderId: string
  orderNo: string
  refundReference: string
  refundAmountCents: number
  paidAmountCents: number
  actorId?: string
  reason?: string
}

function isUniqueConflict(error: unknown) {
  return error instanceof Error && 'code' in error && (error as { code?: string }).code === 'P2002'
}

/** Creates an immutable recovery record and attempts a non-negative wallet deduction. */
export async function recoverInviteRewardForRefund(tx: Prisma.TransactionClient, input: RecoveryInput) {
  if (input.refundAmountCents <= 0 || input.paidAmountCents <= 0) return { status: 'none', recoveredAmountCents: 0 }

  const ledger = await tx.inviteRewardLedger.findFirst({
    where: {
      orderId: input.orderId,
      rewardSource: 'first_order_completed',
      rewardType: 'cash',
      rewardStatus: 'granted'
    },
    orderBy: { createdAt: 'asc' }
  })
  if (!ledger) return { status: 'none', recoveredAmountCents: 0 }

  // Serialize all refund references for this reward before checking idempotency.
  await tx.$queryRaw`SELECT \`id\` FROM \`InviteRewardLedger\` WHERE \`id\` = ${ledger.id} FOR UPDATE`

  const existing = await tx.inviteRewardRecovery.findUnique({
    where: { rewardLedgerId_refundReference: { rewardLedgerId: ledger.id, refundReference: input.refundReference } }
  })
  if (existing) return { status: existing.status, recoveredAmountCents: existing.recoveredAmountCents, recoveryId: existing.id }

  const alreadyRecovered = await tx.inviteRewardRecovery.aggregate({
    where: { rewardLedgerId: ledger.id },
    _sum: { recoverableAmountCents: true, refundAmountCents: true }
  })
  const remainingReward = Math.max(ledger.rewardAmount - (alreadyRecovered._sum.recoverableAmountCents ?? 0), 0)
  const cumulativeRefund = Math.min(input.paidAmountCents, (alreadyRecovered._sum.refundAmountCents ?? 0) + input.refundAmountCents)
  const cumulativeRecovery = Number(BigInt(ledger.rewardAmount) * BigInt(cumulativeRefund) / BigInt(input.paidAmountCents))
  const recoverable = Math.min(remainingReward, Math.max(0, cumulativeRecovery - (alreadyRecovered._sum.recoverableAmountCents ?? 0)))

  let recovery
  try {
    recovery = await tx.inviteRewardRecovery.create({
      data: {
        rewardLedgerId: ledger.id,
        orderType: input.orderType,
        orderId: input.orderId,
        orderNo: input.orderNo,
        refundReference: input.refundReference,
        refundAmountCents: input.refundAmountCents,
        orderPaidAmountCents: input.paidAmountCents,
        rewardGrantedAmountCents: ledger.rewardAmount,
        recoverableAmountCents: recoverable,
        status: recoverable === 0 ? 'recovered' : 'pending_recovery',
        reason: input.reason ?? '订单退款追回邀请奖励',
        createdById: input.actorId ?? null
      }
    })
  } catch (error) {
    if (isUniqueConflict(error)) {
      const duplicate = await tx.inviteRewardRecovery.findUniqueOrThrow({ where: { rewardLedgerId_refundReference: { rewardLedgerId: ledger.id, refundReference: input.refundReference } } })
      return { status: duplicate.status, recoveredAmountCents: duplicate.recoveredAmountCents, recoveryId: duplicate.id }
    }
    throw error
  }

  if (recoverable === 0) return { status: recovery.status, recoveredAmountCents: 0, recoveryId: recovery.id }

  const account = await tx.account.findUniqueOrThrow({ where: { id: ledger.inviterAccountId }, select: { balance: true } })
  try {
    await consumeWalletCommission(tx, { accountId: ledger.inviterAccountId, amount: recoverable, relatedType: 'invite_reward_recovery', relatedId: recovery.id, description: `订单 ${input.orderNo} 退款追回邀请奖励` })
  } catch {
    return { status: recovery.status, recoveredAmountCents: 0, recoveryId: recovery.id }
  }
  const balanceAfter = account.balance - recoverable
  const transaction = await createWalletTransaction(tx, {
    accountId: ledger.inviterAccountId,
    type: 'EXPENSE',
    source: 'INVITE_REWARD_RECOVERY',
    status: 'success',
    amount: recoverable,
    balanceAfter,
    description: `订单 ${input.orderNo} 退款追回邀请奖励`,
    relatedType: 'invite_reward_recovery',
    relatedId: recovery.id
  })
  const updated = await tx.inviteRewardRecovery.update({
    where: { id: recovery.id },
    data: { recoveredAmountCents: recoverable, status: 'recovered', walletTransactionId: transaction.id, reviewedById: input.actorId ?? null, recoveredAt: new Date() }
  })
  return { status: updated.status, recoveredAmountCents: recoverable, recoveryId: updated.id }
}

export async function retryInviteRewardRecovery(tx: Prisma.TransactionClient, recoveryId: string, actorId: string) {
  await tx.$queryRaw`SELECT \`id\` FROM \`InviteRewardRecovery\` WHERE \`id\` = ${recoveryId} FOR UPDATE`
  const recovery = await tx.inviteRewardRecovery.findUnique({ where: { id: recoveryId }, include: { rewardLedger: true } })
  if (!recovery) throw new Error('奖励追回记录不存在')
  if (recovery.status === 'recovered') return recovery
  const amount = recovery.recoverableAmountCents - recovery.recoveredAmountCents
  const account = await tx.account.findUniqueOrThrow({ where: { id: recovery.rewardLedger.inviterAccountId }, select: { balance: true } })
  try {
    await consumeWalletCommission(tx, { accountId: recovery.rewardLedger.inviterAccountId, amount, relatedType: 'invite_reward_recovery', relatedId: recovery.id, description: `订单 ${recovery.orderNo} 退款追回邀请奖励` })
  } catch {
    return recovery
  }
  const balanceAfter = account.balance - amount
  const transaction = await createWalletTransaction(tx, { accountId: recovery.rewardLedger.inviterAccountId, type: 'EXPENSE', source: 'INVITE_REWARD_RECOVERY', status: 'success', amount, balanceAfter, description: `订单 ${recovery.orderNo} 退款追回邀请奖励`, relatedType: 'invite_reward_recovery', relatedId: recovery.id })
  return tx.inviteRewardRecovery.update({ where: { id: recovery.id }, data: { recoveredAmountCents: recovery.recoverableAmountCents, status: 'recovered', walletTransactionId: transaction.id, reviewedById: actorId, recoveredAt: new Date() } })
}
