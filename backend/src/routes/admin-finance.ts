import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { applyWalletInviteRewardSettlement, applyWalletPaymentRefund, yuanToCents } from '../services/wallet-service.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const guaranteeNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const postingNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const reconciliationFileNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const ACTIVE_REFUND_STATUSES = ['pending', 'succeeded'] as const
const CLOSED_GUARANTEE_STATUSES = ['released', 'deducted', 'cancelled'] as const

const listPaymentsQuerySchema = z.object({
  status: z.string().trim().optional(),
  method: z.string().trim().optional(),
  paymentMethod: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listRefundsQuerySchema = z.object({
  status: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  paymentNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createRefundSchema = z.object({
  paymentNo: z.string().trim().min(1),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(300)
})

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional()
})

const listGuaranteesQuerySchema = z.object({
  guaranteeType: z.enum(['rental_deposit', 'violation_deposit']).optional(),
  status: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createGuaranteeSchema = z.object({
  orderNo: z.string().trim().min(1),
  guaranteeType: z.enum(['rental_deposit', 'violation_deposit']),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(300)
})

const actionGuaranteeSchema = z.object({
  action: z.enum(['release', 'deduct']),
  amount: z.number().positive(),
  remark: z.string().trim().max(300).optional()
})

const listWalletTransactionsQuerySchema = z.object({
  type: z.string().trim().optional(),
  status: z.string().trim().optional(),
  source: z.string().trim().optional(),
  accountId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listInviteRewardsQuerySchema = z.object({
  status: z.string().trim().optional(),
  source: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const settleInviteRewardSchema = z.object({
  reason: z.string().trim().min(1).max(300)
})

const reconciliationExportQuerySchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  status: z.string().trim().optional(),
  paymentMethod: z.string().trim().optional(),
  orderNo: z.string().trim().optional(),
  accountId: z.string().trim().optional()
})
const channelCallbackChannelSchema = z.enum(['payment', 'insurance', 'bank'])
const callbackModeSchema = z.enum(['mock', 'local_mock', 'production']).default('production')

const verifyChannelCallbackSchema = z.object({
  channel: channelCallbackChannelSchema,
  businessType: z.string().trim().min(1).max(64),
  mode: callbackModeSchema,
  externalEventId: z.string().trim().min(1).max(128),
  payload: z.record(z.unknown()),
  headers: z.record(z.union([z.string(), z.array(z.string())])).optional(),
  maxRetries: z.coerce.number().int().min(1).max(10).default(3)
})

const listChannelCallbackJobsQuerySchema = z.object({
  channel: channelCallbackChannelSchema.optional(),
  businessType: z.string().trim().optional(),
  signatureStatus: z.string().trim().optional(),
  processingStatus: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const retryChannelCallbackJobSchema = z.object({
  reason: z.string().trim().max(300).optional()
})

const listReconciliationFilesQuerySchema = z.object({
  channel: z.string().trim().optional(),
  status: z.string().trim().optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const accountSelect = {
  id: true,
  nickname: true,
  phone: true,
  userType: true
} satisfies Prisma.AccountSelect

const vehicleSelect = {
  id: true,
  name: true,
  brand: true,
  model: true
} satisfies Prisma.VehicleSelect

const paymentInclude = {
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

const refundInclude = {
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

const paymentDetailInclude = {
  ...paymentInclude,
  proofs: {
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
  },
  refunds: {
    include: refundInclude,
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
  }
} satisfies Prisma.PaymentInclude

const walletTransactionInclude = {
  account: {
    select: accountSelect
  }
} satisfies Prisma.WalletTransactionInclude

const guaranteeInclude = {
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
  operator: {
    select: accountSelect
  }
} satisfies Prisma.OrderGuaranteeLedgerInclude

const inviteRewardAccountSelect = {
  id: true,
  phone: true,
  nickname: true,
  avatar: true,
  inviteCode: true
} satisfies Prisma.AccountSelect

type PaymentWithRelations = Prisma.PaymentGetPayload<{
  include: typeof paymentInclude
}>

type PaymentDetailWithRelations = Prisma.PaymentGetPayload<{
  include: typeof paymentDetailInclude
}>

type PaymentRefundWithRelations = Prisma.PaymentRefundGetPayload<{
  include: typeof refundInclude
}>

type WalletTransactionWithAccount = Prisma.WalletTransactionGetPayload<{
  include: typeof walletTransactionInclude
}>

type OrderGuaranteeLedgerWithRelations = Prisma.OrderGuaranteeLedgerGetPayload<{
  include: typeof guaranteeInclude
}>

type InviteRewardAccountSummary = Prisma.AccountGetPayload<{
  select: typeof inviteRewardAccountSelect
}>

type InviteRewardWithWalletTrace = Prisma.InviteRewardLedgerGetPayload<{}> & {
  walletTransaction?: WalletTransactionWithAccount | null
}

function generateRefundNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RF${y}${m}${d}${refundNoAlphabet()}`
}

function generateGuaranteeNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `GD${y}${m}${d}${guaranteeNoAlphabet()}`
}


function generatePostingNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `GL${y}${m}${d}${postingNoAlphabet()}`
}

function generateReconciliationFileNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `RC${y}${m}${d}${reconciliationFileNoAlphabet()}`
}
function buildPaymentsWhere(query: z.infer<typeof listPaymentsQuerySchema>) {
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

function buildRefundsWhere(query: z.infer<typeof listRefundsQuerySchema>) {
  const where: Prisma.PaymentRefundWhereInput = {}

  if (query.status) {
    where.status = query.status
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.paymentNo) {
    where.paymentNo = {
      contains: query.paymentNo
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

function buildGuaranteesWhere(query: z.infer<typeof listGuaranteesQuerySchema>) {
  const where: Prisma.OrderGuaranteeLedgerWhereInput = {}

  if (query.guaranteeType) {
    where.guaranteeType = query.guaranteeType
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.orderNo) {
    where.orderNo = {
      contains: query.orderNo
    }
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

function buildWalletTransactionWhere(query: z.infer<typeof listWalletTransactionsQuerySchema>) {
  const where: Prisma.WalletTransactionWhereInput = {}

  if (query.type) {
    where.type = query.type
  }
  if (query.status) {
    where.status = query.status
  }
  if (query.source) {
    where.source = query.source
  }
  if (query.accountId) {
    where.accountId = query.accountId
  }

  return where
}

async function buildInviteRewardWhere(app: FastifyInstance, query: z.infer<typeof listInviteRewardsQuerySchema>) {
  const where: Prisma.InviteRewardLedgerWhereInput = {}

  if (query.status && query.status !== 'all') {
    where.rewardStatus = query.status
  }
  if (query.source && query.source !== 'all') {
    where.rewardSource = query.source
  }
  if (query.keyword) {
    const accounts = await app.prisma.account.findMany({
      where: {
        OR: [
          { id: { contains: query.keyword } },
          { phone: { contains: query.keyword } },
          { nickname: { contains: query.keyword } },
          { inviteCode: { contains: query.keyword } }
        ]
      },
      select: {
        id: true
      }
    })
    const accountIds = accounts.map((account) => account.id)

    where.OR = [
      { id: { contains: query.keyword } },
      { rewardSource: { contains: query.keyword } },
      { inviterAccountId: { in: accountIds } },
      { invitedAccountId: { in: accountIds } }
    ]
  }

  return where
}

function toPaymentPayload(payment: PaymentWithRelations) {
  const latestProof = payment.proofs
    .slice()
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]

  return {
    id: payment.id,
    paymentNo: payment.paymentNo,
    orderId: payment.orderId,
    orderNo: payment.orderNo,
    paymentMethod: payment.paymentMethod,
    status: payment.status,
    amount: centsToYuan(payment.amount),
    paidAt: toIsoString(payment.paidAt),
    paymentParams: payment.paymentParams ?? null,
    customer: {
      id: payment.order.account.id,
      nickname: payment.order.account.nickname,
      phone: payment.order.account.phone,
      userType: payment.order.account.userType
    },
    order: {
      id: payment.order.id,
      orderNo: payment.order.orderNo,
      status: payment.order.status,
      actualAmount: centsToYuan(payment.order.actualAmount),
      createdAt: payment.order.createdAt.toISOString()
    },
    vehicle: {
      id: payment.order.vehicle.id,
      name: payment.order.vehicle.name,
      brand: payment.order.vehicle.brand,
      model: payment.order.vehicle.model
    },
    proofSummary: {
      count: payment.proofs.length,
      latestReviewStatus: latestProof?.reviewStatus ?? null,
      latestProofAt: toIsoString(latestProof?.createdAt ?? null)
    },
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString()
  }
}

function toRefundPayload(refund: PaymentRefundWithRelations) {
  return {
    id: refund.id,
    refundNo: refund.refundNo,
    paymentId: refund.paymentId,
    paymentNo: refund.paymentNo,
    orderId: refund.orderId,
    orderNo: refund.orderNo,
    accountId: refund.accountId,
    amount: centsToYuan(refund.amount),
    reason: refund.reason,
    status: refund.status,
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

function toWalletTransactionPayload(transaction: WalletTransactionWithAccount) {
  return {
    id: transaction.id,
    accountId: transaction.accountId,
    type: transaction.type,
    source: transaction.source,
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

function toInviteRewardAccountPayload(account?: InviteRewardAccountSummary | null) {
  if (!account) {
    return null
  }

  return {
    id: account.id,
    phone: account.phone,
    nickname: account.nickname,
    avatar: account.avatar,
    inviteCode: account.inviteCode ?? ''
  }
}

function toInviteRewardPayload(
  reward: InviteRewardWithWalletTrace,
  accountMap: Map<string, InviteRewardAccountSummary>
) {
  return {
    id: reward.id,
    inviterAccountId: reward.inviterAccountId,
    invitedAccountId: reward.invitedAccountId,
    rewardAmount: centsToYuan(reward.rewardAmount),
    rewardStatus: reward.rewardStatus,
    rewardSource: reward.rewardSource,
    rewardType: reward.rewardType,
    ruleId: reward.ruleId ?? null,
    couponId: reward.couponId ?? null,
    orderId: reward.orderId ?? null,
    orderNo: reward.orderNo ?? null,
    settledAt: toIsoString(reward.settledAt),
    riskStatus: reward.riskStatus,
    inviter: toInviteRewardAccountPayload(accountMap.get(reward.inviterAccountId)),
    invited: toInviteRewardAccountPayload(accountMap.get(reward.invitedAccountId)),
    walletTransaction: reward.walletTransaction ? toWalletTransactionPayload(reward.walletTransaction) : null,
    createdAt: reward.createdAt.toISOString(),
    updatedAt: reward.updatedAt.toISOString()
  }
}

function toGuaranteePayload(guarantee: OrderGuaranteeLedgerWithRelations) {
  return {
    id: guarantee.id,
    guaranteeNo: guarantee.guaranteeNo,
    orderId: guarantee.orderId,
    orderNo: guarantee.orderNo,
    accountId: guarantee.accountId,
    guaranteeType: guarantee.guaranteeType,
    status: guarantee.status,
    amount: centsToYuan(guarantee.amount),
    frozenAmount: centsToYuan(guarantee.frozenAmount),
    deductedAmount: centsToYuan(guarantee.deductedAmount),
    releasedAmount: centsToYuan(guarantee.releasedAmount),
    reason: guarantee.reason,
    operationRemark: guarantee.operationRemark ?? '',
    operatedAt: toIsoString(guarantee.operatedAt),
    operatedById: guarantee.operatedById,
    createdAt: guarantee.createdAt.toISOString(),
    updatedAt: guarantee.updatedAt.toISOString(),
    order: {
      ...guarantee.order,
      actualAmount: centsToYuan(guarantee.order.actualAmount),
      createdAt: guarantee.order.createdAt.toISOString()
    },
    customer: guarantee.account,
    operator: guarantee.operator
  }
}

function toProofPayload(proof: PaymentDetailWithRelations['proofs'][number]) {
  return {
    id: proof.id,
    paymentId: proof.paymentId,
    orderNo: proof.orderNo,
    imageUrls: proof.imageUrls,
    remark: proof.remark,
    reviewStatus: proof.reviewStatus,
    reviewRemark: proof.reviewRemark,
    reviewedAt: toIsoString(proof.reviewedAt),
    reviewedById: proof.reviewedById,
    createdAt: proof.createdAt.toISOString()
  }
}

async function getRemainingRefundableAmount(
  tx: Prisma.TransactionClient | typeof import('../lib/prisma.js').prisma,
  input: {
    paymentId: string
    paymentAmount: number
  }
) {
  const refunded = await tx.paymentRefund.aggregate({
    where: {
      paymentId: input.paymentId,
      status: {
        in: ACTIVE_REFUND_STATUSES as unknown as string[]
      }
    },
    _sum: {
      amount: true
    }
  })

  return input.paymentAmount - (refunded._sum.amount ?? 0)
}

function parseDateBoundary(value: string | undefined, endOfDay: boolean) {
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

function buildCreatedAtRange(from: Date | null, to: Date | null) {
  const range: Prisma.DateTimeFilter = {}

  if (from) {
    range.gte = from
  }
  if (to) {
    range.lte = to
  }

  return Object.keys(range).length > 0 ? range : undefined
}

function csvEscape(value: unknown) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function buildCsv(rows: Array<Record<string, unknown>>) {
  const headers = [
    'category',
    'paymentNo',
    'refundId',
    'refundNo',
    'orderNo',
    'accountId',
    'source',
    'status',
    'amount',
    'occurredAt',
    'description'
  ]

  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  ].join('\n')
}


type LedgerMapping = {
  businessCategory: string
  glAccountCode: string
  glAccountName: string
  direction: 'debit' | 'credit'
}

const ledgerMappings: Record<string, LedgerMapping> = {
  payment: {
    businessCategory: 'rental_payment',
    glAccountCode: '6001',
    glAccountName: '主营业务收入-租赁收入',
    direction: 'credit'
  },
  refund: {
    businessCategory: 'payment_refund',
    glAccountCode: '6001-REFUND',
    glAccountName: '主营业务收入-退款冲减',
    direction: 'debit'
  },
  wallet_transaction_income: {
    businessCategory: 'wallet_income',
    glAccountCode: '2241',
    glAccountName: '其他应付款-用户钱包',
    direction: 'credit'
  },
  wallet_transaction_expense: {
    businessCategory: 'wallet_expense',
    glAccountCode: '2241',
    glAccountName: '其他应付款-用户钱包',
    direction: 'debit'
  }
}

function getCallbackSecret(channel: string) {
  const normalized = channel.toUpperCase().replace(/[^A-Z0-9]/g, '_')
  return process.env[`FINANCE_${normalized}_CALLBACK_SECRET`]?.trim() || process.env.FINANCE_CHANNEL_CALLBACK_SECRET?.trim() || ''
}

function getHeaderValue(headers: Record<string, string | string[] | undefined>, name: string) {
  const direct = headers[name]
  const lower = headers[name.toLowerCase()]
  const value = direct ?? lower
  return Array.isArray(value) ? value[0] : value
}

function stablePayloadText(value: unknown): string {
  if (typeof value === 'undefined') {
    return 'null'
  }

  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stablePayloadText(item)).join(',')}]`
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => typeof entryValue !== 'undefined')
    .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))

  return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${stablePayloadText(entryValue)}`).join(',')}}`
}

function isSafeSignatureEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer)
}

function verifyChannelSignature(input: {
  channel: string
  mode: string
  payload: Record<string, unknown>
  headers?: Record<string, string | string[] | undefined>
}) {
  const headers = input.headers ?? {}
  const signature = getHeaderValue(headers, 'x-channel-signature')?.trim()

  if (!signature) {
    return { ok: false, reason: 'missing signature', expected: null as string | null }
  }

  const payloadText = stablePayloadText(input.payload)
  if (input.mode === 'production') {
    const secret = getCallbackSecret(input.channel)
    if (!secret) {
      return { ok: false, reason: `production ${input.channel} callback secret is not configured`, expected: null }
    }
    const expected = createHmac('sha256', secret).update(payloadText).digest('hex')
    return {
      ok: isSafeSignatureEqual(signature, expected),
      reason: isSafeSignatureEqual(signature, expected) ? null : 'signature mismatch',
      expected
    }
  }

  const expected = createHash('sha256').update(payloadText).digest('hex')
  return {
    ok: isSafeSignatureEqual(signature, expected),
    reason: isSafeSignatureEqual(signature, expected) ? null : 'mock signature mismatch',
    expected
  }
}

function buildNextRetryAt(retryCount: number) {
  return new Date(Date.now() + Math.min(60, Math.max(1, retryCount)) * 60 * 1000)
}

function toChannelCallbackJobPayload(job: Prisma.ChannelCallbackJobGetPayload<{ include: { operator: { select: typeof accountSelect } } }>) {
  return {
    id: job.id,
    channel: job.channel,
    businessType: job.businessType,
    mode: job.mode,
    externalEventId: job.externalEventId,
    signatureStatus: job.signatureStatus,
    processingStatus: job.processingStatus,
    failureReason: job.failureReason,
    retryCount: job.retryCount,
    maxRetries: job.maxRetries,
    nextRetryAt: toIsoString(job.nextRetryAt),
    finalFailedAt: toIsoString(job.finalFailedAt),
    requestHeaders: job.requestHeaders,
    requestPayload: job.requestPayload,
    verifiedAt: toIsoString(job.verifiedAt),
    processedAt: toIsoString(job.processedAt),
    operatedById: job.operatedById,
    operator: job.operator,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString()
  }
}

function toLedgerPayload(ledger: Prisma.FinancialPostingLedgerGetPayload<{}>) {
  return {
    id: ledger.id,
    postingNo: ledger.postingNo,
    sourceType: ledger.sourceType,
    sourceId: ledger.sourceId,
    businessCategory: ledger.businessCategory,
    glAccountCode: ledger.glAccountCode,
    glAccountName: ledger.glAccountName,
    direction: ledger.direction,
    amount: centsToYuan(ledger.amount),
    currency: ledger.currency,
    orderId: ledger.orderId,
    orderNo: ledger.orderNo,
    paymentId: ledger.paymentId,
    paymentNo: ledger.paymentNo,
    accountId: ledger.accountId,
    description: ledger.description,
    metadata: ledger.metadata,
    postedAt: ledger.postedAt.toISOString(),
    operatedById: ledger.operatedById,
    createdAt: ledger.createdAt.toISOString(),
    updatedAt: ledger.updatedAt.toISOString()
  }
}

function toReconciliationFilePayload(file: Prisma.ReconciliationFileGetPayload<{ include: { generatedBy: { select: typeof accountSelect } } }>) {
  return {
    id: file.id,
    fileNo: file.fileNo,
    channel: file.channel,
    fileName: file.fileName,
    fileType: file.fileType,
    storageType: file.storageType,
    storageKey: file.storageKey,
    downloadUrl: file.downloadUrl,
    checksum: file.checksum,
    sizeBytes: file.sizeBytes,
    rowCount: file.rowCount,
    status: file.status,
    periodStart: toIsoString(file.periodStart),
    periodEnd: toIsoString(file.periodEnd),
    generatedAt: file.generatedAt.toISOString(),
    generatedById: file.generatedById,
    generatedBy: file.generatedBy,
    metadata: file.metadata,
    createdAt: file.createdAt.toISOString(),
    updatedAt: file.updatedAt.toISOString()
  }
}

function getLedgerMapping(sourceType: string, directionHint?: string) {
  if (sourceType === 'wallet_transaction') {
    return directionHint === 'INCOME' ? ledgerMappings.wallet_transaction_income : ledgerMappings.wallet_transaction_expense
  }
  return ledgerMappings[sourceType] ?? {
    businessCategory: sourceType,
    glAccountCode: '9999',
    glAccountName: '未映射科目',
    direction: 'debit'
  }
}

async function ensureFinancialPostingLedger(
  tx: Prisma.TransactionClient | typeof import('../lib/prisma.js').prisma,
  input: {
    sourceType: string
    sourceId: string
    amount: number
    description: string
    orderId?: string | null
    orderNo?: string | null
    paymentId?: string | null
    paymentNo?: string | null
    accountId?: string | null
    operatedById?: string | null
    directionHint?: string
    metadata?: Prisma.InputJsonValue
  }
) {
  const mapping = getLedgerMapping(input.sourceType, input.directionHint)
  return tx.financialPostingLedger.upsert({
    where: {
      sourceType_sourceId_glAccountCode_direction: {
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        glAccountCode: mapping.glAccountCode,
        direction: mapping.direction
      }
    },
    update: {
      amount: input.amount,
      description: input.description,
      metadata: input.metadata ?? {},
      operatedById: input.operatedById ?? undefined
    },
    create: {
      postingNo: generatePostingNo(),
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      businessCategory: mapping.businessCategory,
      glAccountCode: mapping.glAccountCode,
      glAccountName: mapping.glAccountName,
      direction: mapping.direction,
      amount: input.amount,
      orderId: input.orderId ?? undefined,
      orderNo: input.orderNo ?? undefined,
      paymentId: input.paymentId ?? undefined,
      paymentNo: input.paymentNo ?? undefined,
      accountId: input.accountId ?? undefined,
      description: input.description,
      metadata: input.metadata ?? {},
      operatedById: input.operatedById ?? undefined
    }
  })
}
async function writeFinanceAuditLog(
  tx: Prisma.TransactionClient | typeof import('../lib/prisma.js').prisma,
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

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, error: unknown, fallback: string) {
  const candidate = error as Error & { statusCode?: number }
  const statusCode = candidate.statusCode ?? 500
  return reply.status(statusCode).send({
    code: statusCode,
    message: candidate.message || fallback,
    data: null
  })
}

export async function registerAdminFinanceRoutes(app: FastifyInstance) {
  app.get('/v1/finance/payments', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listPaymentsQuerySchema.parse(request.query)
    const where = buildPaymentsWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, payments] = await Promise.all([
      app.prisma.payment.count({ where }),
      app.prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      payments: payments.map(toPaymentPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/finance/payments/:idOrNo', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { idOrNo } = request.params as { idOrNo: string }
      const payment = await app.prisma.payment.findFirst({
        where: {
          OR: [{ id: idOrNo }, { paymentNo: idOrNo }]
        },
        include: paymentDetailInclude
      })

      if (!payment) {
        throw createHttpError(404, 'payment not found')
      }

      const refundIds = payment.refunds.map((refund) => refund.id)
      const walletTransactions = await app.prisma.walletTransaction.findMany({
        where: {
          accountId: payment.order.accountId,
          OR: [
            {
              relatedType: 'order',
              relatedId: payment.order.id
            },
            ...refundIds.map((refundId) => ({
              relatedType: 'payment_refund',
              relatedId: refundId
            }))
          ]
        },
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50
      })

      return success({
        payment: toPaymentPayload(payment),
        order: {
          id: payment.order.id,
          orderNo: payment.order.orderNo,
          status: payment.order.status,
          actualAmount: centsToYuan(payment.order.actualAmount),
          createdAt: payment.order.createdAt.toISOString(),
          updatedAt: payment.order.updatedAt.toISOString()
        },
        customer: payment.order.account,
        vehicle: payment.order.vehicle,
        proofs: payment.proofs.map(toProofPayload),
        refunds: payment.refunds.map(toRefundPayload),
        walletTransactions: walletTransactions.map(toWalletTransactionPayload)
      })
    } catch (error) {
      return sendError(reply, error, 'load payment detail failed')
    }
  })

  app.get('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listRefundsQuerySchema.parse(request.query)
    const where = buildRefundsWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, refunds] = await Promise.all([
      app.prisma.paymentRefund.count({ where }),
      app.prisma.paymentRefund.findMany({
        where,
        include: refundInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      refunds: refunds.map(toRefundPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/finance/guarantees', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listGuaranteesQuerySchema.parse(request.query)
    const where = buildGuaranteesWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, guarantees] = await Promise.all([
      app.prisma.orderGuaranteeLedger.count({ where }),
      app.prisma.orderGuaranteeLedger.findMany({
        where,
        include: guaranteeInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      guarantees: guarantees.map(toGuaranteePayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/finance/invite-rewards', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listInviteRewardsQuerySchema.parse(request.query)
    const where = await buildInviteRewardWhere(app, query)
    const skip = (query.page - 1) * query.pageSize

    const [total, rewards] = await Promise.all([
      app.prisma.inviteRewardLedger.count({ where }),
      app.prisma.inviteRewardLedger.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const [accounts, walletTransactions] = await Promise.all([
      app.prisma.account.findMany({
        where: {
          id: {
            in: Array.from(new Set(rewards.flatMap((reward) => [reward.inviterAccountId, reward.invitedAccountId])))
          }
        },
        select: inviteRewardAccountSelect
      }),
      app.prisma.walletTransaction.findMany({
        where: {
          relatedType: 'invite_reward_ledger',
          relatedId: {
            in: rewards.map((reward) => reward.id)
          }
        },
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })
    ])
    const accountMap = new Map(accounts.map((account) => [account.id, account]))
    const walletTransactionMap = new Map(walletTransactions.map((transaction) => [transaction.relatedId ?? '', transaction]))

    return success({
      rewards: rewards.map((reward) =>
        toInviteRewardPayload(
          {
            ...reward,
            walletTransaction: walletTransactionMap.get(reward.id) ?? null
          },
          accountMap
        )
      ),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/finance/refunds', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = createRefundSchema.parse(request.body)
      const amount = yuanToCents(body.amount)
      const payment = await app.prisma.payment.findUnique({
        where: { paymentNo: body.paymentNo },
        include: {
          order: true
        }
      })

      if (!payment) {
        throw createHttpError(404, 'payment not found')
      }
      if (payment.status !== 'success') {
        throw createHttpError(409, 'only successful payments can be refunded')
      }

      const remainingAmount = await getRemainingRefundableAmount(app.prisma, {
        paymentId: payment.id,
        paymentAmount: payment.amount
      })

      if (amount > remainingAmount) {
        throw createHttpError(409, 'refund amount exceeds remaining refundable amount')
      }

      const refund = await app.prisma.paymentRefund.create({
        data: {
          refundNo: generateRefundNo(),
          paymentId: payment.id,
          paymentNo: payment.paymentNo,
          orderId: payment.orderId,
          orderNo: payment.orderNo,
          accountId: payment.order.accountId,
          amount,
          reason: body.reason,
          status: 'pending'
        },
        include: refundInclude
      })

      return success(toRefundPayload(refund))
    } catch (error) {
      return sendError(reply, error, 'create refund failed')
    }
  })

  app.post('/v1/finance/guarantees', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = createGuaranteeSchema.parse(request.body)
      const amount = yuanToCents(body.amount)
      const order = await app.prisma.order.findUnique({
        where: { orderNo: body.orderNo },
        select: {
          id: true,
          orderNo: true,
          accountId: true
        }
      })

      if (!order) {
        throw createHttpError(404, 'order not found')
      }

      const guarantee = await app.prisma.$transaction(async (tx) => {
        const created = await tx.orderGuaranteeLedger.create({
          data: {
            guaranteeNo: generateGuaranteeNo(),
            orderId: order.id,
            orderNo: order.orderNo,
            accountId: order.accountId,
            guaranteeType: body.guaranteeType,
            status: 'frozen',
            amount,
            frozenAmount: amount,
            deductedAmount: 0,
            releasedAmount: 0,
            reason: body.reason,
            operatedAt: new Date(),
            operatedById: request.user.sub
          },
          include: guaranteeInclude
        })

        await writeFinanceAuditLog(tx, {
          action: 'finance.guarantee.create',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetId: created.id,
          reason: body.reason,
          after: toGuaranteePayload(created) as Prisma.InputJsonValue,
          metadata: {
            guaranteeType: body.guaranteeType,
            orderNo: order.orderNo
          } as Prisma.InputJsonValue
        })

        return created
      })

      return success(toGuaranteePayload(guarantee))
    } catch (error) {
      return sendError(reply, error, 'create guarantee failed')
    }
  })

  app.post('/v1/finance/invite-rewards/:id/settle', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = settleInviteRewardSchema.parse(request.body)
      const settledAt = new Date()

      const updatedReward = await app.prisma.$transaction(async (tx) => {
        const existing = await tx.inviteRewardLedger.findUnique({
          where: { id }
        })

        if (!existing) {
          throw createHttpError(404, 'invite reward ledger not found')
        }
        if (existing.rewardStatus !== 'pending') {
          throw createHttpError(409, 'invite reward is not pending')
        }
        if (existing.rewardType !== 'cash') {
          throw createHttpError(409, 'invite reward is not cash-settleable')
        }
        if (existing.riskStatus !== 'clear') {
          throw createHttpError(409, 'invite reward risk is not clear')
        }
        if (existing.rewardAmount <= 0) {
          throw createHttpError(409, 'invite reward amount must be positive')
        }

        const duplicateTransaction = await tx.walletTransaction.findFirst({
          where: {
            relatedType: 'invite_reward_ledger',
            relatedId: existing.id
          }
        })

        if (duplicateTransaction) {
          throw createHttpError(409, 'invite reward is already settled')
        }

        const walletResult = await applyWalletInviteRewardSettlement(tx, {
          accountId: existing.inviterAccountId,
          rewardId: existing.id,
          rewardSource: existing.rewardSource,
          amount: existing.rewardAmount
        })
        const updated = await tx.inviteRewardLedger.update({
          where: { id },
          data: {
            rewardStatus: 'granted',
            settledAt
          }
        })
        const accountMap = new Map<string, InviteRewardAccountSummary>()
        const payload = toInviteRewardPayload(
          {
            ...updated,
            walletTransaction: {
              ...walletResult.transaction,
              account: {
                id: existing.inviterAccountId,
                nickname: '',
                phone: '',
                userType: ''
              }
            }
          },
          accountMap
        )

        await writeFinanceAuditLog(tx, {
          action: 'finance.invite_reward.settle',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'invite_reward_ledger',
          targetId: existing.id,
          reason: body.reason,
          before: {
            rewardStatus: existing.rewardStatus,
            rewardAmount: centsToYuan(existing.rewardAmount),
            rewardSource: existing.rewardSource,
            riskStatus: existing.riskStatus,
            settledAt: toIsoString(existing.settledAt)
          } as Prisma.InputJsonValue,
          after: {
            rewardStatus: updated.rewardStatus,
            rewardAmount: centsToYuan(updated.rewardAmount),
            rewardSource: updated.rewardSource,
            riskStatus: updated.riskStatus,
            settledAt: toIsoString(updated.settledAt),
            walletTransactionId: walletResult.transaction.id
          } as Prisma.InputJsonValue,
          metadata: {
            inviterAccountId: existing.inviterAccountId,
            invitedAccountId: existing.invitedAccountId,
            walletTransactionId: walletResult.transaction.id
          } as Prisma.InputJsonValue
        })

        return payload
      })

      const accounts = await app.prisma.account.findMany({
        where: {
          id: {
            in: [updatedReward.inviterAccountId, updatedReward.invitedAccountId]
          }
        },
        select: inviteRewardAccountSelect
      })
      const accountMap = new Map(accounts.map((account) => [account.id, account]))

      return success({
        ...updatedReward,
        inviter: toInviteRewardAccountPayload(accountMap.get(updatedReward.inviterAccountId)),
        invited: toInviteRewardAccountPayload(accountMap.get(updatedReward.invitedAccountId))
      })
    } catch (error) {
      return sendError(reply, error, 'settle invite reward failed')
    }
  })

  app.patch('/v1/finance/refunds/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = reviewRefundSchema.parse(request.body)
      const reviewedAt = new Date()

      const refund = await app.prisma.paymentRefund.findUnique({
        where: { id },
        include: refundInclude
      })

      if (!refund) {
        throw createHttpError(404, 'refund not found')
      }
      if (refund.status !== 'pending') {
        throw createHttpError(409, 'refund is not pending')
      }

      const updatedRefund = await app.prisma.$transaction(async (tx) => {
        const lockedRefund = await tx.paymentRefund.findUnique({
          where: { id },
          include: {
            payment: true,
            order: true
          }
        })

        if (!lockedRefund) {
          throw createHttpError(404, 'refund not found')
        }
        if (lockedRefund.status !== 'pending') {
          throw createHttpError(409, 'refund is not pending')
        }

        if (body.action === 'reject') {
          return tx.paymentRefund.update({
            where: { id },
            data: {
              status: 'rejected',
              reviewRemark: body.remark ?? null,
              reviewedAt,
              reviewedById: request.user.sub
            },
            include: refundInclude
          })
        }

        const walletResult = await applyWalletPaymentRefund(tx, {
          accountId: lockedRefund.accountId,
          refundId: lockedRefund.id,
          refundNo: lockedRefund.refundNo,
          orderNo: lockedRefund.orderNo,
          amount: lockedRefund.amount
        })

        await tx.order.update({
          where: { id: lockedRefund.orderId },
          data: { status: 'refunded' }
        })

        await tx.orderStatusLog.create({
          data: {
            orderId: lockedRefund.orderId,
            status: 'refunded',
            message: `Payment refund ${lockedRefund.refundNo} approved`
          }
        })

        return tx.paymentRefund.update({
          where: { id },
          data: {
            status: 'succeeded',
            reviewRemark: body.remark ?? null,
            reviewedAt,
            reviewedById: request.user.sub,
            walletTransactionId: walletResult.transaction.id
          },
          include: refundInclude
        })
      })

      return success({
        ...toRefundPayload(updatedRefund),
        action: body.action,
        orderStatus: updatedRefund.order.status
      })
    } catch (error) {
      return sendError(reply, error, 'review refund failed')
    }
  })

  app.patch('/v1/finance/guarantees/:id/action', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = actionGuaranteeSchema.parse(request.body)
      const amount = yuanToCents(body.amount)

      const updatedGuarantee = await app.prisma.$transaction(async (tx) => {
        const existing = await tx.orderGuaranteeLedger.findUnique({
          where: { id },
          include: guaranteeInclude
        })

        if (!existing) {
          throw createHttpError(404, 'guarantee ledger not found')
        }
        if (CLOSED_GUARANTEE_STATUSES.includes(existing.status as typeof CLOSED_GUARANTEE_STATUSES[number])) {
          throw createHttpError(409, 'guarantee ledger is closed')
        }
        if (amount > existing.frozenAmount) {
          throw createHttpError(409, 'guarantee action amount exceeds frozen amount')
        }

        const nextFrozenAmount = existing.frozenAmount - amount
        const nextDeductedAmount =
          body.action === 'deduct' ? existing.deductedAmount + amount : existing.deductedAmount
        const nextReleasedAmount =
          body.action === 'release' ? existing.releasedAmount + amount : existing.releasedAmount
        const nextStatus =
          nextFrozenAmount > 0
            ? nextDeductedAmount > 0
              ? 'partially_deducted'
              : 'frozen'
            : nextDeductedAmount > 0
              ? 'deducted'
              : 'released'

        const updated = await tx.orderGuaranteeLedger.update({
          where: { id },
          data: {
            status: nextStatus,
            frozenAmount: nextFrozenAmount,
            deductedAmount: nextDeductedAmount,
            releasedAmount: nextReleasedAmount,
            operationRemark: body.remark ?? null,
            operatedAt: new Date(),
            operatedById: request.user.sub
          },
          include: guaranteeInclude
        })

        await writeFinanceAuditLog(tx, {
          action: `finance.guarantee.${body.action}`,
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetId: id,
          reason: body.remark,
          before: toGuaranteePayload(existing) as Prisma.InputJsonValue,
          after: toGuaranteePayload(updated) as Prisma.InputJsonValue,
          metadata: {
            action: body.action,
            actionAmount: body.amount
          } as Prisma.InputJsonValue
        })

        return updated
      })

      return success({
        ...toGuaranteePayload(updatedGuarantee),
        action: body.action
      })
    } catch (error) {
      return sendError(reply, error, 'action guarantee failed')
    }
  })


  app.get('/v1/finance/channel-callback-jobs', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listChannelCallbackJobsQuerySchema.parse(request.query)
    const where: Prisma.ChannelCallbackJobWhereInput = {
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.businessType ? { businessType: query.businessType } : {}),
      ...(query.signatureStatus ? { signatureStatus: query.signatureStatus } : {}),
      ...(query.processingStatus ? { processingStatus: query.processingStatus } : {})
    }
    const skip = (query.page - 1) * query.pageSize

    const [total, jobs] = await Promise.all([
      app.prisma.channelCallbackJob.count({ where }),
      app.prisma.channelCallbackJob.findMany({
        where,
        include: { operator: { select: accountSelect } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      jobs: jobs.map(toChannelCallbackJobPayload),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.post('/v1/finance/channel-callback-jobs/verify', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = verifyChannelCallbackSchema.parse(request.body)
      const mode = body.mode
      const verification = verifyChannelSignature({
        channel: body.channel,
        mode,
        payload: body.payload,
        headers: body.headers
      })
      const now = new Date()
      const nextRetryAt = verification.ok ? null : buildNextRetryAt(1)
      const finalFailedAt = verification.ok || body.maxRetries > 1 ? null : now

      const job = await app.prisma.$transaction(async (tx) => {
        const saved = await tx.channelCallbackJob.upsert({
          where: {
            channel_externalEventId: {
              channel: body.channel,
              externalEventId: body.externalEventId
            }
          },
          update: {
            businessType: body.businessType,
            mode,
            signatureStatus: verification.ok ? 'verified' : 'failed',
            processingStatus: verification.ok ? 'processed' : finalFailedAt ? 'failed' : 'retry_scheduled',
            failureReason: verification.ok ? null : verification.reason,
            retryCount: verification.ok ? 0 : 1,
            maxRetries: body.maxRetries,
            nextRetryAt,
            finalFailedAt,
            requestHeaders: (body.headers ?? {}) as Prisma.InputJsonValue,
            requestPayload: body.payload as Prisma.InputJsonValue,
            verifiedAt: verification.ok ? now : null,
            processedAt: verification.ok ? now : null,
            operatedById: request.user.sub
          },
          create: {
            channel: body.channel,
            businessType: body.businessType,
            mode,
            externalEventId: body.externalEventId,
            signatureStatus: verification.ok ? 'verified' : 'failed',
            processingStatus: verification.ok ? 'processed' : finalFailedAt ? 'failed' : 'retry_scheduled',
            failureReason: verification.ok ? null : verification.reason,
            retryCount: verification.ok ? 0 : 1,
            maxRetries: body.maxRetries,
            nextRetryAt,
            finalFailedAt,
            requestHeaders: (body.headers ?? {}) as Prisma.InputJsonValue,
            requestPayload: body.payload as Prisma.InputJsonValue,
            verifiedAt: verification.ok ? now : null,
            processedAt: verification.ok ? now : null,
            operatedById: request.user.sub
          },
          include: { operator: { select: accountSelect } }
        })

        await writeFinanceAuditLog(tx, {
          action: verification.ok ? 'finance.channel_callback.verify' : 'finance.channel_callback.reject',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'channel_callback_job',
          targetId: saved.id,
          reason: verification.reason,
          after: saved as unknown as Prisma.InputJsonValue,
          metadata: {
            channel: body.channel,
            businessType: body.businessType,
            mode,
            externalEventId: body.externalEventId,
            signatureEnabled: verification.ok || verification.reason !== `production ${body.channel} callback secret is not configured`
          } as Prisma.InputJsonValue
        })

        return saved
      })

      if (!verification.ok && mode === 'production' && verification.reason?.includes('secret is not configured')) {
        return reply.status(503).send({
          code: 503,
          message: verification.reason,
          data: job
        })
      }

      return success({
        ...job,
        verification: {
          ok: verification.ok,
          mode,
          reason: verification.reason,
          expectedSignatureConfigured: Boolean(verification.expected)
        }
      })
    } catch (error) {
      return sendError(reply, error, 'verify channel callback failed')
    }
  })

  app.post('/v1/finance/channel-callback-jobs/:id/retry', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = retryChannelCallbackJobSchema.parse(request.body)
      const now = new Date()

      const updated = await app.prisma.$transaction(async (tx) => {
        const existing = await tx.channelCallbackJob.findUnique({ where: { id } })
        if (!existing) {
          throw createHttpError(404, 'channel callback job not found')
        }
        if (existing.processingStatus === 'processed') {
          throw createHttpError(409, 'channel callback job is already processed')
        }

        const retryCount = existing.retryCount + 1
        const isFinalFailure = retryCount >= existing.maxRetries
        const saved = await tx.channelCallbackJob.update({
          where: { id },
          data: {
            retryCount,
            processingStatus: isFinalFailure ? 'failed' : 'retry_scheduled',
            failureReason: body.reason || existing.failureReason || 'manual retry scheduled',
            nextRetryAt: isFinalFailure ? null : buildNextRetryAt(retryCount),
            finalFailedAt: isFinalFailure ? now : null,
            operatedById: request.user.sub
          },
          include: { operator: { select: accountSelect } }
        })

        await writeFinanceAuditLog(tx, {
          action: isFinalFailure ? 'finance.channel_callback.final_fail' : 'finance.channel_callback.retry',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'channel_callback_job',
          targetId: id,
          reason: body.reason,
          before: existing as unknown as Prisma.InputJsonValue,
          after: saved as unknown as Prisma.InputJsonValue,
          metadata: {
            retryCount,
            maxRetries: existing.maxRetries,
            finalFailure: isFinalFailure
          } as Prisma.InputJsonValue
        })

        return saved
      })

      return success(toChannelCallbackJobPayload(updated))
    } catch (error) {
      return sendError(reply, error, 'retry channel callback job failed')
    }
  })
  app.get('/v1/finance/wallet-transactions', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listWalletTransactionsQuerySchema.parse(request.query)
    const where = buildWalletTransactionWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, transactions] = await Promise.all([
      app.prisma.walletTransaction.count({ where }),
      app.prisma.walletTransaction.findMany({
        where,
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      transactions: transactions.map(toWalletTransactionPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/finance/reconciliation/export', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = reconciliationExportQuerySchema.parse(request.query)
    const from = parseDateBoundary(query.from, false)
    const to = parseDateBoundary(query.to, true)
    const createdAt = buildCreatedAtRange(from, to)

    const paymentWhere: Prisma.PaymentWhereInput = {
      ...buildPaymentsWhere({
        status: query.status,
        paymentMethod: query.paymentMethod,
        orderNo: query.orderNo,
        accountId: query.accountId,
        page: 1,
        pageSize: 50
      }),
      ...(createdAt ? { createdAt } : {})
    }
    const refundWhere: Prisma.PaymentRefundWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderNo ? { orderNo: { contains: query.orderNo } } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt ? { createdAt } : {})
    }
    const walletWhere: Prisma.WalletTransactionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt ? { createdAt } : {})
    }

    const [payments, refunds, walletTransactions] = await Promise.all([
      app.prisma.payment.findMany({
        where: paymentWhere,
        include: paymentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.paymentRefund.findMany({
        where: refundWhere,
        include: refundInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.walletTransaction.findMany({
        where: walletWhere,
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      })
    ])

    const ledgers = await app.prisma.$transaction(async (tx) => {
      const ledgerRecords = []
      for (const payment of payments) {
        ledgerRecords.push(await ensureFinancialPostingLedger(tx, {
          sourceType: 'payment',
          sourceId: payment.id,
          amount: payment.amount,
          description: `payment ${payment.paymentNo}`,
          orderId: payment.orderId,
          orderNo: payment.orderNo,
          paymentId: payment.id,
          paymentNo: payment.paymentNo,
          accountId: payment.order.accountId,
          operatedById: request.user.sub,
          metadata: {
            paymentMethod: payment.paymentMethod,
            status: payment.status
          } as Prisma.InputJsonValue
        }))
      }
      for (const refund of refunds) {
        ledgerRecords.push(await ensureFinancialPostingLedger(tx, {
          sourceType: 'refund',
          sourceId: refund.id,
          amount: refund.amount,
          description: refund.reason,
          orderId: refund.orderId,
          orderNo: refund.orderNo,
          paymentId: refund.paymentId,
          paymentNo: refund.paymentNo,
          accountId: refund.accountId,
          operatedById: request.user.sub,
          metadata: {
            refundNo: refund.refundNo,
            status: refund.status
          } as Prisma.InputJsonValue
        }))
      }
      for (const transaction of walletTransactions) {
        ledgerRecords.push(await ensureFinancialPostingLedger(tx, {
          sourceType: 'wallet_transaction',
          sourceId: transaction.id,
          amount: transaction.amount,
          description: transaction.description,
          accountId: transaction.accountId,
          operatedById: request.user.sub,
          directionHint: transaction.type,
          metadata: {
            source: transaction.source,
            type: transaction.type,
            status: transaction.status,
            relatedType: transaction.relatedType,
            relatedId: transaction.relatedId
          } as Prisma.InputJsonValue
        }))
      }
      return ledgerRecords
    })
    const ledgerBySource = new Map(ledgers.map((ledger) => [`${ledger.sourceType}:${ledger.sourceId}`, ledger]))

    const appendLedger = (row: Record<string, unknown>, ledger?: Prisma.FinancialPostingLedgerGetPayload<{}>) => ({
      ...row,
      ledger: ledger ? toLedgerPayload(ledger) : null,
      businessCategory: ledger?.businessCategory ?? null,
      glAccountCode: ledger?.glAccountCode ?? null,
      glAccountName: ledger?.glAccountName ?? null,
      ledgerDirection: ledger?.direction ?? null,
      postingNo: ledger?.postingNo ?? null
    })

    const paymentRows = payments.map((payment) => appendLedger({
      category: 'payment',
      paymentNo: payment.paymentNo,
      refundId: '',
      refundNo: '',
      orderNo: payment.orderNo,
      accountId: payment.order.accountId,
      source: payment.paymentMethod,
      status: payment.status,
      amount: centsToYuan(payment.amount),
      occurredAt: payment.createdAt.toISOString(),
      description: `payment ${payment.paymentNo}`
    }, ledgerBySource.get(`payment:${payment.id}`)))
    const refundRows = refunds.map((refund) => appendLedger({
      category: 'refund',
      paymentNo: refund.paymentNo,
      refundId: refund.id,
      refundNo: refund.refundNo,
      orderNo: refund.orderNo,
      accountId: refund.accountId,
      source: 'REFUND',
      status: refund.status,
      amount: centsToYuan(refund.amount),
      occurredAt: refund.createdAt.toISOString(),
      description: refund.reason
    }, ledgerBySource.get(`refund:${refund.id}`)))
    const walletRows = walletTransactions.map((transaction) => appendLedger({
      category: 'wallet_transaction',
      paymentNo: '',
      refundId: transaction.relatedType === 'payment_refund' ? transaction.relatedId : '',
      refundNo: '',
      orderNo: '',
      accountId: transaction.accountId,
      source: transaction.source,
      status: transaction.status,
      amount: centsToYuan(transaction.amount),
      occurredAt: transaction.createdAt.toISOString(),
      description: transaction.description,
      relatedId: transaction.relatedId,
      relatedType: transaction.relatedType
    }, ledgerBySource.get(`wallet_transaction:${transaction.id}`)))
    const rows = [...paymentRows, ...refundRows, ...walletRows]
    const csvText = buildCsv(rows)
    const checksum = createHash('sha256').update(csvText).digest('hex')
    const generatedAt = new Date()
    const fileName = `DDR54-reconciliation-${generatedAt.toISOString().slice(0, 10)}-${Date.now()}.csv`
    const file = await app.prisma.$transaction(async (tx) => {
      const saved = await tx.reconciliationFile.create({
        data: {
          fileNo: generateReconciliationFileNo(),
          channel: query.paymentMethod ?? 'all',
          fileName,
          fileType: 'csv',
          storageType: 'database',
          storageKey: `reconciliation/${fileName}`,
          downloadUrl: `/api/admin/v1/finance/reconciliation/files/${fileName}/download`,
          checksum,
          sizeBytes: Buffer.byteLength(csvText, 'utf8'),
          rowCount: rows.length,
          status: 'ready',
          periodStart: from ?? undefined,
          periodEnd: to ?? undefined,
          generatedAt,
          generatedById: request.user.sub,
          metadata: {
            filters: query,
            paymentCount: payments.length,
            refundCount: refunds.length,
            walletTransactionCount: walletTransactions.length
          } as Prisma.InputJsonValue,
          content: csvText
        },
        include: { generatedBy: { select: accountSelect } }
      })

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation_file.generate',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'reconciliation_file',
        targetId: saved.id,
        after: toReconciliationFilePayload(saved) as Prisma.InputJsonValue,
        metadata: {
          checksum,
          rowCount: rows.length,
          fileName
        } as Prisma.InputJsonValue
      })

      return saved
    })

    return success({
      generatedAt: generatedAt.toISOString(),
      range: {
        from: toIsoString(from),
        to: toIsoString(to)
      },
      summary: {
        paymentCount: payments.length,
        refundCount: refunds.length,
        walletTransactionCount: walletTransactions.length,
        paymentAmount: centsToYuan(payments.reduce((sum, payment) => sum + payment.amount, 0)),
        refundAmount: centsToYuan(refunds.reduce((sum, refund) => sum + refund.amount, 0)),
        walletIncomeAmount: centsToYuan(
          walletTransactions
            .filter((transaction) => transaction.type === 'INCOME')
            .reduce((sum, transaction) => sum + transaction.amount, 0)
        ),
        walletExpenseAmount: centsToYuan(
          walletTransactions
            .filter((transaction) => transaction.type === 'EXPENSE')
            .reduce((sum, transaction) => sum + transaction.amount, 0)
        )
      },
      rows,
      file: toReconciliationFilePayload(file),
      csvText
    })
  })

  app.get('/v1/finance/reconciliation/files', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listReconciliationFilesQuerySchema.parse(request.query)
    const from = parseDateBoundary(query.from, false)
    const to = parseDateBoundary(query.to, true)
    const generatedAt = buildCreatedAtRange(from, to)
    const where: Prisma.ReconciliationFileWhereInput = {
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(generatedAt ? { generatedAt } : {})
    }
    const skip = (query.page - 1) * query.pageSize

    const [total, files] = await Promise.all([
      app.prisma.reconciliationFile.count({ where }),
      app.prisma.reconciliationFile.findMany({
        where,
        include: { generatedBy: { select: accountSelect } },
        orderBy: [{ generatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      files: files.map(toReconciliationFilePayload),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.get('/v1/finance/reconciliation/files/:idOrName/download', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { idOrName } = request.params as { idOrName: string }
    const file = await app.prisma.reconciliationFile.findFirst({
      where: {
        OR: [
          { id: idOrName },
          { fileNo: idOrName },
          { fileName: idOrName }
        ]
      },
      include: { generatedBy: { select: accountSelect } }
    })

    if (!file) {
      return reply.status(404).send({ code: 404, message: 'reconciliation file not found', data: null })
    }

    return success({
      file: toReconciliationFilePayload(file),
      content: file.content
    })
  })
}
