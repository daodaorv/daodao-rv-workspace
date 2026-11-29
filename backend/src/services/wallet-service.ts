import { customAlphabet } from 'nanoid'
import type { Prisma, WalletTransaction, WalletWithdrawal } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { calculateWalletFundingSummary, consumeWalletFunds, withdrawWalletCommission, creditWalletFunding, reverseWalletFundingSource, FUNDING_TYPES } from './wallet-funding-service.js'

const withdrawalNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const freezeNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

export const MIN_WALLET_WITHDRAW_CENTS = 10_000
export const WALLET_WITHDRAWAL_PENDING_STATUSES = ['pending'] as const
export const WALLET_FREEZE_ACTIVE_STATUSES = ['active'] as const

export function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

export function yuanToCents(value: number) {
  return Math.round(value * 100)
}

function generateWithdrawalNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `WD${y}${m}${d}${withdrawalNoAlphabet()}`
}

export function generateWalletFreezeNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `WF${y}${m}${d}${freezeNoAlphabet()}`
}

type WalletClient = Pick<
  Prisma.TransactionClient,
  'account' | 'walletFreezeLedger' | 'walletWithdrawal' | 'walletTransaction'
>

export async function createWalletTransaction(
  tx: Pick<Prisma.TransactionClient, 'walletTransaction'>,
  input: {
    accountId: string
    type: string
    source: string
    status: string
    amount: number
    balanceAfter: number
    description: string
    relatedType?: string
    relatedId?: string
  }
) {
  return tx.walletTransaction.create({
    data: {
      accountId: input.accountId,
      type: input.type,
      source: input.source,
      status: input.status,
      amount: input.amount,
      balanceAfter: input.balanceAfter,
      description: input.description,
      relatedType: input.relatedType ?? null,
      relatedId: input.relatedId ?? null
    }
  })
}

export function toWalletTransactionPayload(transaction: WalletTransaction) {
  return {
    id: transaction.id,
    type: transaction.type,
    source: transaction.source,
    status: transaction.status,
    amount: centsToYuan(transaction.amount),
    balance: centsToYuan(transaction.balanceAfter),
    description: transaction.description,
    relatedType: transaction.relatedType,
    relatedId: transaction.relatedId,
    createdAt: transaction.createdAt.toISOString()
  }
}

export function toWalletWithdrawalPayload(
  withdrawal: WalletWithdrawal & {
    account?: {
      id: string
      nickname: string
      phone: string
    }
    transfer?: {
      transferNo: string
      provider: string
      status: string
      channelBillNo: string | null
      packageInfo: string | null
      failureMessage: string | null
      notifyReceivedAt: Date | null
      succeededAt: Date | null
    } | null
  }
) {
  return {
    id: withdrawal.id,
    withdrawalNo: withdrawal.withdrawalNo,
    accountId: withdrawal.accountId,
    amount: centsToYuan(withdrawal.amount),
    accountType: withdrawal.accountType,
    accountInfo: withdrawal.accountInfo,
    status: withdrawal.status,
    reviewRemark: withdrawal.reviewRemark,
    reviewedAt: withdrawal.reviewedAt?.toISOString() ?? null,
    createdAt: withdrawal.createdAt.toISOString(),
    applicant: withdrawal.account
      ? {
          id: withdrawal.account.id,
          nickname: withdrawal.account.nickname,
          phone: withdrawal.account.phone
        }
      : null
    ,transfer: withdrawal.transfer
      ? {
          transferNo: withdrawal.transfer.transferNo,
          provider: withdrawal.transfer.provider,
          status: withdrawal.transfer.status,
          channelBillNo: withdrawal.transfer.channelBillNo,
          packageInfo: withdrawal.transfer.packageInfo,
          failureMessage: withdrawal.transfer.failureMessage,
          notifyReceivedAt: withdrawal.transfer.notifyReceivedAt?.toISOString() ?? null,
          succeededAt: withdrawal.transfer.succeededAt?.toISOString() ?? null
        }
      : null
  }
}

export async function getActiveWalletFreezeAmount(tx: WalletClient, accountId: string) {
  const aggregate = await tx.walletFreezeLedger.aggregate({
    where: {
      accountId,
      status: {
        in: WALLET_FREEZE_ACTIVE_STATUSES as unknown as string[]
      }
    },
    _sum: {
      remainingAmount: true
    }
  })

  return aggregate._sum.remainingAmount ?? 0
}

export async function getWalletAvailability(tx: WalletClient, accountId: string) {
  const [account, pendingWithdrawalAmount, manualFrozenAmount, funding] = await Promise.all([
    tx.account.findUnique({
      where: { id: accountId },
      select: {
        balance: true
      }
    }),
    tx.walletWithdrawal.aggregate({
      where: {
        accountId,
        status: {
          in: WALLET_WITHDRAWAL_PENDING_STATUSES as unknown as string[]
        }
      },
      _sum: {
        amount: true
      }
    }),
    getActiveWalletFreezeAmount(tx, accountId),
    calculateWalletFundingSummary(tx as Prisma.TransactionClient, accountId)
  ])

  if (!account) {
    return null
  }

  const pendingWithdrawalCents = pendingWithdrawalAmount._sum.amount ?? 0

  const reconciledBalance = funding.balance === account.balance ? account.balance : Math.max(funding.balance, account.balance)
  return {
    balance: reconciledBalance,
    principalBalance: funding.principal,
    bonusBalance: funding.bonus,
    commissionBalance: funding.commission,
    withdrawableCommission: Math.max(funding.withdrawableCommission - manualFrozenAmount - pendingWithdrawalCents, 0),
    pendingWithdrawalAmount: pendingWithdrawalCents,
    manualFrozenAmount,
    availableBalance: Math.max(reconciledBalance - manualFrozenAmount, 0),
    frozenAmount: pendingWithdrawalCents + manualFrozenAmount
  }
}

export async function getWalletSummary(accountId: string) {
  const [availability, totalIncomeAmount, totalExpenseAmount] = await Promise.all([
    getWalletAvailability(prisma, accountId),
    prisma.walletTransaction.aggregate({
      where: {
        accountId,
        type: 'INCOME',
        status: 'success'
      },
      _sum: {
        amount: true
      }
    }),
    prisma.walletTransaction.aggregate({
      where: {
        accountId,
        type: 'EXPENSE',
        status: {
          in: ['success', 'pending']
        }
      },
      _sum: {
        amount: true
      }
    })
  ])

  if (!availability) {
    return null
  }

  return {
    balance: centsToYuan(availability.balance),
    principalBalance: centsToYuan(availability.principalBalance ?? 0),
    bonusBalance: centsToYuan(availability.bonusBalance ?? 0),
    commissionBalance: centsToYuan(availability.commissionBalance ?? 0),
    withdrawableCommission: centsToYuan(availability.withdrawableCommission ?? 0),
    frozenAmount: centsToYuan(availability.frozenAmount),
    manualFrozenAmount: centsToYuan(availability.manualFrozenAmount),
    availableBalance: centsToYuan(availability.availableBalance),
    totalIncome: centsToYuan(totalIncomeAmount._sum.amount ?? 0),
    totalExpense: centsToYuan(totalExpenseAmount._sum.amount ?? 0)
  }
}

export async function getWalletTransactions(input: {
  accountId: string
  type?: string
  page: number
  pageSize: number
}) {
  const where: Prisma.WalletTransactionWhereInput = {
    accountId: input.accountId
  }

  if (input.type) {
    where.type = input.type
  }

  const skip = (input.page - 1) * input.pageSize

  const [total, list] = await Promise.all([
    prisma.walletTransaction.count({ where }),
    prisma.walletTransaction.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: input.pageSize
    })
  ])

  return {
    list: list.map(toWalletTransactionPayload),
    total,
    page: input.page,
    pageSize: input.pageSize,
    hasMore: input.page * input.pageSize < total
  }
}

export async function applyWalletOrderPayment(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    orderId: string
    orderNo: string
    amount: number
    paymentId?: string
  }
) {
  const availability = await getWalletAvailability(tx, input.accountId)
  const account = availability
    ? {
        balance: availability.balance
      }
    : null
  const availableBalance = availability?.availableBalance ?? 0

  if (!account) {
    throw new Error('用户不存在')
  }

  if (availableBalance < input.amount) {
    throw new Error('钱包余额不足')
  }

  const consumed = await consumeWalletFunds(tx, {
    accountId: input.accountId,
    amount: input.amount,
    relatedType: input.paymentId ? 'rental_payment' : 'order',
    relatedId: input.paymentId ?? input.orderId,
    description: `订单 ${input.orderNo} 余额支付`
  })
  const balanceAfter = consumed.balanceAfter

  await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'EXPENSE',
    source: 'ORDER_PAYMENT',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description: `订单 ${input.orderNo} 余额支付`,
    relatedType: 'order',
    relatedId: input.orderId
  })

  return {
    balanceAfter
  }
}

export async function refundWalletOrderPayment(tx: Prisma.TransactionClient, input: { accountId: string; orderId: string; orderNo: string; amount: number }) {
  await creditWalletFunding(tx, { accountId: input.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, amount: input.amount, sourceType: 'order_refund', sourceId: input.orderId, refundable: false, description: `订单 ${input.orderNo} 组合支付失败退回余额`, relatedType: 'order', relatedId: input.orderId })
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: input.accountId }, select: { balance: true } })).balance
  await createWalletTransaction(tx, { accountId: input.accountId, type: 'INCOME', source: 'REFUND', status: 'success', amount: input.amount, balanceAfter, description: `订单 ${input.orderNo} 组合支付失败退回余额`, relatedType: 'order', relatedId: input.orderId })
}

export async function applyWalletCampsiteBookingPayment(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    bookingId: string
    orderNo: string
    amount: number
  }
) {
  const availability = await getWalletAvailability(tx, input.accountId)
  const account = availability
    ? {
        balance: availability.balance
      }
    : null
  const availableBalance = availability?.availableBalance ?? 0

  if (!account) {
    throw new Error('用户不存在')
  }

  if (availableBalance < input.amount) {
    throw new Error('钱包余额不足')
  }

  const consumed = await consumeWalletFunds(tx, {
    accountId: input.accountId,
    amount: input.amount,
    relatedType: 'campsite_booking',
    relatedId: input.bookingId,
    description: `营地预订 ${input.orderNo} 余额支付`
  })
  const balanceAfter = consumed.balanceAfter

  const transaction = await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'EXPENSE',
    source: 'ORDER_PAYMENT',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description: `营地预订 ${input.orderNo} 余额支付`,
    relatedType: 'campsite_booking',
    relatedId: input.bookingId
  })

  return { balanceAfter, walletTransactionId: transaction.id, allocations: consumed.allocations }
}

export async function applyWalletTourBookingPayment(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    bookingId: string
    orderNo: string
    amount: number
  }
) {
  const availability = await getWalletAvailability(tx, input.accountId)
  const account = availability
    ? {
        balance: availability.balance
      }
    : null
  const availableBalance = availability?.availableBalance ?? 0

  if (!account) {
    throw new Error('用户不存在')
  }

  if (availableBalance < input.amount) {
    throw new Error('钱包余额不足')
  }

  const consumed = await consumeWalletFunds(tx, {
    accountId: input.accountId,
    amount: input.amount,
    relatedType: 'tour_booking',
    relatedId: input.bookingId,
    description: `旅游报名 ${input.orderNo} 余额支付`
  })
  const balanceAfter = consumed.balanceAfter

  const transaction = await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'EXPENSE',
    source: 'ORDER_PAYMENT',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description: `旅游报名 ${input.orderNo} 余额支付`,
    relatedType: 'tour_booking',
    relatedId: input.bookingId
  })

  return { balanceAfter, walletTransactionId: transaction.id, allocations: consumed.allocations }
}

export async function createWalletWithdrawalRequest(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    amount: number
    accountType: string
    accountInfo: string
  }
) {
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const availability = await getWalletAvailability(tx, input.accountId)
  const account = availability
    ? {
        balance: availability.balance
      }
    : null
  const availableBalance = availability?.withdrawableCommission ?? 0

  if (!account) {
    throw new Error('用户不存在')
  }

  if (input.amount < MIN_WALLET_WITHDRAW_CENTS) {
    throw new Error('单次提现金额不能低于 100 元')
  }

  if (availableBalance < input.amount) {
    throw new Error('可提现余额不足')
  }

  const consumed = await withdrawWalletCommission(tx, {
    accountId: input.accountId,
    amount: input.amount,
    relatedType: 'wallet_withdrawal',
    relatedId: input.accountId,
    description: '钱包分润提现申请'
  })
  const balanceAfter = consumed.balanceAfter

  const withdrawal = await tx.walletWithdrawal.create({
    data: {
      withdrawalNo: generateWithdrawalNo(),
      accountId: input.accountId,
      amount: input.amount,
      accountType: input.accountType,
      accountInfo: input.accountInfo,
      status: 'pending'
    }
  })

  await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'EXPENSE',
    source: 'WITHDRAWAL',
    status: 'pending',
    amount: input.amount,
    balanceAfter,
    description: '钱包分润提现申请',
    relatedType: 'wallet_withdrawal',
    relatedId: withdrawal.id
  })

  return withdrawal
}

export async function approveWalletWithdrawal(
  tx: Prisma.TransactionClient,
  input: {
    withdrawalId: string
    reviewerId: string
    reviewRemark?: string
  }
) {
  const withdrawal = await tx.walletWithdrawal.findUnique({
    where: { id: input.withdrawalId }
  })

  if (!withdrawal) {
    throw new Error('提现单不存在')
  }

  if (withdrawal.status !== 'pending') {
    throw new Error('当前提现单不可审核')
  }

  const reviewedAt = new Date()

  const updatedWithdrawal = await tx.walletWithdrawal.update({
    where: { id: input.withdrawalId },
    data: {
      status: 'approved',
      reviewRemark: input.reviewRemark ?? null,
      reviewedAt,
      reviewedById: input.reviewerId
    }
  })

  await tx.walletTransaction.updateMany({
    where: {
      accountId: withdrawal.accountId,
      relatedType: 'wallet_withdrawal',
      relatedId: withdrawal.id,
      source: 'WITHDRAWAL'
    },
    data: {
      status: 'success'
    }
  })

  return updatedWithdrawal
}

export async function rejectWalletWithdrawal(
  tx: Prisma.TransactionClient,
  input: {
    withdrawalId: string
    reviewerId: string
    reviewRemark?: string
  }
) {
  const withdrawal = await tx.walletWithdrawal.findUnique({
    where: { id: input.withdrawalId }
  })

  if (!withdrawal) {
    throw new Error('提现单不存在')
  }

  if (withdrawal.status !== 'pending') {
    throw new Error('当前提现单不可审核')
  }

  const account = await tx.account.findUnique({
    where: { id: withdrawal.accountId },
    select: {
      balance: true
    }
  })

  if (!account) {
    throw new Error('用户不存在')
  }

  const reviewedAt = new Date()
  await creditWalletFunding(tx, { accountId: withdrawal.accountId, fundingType: FUNDING_TYPES.COMMISSION, amount: withdrawal.amount, sourceType: 'wallet_withdrawal_reversal', sourceId: withdrawal.id, refundable: false, withdrawable: true, description: '提现驳回恢复可提现分润', relatedType: 'wallet_withdrawal', relatedId: withdrawal.id })
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: withdrawal.accountId }, select: { balance: true } })).balance

  const updatedWithdrawal = await tx.walletWithdrawal.update({
    where: { id: input.withdrawalId },
    data: {
      status: 'rejected',
      reviewRemark: input.reviewRemark ?? null,
      reviewedAt,
      reviewedById: input.reviewerId
    }
  })

  await tx.walletTransaction.updateMany({
    where: {
      accountId: withdrawal.accountId,
      relatedType: 'wallet_withdrawal',
      relatedId: withdrawal.id,
      source: 'WITHDRAWAL'
    },
    data: {
      status: 'rejected'
    }
  })

  await createWalletTransaction(tx, {
    accountId: withdrawal.accountId,
    type: 'INCOME',
    source: 'REFUND',
    status: 'success',
    amount: withdrawal.amount,
    balanceAfter,
    description: '提现驳回退回余额',
    relatedType: 'wallet_withdrawal',
    relatedId: withdrawal.id
  })

  return updatedWithdrawal
}

export async function createWalletRecharge(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    amount: number
    paymentMethod: string
  }
) {
  const rechargeId = `RC${Date.now()}`
  await creditWalletFunding(tx, { accountId: input.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, amount: input.amount, sourceType: 'wallet_recharge', sourceId: rechargeId, refundable: true, description: `余额充值 ¥${centsToYuan(input.amount)}`, relatedType: 'recharge', relatedId: rechargeId })
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: input.accountId }, select: { balance: true } })).balance

  const transaction = await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'INCOME',
    source: 'RECHARGE',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description: `余额充值 ¥${centsToYuan(input.amount)}`,
    relatedType: 'recharge',
    relatedId: rechargeId
  })

  return {
    transactionId: transaction.id,
    amount: input.amount,
    balanceAfter
  }
}

export async function adminWalletRecharge(tx: Prisma.TransactionClient, input: { accountId: string; amount: number; reason: string; idempotencyKey: string; operatorId: string }) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new Error('充值金额必须为正整数分')
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${input.accountId} FOR UPDATE`
  const existing = await tx.walletTransaction.findFirst({ where: { accountId: input.accountId, relatedType: 'wallet_admin_recharge', relatedId: input.idempotencyKey } })
  if (existing) {
    if (existing.amount !== input.amount || existing.description !== input.reason) throw new Error('幂等键已用于其他充值操作')
    return { transaction: existing, created: false }
  }
  const account = await tx.account.findUnique({ where: { id: input.accountId }, select: { balance: true } })
  if (!account) throw new Error('用户不存在')
  await creditWalletFunding(tx, { accountId: input.accountId, fundingType: FUNDING_TYPES.PRINCIPAL, amount: input.amount, sourceType: 'wallet_admin_recharge', sourceId: input.idempotencyKey, refundable: true, description: input.reason, relatedType: 'wallet_admin_recharge', relatedId: input.idempotencyKey })
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: input.accountId }, select: { balance: true } })).balance
  const transaction = await createWalletTransaction(tx, { accountId: input.accountId, type: 'INCOME', source: 'RECHARGE_ADMIN', status: 'success', amount: input.amount,
    balanceAfter, description: input.reason, relatedType: 'wallet_admin_recharge', relatedId: input.idempotencyKey })
  return { transaction, created: true }
}

export async function adminWalletRechargeReversal(tx: Prisma.TransactionClient, input: { transactionId: string; reason: string; idempotencyKey: string; operatorId: string }) {
  await tx.$queryRaw`SELECT id FROM WalletTransaction WHERE id = ${input.transactionId} FOR UPDATE`
  const original = await tx.walletTransaction.findUnique({ where: { id: input.transactionId } })
  if (!original || original.source !== 'RECHARGE_ADMIN' || original.type !== 'INCOME' ||
      original.status !== 'success' || original.relatedType !== 'wallet_admin_recharge' || !original.relatedId) {
    throw new Error('原人工充值流水不存在或不可冲正')
  }
  const existing = await tx.walletTransaction.findFirst({ where: { accountId: original.accountId, relatedType: 'wallet_recharge_reversal', relatedId: original.id, source: 'RECHARGE_REVERSAL', status: 'success' } })
  if (existing) {
    if (existing.amount !== original.amount || existing.description !== input.reason) throw new Error('幂等键已用于其他冲正操作')
    return { transaction: existing, created: false }
  }
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${original.accountId} FOR UPDATE`
  const account = await tx.account.findUnique({ where: { id: original.accountId }, select: { balance: true } })
  if (!account) throw new Error('用户不存在')
  const funding = await reverseWalletFundingSource(tx, { accountId: original.accountId, sourceType: 'wallet_admin_recharge', sourceId: original.relatedId, amount: original.amount, relatedType: 'wallet_recharge_reversal', relatedId: original.id, description: input.reason })
  const balanceAfter = funding.balance
  const transaction = await createWalletTransaction(tx, { accountId: original.accountId, type: 'EXPENSE', source: 'RECHARGE_REVERSAL', status: 'success', amount: original.amount,
    balanceAfter, description: input.reason, relatedType: 'wallet_recharge_reversal', relatedId: original.id })
  return { transaction, created: true }
}

export async function applyWalletPaymentRefund(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    refundId: string
    refundNo: string
    paymentId: string
    orderNo: string
    amount: number
  }
) {
  const account = await tx.account.findUnique({
    where: { id: input.accountId },
    select: { balance: true }
  })

  if (!account) {
    throw new Error('account not found')
  }

  const description = `订单 ${input.orderNo} 退款 ${input.refundNo}`
  const fundingMovements = await tx.walletFundingMovement.findMany({
    where: { accountId: input.accountId, relatedType: 'rental_payment', relatedId: input.paymentId, movementType: 'consume' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { amount: true, lot: { select: { fundingType: true, campaignClaimId: true } } }
  })
  const priorRefunds = await tx.paymentRefund.aggregate({
    where: { paymentId: input.paymentId, status: 'succeeded' }, _sum: { amount: true }
  })
  let offset = priorRefunds._sum.amount ?? 0
  let remaining = input.amount
  const credit = (amount: number, fundingType: typeof FUNDING_TYPES[keyof typeof FUNDING_TYPES], campaignClaimId?: string) =>
    creditWalletFunding(tx, { accountId: input.accountId, fundingType, amount, sourceType: 'payment_refund', sourceId: input.refundId, refundable: false, campaignClaimId, description, relatedType: 'payment_refund', relatedId: input.refundId })
  for (const movement of fundingMovements) {
    const consumed = -movement.amount
    if (consumed <= 0 || remaining === 0) continue
    const previouslyRestored = Math.min(consumed, offset)
    offset -= previouslyRestored
    const amount = Math.min(remaining, consumed - previouslyRestored)
    if (!amount) continue
    const type = Object.values(FUNDING_TYPES).find(value => value === movement.lot.fundingType)
    if (!type) throw new Error('原余额支付资金类型无法核对')
    await credit(amount, type, movement.lot.campaignClaimId ?? undefined)
    remaining -= amount
  }
  if (remaining > 0) {
    if (fundingMovements.length) throw new Error('退款金额超过可追溯的余额支付资金')
    await credit(remaining, FUNDING_TYPES.PRINCIPAL)
  }
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: input.accountId }, select: { balance: true } })).balance

  const transaction = await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'INCOME',
    source: 'REFUND',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description,
    relatedType: 'payment_refund',
    relatedId: input.refundId
  })

  return {
    transaction,
    balanceAfter
  }
}

export async function applyWalletInviteRewardSettlement(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    rewardId: string
    rewardSource: string
    amount: number
  }
) {
  const account = await tx.account.findUnique({
    where: { id: input.accountId },
    select: { balance: true }
  })

  if (!account) {
    throw new Error('account not found')
  }

  await creditWalletFunding(tx, { accountId: input.accountId, fundingType: FUNDING_TYPES.COMMISSION, amount: input.amount, sourceType: 'invite_reward', sourceId: input.rewardId, refundable: false, withdrawable: true, description: `Invite reward ${input.rewardSource}`, relatedType: 'invite_reward_ledger', relatedId: input.rewardId })
  const balanceAfter = (await tx.account.findUniqueOrThrow({ where: { id: input.accountId }, select: { balance: true } })).balance

  const transaction = await createWalletTransaction(tx, {
    accountId: input.accountId,
    type: 'INCOME',
    source: 'INVITE_REWARD',
    status: 'success',
    amount: input.amount,
    balanceAfter,
    description: `Invite reward ${input.rewardSource}`,
    relatedType: 'invite_reward_ledger',
    relatedId: input.rewardId
  })

  return {
    transaction,
    balanceAfter
  }
}
