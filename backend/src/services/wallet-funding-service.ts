import type { Prisma, WalletFundingLot } from '@prisma/client'

export const FUNDING_TYPES = {
  PRINCIPAL: 'recharge_principal',
  BONUS: 'recharge_bonus',
  COMMISSION: 'commission'
} as const

export type FundingType = (typeof FUNDING_TYPES)[keyof typeof FUNDING_TYPES]

type Tx = Prisma.TransactionClient
type SpendableLot = Pick<WalletFundingLot, 'id' | 'fundingType' | 'remainingAmount' | 'refundableAmount' | 'withdrawableAmount' | 'createdAt' | 'status'>

export type WalletFundingSummary = {
  balance: number
  principal: number
  bonus: number
  commission: number
  refundablePrincipal: number
  withdrawableCommission: number
}

function assertCents(amount: number, label = '金额') {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error(`${label}必须为正整数分`)
}

function defaultWithdrawable(type: FundingType, amount: number) {
  return type === FUNDING_TYPES.COMMISSION ? amount : 0
}

export async function calculateWalletFundingSummary(tx: Tx, accountId: string): Promise<WalletFundingSummary> {
  const lots = await tx.walletFundingLot.findMany({ where: { accountId, status: 'active' } })
  const summary = lots.reduce<WalletFundingSummary>((result, lot) => {
    const remaining = Math.max(lot.remainingAmount, 0)
    result.balance += remaining
    if (lot.fundingType === FUNDING_TYPES.PRINCIPAL) {
      result.principal += remaining
      result.refundablePrincipal += Math.max(lot.refundableAmount, 0)
    } else if (lot.fundingType === FUNDING_TYPES.BONUS) result.bonus += remaining
    else if (lot.fundingType === FUNDING_TYPES.COMMISSION) {
      result.commission += remaining
      result.withdrawableCommission += Math.max(lot.withdrawableAmount, 0)
    }
    return result
  }, { balance: 0, principal: 0, bonus: 0, commission: 0, refundablePrincipal: 0, withdrawableCommission: 0 })
  return summary
}

export async function creditWalletFunding(tx: Tx, input: {
  accountId: string
  fundingType: FundingType
  amount: number
  sourceType: string
  sourceId: string
  campaignClaimId?: string
  refundable?: boolean
  withdrawable?: boolean
  metadata?: Prisma.InputJsonValue
  description: string
  relatedType?: string
  relatedId?: string
}) {
  assertCents(input.amount)
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lot = await tx.walletFundingLot.create({ data: {
    accountId: input.accountId,
    fundingType: input.fundingType,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    originalAmount: input.amount,
    remainingAmount: input.amount,
    refundableAmount: input.refundable === false ? 0 : (input.fundingType === FUNDING_TYPES.PRINCIPAL ? input.amount : 0),
    withdrawableAmount: input.withdrawable === true ? input.amount : defaultWithdrawable(input.fundingType, input.amount),
    campaignClaimId: input.campaignClaimId ?? null,
    metadata: input.metadata,
    status: 'active'
  } })
  await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'credit', amount: input.amount, relatedType: input.relatedType ?? input.sourceType, relatedId: input.relatedId ?? input.sourceId, description: input.description } })
  await tx.account.update({ where: { id: input.accountId }, data: { balance: { increment: input.amount } } })
  return lot
}

export async function consumeWalletFunds(tx: Tx, input: { accountId: string; amount: number; relatedType: string; relatedId: string; description: string }) {
  assertCents(input.amount)
  // A caller may already hold a REPEATABLE READ snapshot. Use current reads throughout.
  const [account] = await tx.$queryRaw<Array<{ balance: number }>>`SELECT balance FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  if (!account) throw new Error('用户不存在')
  const freezes = await tx.$queryRaw<Array<{ remainingAmount: number }>>`
    SELECT remainingAmount FROM WalletFreezeLedger
    WHERE accountId = ${input.accountId} AND status = 'active' FOR UPDATE
  `
  const frozen = freezes.reduce((sum, row) => sum + row.remainingAmount, 0)
  if (account.balance - frozen < input.amount) throw new Error('钱包余额不足')
  const lots = await tx.$queryRaw<SpendableLot[]>`
    SELECT id, fundingType, remainingAmount, refundableAmount, withdrawableAmount, createdAt, status
    FROM WalletFundingLot WHERE accountId = ${input.accountId} AND status = 'active' AND remainingAmount > 0
    ORDER BY fundingType, createdAt, id FOR UPDATE
  `
  const lotBalance = lots.reduce((sum, lot) => sum + lot.remainingAmount, 0)
  if (account.balance > lotBalance) {
    const gap = account.balance - lotBalance
    const legacyLot = await tx.walletFundingLot.create({ data: { accountId: input.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, sourceType: 'legacy_reconciled_balance', sourceId: input.accountId, originalAmount: gap, remainingAmount: gap, refundableAmount: 0, withdrawableAmount: 0, status: 'active', metadata: { reason: '检测到历史余额高于资金批次，消费前自动补齐未分类本金' } } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: legacyLot.id, movementType: 'credit', amount: gap, relatedType: 'legacy_reconciled_balance', relatedId: input.accountId, description: '历史钱包余额未分类资金补齐' } })
    lots.push(legacyLot)
  }
  const priority = [FUNDING_TYPES.PRINCIPAL, FUNDING_TYPES.BONUS, FUNDING_TYPES.COMMISSION]
  lots.sort((a, b) => priority.indexOf(a.fundingType as FundingType) - priority.indexOf(b.fundingType as FundingType) || a.createdAt.getTime() - b.createdAt.getTime())
  let remaining = input.amount
  const allocations: Array<{ lotId: string; amount: number; refundable: number; withdrawable: number }> = []
  const consumed: Record<string, number> = { [FUNDING_TYPES.PRINCIPAL]: 0, [FUNDING_TYPES.BONUS]: 0, [FUNDING_TYPES.COMMISSION]: 0 }
  for (const lot of lots) {
    if (remaining <= 0) break
    const amount = Math.min(remaining, lot.remainingAmount)
    if (amount <= 0) continue
    allocations.push({ lotId: lot.id, amount, refundable: lot.fundingType === FUNDING_TYPES.PRINCIPAL ? Math.min(amount, lot.refundableAmount) : 0, withdrawable: lot.fundingType === FUNDING_TYPES.COMMISSION ? Math.min(amount, lot.withdrawableAmount) : 0 })
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: { decrement: amount }, consumedAmount: { increment: amount }, refundableAmount: lot.fundingType === FUNDING_TYPES.PRINCIPAL ? { decrement: Math.min(amount, lot.refundableAmount) } : undefined, withdrawableAmount: lot.fundingType === FUNDING_TYPES.COMMISSION ? { decrement: Math.min(amount, lot.withdrawableAmount) } : undefined, status: lot.remainingAmount === amount ? 'depleted' : lot.status } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'consume', amount: -amount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    consumed[lot.fundingType] = (consumed[lot.fundingType] ?? 0) + amount
    remaining -= amount
  }
  if (remaining > 0) throw new Error('钱包余额不足')
  await tx.account.update({ where: { id: input.accountId }, data: { balance: { decrement: input.amount } } })
  return { allocations, principalConsumed: consumed[FUNDING_TYPES.PRINCIPAL], bonusConsumed: consumed[FUNDING_TYPES.BONUS], commissionConsumed: consumed[FUNDING_TYPES.COMMISSION], balanceAfter: Math.max(account.balance, lotBalance) - input.amount }
}

export async function reserveWalletFunding(tx: Tx, input: { accountId: string; amount: number; relatedType: string; relatedId: string; description: string }) {
  assertCents(input.amount)
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const summary = await calculateWalletFundingSummary(tx, input.accountId)
  if (summary.refundablePrincipal < input.amount) throw new Error('可退款本金不足')
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, status: 'active', refundableAmount: { gt: 0 } }, orderBy: { createdAt: 'asc' } })
  let remaining = input.amount
  const lotIds: string[] = []
  for (const lot of lots) {
    if (remaining <= 0) break
    const amount = Math.min(remaining, lot.refundableAmount)
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { status: 'reserved', refundableAmount: { decrement: amount }, metadata: { ...((lot.metadata as Prisma.JsonObject | null) ?? {}), refundReservedAmount: amount, refundReservationId: input.relatedId } } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'reserve_refund', amount: -amount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    lotIds.push(lot.id); remaining -= amount
  }
  return { amount: input.amount, lotIds }
}

export async function reserveWalletRechargeFunding(tx: Tx, input: { accountId: string; paymentId: string; relatedType: string; relatedId: string; description: string }) {
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, sourceType: 'wallet_recharge', sourceId: input.paymentId, fundingType: FUNDING_TYPES.PRINCIPAL, status: 'active', refundableAmount: { gt: 0 } }, orderBy: { createdAt: 'asc' } })
  const amount = lots.reduce((sum, lot) => sum + lot.refundableAmount, 0)
  if (amount <= 0) throw new Error('该充值本金已消费或已退款')
  const lotIds: string[] = []
  for (const lot of lots) {
    if (lot.refundableAmount <= 0) continue
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { status: 'reserved', refundableAmount: 0, metadata: { ...((lot.metadata as Prisma.JsonObject | null) ?? {}), refundReservedAmount: lot.refundableAmount, refundReservationId: input.relatedId } } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'reserve_refund', amount: -lot.refundableAmount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    lotIds.push(lot.id)
  }
  return { amount, lotIds }
}

export async function releaseWalletFundingReservation(tx: Tx, input: { accountId: string; lotIds: string[]; relatedType: string; relatedId: string; description: string }) {
  for (const lotId of input.lotIds) {
    const lot = await tx.walletFundingLot.findFirst({ where: { id: lotId, accountId: input.accountId, status: 'reserved' } })
    if (!lot) continue
    const metadata = (lot.metadata as Prisma.JsonObject | null) ?? {}
    const reserved = typeof metadata.refundReservedAmount === 'number' ? metadata.refundReservedAmount : 0
    const nextMetadata = { ...metadata }
    delete nextMetadata.refundReservedAmount
    delete nextMetadata.refundReservationId
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { status: 'active', refundableAmount: { increment: reserved }, metadata: nextMetadata } })
  }
  return calculateWalletFundingSummary(tx, input.accountId)
}

export async function reclaimWalletBonus(tx: Tx, input: { accountId: string; relatedType: string; relatedId: string; description: string }) {
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, fundingType: FUNDING_TYPES.BONUS, remainingAmount: { gt: 0 }, status: { in: ['active', 'reserved'] } } })
  let reclaimed = 0
  for (const lot of lots) {
    reclaimed += lot.remainingAmount
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: 0, status: 'reclaimed' } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'reclaim', amount: -lot.remainingAmount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
  }
  if (reclaimed) await tx.account.update({ where: { id: input.accountId }, data: { balance: { decrement: reclaimed } } })
  return reclaimed
}

export async function withdrawWalletCommission(tx: Tx, input: { accountId: string; amount: number; relatedType: string; relatedId: string; description: string }) {
  assertCents(input.amount)
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, fundingType: FUNDING_TYPES.COMMISSION, status: 'active', withdrawableAmount: { gt: 0 } }, orderBy: { createdAt: 'asc' } })
  let remaining = input.amount
  for (const lot of lots) {
    if (remaining <= 0) break
    const amount = Math.min(remaining, lot.withdrawableAmount)
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: { decrement: amount }, consumedAmount: { increment: amount }, withdrawableAmount: { decrement: amount }, status: lot.remainingAmount === amount ? 'depleted' : lot.status } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'withdraw', amount: -amount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    remaining -= amount
  }
  if (remaining > 0) throw new Error('可提现分润余额不足')
  await tx.account.update({ where: { id: input.accountId }, data: { balance: { decrement: input.amount } } })
  const summary = await calculateWalletFundingSummary(tx, input.accountId)
  return { principalConsumed: 0, bonusConsumed: 0, commissionConsumed: input.amount, balanceAfter: summary.balance }
}

export async function consumeWalletCommission(tx: Tx, input: { accountId: string; amount: number; relatedType: string; relatedId: string; description: string }) {
  assertCents(input.amount)
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, fundingType: FUNDING_TYPES.COMMISSION, status: 'active', remainingAmount: { gt: 0 } }, orderBy: { createdAt: 'asc' } })
  let remaining = input.amount
  for (const lot of lots) {
    if (remaining <= 0) break
    const amount = Math.min(remaining, lot.remainingAmount)
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: { decrement: amount }, consumedAmount: { increment: amount }, withdrawableAmount: { decrement: Math.min(amount, lot.withdrawableAmount) }, status: lot.remainingAmount === amount ? 'depleted' : lot.status } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'consume', amount: -amount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    remaining -= amount
  }
  if (remaining > 0) throw new Error('可用分润余额不足')
  await tx.account.update({ where: { id: input.accountId }, data: { balance: { decrement: input.amount } } })
  const summary = await calculateWalletFundingSummary(tx, input.accountId)
  return { balanceAfter: summary.balance }
}

export async function reverseWalletFundingSource(tx: Tx, input: { accountId: string; sourceType: string; sourceId: string; amount: number; relatedType: string; relatedId: string; description: string }) {
  assertCents(input.amount)
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const lots = await tx.walletFundingLot.findMany({ where: { accountId: input.accountId, sourceType: input.sourceType, sourceId: input.sourceId, status: 'active', remainingAmount: { gt: 0 } }, orderBy: { createdAt: 'asc' } })
  let remaining = input.amount
  for (const lot of lots) {
    if (remaining <= 0) break
    const amount = Math.min(remaining, lot.remainingAmount)
    await tx.walletFundingLot.update({ where: { id: lot.id }, data: { remainingAmount: { decrement: amount }, status: lot.remainingAmount === amount ? 'depleted' : lot.status, refundableAmount: lot.fundingType === FUNDING_TYPES.PRINCIPAL ? { decrement: Math.min(amount, lot.refundableAmount) } : undefined, withdrawableAmount: lot.fundingType === FUNDING_TYPES.COMMISSION ? { decrement: Math.min(amount, lot.withdrawableAmount) } : undefined } })
    await tx.walletFundingMovement.create({ data: { accountId: input.accountId, lotId: lot.id, movementType: 'reversal', amount: -amount, relatedType: input.relatedType, relatedId: input.relatedId, description: input.description } })
    remaining -= amount
  }
  if (remaining > 0) throw new Error('原资金批次余额不足，不能冲正')
  await tx.account.update({ where: { id: input.accountId }, data: { balance: { decrement: input.amount } } })
  return calculateWalletFundingSummary(tx, input.accountId)
}
