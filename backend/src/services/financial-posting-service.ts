import crypto from 'node:crypto'
import { customAlphabet } from 'nanoid'
import type { Prisma } from '@prisma/client'

const postingNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)

export type FinancialPostingInput = {
  postingType: string
  direction: string
  status?: string
  amount: number
  accountId?: string | null
  orderId?: string | null
  orderNo?: string | null
  relatedType: string
  relatedId: string
  channel?: string | null
  channelTransactionNo?: string | null
  idempotencyKey: string
  debitAccountCode?: string | null
  debitAccountName?: string | null
  creditAccountCode?: string | null
  creditAccountName?: string | null
  description: string
  callbackPayload?: Prisma.InputJsonValue | null
  metadata?: Prisma.InputJsonValue | null
  postedAt?: Date
}

export type FinancialPostingRecord = {
  id: string
  postingNo: string
}

function generatePostingNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `FP${y}${m}${d}${postingNoAlphabet()}`
}

function toJsonParameter(value: Prisma.InputJsonValue | null | undefined) {
  return value === undefined || value === null ? null : JSON.stringify(value)
}

const generalLedgerAccountMappings: Record<string, {
  debitAccountCode: string
  debitAccountName: string
  creditAccountCode: string
  creditAccountName: string
}> = {
  refund_wallet: {
    debitAccountCode: '2203.01',
    debitAccountName: '用户退款应付',
    creditAccountCode: '2241.02',
    creditAccountName: '用户钱包余额'
  },
  refund_channel: {
    debitAccountCode: '2203.01',
    debitAccountName: '用户退款应付',
    creditAccountCode: '1002.01',
    creditAccountName: '渠道结算账户'
  },
  guarantee_freeze: {
    debitAccountCode: '1122.01',
    debitAccountName: '客户保证金应收',
    creditAccountCode: '2241.01',
    creditAccountName: '客户保证金负债'
  },
  guarantee_deduct: {
    debitAccountCode: '2241.01',
    debitAccountName: '客户保证金负债',
    creditAccountCode: '6001.02',
    creditAccountName: '保证金扣款收入'
  },
  guarantee_release: {
    debitAccountCode: '2241.01',
    debitAccountName: '客户保证金负债',
    creditAccountCode: '1122.01',
    creditAccountName: '客户保证金应收'
  },
  incident_wallet_compensation: {
    debitAccountCode: '6602.02',
    debitAccountName: '售后赔付成本',
    creditAccountCode: '2241.02',
    creditAccountName: '用户钱包余额'
  },
  insurance_claim: {
    debitAccountCode: '1002.01',
    debitAccountName: '银行存款',
    creditAccountCode: '1221.01',
    creditAccountName: '保险理赔收入'
  },
  vendor_payment: {
    debitAccountCode: '6602.03',
    debitAccountName: '维修供应商成本',
    creditAccountCode: '1002.01',
    creditAccountName: '银行存款'
  },
  invite_reward_settlement: {
    debitAccountCode: '6601.03',
    debitAccountName: '邀请奖励成本',
    creditAccountCode: '2241.02',
    creditAccountName: '用户钱包余额'
  },
  channel_reconciliation_adjustment: {
    debitAccountCode: '6602.04',
    debitAccountName: '渠道对账调整损益',
    creditAccountCode: '1122.02',
    creditAccountName: '渠道对账应收调整'
  }
}

function resolveGeneralLedgerAccounts(input: FinancialPostingInput) {
  const defaults = generalLedgerAccountMappings[input.postingType]
  return {
    debitAccountCode: input.debitAccountCode ?? defaults?.debitAccountCode ?? null,
    debitAccountName: input.debitAccountName ?? defaults?.debitAccountName ?? null,
    creditAccountCode: input.creditAccountCode ?? defaults?.creditAccountCode ?? null,
    creditAccountName: input.creditAccountName ?? defaults?.creditAccountName ?? null
  }
}

export async function createFinancialPosting(
  tx: Prisma.TransactionClient,
  input: FinancialPostingInput
) {
  const accounts = resolveGeneralLedgerAccounts(input)
  const rows = await tx.$queryRawUnsafe<FinancialPostingRecord[]>(
    `INSERT INTO "FinancialPostingLedger" (
      "id", "postingNo", "postingType", "direction", "status", "amount",
      "accountId", "orderId", "orderNo", "relatedType", "relatedId",
      "channel", "channelTransactionNo", "idempotencyKey",
      "debitAccountCode", "debitAccountName", "creditAccountCode", "creditAccountName",
      "description",
      "callbackPayload", "metadata", "postedAt", "createdAt", "updatedAt"
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11,
      $12, $13, $14,
      $15, $16, $17, $18,
      $19,
      CAST($20 AS jsonb), CAST($21 AS jsonb), $22, NOW(), NOW()
    ) ON CONFLICT ("idempotencyKey") DO NOTHING
    RETURNING "id", "postingNo"`,
    crypto.randomUUID(),
    generatePostingNo(),
    input.postingType,
    input.direction,
    input.status ?? 'posted',
    input.amount,
    input.accountId ?? null,
    input.orderId ?? null,
    input.orderNo ?? null,
    input.relatedType,
    input.relatedId,
    input.channel ?? null,
    input.channelTransactionNo ?? null,
    input.idempotencyKey,
    accounts.debitAccountCode,
    accounts.debitAccountName,
    accounts.creditAccountCode,
    accounts.creditAccountName,
    input.description,
    toJsonParameter(input.callbackPayload),
    toJsonParameter(input.metadata),
    input.postedAt ?? new Date()
  )

  if (rows[0]) {
    return rows[0]
  }

  const existingRows = await tx.$queryRawUnsafe<FinancialPostingRecord[]>(
    'SELECT "id", "postingNo" FROM "FinancialPostingLedger" WHERE "idempotencyKey" = $1 LIMIT 1',
    input.idempotencyKey
  )
  return existingRows[0] ?? null
}

export async function findFinancialPostingByChannel(
  tx: Prisma.TransactionClient,
  input: {
    postingType: string
    channel: string
    channelTransactionNo: string
  }
) {
  const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
    'SELECT "id" FROM "FinancialPostingLedger" WHERE "postingType" = $1 AND "channel" = $2 AND "channelTransactionNo" = $3 LIMIT 1',
    input.postingType,
    input.channel,
    input.channelTransactionNo
  )
  return rows[0] ?? null
}
