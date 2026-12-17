import { Prisma } from "@prisma/client";
import { z } from "zod";
import { centsToYuan, toIsoString } from ".././admin-helpers.js";
import { readRefundFeeItems } from './refund-fee-items.js'
import { isLateReceiptRefund } from '../../services/online-payment-service.js'

export const listPaymentsQuerySchema = z.object({
  status: z.string().trim().optional(),
  method: z.string().trim().optional(),
  paymentMethod: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

export const accountSelect = {
  id: true,
  nickname: true,
  phone: true,
  userType: true
} satisfies Prisma.AccountSelect

export const vehicleSelect = {
  id: true,
  name: true,
  brand: true,
  model: true
} satisfies Prisma.VehicleSelect

export const paymentInclude = {
  order: {
    include: {
      account: {
        select: accountSelect
      },
      vehicle: {
        select: vehicleSelect
      }
    }
  },
  proofs: true
} satisfies Prisma.PaymentInclude

export const refundInclude = {
  payment: {
    select: {
      id: true,
      paymentNo: true,
      paymentMethod: true,
      status: true,
      amount: true,
      paidAt: true,
      createdAt: true
    }
  },
  order: {
    select: {
      id: true,
      orderNo: true,
      status: true,
      actualAmount: true,
      createdAt: true
    }
  },
  account: {
    select: accountSelect
  },
  reviewer: {
    select: accountSelect
  },
  walletTransaction: true
} satisfies Prisma.PaymentRefundInclude

export const walletTransactionInclude = {
  account: {
    select: accountSelect
  }
} satisfies Prisma.WalletTransactionInclude

export type PaymentRefundWithRelations = Prisma.PaymentRefundGetPayload<{
  include: typeof refundInclude
}>

export type WalletTransactionWithAccount = Prisma.WalletTransactionGetPayload<{
  include: typeof walletTransactionInclude
}>

export function buildPaymentsWhere(query: z.infer<typeof listPaymentsQuerySchema>) {
  const where: Prisma.PaymentWhereInput = {}
  const paymentMethod = query.paymentMethod ?? query.method

  if (query.status) {
    where.status = query.status
  }
  if (paymentMethod) {
    where.paymentMethod = paymentMethod
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.accountId) {
    where.order = {
      accountId: query.accountId
    }
  }

  return where
}

export function toRefundPayload(refund: PaymentRefundWithRelations) {
  return {
    canRecoverLateReceipt: isLateReceiptRefund(refund) && (
      (['failed', 'processing'].includes(refund.status) && ['CLOSED', 'ABNORMAL'].includes(refund.channelStatus ?? '')) ||
      (refund.status === 'processing' && ['SUBMITTING', 'SUBMISSION_UNKNOWN'].includes(refund.channelStatus ?? ''))),
    id: refund.id,
    refundNo: refund.refundNo,
    paymentId: refund.paymentId,
    paymentNo: refund.paymentNo,
    orderId: refund.orderId,
    orderNo: refund.orderNo,
    accountId: refund.accountId,
    amount: centsToYuan(refund.amount),
    feeItems: readRefundFeeItems(refund.refundFeeSnapshot),
    reason: refund.reason,
    status: refund.status,
    provider: refund.provider,
    channelStatus: refund.channelStatus,
    reviewRemark: refund.reviewRemark,
    reviewedAt: toIsoString(refund.reviewedAt),
    createdAt: refund.createdAt.toISOString(),
    updatedAt: refund.updatedAt.toISOString(),
    payment: {
      ...refund.payment,
      amount: centsToYuan(refund.payment.amount),
      paidAt: toIsoString(refund.payment.paidAt),
      createdAt: refund.payment.createdAt.toISOString()
    },
    order: {
      ...refund.order,
      actualAmount: centsToYuan(refund.order.actualAmount),
      createdAt: refund.order.createdAt.toISOString()
    },
    customer: refund.account,
    reviewer: refund.reviewer,
    walletTransaction: refund.walletTransaction
      ? {
          id: refund.walletTransaction.id,
          accountId: refund.walletTransaction.accountId,
          type: refund.walletTransaction.type,
          source: refund.walletTransaction.source,
          status: refund.walletTransaction.status,
          amount: centsToYuan(refund.walletTransaction.amount),
          balanceAfter: centsToYuan(refund.walletTransaction.balanceAfter),
          description: refund.walletTransaction.description,
          relatedType: refund.walletTransaction.relatedType,
          relatedId: refund.walletTransaction.relatedId,
          createdAt: refund.walletTransaction.createdAt.toISOString(),
          updatedAt: refund.walletTransaction.updatedAt.toISOString()
        }
      : null
  }
}

export function toWalletTransactionPayload(transaction: WalletTransactionWithAccount) {
  const fundingType = transaction.source === 'RECHARGE_BONUS' || transaction.source === 'WALLET_RECHARGE_BONUS'
    ? 'recharge_bonus'
    : ['COMMISSION', 'INVITE_REWARD', 'HOSTING_INCOME'].includes(transaction.source)
      ? 'commission'
      : ['RECHARGE', 'RECHARGE_ADMIN', 'RECHARGE_REVERSAL', 'RECHARGE_REFUND'].includes(transaction.source)
        ? 'recharge_principal'
        : null
  return {
    id: transaction.id,
    accountId: transaction.accountId,
    type: transaction.type,
    source: transaction.source,
    fundingType,
    status: transaction.status,
    amount: centsToYuan(transaction.amount),
    balanceAfter: centsToYuan(transaction.balanceAfter),
    description: transaction.description,
    relatedType: transaction.relatedType,
    relatedId: transaction.relatedId,
    account: {
      id: transaction.account.id,
      nickname: transaction.account.nickname,
      phone: transaction.account.phone,
      userType: transaction.account.userType
    },
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString()
  }
}

export function parseDateBoundary(value: string | undefined, endOfDay: boolean) {
  const text = value?.trim()
  if (!text) {
    return null
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? `${text}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : text
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export async function writeFinanceAuditLog(
  tx: Prisma.TransactionClient | typeof import('../../lib/prisma.js').prisma,
  input: {
    action: string
    actorId: string
    actorPhone?: string | null
    targetType?: string
    targetId: string
    reason?: string | null
    before?: Prisma.InputJsonValue
    after?: Prisma.InputJsonValue
    metadata?: Prisma.InputJsonValue
  }
) {
  await tx.adminAuditLog.create({
    data: {
      module: 'finance',
      action: input.action,
      actorId: input.actorId,
      actorPhone: input.actorPhone ?? undefined,
      actorName: input.actorPhone ?? undefined,
      targetType: input.targetType ?? 'order_guarantee_ledger',
      targetId: input.targetId,
      reason: input.reason ?? undefined,
      before: input.before,
      after: input.after,
      metadata: input.metadata
    }
  })
}

export function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, error: unknown, fallback: string) {
  const candidate = error as Error & { statusCode?: number }
  const statusCode = candidate.statusCode ?? 500
  return reply.status(statusCode).send({
    code: statusCode,
    message: candidate.message || fallback,
    data: null
  })
}


