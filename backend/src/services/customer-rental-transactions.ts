import type { Payment, PaymentRefund, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError } from '../lib/http-error.js'
import { centsToYuan } from './wallet-service.js'

const cursorSchema = z.tuple([
  z.string().datetime(),
  z.enum(['payment', 'refund']),
  z.string().min(1).max(191)
])
type TransactionCursor = z.infer<typeof cursorSchema>
type TransactionKind = TransactionCursor[1]

const paymentSelect = {
  id: true, orderNo: true, paymentNo: true, paymentMethod: true,
  amount: true, status: true, createdAt: true, paidAt: true
} as const
const refundSelect = {
  id: true, orderNo: true, paymentNo: true, refundNo: true,
  amount: true, status: true, createdAt: true, succeededAt: true,
  payment: { select: { paymentMethod: true } }
} as const

export function toCustomerRentalPayment(payment: Pick<Payment, keyof typeof paymentSelect>) {
  return {
    id: `payment:${payment.id}`,
    kind: 'payment' as const,
    orderNo: payment.orderNo,
    paymentNo: payment.paymentNo,
    method: payment.paymentMethod,
    amount: centsToYuan(payment.amount),
    amountCents: payment.amount,
    status: payment.status,
    occurredAt: (payment.paidAt ?? payment.createdAt).toISOString()
  }
}

export function toCustomerRentalRefund(
  refund: Pick<PaymentRefund, Exclude<keyof typeof refundSelect, 'payment'>> & { payment: Pick<Payment, 'paymentMethod'> }
) {
  return {
    id: `refund:${refund.id}`,
    kind: 'refund' as const,
    orderNo: refund.orderNo,
    paymentNo: refund.paymentNo,
    refundNo: refund.refundNo,
    method: refund.payment.paymentMethod,
    amount: centsToYuan(refund.amount),
    amountCents: refund.amount,
    status: refund.status,
    occurredAt: (refund.succeededAt ?? refund.createdAt).toISOString()
  }
}

function decodeCursor(value: string): TransactionCursor {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid encoding')
    return cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')))
  } catch {
    throw createBusinessHttpError(400, '交易记录游标无效')
  }
}

function beforeCursor(kind: TransactionKind, cursor: TransactionCursor | null) {
  if (!cursor) return {}
  const [time, cursorKind, id] = cursor
  const createdAt = new Date(time)
  // Creation time stays fixed when a refund transitions to its final status.
  const older = { createdAt: { lt: createdAt } }
  if (kind === cursorKind) return { OR: [older, { createdAt, id: { lt: id } }] }
  return kind === 'payment' ? { createdAt: { lte: createdAt } } : older
}

export async function listCustomerRentalTransactions(
  db: PrismaClient,
  { accountId, limit, cursor }: { accountId: string; limit: number; cursor?: string }
) {
  const boundary = cursor ? decodeCursor(cursor) : null
  const page = { orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }], take: limit + 1 }
  const [payments, refunds] = await Promise.all([
    db.payment.findMany({
      ...page,
      where: { order: { accountId }, status: 'success', ...beforeCursor('payment', boundary) },
      select: paymentSelect
    }),
    db.paymentRefund.findMany({
      ...page,
      where: { accountId, order: { accountId }, ...beforeCursor('refund', boundary) },
      select: refundSelect
    })
  ])

  const items = [
    ...payments.map(row => ({ createdAt: row.createdAt.getTime(), id: row.id, item: toCustomerRentalPayment(row) })),
    ...refunds.map(row => ({ createdAt: row.createdAt.getTime(), id: row.id, item: toCustomerRentalRefund(row) }))
  ].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
    if (a.item.kind !== b.item.kind) return a.item.kind === 'refund' ? -1 : 1
    return a.id === b.id ? 0 : a.id < b.id ? 1 : -1
  })
  const last = items[limit - 1]
  return {
    list: items.slice(0, limit).map(row => row.item),
    nextCursor: items.length > limit && last
      ? Buffer.from(JSON.stringify([new Date(last.createdAt).toISOString(), last.item.kind, last.id])).toString('base64url')
      : null
  }
}
