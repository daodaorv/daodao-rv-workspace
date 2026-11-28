import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createWalletTransaction, yuanToCents } from './wallet-service.js'

const receiptSchema = z.object({
  allocations: z
    .array(
      z.object({
        lotId: z.string(),
        amount: z.number().int().positive(),
        refundable: z.number().int().nonnegative(),
        withdrawable: z.number().int().nonnegative()
      })
    )
    .min(1),
  validUntil: z.string().datetime(),
  before: z.object({
    memberTagName: z.string().nullable(),
    memberPackageId: z.string().nullable(),
    memberStartedAt: z.string().datetime().nullable(),
    memberEndsAt: z.string().datetime().nullable(),
    memberAutoRenew: z.boolean()
  })
})

export async function settleMembershipWalletRefund(
  tx: Prisma.TransactionClient,
  refund: { id: string; orderId: string; accountId: string; amount: number }
) {
  await tx.$queryRaw`SELECT id FROM Account WHERE id = ${refund.accountId} FOR UPDATE`
  const order = await tx.membershipOrder.findUniqueOrThrow({ where: { id: refund.orderId } })
  const receipt = receiptSchema.safeParse(order.walletPaymentReceipt)
  const proof = { accountId: refund.accountId, relatedId: order.id, relatedType: 'membership_order' }
  const payments = await tx.walletTransaction.findMany({
    where: { ...proof, type: 'EXPENSE', status: 'success' }
  })
  const movements = await tx.walletFundingMovement.findMany({ where: { ...proof, movementType: 'consume' } })
  const paid = yuanToCents(order.amount)
  if (
    order.paymentMethod !== 'balance' ||
    order.accountId !== refund.accountId ||
    !receipt.success ||
    payments.length !== 1 ||
    payments[0].amount !== paid
  ) {
    throw createBusinessHttpError(409, '缺少可核验的会员钱包扣款凭证，请核对原支付记录')
  }
  const { allocations, before, validUntil } = receipt.data
  if (
    allocations.length !== movements.length ||
    new Set(allocations.map((part) => part.lotId)).size !== allocations.length ||
    allocations.reduce((sum, part) => sum + part.amount, 0) !== paid ||
    allocations.some(
      (part) =>
        part.refundable > part.amount ||
        part.withdrawable > part.amount ||
        !movements.some((row) => row.lotId === part.lotId && row.amount === -part.amount)
    )
  ) {
    throw createBusinessHttpError(409, '原钱包资金批次与会员支付凭证不一致')
  }
  const previous = await tx.membershipRefund.aggregate({
    where: { orderId: order.id, id: { not: refund.id }, status: 'approved' },
    _sum: { amount: true }
  })
  let skip = yuanToCents(previous._sum.amount ?? 0)
  const amount = yuanToCents(refund.amount)
  const full = skip + amount === paid
  if (amount <= 0 || skip + amount > paid) throw createBusinessHttpError(409, '退款超过原支付可退金额')
  const entitlements = { accountId: refund.accountId, sourceId: order.orderNo }
  await tx.$queryRaw`SELECT id FROM MembershipEntitlement WHERE accountId = ${refund.accountId} AND sourceId = ${order.orderNo} FOR UPDATE`
  if (
    await tx.membershipEntitlement.count({
      where: {
        ...entitlements,
        OR: [
          { reservedQuantity: { gt: 0 } },
          { usedQuantity: { gt: 0 } },
          { status: { notIn: ['active', 'frozen'] } }
        ]
      }
    })
  )
    throw createBusinessHttpError(409, '权益已使用或撤销，请核对会员退款')
  let remaining = amount
  for (const part of allocations) {
    const offset = Math.min(skip, part.amount)
    skip -= offset
    const returned = Math.min(remaining, part.amount - offset)
    if (!returned) continue
    const restored = await tx.walletFundingLot.updateMany({
      where: { id: part.lotId, accountId: refund.accountId, consumedAmount: { gte: returned } },
      data: {
        remainingAmount: { increment: returned },
        consumedAmount: { decrement: returned },
        status: 'active',
        refundableAmount: { increment: Math.min(returned, Math.max(0, part.refundable - offset)) },
        withdrawableAmount: { increment: Math.min(returned, Math.max(0, part.withdrawable - offset)) }
      }
    })
    if (restored.count !== 1) throw createBusinessHttpError(409, '原钱包批次无法退回，请核对资金流水')
    await tx.walletFundingMovement.create({
      data: {
        accountId: refund.accountId,
        lotId: part.lotId,
        movementType: 'refund',
        amount: returned,
        relatedType: 'membership_refund',
        relatedId: refund.id,
        description: '会员退款退回原支付批次'
      }
    })
    remaining -= returned
  }
  const account = await tx.account.update({
    where: { id: refund.accountId },
    data: { balance: { increment: amount } }
  })
  await createWalletTransaction(tx, {
    accountId: refund.accountId,
    amount,
    balanceAfter: account.balance,
    type: 'INCOME',
    source: 'REFUND',
    status: 'success',
    relatedType: 'membership_refund',
    relatedId: refund.id,
    description: '会员余额原路退款'
  })
  if (!full) return
  await tx.membershipOrder.update({
    where: { id: order.id },
    data: { status: 'refunded', statusText: '已退款', refundedAt: new Date() }
  })
  await tx.membershipEntitlement.updateMany({
    where: entitlements,
    data: { status: 'revoked', remainingQuantity: 0 }
  })
  if (account.memberEndsAt?.toISOString() === validUntil)
    await tx.account.update({
      where: { id: account.id },
      data: {
        ...before,
        memberStartedAt: (before.memberStartedAt && new Date(before.memberStartedAt)) || null,
        memberEndsAt: (before.memberEndsAt && new Date(before.memberEndsAt)) || null
      }
    })
}
