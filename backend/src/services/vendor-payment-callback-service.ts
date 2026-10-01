import type { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { createFinancialPosting, findFinancialPostingByChannel } from './financial-posting-service.js'
import { yuanToCents } from './wallet-service.js'

export type VendorPaymentCallbackInput = {
  settlementId: string
  operatorId: string
  channel: string
  channelTransactionNo: string
  paidAmount: number
  paymentMethod: string
  paymentReferenceNo: string
  paymentProofAttachments?: string[]
  paymentRemark?: string
  callbackPayload?: Prisma.InputJsonValue
}

function createServiceError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export async function processVendorPaymentCallback<TInclude extends Prisma.OrderIncidentVendorSettlementLedgerInclude>(
  tx: Prisma.TransactionClient,
  input: VendorPaymentCallbackInput,
  include: TInclude
): Promise<{
  settlement: Prisma.OrderIncidentVendorSettlementLedgerGetPayload<{ include: TInclude }>
  idempotentReplay: boolean
}> {
  const paidAmount = yuanToCents(input.paidAmount)
  const existing = await tx.orderIncidentVendorSettlementLedger.findUnique({
    where: { id: input.settlementId },
    include
  })
  if (!existing) {
    throw createServiceError(404, 'incident vendor settlement ledger not found')
  }

  const duplicate = await findFinancialPostingByChannel(tx, {
    postingType: 'vendor_payment',
    channel: input.channel,
    channelTransactionNo: input.channelTransactionNo
  })
  if (duplicate && existing.status === 'paid') {
    return {
      settlement: existing as Prisma.OrderIncidentVendorSettlementLedgerGetPayload<{ include: TInclude }>,
      idempotentReplay: true
    }
  }
  if (duplicate) {
    throw createServiceError(409, 'vendor payment callback already posted')
  }
  if (existing.status !== 'confirmed') {
    throw createServiceError(409, 'incident vendor settlement ledger is not confirmed')
  }
  if (paidAmount > existing.payableAmount) {
    throw createServiceError(409, 'paid amount cannot exceed payable amount')
  }

  const now = new Date()
  const paymentProofAttachments = input.paymentProofAttachments ?? []
  const updated = await tx.orderIncidentVendorSettlementLedger.update({
    where: { id: input.settlementId },
    data: {
      status: 'paid',
      paidAmount,
      paymentMethod: input.paymentMethod,
      paymentReferenceNo: input.paymentReferenceNo,
      paymentProofAttachments,
      paymentRemark: input.paymentRemark ?? null,
      paidAt: now,
      paidById: input.operatorId,
      settledAt: now,
      operatedAt: now,
      operatedById: input.operatorId
    },
    include
  })

  await createFinancialPosting(tx, {
    postingType: 'vendor_payment',
    direction: 'outbound',
    amount: paidAmount,
    accountId: existing.accountId,
    orderId: existing.orderId,
    orderNo: existing.orderNo,
    relatedType: 'order_incident_vendor_settlement_ledger',
    relatedId: existing.id,
    channel: input.channel,
    channelTransactionNo: input.channelTransactionNo,
    idempotencyKey: `vendor_payment:${input.channel}:${input.channelTransactionNo}`,
    description: `Vendor payment ${existing.settlementNo} callback`,
    callbackPayload: input.callbackPayload,
    metadata: {
      settlementNo: existing.settlementNo,
      expenseNo: existing.expenseNo,
      vendorName: existing.vendorName,
      paymentReferenceNo: input.paymentReferenceNo
    } as Prisma.InputJsonValue
  })

  return {
    settlement: updated as Prisma.OrderIncidentVendorSettlementLedgerGetPayload<{ include: TInclude }>,
    idempotentReplay: false
  }
}
