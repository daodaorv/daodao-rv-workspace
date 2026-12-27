import type { EnterpriseGuaranteeLedger as Pool, Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createWalletTransaction } from './wallet-service.js'

type Tx = Prisma.TransactionClient
const conflict = (message: string) => createBusinessHttpError(409, message)
const relatedType = 'enterprise_guarantee_ledger'

async function lockWallet(tx: Tx, accountId: string) {
  const [account] = await tx.$queryRaw<
    Array<{ balance: number; status: string }>
  >`SELECT balance, status FROM Account WHERE id = ${accountId} FOR UPDATE`
  if (!account) throw conflict('企业账户不存在')
  const freezes = await tx.$queryRaw<
    Array<{ remainingAmount: number }>
  >`SELECT remainingAmount FROM WalletFreezeLedger WHERE accountId = ${accountId} AND status = 'active' FOR UPDATE`
  await tx.$queryRaw`SELECT id FROM WalletFundingLot WHERE accountId = ${accountId} ORDER BY fundingType, createdAt, id FOR UPDATE`
  return {
    ...account,
    available: account.balance - freezes.reduce((sum, row) => sum + row.remainingAmount, 0)
  }
}

// The caller serializes the master and pool first. Never synthesize a lot for a balance gap.
export async function debitPrincipal(tx: Tx, pool: Pool) {
  const { accountId, amount, id: relatedId } = pool
  const account = await lockWallet(tx, accountId)
  if (account.status !== 'active' || account.available < amount) throw conflict('账户不可用或可用余额不足')
  const lots = await tx.walletFundingLot.findMany({
    where: {
      accountId,
      fundingType: 'recharge_principal',
      sourceType: 'wallet_recharge',
      status: 'active',
      remainingAmount: { gt: 0 }
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  })
  const ids = lots.map((lot) => lot.sourceId)
  const receipts = await tx.businessOnlinePayment.findMany({
    where: {
      id: { in: ids },
      accountId,
      businessType: 'wallet',
      status: 'success',
      paidAt: { not: null },
      channelTransactionId: { not: null }
    },
    select: { id: true, amount: true, channelTransactionId: true }
  })
  const description = `企业保证金交款 ${pool.guaranteeNo}`
  let left = amount
  for (const lot of lots) {
    if (!left) break
    const receipt = receipts.find((row) => row.id === lot.sourceId)
    if (
      !receipt?.channelTransactionId?.trim() ||
      receipt.amount !== lot.originalAmount ||
      lot.remainingAmount + lot.consumedAmount > receipt.amount ||
      lot.refundableAmount !== lot.remainingAmount ||
      lot.withdrawableAmount !== 0
    )
      continue
    const credit = await tx.walletFundingMovement.count({
      where: {
        lotId: lot.id,
        accountId,
        movementType: 'credit',
        amount: receipt.amount,
        relatedType: 'business_online_payment',
        relatedId: receipt.id
      }
    })
    const sources = await tx.walletFundingLot.count({
      where: {
        accountId,
        sourceType: 'wallet_recharge',
        sourceId: receipt.id,
        fundingType: 'recharge_principal'
      }
    })
    if (credit !== 1 || sources !== 1) throw conflict('充值凭证与本金批次不一致，请人工核对')
    const take = Math.min(left, lot.remainingAmount)
    await tx.walletFundingLot.update({
      where: { id: lot.id },
      data: {
        remainingAmount: { decrement: take },
        refundableAmount: { decrement: take },
        consumedAmount: { increment: take },
        status: take === lot.remainingAmount ? 'depleted' : 'active'
      }
    })
    const movement = await tx.walletFundingMovement.create({
      data: {
        accountId,
        lotId: lot.id,
        movementType: 'consume',
        amount: -take,
        relatedType,
        relatedId,
        description
      }
    })
    await tx.enterpriseGuaranteeAllocation.create({
      data: {
        ledgerId: relatedId,
        lotId: lot.id,
        paymentId: receipt.id,
        movementId: movement.id,
        amount: take
      }
    })
    left -= take
  }
  if (left) throw conflict('可追溯的实际充值本金不足')
  await tx.account.update({ where: { id: accountId }, data: { balance: { decrement: amount } } })
  await createWalletTransaction(tx, {
    accountId,
    type: 'EXPENSE',
    source: 'ORDER_PAYMENT',
    status: 'success',
    amount,
    balanceAfter: account.balance - amount,
    description,
    relatedType,
    relatedId
  })
}

// Penalties consume the oldest allocations. Settlement reverses every unspent cent on its own lot.
export async function distributePrincipal(tx: Tx, pool: Pool, penalty?: number) {
  const { accountId, id: relatedId } = pool
  const refund = penalty === undefined
  const amount = penalty ?? pool.paidAmount - pool.deductedAmount - pool.releasedAmount
  const account = refund ? await lockWallet(tx, accountId) : null
  const allocations = await tx.enterpriseGuaranteeAllocation.findMany({
    where: { ledgerId: relatedId },
    include: { movement: { include: { lot: true } } },
    orderBy: [
      { movement: { lot: { createdAt: refund ? 'desc' : 'asc' } } },
      { lotId: refund ? 'desc' : 'asc' }
    ]
  })
  const mismatch = () => conflict('保证金与原批次不一致，请人工核对')
  if (
    pool.amount !== pool.paidAmount ||
    pool.releasedAmount ||
    allocations.reduce((n, a) => n + a.amount, 0) !== pool.paidAmount ||
    allocations.reduce((n, a) => n + a.deducted, 0) !== pool.deductedAmount
  )
    throw mismatch()
  const description = `企业保证金原批次退回 ${pool.guaranteeNo}`
  let left = amount
  for (const row of allocations) {
    const { movement, lotId } = row
    const { lot } = movement
    if (
      row.returned ||
      row.deducted < 0 ||
      row.deducted > row.amount ||
      movement.relatedType !== relatedType ||
      movement.relatedId !== relatedId ||
      movement.accountId !== accountId ||
      movement.amount !== -row.amount ||
      movement.movementType !== 'consume' ||
      lot.id !== lotId ||
      lot.accountId !== accountId ||
      lot.sourceId !== row.paymentId ||
      lot.sourceType !== 'wallet_recharge' ||
      lot.fundingType !== 'recharge_principal'
    )
      throw mismatch()
    const part = Math.min(left, row.amount - row.deducted)
    if (!part) continue
    if (refund) {
      if (
        !['active', 'depleted'].includes(lot.status) ||
        lot.consumedAmount < part ||
        lot.remainingAmount + lot.consumedAmount > lot.originalAmount ||
        lot.refundableAmount !== lot.remainingAmount
      )
        throw conflict('原批次正在退款或余额异常，请查单核对')
      await tx.walletFundingLot.update({
        where: { id: lotId },
        data: {
          remainingAmount: { increment: part },
          refundableAmount: { increment: part },
          consumedAmount: { decrement: part },
          status: 'active'
        }
      })
      await tx.walletFundingMovement.create({
        data: {
          accountId,
          lotId,
          movementType: 'reverse_consume',
          amount: part,
          relatedType,
          relatedId,
          description
        }
      })
    }
    await tx.enterpriseGuaranteeAllocation.update({
      where: { id: row.id },
      data: refund ? { returned: part } : { deducted: { increment: part } }
    })
    left -= part
  }
  if (left !== 0) throw mismatch()
  if (account && amount) {
    await tx.account.update({ where: { id: accountId }, data: { balance: { increment: amount } } })
    await createWalletTransaction(tx, {
      accountId,
      type: 'INCOME',
      source: 'REFUND',
      status: 'success',
      amount,
      balanceAfter: account.balance + amount,
      description,
      relatedType,
      relatedId
    })
  }
  return amount
}
