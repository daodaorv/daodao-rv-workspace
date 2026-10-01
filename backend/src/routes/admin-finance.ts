import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createFinancialPosting } from '../services/financial-posting-service.js'
import { retryChannelCallbackJob } from '../services/channel-callback-job-service.js'
import { buildChannelReconciliationDiff } from '../services/channel-reconciliation-diff-service.js'
import { applyCommissionRefundAdjustment } from '../services/commission-settlement-service.js'
import { recoverInviteRewardForRefund, retryInviteRewardRecovery } from '../services/invite-reward-recovery-service.js'
import { releaseDailyRentalCoupon } from '../services/coupon-service.js'
import {
  applyWalletInviteRewardSettlement,
  applyWalletPaymentRefund,
  createWalletTransaction,
  generateWalletFreezeNo,
  getWalletAvailability,
  yuanToCents
} from '../services/wallet-service.js'
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'

const refundNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const guaranteeNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const reconciliationFileNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const reconciliationDiffNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const ACTIVE_REFUND_STATUSES = ['pending', 'succeeded'] as const
const CLOSED_GUARANTEE_STATUSES = ['released', 'deducted', 'cancelled'] as const
const CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT = '确认生成渠道对账调整凭证'
const FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT = '确认创建退款单'
const FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT = '确认通过退款审核'
const FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT = '确认驳回退款审核'
const FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT = '确认冻结保证金'
const FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT = '确认扣减保证金'
const FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT = '确认释放保证金'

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
  reason: z.string().trim().min(1).max(300),
  feeItems: z.array(z.object({ id: z.string().trim().min(1), feeType: z.string().trim().min(1), name: z.string().trim().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean() }).strict()).max(200).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
})

function validateRefundFeeItems(items: Array<{ id: string; feeType: string; name: string; amountCents: number; excludeFromCommission: boolean }> | undefined, amount: number) {
  if (!items) return { snapshot: [], commissionableCents: null as number | null }
  const ids = new Set<string>()
  let total = 0
  let commissionable = 0
  for (const item of items) {
    if (ids.has(item.id)) throw createHttpError(400, '退款收费项重复')
    ids.add(item.id)
    total += item.amountCents
    if (!item.excludeFromCommission) commissionable += item.amountCents
  }
  if (total !== amount) throw createHttpError(400, '退款收费项金额合计必须等于退款金额')
  return { snapshot: items, commissionableCents: commissionable }
}

const reviewRefundSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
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
  orderNo: z.string().trim().min(1).optional(),
  orderId: z.string().trim().min(1).optional(),
  guaranteeType: z.enum(['rental_deposit', 'violation_deposit']),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(300),
  secondConfirmText: z.string().trim().min(1).max(80)
})

const actionGuaranteeSchema = z.object({
  action: z.enum(['release', 'deduct']),
  amount: z.number().positive(),
  remark: z.string().trim().max(300).optional(),
  secondConfirmText: z.string().trim().min(1).max(80)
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

const channelReconciliationDiffSchema = z.object({
  provider: z.string().trim().min(1).max(50),
  internalFileId: z.string().trim().min(1).optional(),
  internalCsv: z.string().trim().min(1).optional(),
  internalFileName: z.string().trim().max(160).optional(),
  channelStatementCsv: z.string().trim().min(1),
  channelStatementFileName: z.string().trim().min(1).max(160).default('channel-statement.csv')
}).refine((value) => Boolean(value.internalFileId || value.internalCsv), {
  message: 'internalFileId or internalCsv is required',
  path: ['internalFileId']
})

const channelReconciliationDifferenceParamsSchema = z.object({
  id: z.string().trim().min(1)
})

const reviewChannelReconciliationDifferenceSchema = z.object({
  action: z.enum(['resolve', 'ignore']),
  remark: z.string().trim().min(1).max(300)
})

const channelReconciliationAdjustmentSchema = z.object({
  remark: z.string().trim().min(1).max(300),
  secondConfirmText: z.string().trim().min(1).max(80)
})

const operatingReportQuerySchema = z.object({
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  cityId: z.string().trim().optional(),
  storeId: z.string().trim().optional()
})

const channelCallbackJobParamsSchema = z.object({
  id: z.string().trim().min(1)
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

type FinancialPostingExportRow = {
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  accountId: string
  orderNo: string
  relatedType: string
  relatedId: string
  channel: string
  debitAccountCode: string
  debitAccountName: string
  creditAccountCode: string
  creditAccountName: string
  occurredAt: Date
  description: string
}

type OrderGuaranteeLedgerWithRelations = Prisma.OrderGuaranteeLedgerGetPayload<{
  include: typeof guaranteeInclude
}>

type InviteRewardAccountSummary = Prisma.AccountGetPayload<{
  select: typeof inviteRewardAccountSelect
}>

type InviteRewardWithWalletTrace = Prisma.InviteRewardLedgerGetPayload<{}> & {
  walletTransaction?: WalletTransactionWithAccount | null
}

type OperatingReportTaxReadinessStats = {
  expenseCount: number
  approvedExpenseCount: number
  expenseAmountCents: number
  expenseTaxAmountCents: number
  validTaxExpenseCount: number
  invalidTaxExpenseCount: number
  uncheckedTaxExpenseCount: number
  notApplicableTaxExpenseCount: number
  invoiceMissingCount: number
  vendorSettlementCount: number
  pendingVendorSettlementCount: number
  vendorSettlementPayableCents: number
  vendorSettlementTaxAmountCents: number
}

type OperatingReportStoreStats = {
  storeId: string
  storeName: string
  cityId: string
  cityName: string
  totalOrderCount: number
  cancelledOrderCount: number
  incidentCount: number
  incidentOrderIds: Set<string>
  accidentIncidentCount: number
  accidentOrderIds: Set<string>
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
  ownerIncomeCents: number
  channelStats: Map<string, OperatingReportChannelStats>
  taxStats: OperatingReportTaxReadinessStats
}

type OperatingReportChannelStats = {
  channel: string
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
}

type OperatingReportIncidentTypeStats = {
  reportType: string
  incidentCount: number
  orderIds: Set<string>
}

type OperatingReportCityStats = {
  cityId: string
  cityName: string
  storeIds: Set<string>
  orderIds: Set<string>
  totalOrderCount: number
  cancelledOrderCount: number
  incidentCount: number
  incidentOrderIds: Set<string>
  accidentIncidentCount: number
  accidentOrderIds: Set<string>
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
  ownerIncomeCents: number
  channelStats: Map<string, OperatingReportChannelStats>
  taxStats: OperatingReportTaxReadinessStats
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

function formatDate(value: Date) {
  return value.toISOString().slice(0, 10)
}

function roundRate(numerator: number, denominator: number) {
  if (denominator <= 0) {
    return 0
  }

  return Math.round((numerator / denominator) * 10000) / 100
}

function createOperatingTaxReadinessStats(): OperatingReportTaxReadinessStats {
  return {
    expenseCount: 0,
    approvedExpenseCount: 0,
    expenseAmountCents: 0,
    expenseTaxAmountCents: 0,
    validTaxExpenseCount: 0,
    invalidTaxExpenseCount: 0,
    uncheckedTaxExpenseCount: 0,
    notApplicableTaxExpenseCount: 0,
    invoiceMissingCount: 0,
    vendorSettlementCount: 0,
    pendingVendorSettlementCount: 0,
    vendorSettlementPayableCents: 0,
    vendorSettlementTaxAmountCents: 0
  }
}

function addOperatingTaxReadinessStats(
  target: OperatingReportTaxReadinessStats,
  source: OperatingReportTaxReadinessStats
) {
  target.expenseCount += source.expenseCount
  target.approvedExpenseCount += source.approvedExpenseCount
  target.expenseAmountCents += source.expenseAmountCents
  target.expenseTaxAmountCents += source.expenseTaxAmountCents
  target.validTaxExpenseCount += source.validTaxExpenseCount
  target.invalidTaxExpenseCount += source.invalidTaxExpenseCount
  target.uncheckedTaxExpenseCount += source.uncheckedTaxExpenseCount
  target.notApplicableTaxExpenseCount += source.notApplicableTaxExpenseCount
  target.invoiceMissingCount += source.invoiceMissingCount
  target.vendorSettlementCount += source.vendorSettlementCount
  target.pendingVendorSettlementCount += source.pendingVendorSettlementCount
  target.vendorSettlementPayableCents += source.vendorSettlementPayableCents
  target.vendorSettlementTaxAmountCents += source.vendorSettlementTaxAmountCents
}

function buildOperatingTaxReadinessPayload(stats: OperatingReportTaxReadinessStats) {
  const requiredTaxExpenseCount = Math.max(0, stats.approvedExpenseCount - stats.notApplicableTaxExpenseCount)
  const readyExpenseCount = Math.max(0, stats.validTaxExpenseCount + stats.notApplicableTaxExpenseCount)
  const missingTaxValidationCount = Math.max(0, requiredTaxExpenseCount - stats.validTaxExpenseCount)
  const missingItems: string[] = []

  if (stats.invoiceMissingCount > 0) {
    missingItems.push(`缺少发票号费用 ${stats.invoiceMissingCount} 条`)
  }
  if (stats.uncheckedTaxExpenseCount > 0) {
    missingItems.push(`待税票校验费用 ${stats.uncheckedTaxExpenseCount} 条`)
  }
  if (stats.invalidTaxExpenseCount > 0) {
    missingItems.push(`税票异常费用 ${stats.invalidTaxExpenseCount} 条`)
  }
  if (stats.pendingVendorSettlementCount > 0) {
    missingItems.push(`待供应商结算 ${stats.pendingVendorSettlementCount} 条`)
  }

  return {
    expenseCount: stats.expenseCount,
    approvedExpenseCount: stats.approvedExpenseCount,
    expenseAmount: centsToYuan(stats.expenseAmountCents),
    expenseTaxAmount: centsToYuan(stats.expenseTaxAmountCents),
    validTaxExpenseCount: stats.validTaxExpenseCount,
    invalidTaxExpenseCount: stats.invalidTaxExpenseCount,
    uncheckedTaxExpenseCount: stats.uncheckedTaxExpenseCount,
    notApplicableTaxExpenseCount: stats.notApplicableTaxExpenseCount,
    invoiceMissingCount: stats.invoiceMissingCount,
    vendorSettlementCount: stats.vendorSettlementCount,
    pendingVendorSettlementCount: stats.pendingVendorSettlementCount,
    vendorSettlementPayableAmount: centsToYuan(stats.vendorSettlementPayableCents),
    vendorSettlementTaxAmount: centsToYuan(stats.vendorSettlementTaxAmountCents),
    requiredTaxExpenseCount,
    readyExpenseCount,
    missingTaxValidationCount,
    ready: missingItems.length === 0,
    missingItems
  }
}

function buildOperatingReportOrderWhere(query: z.infer<typeof operatingReportQuerySchema>) {
  const where: Prisma.OrderWhereInput = {}

  if (query.storeId && query.storeId !== 'all') {
    where.pickupStoreId = query.storeId
  }
  if (query.cityId && query.cityId !== 'all') {
    where.pickupStore = {
      cityId: query.cityId
    }
  }

  return where
}

function getOperatingStoreStats(
  map: Map<string, OperatingReportStoreStats>,
  order: {
    pickupStore: {
      id: string
      name: string
      cityId: string
      city: {
        name: string
      }
    }
  }
) {
  const existing = map.get(order.pickupStore.id)
  if (existing) {
    return existing
  }

  const next: OperatingReportStoreStats = {
    storeId: order.pickupStore.id,
    storeName: order.pickupStore.name,
    cityId: order.pickupStore.cityId,
    cityName: order.pickupStore.city.name,
    totalOrderCount: 0,
    cancelledOrderCount: 0,
    incidentCount: 0,
    incidentOrderIds: new Set(),
    accidentIncidentCount: 0,
    accidentOrderIds: new Set(),
    paymentCount: 0,
    refundCount: 0,
    grossRevenueCents: 0,
    refundAmountCents: 0,
    ownerIncomeCents: 0,
    channelStats: new Map(),
    taxStats: createOperatingTaxReadinessStats()
  }
  map.set(next.storeId, next)
  return next
}

function getOperatingChannelStats(map: Map<string, OperatingReportChannelStats>, channel: string) {
  const key = channel || 'unknown'
  const existing = map.get(key)
  if (existing) {
    return existing
  }

  const next: OperatingReportChannelStats = {
    channel: key,
    paymentCount: 0,
    refundCount: 0,
    grossRevenueCents: 0,
    refundAmountCents: 0
  }
  map.set(key, next)
  return next
}

function getOperatingIncidentTypeStats(
  map: Map<string, OperatingReportIncidentTypeStats>,
  reportType: string
) {
  const key = reportType || 'unknown'
  const existing = map.get(key)
  if (existing) {
    return existing
  }

  const next: OperatingReportIncidentTypeStats = {
    reportType: key,
    incidentCount: 0,
    orderIds: new Set()
  }
  map.set(key, next)
  return next
}

function toOperatingChannelPayload(channel: OperatingReportChannelStats) {
  const netRevenueCents = channel.grossRevenueCents - channel.refundAmountCents

  return {
    channel: channel.channel,
    paymentCount: channel.paymentCount,
    refundCount: channel.refundCount,
    grossRevenue: centsToYuan(channel.grossRevenueCents),
    refundAmount: centsToYuan(channel.refundAmountCents),
    netRevenue: centsToYuan(netRevenueCents)
  }
}

function toSortedOperatingChannelPayloads(map: Map<string, OperatingReportChannelStats>) {
  return Array.from(map.values())
    .map(toOperatingChannelPayload)
    .sort((left, right) => right.netRevenue - left.netRevenue || left.channel.localeCompare(right.channel))
}

function toOperatingStorePayload(
  store: OperatingReportStoreStats,
  orderCount: number
) {
  const netRevenueCents = store.grossRevenueCents - store.refundAmountCents
  const platformGrossMarginCents = netRevenueCents - store.ownerIncomeCents

  return {
    storeId: store.storeId,
    storeName: store.storeName,
    cityId: store.cityId,
    cityName: store.cityName,
    orderCount,
    paymentCount: store.paymentCount,
    refundCount: store.refundCount,
    grossRevenue: centsToYuan(store.grossRevenueCents),
    refundAmount: centsToYuan(store.refundAmountCents),
    netRevenue: centsToYuan(netRevenueCents),
    ownerIncome: centsToYuan(store.ownerIncomeCents),
    platformGrossMargin: centsToYuan(platformGrossMarginCents),
    grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
    totalOrderCount: store.totalOrderCount,
    cancelledOrderCount: store.cancelledOrderCount,
    cancellationRate: roundRate(store.cancelledOrderCount, store.totalOrderCount),
    incidentCount: store.incidentCount,
    incidentOrderCount: store.incidentOrderIds.size,
    incidentRate: roundRate(store.incidentOrderIds.size, store.totalOrderCount),
    accidentIncidentCount: store.accidentIncidentCount,
    accidentOrderCount: store.accidentOrderIds.size,
    accidentRate: roundRate(store.accidentOrderIds.size, store.totalOrderCount),
    channelSettlementRecords: toSortedOperatingChannelPayloads(store.channelStats),
    taxReadiness: buildOperatingTaxReadinessPayload(store.taxStats)
  }
}

function toOperatingIncidentTypePayload(record: OperatingReportIncidentTypeStats) {
  return {
    reportType: record.reportType,
    incidentCount: record.incidentCount,
    incidentOrderCount: record.orderIds.size
  }
}

function buildOperatingCityRecords(
  stores: OperatingReportStoreStats[],
  storeOrderIds: Map<string, Set<string>>
) {
  const cityMap = new Map<string, OperatingReportCityStats>()

  for (const store of stores) {
    let city = cityMap.get(store.cityId)
    if (!city) {
      city = {
        cityId: store.cityId,
        cityName: store.cityName,
        storeIds: new Set(),
        orderIds: new Set(),
        totalOrderCount: 0,
        cancelledOrderCount: 0,
        incidentCount: 0,
        incidentOrderIds: new Set(),
        accidentIncidentCount: 0,
        accidentOrderIds: new Set(),
        paymentCount: 0,
        refundCount: 0,
        grossRevenueCents: 0,
        refundAmountCents: 0,
        ownerIncomeCents: 0,
        channelStats: new Map(),
        taxStats: createOperatingTaxReadinessStats()
      }
      cityMap.set(store.cityId, city)
    }

    city.storeIds.add(store.storeId)
    for (const orderId of storeOrderIds.get(store.storeId) ?? []) {
      city.orderIds.add(orderId)
    }
    for (const orderId of store.incidentOrderIds) {
      city.incidentOrderIds.add(orderId)
    }
    for (const orderId of store.accidentOrderIds) {
      city.accidentOrderIds.add(orderId)
    }
    for (const channel of store.channelStats.values()) {
      const cityChannel = getOperatingChannelStats(city.channelStats, channel.channel)
      cityChannel.paymentCount += channel.paymentCount
      cityChannel.refundCount += channel.refundCount
      cityChannel.grossRevenueCents += channel.grossRevenueCents
      cityChannel.refundAmountCents += channel.refundAmountCents
    }

    city.totalOrderCount += store.totalOrderCount
    city.cancelledOrderCount += store.cancelledOrderCount
    city.incidentCount += store.incidentCount
    city.accidentIncidentCount += store.accidentIncidentCount
    city.paymentCount += store.paymentCount
    city.refundCount += store.refundCount
    city.grossRevenueCents += store.grossRevenueCents
    city.refundAmountCents += store.refundAmountCents
    city.ownerIncomeCents += store.ownerIncomeCents
    addOperatingTaxReadinessStats(city.taxStats, store.taxStats)
  }

  return Array.from(cityMap.values())
    .map((city) => {
      const netRevenueCents = city.grossRevenueCents - city.refundAmountCents
      const platformGrossMarginCents = netRevenueCents - city.ownerIncomeCents

      return {
        cityId: city.cityId,
        cityName: city.cityName,
        storeCount: city.storeIds.size,
        orderCount: city.orderIds.size,
        paymentCount: city.paymentCount,
        refundCount: city.refundCount,
        grossRevenue: centsToYuan(city.grossRevenueCents),
        refundAmount: centsToYuan(city.refundAmountCents),
        netRevenue: centsToYuan(netRevenueCents),
        ownerIncome: centsToYuan(city.ownerIncomeCents),
        platformGrossMargin: centsToYuan(platformGrossMarginCents),
        grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
        totalOrderCount: city.totalOrderCount,
        cancelledOrderCount: city.cancelledOrderCount,
        cancellationRate: roundRate(city.cancelledOrderCount, city.totalOrderCount),
        incidentCount: city.incidentCount,
        incidentOrderCount: city.incidentOrderIds.size,
        incidentRate: roundRate(city.incidentOrderIds.size, city.totalOrderCount),
        accidentIncidentCount: city.accidentIncidentCount,
        accidentOrderCount: city.accidentOrderIds.size,
        accidentRate: roundRate(city.accidentOrderIds.size, city.totalOrderCount),
        channelSettlementRecords: toSortedOperatingChannelPayloads(city.channelStats),
        taxReadiness: buildOperatingTaxReadinessPayload(city.taxStats)
      }
    })
    .sort((left, right) => right.netRevenue - left.netRevenue || left.cityName.localeCompare(right.cityName))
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
    'postingNo',
    'postingType',
    'direction',
    'orderNo',
    'accountId',
    'source',
    'status',
    'amount',
    'debitAccountCode',
    'debitAccountName',
    'creditAccountCode',
    'creditAccountName',
    'relatedType',
    'relatedId',
    'occurredAt',
    'description'
  ]

  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  ].join('\n')
}

function buildFinancialPostingExportWhereSql(input: {
  status?: string
  orderNo?: string
  accountId?: string
  from: Date | null
  to: Date | null
}) {
  const conditions: Prisma.Sql[] = []

  if (input.status) {
    conditions.push(Prisma.sql`"status" = ${input.status}`)
  }
  if (input.orderNo) {
    conditions.push(Prisma.sql`COALESCE("orderNo", '') LIKE ${`%${input.orderNo}%`}`)
  }
  if (input.accountId) {
    conditions.push(Prisma.sql`"accountId" = ${input.accountId}`)
  }
  if (input.from) {
    conditions.push(Prisma.sql`COALESCE("postedAt", "createdAt") >= ${input.from}`)
  }
  if (input.to) {
    conditions.push(Prisma.sql`COALESCE("postedAt", "createdAt") <= ${input.to}`)
  }

  return conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty
}

async function listFinancialPostingsForReconciliation(
  prismaClient: FastifyInstance['prisma'],
  input: {
    status?: string
    orderNo?: string
    accountId?: string
    from: Date | null
    to: Date | null
  }
) {
  const whereSql = buildFinancialPostingExportWhereSql(input)

  return prismaClient.$queryRaw<FinancialPostingExportRow[]>(Prisma.sql`
    SELECT
      COALESCE("postingNo", '') AS "postingNo",
      COALESCE("postingType", '') AS "postingType",
      COALESCE("direction", '') AS "direction",
      COALESCE("status", '') AS "status",
      "amount" AS "amount",
      COALESCE("accountId", '') AS "accountId",
      COALESCE("orderNo", '') AS "orderNo",
      COALESCE("relatedType", '') AS "relatedType",
      COALESCE("relatedId", '') AS "relatedId",
      COALESCE("channel", '') AS "channel",
      COALESCE("debitAccountCode", '') AS "debitAccountCode",
      COALESCE("debitAccountName", '') AS "debitAccountName",
      COALESCE("creditAccountCode", '') AS "creditAccountCode",
      COALESCE("creditAccountName", '') AS "creditAccountName",
      COALESCE("postedAt", "createdAt") AS "occurredAt",
      COALESCE("description", '') AS "description"
    FROM "FinancialPostingLedger"
    ${whereSql}
    ORDER BY "createdAt" DESC, "id" DESC
    LIMIT 500
  `)
}

function generateReconciliationFileNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `FRC${y}${m}${d}${reconciliationFileNoAlphabet()}`
}

function generateReconciliationDiffBatchNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `FRD${y}${m}${d}${reconciliationDiffNoAlphabet()}`
}

function toReconciliationFilePayload(file: {
  id: string
  fileNo: string
  fileName: string
  contentType: string
  byteSize: number
  rowCount: number
  createdAt: Date
}) {
  return {
    id: file.id,
    fileNo: file.fileNo,
    fileName: file.fileName,
    contentType: file.contentType,
    byteSize: file.byteSize,
    rowCount: file.rowCount,
    downloadUrl: `/api/admin/v1/finance/reconciliation/files/${file.id}/download`,
    createdAt: file.createdAt.toISOString()
  }
}

function toChannelReconciliationBatchPayload(batch: {
  id: string
  batchNo: string
  provider: string
  status: string
  internalFileId: string | null
  internalFileName: string | null
  channelStatementFileName: string
  createdAt: Date
  differences?: unknown[]
  _count?: {
    differences: number
  }
  pendingDifferenceCount?: number
}) {
  const differenceCount = batch._count?.differences ?? batch.differences?.length ?? 0

  return {
    id: batch.id,
    batchNo: batch.batchNo,
    provider: batch.provider,
    status: batch.status,
    internalFileId: batch.internalFileId,
    internalFileName: batch.internalFileName ?? '',
    channelStatementFileName: batch.channelStatementFileName,
    differenceCount,
    pendingDifferenceCount: batch.pendingDifferenceCount ?? (batch.status === 'pending_review' ? differenceCount : 0),
    createdAt: batch.createdAt.toISOString()
  }
}

function toChannelReconciliationDifferencePayload(difference: {
  id: string
  differenceType: string
  transactionId: string
  internalAmount: number | null
  channelAmount: number | null
  internalStatus: string | null
  channelStatus: string | null
  channelRowCount: number | null
  reviewAction: string
  reviewRemark: string | null
  reviewedById: string | null
  reviewedAt: Date | null
  adjustmentPostingId?: string | null
  adjustmentPostingNo?: string | null
  adjustmentRemark?: string | null
  adjustedById?: string | null
  adjustedAt?: Date | null
  status: string
}) {
  return {
    id: difference.id,
    type: difference.differenceType,
    transactionId: difference.transactionId,
    internalAmount: difference.internalAmount === null ? null : centsToYuan(difference.internalAmount),
    channelAmount: difference.channelAmount === null ? null : centsToYuan(difference.channelAmount),
    internalStatus: difference.internalStatus ?? '',
    channelStatus: difference.channelStatus ?? '',
    channelRowCount: difference.channelRowCount ?? 0,
    reviewAction: difference.reviewAction,
    reviewRemark: difference.reviewRemark ?? '',
    reviewedById: difference.reviewedById ?? '',
    reviewedAt: difference.reviewedAt?.toISOString() ?? '',
    adjustmentPostingId: difference.adjustmentPostingId ?? '',
    adjustmentPostingNo: difference.adjustmentPostingNo ?? '',
    adjustmentRemark: difference.adjustmentRemark ?? '',
    adjustedById: difference.adjustedById ?? '',
    adjustedAt: difference.adjustedAt?.toISOString() ?? '',
    status: difference.status
  }
}

function resolveChannelDifferenceAdjustmentAmount(difference: {
  internalAmount: number | null
  channelAmount: number | null
}) {
  if (typeof difference.internalAmount === 'number' && typeof difference.channelAmount === 'number') {
    return Math.abs(difference.channelAmount - difference.internalAmount)
  }

  if (typeof difference.channelAmount === 'number') {
    return Math.abs(difference.channelAmount)
  }

  if (typeof difference.internalAmount === 'number') {
    return Math.abs(difference.internalAmount)
  }

  return 0
}

function toFinancialPostingPayload(posting: {
  id: string
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  relatedType: string
  relatedId: string
  channel: string | null
  channelTransactionNo: string | null
  debitAccountCode: string | null
  debitAccountName: string | null
  creditAccountCode: string | null
  creditAccountName: string | null
  description: string
  postedAt: Date
}) {
  return {
    id: posting.id,
    postingNo: posting.postingNo,
    postingType: posting.postingType,
    direction: posting.direction,
    status: posting.status,
    amount: centsToYuan(posting.amount),
    relatedType: posting.relatedType,
    relatedId: posting.relatedId,
    channel: posting.channel ?? '',
    channelTransactionNo: posting.channelTransactionNo ?? '',
    debitAccountCode: posting.debitAccountCode ?? '',
    debitAccountName: posting.debitAccountName ?? '',
    creditAccountCode: posting.creditAccountCode ?? '',
    creditAccountName: posting.creditAccountName ?? '',
    description: posting.description,
    postedAt: posting.postedAt.toISOString()
  }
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
  app.get('/v1/finance/operating-report', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const query = operatingReportQuerySchema.parse(request.query)
      const from = parseDateBoundary(query.from, false)
      const to = parseDateBoundary(query.to, true)

      if (!from || !to || from.getTime() > to.getTime()) {
        throw createHttpError(400, 'invalid operating report date range')
      }

      const orderWhere = buildOperatingReportOrderWhere(query)
      const periodFilter = {
        gte: from,
        lte: to
      }
      const [payments, refunds, operatingOrders, incidentReports, incidentExpenses, vendorSettlements] = await Promise.all([
        app.prisma.payment.findMany({
          where: {
            status: 'success',
            OR: [
              {
                paidAt: periodFilter
              },
              {
                paidAt: null,
                createdAt: periodFilter
              }
            ],
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                },
                vehicle: {
                  select: {
                    id: true,
                    name: true,
                    licensePlate: true,
                    sourceType: true
                  }
                }
              }
            }
          },
          orderBy: [{ paidAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.paymentRefund.findMany({
          where: {
            status: 'succeeded',
            OR: [
              {
                reviewedAt: periodFilter
              },
              {
                reviewedAt: null,
                createdAt: periodFilter
              }
            ],
            order: orderWhere
          },
          include: {
            payment: {
              select: {
                paymentMethod: true
              }
            },
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                },
                vehicle: {
                  select: {
                    id: true,
                    name: true,
                    licensePlate: true,
                    sourceType: true
                  }
                }
              }
            }
          },
          orderBy: [{ reviewedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.order.findMany({
          where: {
            ...orderWhere,
            pickupTime: periodFilter
          },
          include: {
            pickupStore: {
              include: {
                city: true
              }
            }
          },
          orderBy: [{ pickupTime: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentReport.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ reportType: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentExpenseReview.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentVendorSettlementLedger.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        })
      ])

      const storeMap = new Map<string, OperatingReportStoreStats>()
      const channelStats = new Map<string, OperatingReportChannelStats>()
      const incidentTypeStats = new Map<string, OperatingReportIncidentTypeStats>()
      const storeOrderIds = new Map<string, Set<string>>()
      const incidentOrderIds = new Set<string>()
      const accidentOrderIds = new Set<string>()
      const paidOrderMap = new Map<
        string,
        {
          order: (typeof payments)[number]['order']
          grossRevenueCents: number
        }
      >()
      const refundByOrderId = new Map<string, number>()

      for (const order of operatingOrders) {
        const store = getOperatingStoreStats(storeMap, order)
        store.totalOrderCount += 1
        if (order.status === 'cancelled') {
          store.cancelledOrderCount += 1
        }
      }

      for (const incident of incidentReports) {
        const store = getOperatingStoreStats(storeMap, incident.order)
        const typeStats = getOperatingIncidentTypeStats(incidentTypeStats, incident.reportType)
        store.incidentCount += 1
        store.incidentOrderIds.add(incident.orderId)
        incidentOrderIds.add(incident.orderId)
        typeStats.incidentCount += 1
        typeStats.orderIds.add(incident.orderId)
        if (incident.reportType === 'accident') {
          store.accidentIncidentCount += 1
          store.accidentOrderIds.add(incident.orderId)
          accidentOrderIds.add(incident.orderId)
        }
      }

      for (const expense of incidentExpenses) {
        const store = getOperatingStoreStats(storeMap, expense.order)
        const taxStats = store.taxStats
        taxStats.expenseCount += 1
        taxStats.expenseAmountCents += expense.amount
        taxStats.expenseTaxAmountCents += expense.taxAmount
        if (expense.status === 'approved') {
          taxStats.approvedExpenseCount += 1
          if (expense.taxValidationStatus !== 'not_applicable' && !expense.invoiceNo?.trim()) {
            taxStats.invoiceMissingCount += 1
          }
          if (expense.taxValidationStatus === 'valid') {
            taxStats.validTaxExpenseCount += 1
          } else if (expense.taxValidationStatus === 'invalid') {
            taxStats.invalidTaxExpenseCount += 1
          } else if (expense.taxValidationStatus === 'not_applicable') {
            taxStats.notApplicableTaxExpenseCount += 1
          } else {
            taxStats.uncheckedTaxExpenseCount += 1
          }
        }
      }

      for (const settlement of vendorSettlements) {
        const store = getOperatingStoreStats(storeMap, settlement.order)
        const taxStats = store.taxStats
        taxStats.vendorSettlementCount += 1
        taxStats.vendorSettlementPayableCents += settlement.payableAmount
        taxStats.vendorSettlementTaxAmountCents += settlement.taxAmount
        if (!['paid', 'cancelled'].includes(settlement.status)) {
          taxStats.pendingVendorSettlementCount += 1
        }
      }

      for (const payment of payments) {
        const store = getOperatingStoreStats(storeMap, payment.order)
        const channel = payment.paymentMethod || 'unknown'
        const channelSummary = getOperatingChannelStats(channelStats, channel)
        const storeChannelSummary = getOperatingChannelStats(store.channelStats, channel)
        store.paymentCount += 1
        store.grossRevenueCents += payment.amount
        channelSummary.paymentCount += 1
        channelSummary.grossRevenueCents += payment.amount
        storeChannelSummary.paymentCount += 1
        storeChannelSummary.grossRevenueCents += payment.amount

        if (!storeOrderIds.has(store.storeId)) {
          storeOrderIds.set(store.storeId, new Set())
        }
        storeOrderIds.get(store.storeId)?.add(payment.orderId)

        const current = paidOrderMap.get(payment.orderId)
        if (current) {
          current.grossRevenueCents += payment.amount
        } else {
          paidOrderMap.set(payment.orderId, {
            order: payment.order,
            grossRevenueCents: payment.amount
          })
        }
      }

      for (const refund of refunds) {
        const store = getOperatingStoreStats(storeMap, refund.order)
        const channel = refund.payment?.paymentMethod || 'unknown'
        const channelSummary = getOperatingChannelStats(channelStats, channel)
        const storeChannelSummary = getOperatingChannelStats(store.channelStats, channel)
        store.refundCount += 1
        store.refundAmountCents += refund.amount
        channelSummary.refundCount += 1
        channelSummary.refundAmountCents += refund.amount
        storeChannelSummary.refundCount += 1
        storeChannelSummary.refundAmountCents += refund.amount
        refundByOrderId.set(refund.orderId, (refundByOrderId.get(refund.orderId) ?? 0) + refund.amount)
      }

      const hostingBindings = await app.prisma.hostingVehicleBinding.findMany({
        where: {
          status: 'active',
          vehicleId: {
            in: Array.from(new Set(Array.from(paidOrderMap.values()).map((item) => item.order.vehicleId)))
          }
        },
        include: {
          account: {
            select: accountSelect
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })
      const bindingByVehicleId = new Map<string, (typeof hostingBindings)[number]>()
      for (const binding of hostingBindings) {
        if (!bindingByVehicleId.has(binding.vehicleId)) {
          bindingByVehicleId.set(binding.vehicleId, binding)
        }
      }

      const ownerIncomeRecords = Array.from(paidOrderMap.values())
        .map((item) => {
          const binding = bindingByVehicleId.get(item.order.vehicleId)
          if (!binding) {
            return null
          }

          const revenueSharePercent = binding.revenueSharePercent ?? 0
          if (revenueSharePercent <= 0) {
            return null
          }

          const refundAmountCents = refundByOrderId.get(item.order.id) ?? 0
          const netAmountCents = Math.max(0, item.grossRevenueCents - refundAmountCents)
          const ownerIncomeCents = Math.round((netAmountCents * revenueSharePercent) / 100)
          const platformIncomeCents = netAmountCents - ownerIncomeCents
          const store = getOperatingStoreStats(storeMap, item.order)
          store.ownerIncomeCents += ownerIncomeCents

          return {
            id: `${item.order.id}:${binding.id}`,
            orderId: item.order.id,
            orderNo: item.order.orderNo,
            vehicleId: item.order.vehicleId,
            vehicleName: item.order.vehicle.name,
            licensePlate: item.order.vehicle.licensePlate ?? '',
            storeId: item.order.pickupStoreId,
            storeName: item.order.pickupStore.name,
            ownerAccountId: binding.accountId,
            ownerPhone: binding.account.phone,
            ownerNickname: binding.account.nickname,
            bindingId: binding.id,
            revenueSharePercent,
            orderAmount: centsToYuan(item.grossRevenueCents),
            refundAmount: centsToYuan(refundAmountCents),
            netAmount: centsToYuan(netAmountCents),
            ownerIncome: centsToYuan(ownerIncomeCents),
            platformIncome: centsToYuan(platformIncomeCents),
            orderStatus: item.order.status,
            settleDate: formatDate(item.order.returnTime)
          }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .sort((left, right) => left.settleDate.localeCompare(right.settleDate) || left.orderNo.localeCompare(right.orderNo))

      const grossRevenueCents = payments.reduce((sum, payment) => sum + payment.amount, 0)
      const refundAmountCents = refunds.reduce((sum, refund) => sum + refund.amount, 0)
      const netRevenueCents = grossRevenueCents - refundAmountCents
      const ownerIncomeCents = ownerIncomeRecords.reduce((sum, item) => sum + Math.round(item.ownerIncome * 100), 0)
      const platformGrossMarginCents = netRevenueCents - ownerIncomeCents
      const stores = Array.from(storeMap.values())
        .map((store) => toOperatingStorePayload(store, storeOrderIds.get(store.storeId)?.size ?? 0))
        .sort((left, right) => right.netRevenue - left.netRevenue || left.storeName.localeCompare(right.storeName))
      const channelSettlementRecords = toSortedOperatingChannelPayloads(channelStats)
      const totalOrderCount = operatingOrders.length
      const cancelledOrderCount = operatingOrders.filter((order) => order.status === 'cancelled').length
      const incidentTypeRecords = Array.from(incidentTypeStats.values())
        .map(toOperatingIncidentTypePayload)
        .sort((left, right) => right.incidentCount - left.incidentCount || left.reportType.localeCompare(right.reportType))
      const cityRecords = buildOperatingCityRecords(Array.from(storeMap.values()), storeOrderIds)
      const taxStats = createOperatingTaxReadinessStats()
      for (const store of storeMap.values()) {
        addOperatingTaxReadinessStats(taxStats, store.taxStats)
      }
      const taxReadiness = buildOperatingTaxReadinessPayload(taxStats)

      return success({
        period: {
          from: query.from,
          to: query.to
        },
        filters: {
          cityId: query.cityId && query.cityId !== 'all' ? query.cityId : null,
          storeId: query.storeId && query.storeId !== 'all' ? query.storeId : null
        },
        summary: {
          storeCount: stores.length,
          orderCount: paidOrderMap.size,
          paymentCount: payments.length,
          refundCount: refunds.length,
          grossRevenue: centsToYuan(grossRevenueCents),
          refundAmount: centsToYuan(refundAmountCents),
          netRevenue: centsToYuan(netRevenueCents),
          ownerIncome: centsToYuan(ownerIncomeCents),
          platformGrossMargin: centsToYuan(platformGrossMarginCents),
          grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
          channelCount: channelSettlementRecords.length,
          totalOrderCount,
          cancelledOrderCount,
          cancellationRate: roundRate(cancelledOrderCount, totalOrderCount),
          incidentCount: incidentReports.length,
          incidentOrderCount: incidentOrderIds.size,
          incidentRate: roundRate(incidentOrderIds.size, totalOrderCount),
          accidentIncidentCount: incidentReports.filter((incident) => incident.reportType === 'accident').length,
          accidentOrderCount: accidentOrderIds.size,
          accidentRate: roundRate(accidentOrderIds.size, totalOrderCount),
          taxReadiness
        },
        cityRecords,
        stores,
        channelSettlementRecords,
        incidentTypeRecords,
        taxReadiness,
        ownerIncomeRecords
      })
    } catch (error) {
      return sendError(reply, error, 'load operating report failed')
    }
  })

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
      if (body.secondConfirmText !== FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, 'finance refund second confirmation mismatch')
      }
      const amount = yuanToCents(body.amount)
      const refundFee = validateRefundFeeItems(body.feeItems, amount)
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

      const refund = await app.prisma.$transaction(async (tx) => {
        const created = await tx.paymentRefund.create({
          data: {
            refundNo: generateRefundNo(),
            paymentId: payment.id,
            paymentNo: payment.paymentNo,
            orderId: payment.orderId,
            orderNo: payment.orderNo,
            accountId: payment.order.accountId,
            amount,
            refundFeeSnapshot: refundFee.snapshot as Prisma.InputJsonValue,
            commissionableAmount: refundFee.commissionableCents,
            commissionReviewStatus: refundFee.commissionableCents === null ? 'needs_finance_review' : 'ready',
            reason: body.reason,
            status: 'pending'
          },
          include: refundInclude
        })

        await writeFinanceAuditLog(tx, {
          action: 'finance.refund.create',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'payment_refund',
          targetId: created.id,
          reason: body.reason,
          after: toRefundPayload(created) as Prisma.InputJsonValue,
          metadata: {
            refundNo: created.refundNo,
            paymentNo: payment.paymentNo,
            orderNo: payment.orderNo,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        return created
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
      if (!body.orderNo && !body.orderId) {
        throw createHttpError(400, 'orderNo or orderId is required')
      }
      if (body.secondConfirmText !== FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT) {
        throw createHttpError(400, 'finance guarantee second confirmation mismatch')
      }
      const amount = yuanToCents(body.amount)
      const order = await app.prisma.order.findUnique({
        where: body.orderId ? { id: body.orderId } : { orderNo: body.orderNo },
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
        const availability = await getWalletAvailability(tx, order.accountId)
        if (!availability) {
          throw createHttpError(404, 'user not found')
        }
        if (availability.availableBalance < amount) {
          throw createHttpError(409, 'guarantee freeze amount exceeds available wallet balance')
        }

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

        const walletFreeze = await tx.walletFreezeLedger.create({
          data: {
            freezeNo: generateWalletFreezeNo(),
            accountId: order.accountId,
            freezeType: body.guaranteeType,
            status: 'active',
            amount,
            remainingAmount: amount,
            deductedAmount: 0,
            releasedAmount: 0,
            reason: body.reason,
            relatedType: 'order_guarantee_ledger',
            relatedId: created.id,
            operatedAt: new Date(),
            operatedById: request.user.sub
          }
        })

        await createFinancialPosting(tx, {
          postingType: 'guarantee_freeze',
          direction: 'freeze',
          amount,
          accountId: order.accountId,
          orderId: order.id,
          orderNo: order.orderNo,
          relatedType: 'order_guarantee_ledger',
          relatedId: created.id,
          channel: 'wallet_freeze',
          channelTransactionNo: walletFreeze.freezeNo,
          idempotencyKey: `order_guarantee_ledger:${created.id}:freeze`,
          description: `Guarantee ${created.guaranteeNo} frozen`,
          metadata: {
            guaranteeNo: created.guaranteeNo,
            guaranteeType: body.guaranteeType,
            walletFreezeLedgerId: walletFreeze.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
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
            orderNo: order.orderNo,
            walletFreezeLedgerId: walletFreeze.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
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
      const expectedSecondConfirmText =
        body.action === 'approve'
          ? FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
          : FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
      if (body.secondConfirmText !== expectedSecondConfirmText) {
        throw createHttpError(400, 'finance refund second confirmation mismatch')
      }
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
          const rejected = await tx.paymentRefund.update({
            where: { id },
            data: {
              status: 'rejected',
              reviewRemark: body.remark ?? null,
              reviewedAt,
              reviewedById: request.user.sub
            },
            include: refundInclude
          })

          await writeFinanceAuditLog(tx, {
            action: 'finance.refund.reject',
            actorId: request.user.sub,
            actorPhone: request.user.phone,
            targetType: 'payment_refund',
            targetId: lockedRefund.id,
            reason: body.remark,
            before: toRefundPayload(refund) as Prisma.InputJsonValue,
            after: toRefundPayload(rejected) as Prisma.InputJsonValue,
            metadata: {
              refundNo: lockedRefund.refundNo,
              paymentNo: lockedRefund.paymentNo,
              orderNo: lockedRefund.orderNo,
              highRiskSecondConfirm: true,
              secondConfirmText: body.secondConfirmText
            } as Prisma.InputJsonValue
          })

          return rejected
        }

        const walletResult = await applyWalletPaymentRefund(tx, {
          accountId: lockedRefund.accountId,
          refundId: lockedRefund.id,
          refundNo: lockedRefund.refundNo,
          orderNo: lockedRefund.orderNo,
          amount: lockedRefund.amount
        })

        const refundedAmount = await tx.paymentRefund.aggregate({
          where: {
            paymentId: lockedRefund.paymentId,
            status: { in: ['pending', 'succeeded'] }
          },
          _sum: { amount: true }
        })
        const fullyRefunded = (refundedAmount._sum.amount ?? 0) >= lockedRefund.payment.amount
        await tx.order.update({
          where: { id: lockedRefund.orderId },
          data: { status: fullyRefunded ? 'refunded' : 'paid' }
        })
        if (fullyRefunded) {
          const dailyCoupon = lockedRefund.order.couponId
            ? await tx.coupon.findUnique({ where: { id: lockedRefund.order.couponId }, select: { couponKind: true, unit: true } })
            : null
          const pricing = lockedRefund.order.pricingSnapshot && typeof lockedRefund.order.pricingSnapshot === 'object' && !Array.isArray(lockedRefund.order.pricingSnapshot)
            ? lockedRefund.order.pricingSnapshot as { dailyRentalRedeemedDays?: number }
            : null
          if (dailyCoupon?.couponKind === 'daily_rental_day' && dailyCoupon.unit === 'day' && (pricing?.dailyRentalRedeemedDays ?? 0) > 0) {
            await releaseDailyRentalCoupon(tx, { orderId: lockedRefund.orderId, days: pricing?.dailyRentalRedeemedDays ?? 0 })
          }
        }

        const allocations = await tx.commissionAllocation.count({ where: { orderId: lockedRefund.orderId } })
        const feeSnapshot = Array.isArray(lockedRefund.refundFeeSnapshot) ? lockedRefund.refundFeeSnapshot : []
        if (allocations > 0 && feeSnapshot.length === 0) {
          throw createHttpError(409, '退款缺少收费项明细，需财务补录后才能冲减分润')
        }
        const commissionableRefundCents = lockedRefund.commissionableAmount ?? lockedRefund.amount
        await applyCommissionRefundAdjustment(tx, lockedRefund.orderId, lockedRefund.id, lockedRefund.amount, request.user.sub, commissionableRefundCents)
        await recoverInviteRewardForRefund(tx, { orderType: 'rental', orderId: lockedRefund.orderId, orderNo: lockedRefund.orderNo, refundReference: lockedRefund.refundNo, refundAmountCents: lockedRefund.amount, paidAmountCents: lockedRefund.payment.amount, actorId: request.user.sub })
        await tx.paymentRefund.update({ where: { id: lockedRefund.id }, data: { commissionReviewStatus: 'applied' } })

        await tx.orderStatusLog.create({
          data: {
            orderId: lockedRefund.orderId,
            status: fullyRefunded ? 'refunded' : 'paid',
            message: fullyRefunded
              ? `Payment refund ${lockedRefund.refundNo} approved`
              : `Payment partial refund ${lockedRefund.refundNo} approved`
          }
        })

        await createFinancialPosting(tx, {
          postingType: 'refund_wallet',
          direction: 'outbound',
          amount: lockedRefund.amount,
          accountId: lockedRefund.accountId,
          orderId: lockedRefund.orderId,
          orderNo: lockedRefund.orderNo,
          relatedType: 'payment_refund',
          relatedId: lockedRefund.id,
          channel: 'wallet',
          channelTransactionNo: walletResult.transaction.id,
          idempotencyKey: `payment_refund:${lockedRefund.id}:posted`,
          description: `Payment refund ${lockedRefund.refundNo} wallet posting`,
          metadata: {
            refundNo: lockedRefund.refundNo,
            paymentNo: lockedRefund.paymentNo,
            walletTransactionId: walletResult.transaction.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        const approved = await tx.paymentRefund.update({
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

        await writeFinanceAuditLog(tx, {
          action: 'finance.refund.approve',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'payment_refund',
          targetId: lockedRefund.id,
          reason: body.remark,
          before: toRefundPayload(refund) as Prisma.InputJsonValue,
          after: toRefundPayload(approved) as Prisma.InputJsonValue,
          metadata: {
            refundNo: lockedRefund.refundNo,
            paymentNo: lockedRefund.paymentNo,
            orderNo: lockedRefund.orderNo,
            walletTransactionId: walletResult.transaction.id,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
        })

        return approved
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
      const expectedSecondConfirmText =
        body.action === 'deduct'
          ? FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
          : FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      if (body.secondConfirmText !== expectedSecondConfirmText) {
        throw createHttpError(400, 'finance guarantee second confirmation mismatch')
      }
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

        const walletFreeze = await tx.walletFreezeLedger.findFirst({
          where: {
            accountId: existing.accountId,
            relatedType: 'order_guarantee_ledger',
            relatedId: id
          }
        })
        if (!walletFreeze) {
          throw createHttpError(409, 'guarantee wallet freeze ledger not found')
        }
        if (amount > walletFreeze.remainingAmount) {
          throw createHttpError(409, 'guarantee action amount exceeds wallet freeze amount')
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

        let walletTransaction: Awaited<ReturnType<typeof createWalletTransaction>> | null = null
        if (body.action === 'deduct') {
          const account = await tx.account.findUnique({
            where: { id: existing.accountId },
            select: { balance: true }
          })
          if (!account) {
            throw createHttpError(404, 'user not found')
          }
          if (account.balance < amount) {
            throw createHttpError(409, 'wallet balance is lower than guarantee deduction amount')
          }
          const balanceAfter = account.balance - amount
          await tx.account.update({
            where: { id: existing.accountId },
            data: {
              balance: {
                decrement: amount
              }
            }
          })
          walletTransaction = await createWalletTransaction(tx, {
            accountId: existing.accountId,
            type: 'EXPENSE',
            source: 'GUARANTEE_DEDUCTION',
            status: 'success',
            amount,
            balanceAfter,
            description: `Guarantee deduction ${existing.guaranteeNo}`,
            relatedType: 'order_guarantee_ledger',
            relatedId: existing.id
          })
        }

        const nextFreezeRemainingAmount = walletFreeze.remainingAmount - amount
        const updatedWalletFreeze = await tx.walletFreezeLedger.update({
          where: { id: walletFreeze.id },
          data: {
            status: nextFreezeRemainingAmount > 0 ? 'active' : body.action === 'deduct' ? 'deducted' : 'released',
            remainingAmount: nextFreezeRemainingAmount,
            deductedAmount: body.action === 'deduct' ? walletFreeze.deductedAmount + amount : walletFreeze.deductedAmount,
            releasedAmount: body.action === 'release' ? walletFreeze.releasedAmount + amount : walletFreeze.releasedAmount,
            deductReason: body.action === 'deduct' ? body.remark ?? null : walletFreeze.deductReason,
            releaseReason: body.action === 'release' ? body.remark ?? null : walletFreeze.releaseReason,
            operatedAt: new Date(),
            operatedById: request.user.sub
          }
        })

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

        await createFinancialPosting(tx, {
          postingType: body.action === 'deduct' ? 'guarantee_deduct' : 'guarantee_release',
          direction: body.action === 'deduct' ? 'outbound' : 'release',
          amount,
          accountId: existing.accountId,
          orderId: existing.orderId,
          orderNo: existing.orderNo,
          relatedType: 'order_guarantee_ledger',
          relatedId: existing.id,
          channel: body.action === 'deduct' ? 'wallet' : 'wallet_freeze',
          channelTransactionNo: body.action === 'deduct' ? walletTransaction?.id ?? null : updatedWalletFreeze.freezeNo,
          idempotencyKey: `order_guarantee_ledger:${existing.id}:${body.action}:${amount}`,
          description: `Guarantee ${existing.guaranteeNo} ${body.action}`,
          metadata: {
            guaranteeNo: existing.guaranteeNo,
            action: body.action,
            walletFreezeLedgerId: updatedWalletFreeze.id,
            walletTransactionId: walletTransaction?.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
          } as Prisma.InputJsonValue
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
            actionAmount: body.amount,
            walletFreezeLedgerId: updatedWalletFreeze.id,
            walletTransactionId: walletTransaction?.id ?? null,
            highRiskSecondConfirm: true,
            secondConfirmText: body.secondConfirmText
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

  app.get('/v1/finance/invite-reward-recoveries', { preHandler: [app.authenticate] }, async (request) => {
    await ensurePcAdminUser(request)
    const query = z.object({ status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([
      app.prisma.inviteRewardRecovery.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { rewardLedger: { select: { inviterAccountId: true, invitedAccountId: true } } } }),
      app.prisma.inviteRewardRecovery.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })

  app.post('/v1/finance/invite-reward-recoveries/:id/recover', { preHandler: [app.authenticate] }, async (request) => {
    await ensurePcAdminUser(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(tx => retryInviteRewardRecovery(tx, id, request.user.sub))
    return success(result)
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
      ...(createdAt
        ? {
            OR: [
              {
                paidAt: createdAt
              },
              {
                paidAt: null,
                createdAt
              }
            ]
          }
        : {})
    }
    const refundWhere: Prisma.PaymentRefundWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderNo ? { orderNo: { contains: query.orderNo } } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt
        ? {
            OR: [
              {
                reviewedAt: createdAt
              },
              {
                reviewedAt: null,
                createdAt
              }
            ]
          }
        : {})
    }
    const walletWhere: Prisma.WalletTransactionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(createdAt ? { createdAt } : {})
    }
    const [payments, refunds, walletTransactions, financialPostings] = await Promise.all([
      app.prisma.payment.findMany({
        where: paymentWhere,
        include: paymentInclude,
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.paymentRefund.findMany({
        where: refundWhere,
        include: refundInclude,
        orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      app.prisma.walletTransaction.findMany({
        where: walletWhere,
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500
      }),
      listFinancialPostingsForReconciliation(app.prisma, {
        status: query.status,
        orderNo: query.orderNo,
        accountId: query.accountId,
        from,
        to
      })
    ])

    const paymentRows = payments.map((payment) => ({
      category: 'payment',
      paymentNo: payment.paymentNo,
      refundId: '',
      refundNo: '',
      orderNo: payment.orderNo,
      accountId: payment.order.accountId,
      source: payment.paymentMethod,
      status: payment.status,
      amount: centsToYuan(payment.amount),
      occurredAt: (payment.paidAt ?? payment.createdAt).toISOString(),
      description: `payment ${payment.paymentNo}`
    }))
    const refundRows = refunds.map((refund) => ({
      category: 'refund',
      paymentNo: refund.paymentNo,
      refundId: refund.id,
      refundNo: refund.refundNo,
      orderNo: refund.orderNo,
      accountId: refund.accountId,
      source: 'REFUND',
      status: refund.status,
      amount: centsToYuan(refund.amount),
      occurredAt: (refund.reviewedAt ?? refund.createdAt).toISOString(),
      description: refund.reason
    }))
    const walletRows = walletTransactions.map((transaction) => ({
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
    }))
    const postingRows = financialPostings.map((posting) => ({
      category: 'financial_posting',
      paymentNo: '',
      refundId: posting.relatedType === 'payment_refund' ? posting.relatedId : '',
      refundNo: '',
      postingNo: posting.postingNo,
      postingType: posting.postingType,
      direction: posting.direction,
      orderNo: posting.orderNo,
      accountId: posting.accountId,
      source: posting.channel,
      status: posting.status,
      amount: centsToYuan(posting.amount),
      debitAccountCode: posting.debitAccountCode,
      debitAccountName: posting.debitAccountName,
      creditAccountCode: posting.creditAccountCode,
      creditAccountName: posting.creditAccountName,
      relatedType: posting.relatedType,
      relatedId: posting.relatedId,
      occurredAt: posting.occurredAt.toISOString(),
      description: posting.description
    }))
    const rows = [...paymentRows, ...refundRows, ...walletRows, ...postingRows]
    const summary = {
      paymentCount: payments.length,
      refundCount: refunds.length,
      walletTransactionCount: walletTransactions.length,
      financialPostingCount: financialPostings.length,
      paymentAmount: centsToYuan(payments.reduce((sum, payment) => sum + payment.amount, 0)),
      refundAmount: centsToYuan(refunds.reduce((sum, refund) => sum + refund.amount, 0)),
      postingAmount: centsToYuan(financialPostings.reduce((sum, posting) => sum + posting.amount, 0)),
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
    }
    const csvText = buildCsv(rows)
    const generatedAt = new Date()
    const file = await app.prisma.reconciliationFile.create({
      data: {
        fileNo: generateReconciliationFileNo(),
        scope: 'finance',
        fileName: `finance-reconciliation-${generatedAt.toISOString().slice(0, 10)}.csv`,
        contentType: 'text/csv; charset=utf-8',
        query: query as Prisma.InputJsonValue,
        summary: summary as Prisma.InputJsonValue,
        rowCount: rows.length,
        byteSize: Buffer.byteLength(csvText, 'utf8'),
        csvText
      }
    })

    return success({
      generatedAt: generatedAt.toISOString(),
      range: {
        from: toIsoString(from),
        to: toIsoString(to)
      },
      summary,
      rows,
      csvText,
      file: toReconciliationFilePayload(file)
    })
  })

  app.post('/v1/finance/reconciliation/channel-diffs', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = channelReconciliationDiffSchema.parse(request.body)
    let internalCsv = body.internalCsv ?? ''
    let internalFileName = body.internalFileName ?? ''
    let internalFileId = body.internalFileId ?? null

    if (body.internalFileId) {
      const internalFile = await app.prisma.reconciliationFile.findUnique({
        where: {
          id: body.internalFileId
        }
      })

      if (!internalFile || internalFile.scope !== 'finance') {
        throw createHttpError(404, 'internal reconciliation file not found')
      }

      internalCsv = internalFile.csvText
      internalFileName = internalFile.fileName
      internalFileId = internalFile.id
    }

    const diff = buildChannelReconciliationDiff({
      internalCsv,
      channelCsv: body.channelStatementCsv,
      channel: body.provider
    })

    const stored = await app.prisma.$transaction(async (tx) => {
      const batch = await tx.channelReconciliationBatch.create({
        data: {
          batchNo: generateReconciliationDiffBatchNo(),
          provider: body.provider,
          status: diff.summary.totalDifferenceCount > 0 ? 'pending_review' : 'matched',
          internalFileId,
          internalFileName,
          channelStatementFileName: body.channelStatementFileName,
          summary: diff.summary as Prisma.InputJsonValue,
          createdById: request.user.sub
        }
      })

      if (diff.differences.length > 0) {
        await tx.channelReconciliationDifference.createMany({
          data: diff.differences.map((difference) => ({
            batchId: batch.id,
            differenceType: difference.type,
            transactionId: difference.transactionId,
            internalAmount: typeof difference.internalAmountCents === 'number' ? difference.internalAmountCents : null,
            channelAmount: typeof difference.channelAmountCents === 'number' ? difference.channelAmountCents : null,
            internalStatus: difference.internalStatus ?? null,
            channelStatus: difference.channelStatus ?? null,
            channelRowCount: difference.channelRowCount ?? null,
            reviewAction: difference.reviewAction,
            status: 'pending_review',
            metadata: {
              internalAmount: difference.internalAmount ?? null,
              channelAmount: difference.channelAmount ?? null
            }
          }))
        })
      }

      const differences = await tx.channelReconciliationDifference.findMany({
        where: {
          batchId: batch.id
        },
        orderBy: [
          {
            createdAt: 'asc'
          },
          {
            id: 'asc'
          }
        ]
      })

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.import',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_batch',
        targetId: batch.id,
        after: {
          batchNo: batch.batchNo,
          provider: batch.provider,
          summary: diff.summary,
          differenceCount: differences.length
        },
        metadata: {
          internalFileId,
          internalFileName,
          channelStatementFileName: body.channelStatementFileName
        }
      })

      return {
        batch: {
          ...batch,
          differences
        },
        differences
      }
    })

    return success({
      batch: toChannelReconciliationBatchPayload(stored.batch),
      summary: diff.summary,
      differences: stored.differences.map(toChannelReconciliationDifferencePayload)
    })
  })

  app.patch('/v1/finance/reconciliation/channel-differences/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = channelReconciliationDifferenceParamsSchema.parse(request.params)
    const body = reviewChannelReconciliationDifferenceSchema.parse(request.body)
    const nextStatus = body.action === 'resolve' ? 'resolved' : 'ignored'

    const stored = await app.prisma.$transaction(async (tx) => {
      const existing = await tx.channelReconciliationDifference.findUnique({
        where: {
          id
        },
        include: {
          batch: true
        }
      })

      if (!existing) {
        throw createHttpError(404, 'channel reconciliation difference not found')
      }
      if (existing.status !== 'pending_review') {
        throw createHttpError(409, 'channel reconciliation difference already reviewed')
      }

      const reviewedAt = new Date()
      const difference = await tx.channelReconciliationDifference.update({
        where: {
          id
        },
        data: {
          status: nextStatus,
          reviewRemark: body.remark,
          reviewedById: request.user.sub,
          reviewedAt
        }
      })

      const pendingDifferenceCount = await tx.channelReconciliationDifference.count({
        where: {
          batchId: existing.batchId,
          status: 'pending_review'
        }
      })
      const batchStatus = pendingDifferenceCount === 0 ? 'resolved' : 'partially_resolved'
      const batch = await tx.channelReconciliationBatch.update({
        where: {
          id: existing.batchId
        },
        data: {
          status: batchStatus
        },
        include: {
          _count: {
            select: {
              differences: true
            }
          }
        }
      })

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.review',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_difference',
        targetId: difference.id,
        reason: body.remark,
        before: {
          status: existing.status,
          reviewRemark: existing.reviewRemark,
          reviewedById: existing.reviewedById,
          reviewedAt: existing.reviewedAt?.toISOString() ?? null
        },
        after: {
          status: difference.status,
          reviewRemark: difference.reviewRemark,
          reviewedById: difference.reviewedById,
          reviewedAt: difference.reviewedAt?.toISOString() ?? null,
          batchStatus
        },
        metadata: {
          batchId: batch.id,
          batchNo: batch.batchNo,
          provider: batch.provider,
          action: body.action,
          pendingDifferenceCount
        }
      })

      return {
        batch: {
          ...batch,
          pendingDifferenceCount
        },
        difference
      }
    })

    return success({
      batch: toChannelReconciliationBatchPayload(stored.batch),
      difference: toChannelReconciliationDifferencePayload(stored.difference)
    })
  })

  app.post('/v1/finance/reconciliation/channel-differences/:id/adjustment', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = channelReconciliationDifferenceParamsSchema.parse(request.params)
    const body = channelReconciliationAdjustmentSchema.parse(request.body)
    if (body.secondConfirmText !== CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT) {
      throw createHttpError(400, 'channel reconciliation adjustment second confirmation mismatch')
    }

    const stored = await app.prisma.$transaction(async (tx) => {
      const existing = await tx.channelReconciliationDifference.findUnique({
        where: {
          id
        },
        include: {
          batch: true
        }
      })

      if (!existing) {
        throw createHttpError(404, 'channel reconciliation difference not found')
      }
      if (existing.status !== 'resolved') {
        throw createHttpError(409, 'channel reconciliation difference must be resolved before adjustment')
      }
      if (existing.adjustmentPostingId || existing.adjustmentPostingNo) {
        throw createHttpError(409, 'channel reconciliation difference already adjusted')
      }

      const amount = resolveChannelDifferenceAdjustmentAmount(existing)
      if (amount <= 0) {
        throw createHttpError(409, 'channel reconciliation adjustment amount must be positive')
      }

      const posting = await createFinancialPosting(tx, {
        postingType: 'channel_reconciliation_adjustment',
        direction: 'adjustment',
        amount,
        relatedType: 'channel_reconciliation_difference',
        relatedId: existing.id,
        channel: existing.batch.provider,
        channelTransactionNo: existing.transactionId,
        idempotencyKey: `channel_reconciliation_difference:${existing.id}:adjustment`,
        description: `渠道对账差异调整 ${existing.transactionId}`,
        metadata: {
          batchId: existing.batchId,
          batchNo: existing.batch.batchNo,
          provider: existing.batch.provider,
          differenceType: existing.differenceType,
          transactionId: existing.transactionId,
          internalAmount: existing.internalAmount,
          channelAmount: existing.channelAmount,
          reviewRemark: existing.reviewRemark,
          adjustmentRemark: body.remark
        }
      })

      if (!posting) {
        throw createHttpError(409, 'channel reconciliation adjustment posting failed')
      }

      const adjustedAt = new Date()
      const difference = await tx.channelReconciliationDifference.update({
        where: {
          id: existing.id
        },
        data: {
          adjustmentPostingId: posting.id,
          adjustmentPostingNo: posting.postingNo,
          adjustmentRemark: body.remark,
          adjustedById: request.user.sub,
          adjustedAt
        }
      })

      const postingRows = await tx.financialPostingLedger.findMany({
        where: {
          id: posting.id
        },
        take: 1
      })
      const postingRecord = postingRows[0]
      if (!postingRecord) {
        throw createHttpError(409, 'channel reconciliation adjustment posting not found')
      }

      await writeFinanceAuditLog(tx, {
        action: 'finance.reconciliation.channel_diff.adjustment',
        actorId: request.user.sub,
        actorPhone: request.user.phone,
        targetType: 'channel_reconciliation_difference',
        targetId: difference.id,
        reason: body.remark,
        before: {
          status: existing.status,
          adjustmentPostingId: existing.adjustmentPostingId,
          adjustmentPostingNo: existing.adjustmentPostingNo,
          adjustmentRemark: existing.adjustmentRemark,
          adjustedById: existing.adjustedById,
          adjustedAt: existing.adjustedAt?.toISOString() ?? null
        },
        after: {
          status: difference.status,
          adjustmentPostingId: difference.adjustmentPostingId,
          adjustmentPostingNo: difference.adjustmentPostingNo,
          adjustmentRemark: difference.adjustmentRemark,
          adjustedById: difference.adjustedById,
          adjustedAt: difference.adjustedAt?.toISOString() ?? null,
          postingType: postingRecord.postingType,
          amount: postingRecord.amount
        },
        metadata: {
          batchId: existing.batchId,
          batchNo: existing.batch.batchNo,
          provider: existing.batch.provider,
          differenceType: existing.differenceType,
          transactionId: existing.transactionId,
          idempotencyKey: `channel_reconciliation_difference:${existing.id}:adjustment`,
          highRiskSecondConfirm: true,
          secondConfirmText: body.secondConfirmText
        }
      })

      return {
        difference,
        posting: postingRecord
      }
    })

    return success({
      difference: toChannelReconciliationDifferencePayload(stored.difference),
      posting: toFinancialPostingPayload(stored.posting)
    })
  })

  app.get('/v1/finance/reconciliation/files/:id/download', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const file = await app.prisma.reconciliationFile.findUnique({
      where: { id }
    })

    if (!file || file.scope !== 'finance') {
      throw createHttpError(404, 'reconciliation file not found')
    }

    reply
      .header('content-type', file.contentType)
      .header('content-disposition', `attachment; filename="${file.fileName}"`)
      .send(file.csvText)
  })

  app.post('/v1/finance/channel-callback-jobs/:id/retry', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = channelCallbackJobParamsSchema.parse(request.params)
    const result = await retryChannelCallbackJob(app.prisma, {
      jobId: id,
      operatorId: request.user.sub
    })

    return success({
      id: result.settlement.id,
      status: result.settlement.status,
      paidAmount: result.settlement.paidAmount === null ? null : centsToYuan(result.settlement.paidAmount),
      paymentReferenceNo: result.settlement.paymentReferenceNo ?? '',
      channelCallback: {
        jobId: result.job.id,
        processingStatus: result.job.processingStatus,
        signatureStatus: result.job.signatureStatus,
        idempotentReplay: result.idempotentReplay
      }
    })
  })
}
