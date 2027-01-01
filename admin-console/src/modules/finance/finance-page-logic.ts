import type { AdminFinanceGuaranteeListPayload, AdminFinanceGuaranteeRecord, AdminFinanceInviteRewardListPayload, AdminFinanceChannelReconciliationDiffPayload, AdminFinanceChannelReconciliationDifference, AdminFinanceOperatingReportChannelSettlementRecord, AdminFinanceOperatingReportCityRecord, AdminFinanceOperatingReportIncidentTypeRecord, AdminFinanceOperatingReportOwnerIncomeRecord, AdminFinanceOperatingReportPayload, AdminFinanceOperatingReportStore, AdminFinanceOperatingReportTaxReadiness, AdminFinancePaymentDetailPayload, AdminFinancePaymentListPayload, AdminFinancePaymentRecord, AdminFinanceReconciliationExportPayload, AdminFinanceReconciliationRow, AdminFinanceRefundListPayload, AdminFinanceRefundRecord, AdminWalletTransactionListPayload, AdminWalletTransactionRecord } from '@/api/types/finance'

const reconciliationCategoryLabels = new Map([['payment', '支付单'], ['refund', '退款单'], ['wallet_transaction', '钱包流水'], ['financial_posting', '总账分录']])
const reconciliationSourceLabels = new Map([
  ['balance', '钱包余额'], ['wechat', '微信支付'], ['alipay', '支付宝'], ['bank_transfer', '银行转账'],
  ['manual_review', '人工审核'], ['refund', '退款'], ['recharge', '钱包充值'], ['recharge_admin', '后台充值'],
  ['recharge_refund', '充值退款'], ['recharge_reversal', '充值冲正'], ['order_payment', '订单支付'],
  ['incident_compensation', '异常钱包赔付'], ['commission', '分润入账'], ['invite_reward', '邀请奖励'], ['invite_reward_recovery', '邀请奖励追回'], ['withdraw', '钱包提现'],
  ['insurance_channel', '保险渠道'], ['wallet', '钱包'], ['manual', '人工处理']
])
const reconciliationPostingLabels = new Map([
  ['refund_wallet', '钱包退款'], ['refund_channel', '渠道退款'], ['guarantee_freeze', '保证金冻结'],
  ['guarantee_deduct', '保证金扣减'], ['guarantee_release', '保证金释放'], ['incident_wallet_compensation', '异常钱包赔付'],
  ['insurance_claim', '保险理赔'], ['vendor_payment', '供应商付款'], ['invite_reward_settlement', '邀请奖励结算'],
  ['channel_reconciliation_adjustment', '渠道对账调整']
])
const reconciliationDifferenceLabels = new Map([
  ['duplicate_channel_transaction', '渠道交易重复'], ['amount_mismatch', '金额不一致'],
  ['internal_missing', '内部缺少交易'], ['channel_missing', '渠道缺少交易']
])

export function getReconciliationDifferenceText(value?: string) {
  return reconciliationDifferenceLabels.get(value?.trim().toLowerCase() ?? '') ?? '差异类型待核查'
}

export function getReconciliationCategoryText(value?: string) {
  return reconciliationCategoryLabels.get(value?.trim().toLowerCase() ?? '') ?? '类别待核查'
}

export function getReconciliationSourceText(value?: string) {
  return reconciliationSourceLabels.get(value?.trim().toLowerCase() ?? '') ?? '渠道待核查'
}

export function getInviteRewardSourceText(value?: string) {
  switch (value?.trim().toLowerCase()) {
    case 'register': return '注册奖励'
    case 'first_order_completed': return '首单完成奖励'
    default: return '来源待核查'
  }
}

export function getFinanceWalletSourceText(value?: string) {
  return reconciliationSourceLabels.get(value?.trim().toLowerCase() ?? '') ?? '来源待核查'
}

export function getReconciliationPostingText(value?: string) {
  const code = value?.trim().toLowerCase()
  return code ? reconciliationPostingLabels.get(code) ?? '总账类型待核查' : '—'
}
import type { AdminInviteRewardRecord, AdminShareInviteAccount } from '@/api/types/marketing'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>
type PermissionSet = ReadonlySet<string>

export const CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT = '确认生成渠道对账调整凭证'
export const FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT = '确认创建退款单'
export const FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT = '确认通过退款审核'
export const FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT = '确认驳回退款审核'
export const FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT = '确认冻结保证金'
export const FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT = '确认扣减保证金'
export const FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT = '确认释放保证金'

function buildForbiddenAction(actionCode: string, message: string) {
  return {
    status: 'forbidden',
    actionCode,
    message
  } as const
}

function checkActionPermission(permissionSet: PermissionSet | undefined, actionCode: string, message: string) {
  return permissionSet && !permissionSet.has(actionCode) ? buildForbiddenAction(actionCode, message) : null
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeOptionalString(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeAction(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'approve' || normalized === 'reject' ? normalized : ''
}

function normalizeGuaranteeType(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'rental_deposit' || normalized === 'violation_deposit' ? normalized : ''
}

function normalizeGuaranteeAction(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'release' || normalized === 'deduct' ? normalized : ''
}

function normalizeRewardType(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || 'cash'
}

function normalizeShareInviteAccount(value: unknown): AdminShareInviteAccount | null {
  if (!isRecord(value)) {
    return null
  }

  return {
    id: normalizeString(value.id),
    phone: normalizeString(value.phone),
    nickname: normalizeString(value.nickname),
    avatar: normalizeString(value.avatar) || null,
    inviteCode: normalizeString(value.inviteCode) || null
  }
}

export function evaluateFinanceLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizePagination(value: unknown, fallback: PaginationPayload, count: number): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, count),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

function normalizeRecord(value: unknown) {
  return isRecord(value) ? value : {}
}

function normalizePaymentPayload(value: unknown): AdminFinancePaymentRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    paymentNo: normalizeString(source.paymentNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    paymentMethod: normalizeString(source.paymentMethod),
    status: normalizeString(source.status),
    amount: normalizeNumber(source.amount),
    paidAt: normalizeString(source.paidAt),
    customer: normalizeRecord(source.customer),
    order: normalizeRecord(source.order),
    vehicle: normalizeRecord(source.vehicle),
    proofSummary: normalizeRecord(source.proofSummary),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeFinanceRefundPayload(value: unknown): AdminFinanceRefundRecord {
  const source = isRecord(value) ? value : {}

  return {
    canRecoverLateReceipt: source.canRecoverLateReceipt === true,
    id: normalizeString(source.id),
    refundNo: normalizeString(source.refundNo),
    paymentId: normalizeString(source.paymentId),
    paymentNo: normalizeString(source.paymentNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    amount: normalizeNumber(source.amount),
    ...(Array.isArray(source.feeItems) && source.feeItems.length ? { feeItems: source.feeItems } : {}),
    reason: normalizeString(source.reason),
    status: normalizeString(source.status),
    provider: normalizeString(source.provider) || null,
    reviewRemark: normalizeString(source.reviewRemark),
    reviewedAt: normalizeString(source.reviewedAt),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    payment: normalizeRecord(source.payment),
    order: normalizeRecord(source.order),
    customer: normalizeRecord(source.customer),
    reviewer: isRecord(source.reviewer) ? source.reviewer : null,
    walletTransaction: isRecord(source.walletTransaction) ? source.walletTransaction : null
  }
}

export function canQueryFinanceRefund(refund: AdminFinanceRefundRecord) {
  return Boolean(refund.id) && ['wechat', 'alipay'].includes(refund.provider ?? '') && ['processing', 'failed'].includes(refund.status)
}

function normalizeWalletTransactionPayload(value: unknown): AdminWalletTransactionRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    accountId: normalizeString(source.accountId),
    type: normalizeString(source.type),
    source: normalizeString(source.source),
    status: normalizeString(source.status),
    amount: normalizeNumber(source.amount),
    balanceAfter: normalizeNumber(source.balanceAfter),
    description: normalizeString(source.description),
    relatedType: normalizeString(source.relatedType),
    relatedId: normalizeString(source.relatedId),
    account: normalizeRecord(source.account),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

function normalizeGuaranteePayload(value: unknown): AdminFinanceGuaranteeRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    guaranteeNo: normalizeString(source.guaranteeNo),
    orderId: normalizeString(source.orderId),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    guaranteeType: normalizeString(source.guaranteeType),
    status: normalizeString(source.status),
    amount: normalizeNumber(source.amount),
    frozenAmount: normalizeNumber(source.frozenAmount),
    deductedAmount: normalizeNumber(source.deductedAmount),
    releasedAmount: normalizeNumber(source.releasedAmount),
    reason: normalizeString(source.reason),
    operationRemark: normalizeString(source.operationRemark),
    operatedAt: normalizeString(source.operatedAt),
    operatedById: normalizeString(source.operatedById),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    order: normalizeRecord(source.order),
    customer: normalizeRecord(source.customer),
    operator: isRecord(source.operator) ? source.operator : null
    , refunds: Array.isArray(source.refunds) ? source.refunds.map((item) => {
      const refund = isRecord(item) ? item : {}
      return {
        id: normalizeString(refund.id), refundNo: normalizeString(refund.refundNo), paymentNo: normalizeString(refund.paymentNo),
        provider: normalizeString(refund.provider), amount: normalizeNumber(refund.amount), reason: normalizeString(refund.reason),
        status: normalizeString(refund.status), reviewedAt: normalizeString(refund.reviewedAt), reviewedById: normalizeString(refund.reviewedById),
        channelRefundNo: normalizeString(refund.channelRefundNo), failureMessage: normalizeString(refund.failureMessage),
        submittedAt: normalizeString(refund.submittedAt), succeededAt: normalizeString(refund.succeededAt), createdAt: normalizeString(refund.createdAt)
      }
    }).filter((item) => Boolean(item.id)) : []
  }
}

function normalizeInviteRewardPayload(value: unknown): AdminInviteRewardRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    inviterAccountId: normalizeString(source.inviterAccountId),
    invitedAccountId: normalizeString(source.invitedAccountId),
    rewardAmount: normalizeNumber(source.rewardAmount),
    rewardStatus: normalizeString(source.rewardStatus),
    rewardSource: normalizeString(source.rewardSource),
    rewardType: normalizeRewardType(source.rewardType),
    ruleId: normalizeString(source.ruleId) || null,
    couponId: normalizeString(source.couponId) || null,
    orderId: normalizeString(source.orderId) || null,
    orderNo: normalizeString(source.orderNo) || null,
    settledAt: normalizeString(source.settledAt) || null,
    riskStatus: normalizeString(source.riskStatus) || 'clear',
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    inviter: normalizeShareInviteAccount(source.inviter),
    invited: normalizeShareInviteAccount(source.invited),
    walletTransaction: isRecord(source.walletTransaction) ? source.walletTransaction : null
  }
}

function normalizeReconciliationRowPayload(value: unknown): AdminFinanceReconciliationRow {
  const source = isRecord(value) ? value : {}

  return {
    category: normalizeString(source.category),
    paymentNo: normalizeString(source.paymentNo),
    refundId: normalizeString(source.refundId),
    refundNo: normalizeString(source.refundNo),
    orderNo: normalizeString(source.orderNo),
    accountId: normalizeString(source.accountId),
    source: normalizeString(source.source),
    status: normalizeString(source.status),
    amount: normalizeNumber(source.amount),
    postingNo: normalizeString(source.postingNo),
    postingType: normalizeString(source.postingType),
    direction: normalizeString(source.direction),
    debitAccountCode: normalizeString(source.debitAccountCode),
    debitAccountName: normalizeString(source.debitAccountName),
    creditAccountCode: normalizeString(source.creditAccountCode),
    creditAccountName: normalizeString(source.creditAccountName),
    occurredAt: normalizeString(source.occurredAt),
    description: normalizeString(source.description),
    relatedType: normalizeString(source.relatedType),
    relatedId: normalizeString(source.relatedId)
  }
}

function normalizeReconciliationFilePayload(value: unknown) {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    fileNo: normalizeString(value.fileNo),
    fileName: normalizeString(value.fileName),
    contentType: normalizeString(value.contentType),
    byteSize: normalizeNonNegativeInteger(value.byteSize, 0),
    rowCount: normalizeNonNegativeInteger(value.rowCount, 0),
    downloadUrl: normalizeString(value.downloadUrl),
    createdAt: normalizeString(value.createdAt)
  }
}

function normalizeChannelReconciliationDiffBatchPayload(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    batchNo: normalizeString(source.batchNo),
    provider: normalizeString(source.provider),
    status: normalizeString(source.status),
    internalFileId: normalizeString(source.internalFileId) || null,
    internalFileName: normalizeString(source.internalFileName) || null,
    channelStatementFileName: normalizeString(source.channelStatementFileName),
    differenceCount: normalizeNonNegativeInteger(source.differenceCount, 0),
    pendingDifferenceCount: normalizeNonNegativeInteger(source.pendingDifferenceCount, 0),
    createdAt: normalizeString(source.createdAt)
  }
}

function normalizeChannelReconciliationDifferencePayload(value: unknown): AdminFinanceChannelReconciliationDifference {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    type: normalizeString(source.type),
    transactionId: normalizeString(source.transactionId),
    internalAmount: source.internalAmount === null ? null : normalizeNumber(source.internalAmount),
    channelAmount: source.channelAmount === null ? null : normalizeNumber(source.channelAmount),
    internalStatus: normalizeString(source.internalStatus) || null,
    channelStatus: normalizeString(source.channelStatus) || null,
    channelRowCount: source.channelRowCount === null ? null : normalizeNonNegativeInteger(source.channelRowCount, 0),
    reviewAction: normalizeString(source.reviewAction),
    reviewRemark: normalizeString(source.reviewRemark) || null,
    reviewedById: normalizeString(source.reviewedById) || null,
    reviewedAt: normalizeString(source.reviewedAt) || null,
    adjustmentPostingId: normalizeString(source.adjustmentPostingId) || null,
    adjustmentPostingNo: normalizeString(source.adjustmentPostingNo) || null,
    adjustmentRemark: normalizeString(source.adjustmentRemark) || null,
    adjustedById: normalizeString(source.adjustedById) || null,
    adjustedAt: normalizeString(source.adjustedAt) || null,
    status: normalizeString(source.status)
  }
}

function normalizeChannelReconciliationDiffSummary(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    internalCount: normalizeNumber(source.internalCount),
    channelCount: normalizeNumber(source.channelCount),
    matchedCount: normalizeNumber(source.matchedCount),
    amountMismatchCount: normalizeNumber(source.amountMismatchCount),
    internalMissingCount: normalizeNumber(source.internalMissingCount),
    channelMissingCount: normalizeNumber(source.channelMissingCount),
    duplicateChannelTransactionCount: normalizeNumber(source.duplicateChannelTransactionCount),
    totalDifferenceCount: normalizeNumber(source.totalDifferenceCount)
  }
}

function normalizeFinanceOperatingSummary(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    storeCount: normalizeNumber(source.storeCount),
    orderCount: normalizeNumber(source.orderCount),
    paymentCount: normalizeNumber(source.paymentCount),
    refundCount: normalizeNumber(source.refundCount),
    grossRevenue: normalizeNumber(source.grossRevenue),
    refundAmount: normalizeNumber(source.refundAmount),
    netRevenue: normalizeNumber(source.netRevenue),
    ownerIncome: normalizeNumber(source.ownerIncome),
    platformGrossMargin: normalizeNumber(source.platformGrossMargin),
    grossMarginRate: normalizeNumber(source.grossMarginRate),
    channelCount: normalizeNumber(source.channelCount),
    totalOrderCount: normalizeNumber(source.totalOrderCount),
    cancelledOrderCount: normalizeNumber(source.cancelledOrderCount),
    cancellationRate: normalizeNumber(source.cancellationRate),
    incidentCount: normalizeNumber(source.incidentCount),
    incidentOrderCount: normalizeNumber(source.incidentOrderCount),
    incidentRate: normalizeNumber(source.incidentRate),
    accidentIncidentCount: normalizeNumber(source.accidentIncidentCount),
    accidentOrderCount: normalizeNumber(source.accidentOrderCount),
    accidentRate: normalizeNumber(source.accidentRate),
    taxReadiness: normalizeOperatingTaxReadinessPayload(source.taxReadiness)
  }
}

function normalizeOperatingChannelSettlementPayload(value: unknown): AdminFinanceOperatingReportChannelSettlementRecord {
  const source = isRecord(value) ? value : {}

  return {
    channel: normalizeString(source.channel),
    paymentCount: normalizeNumber(source.paymentCount),
    refundCount: normalizeNumber(source.refundCount),
    grossRevenue: normalizeNumber(source.grossRevenue),
    refundAmount: normalizeNumber(source.refundAmount),
    netRevenue: normalizeNumber(source.netRevenue)
  }
}

function normalizeOperatingTaxReadinessPayload(value: unknown): AdminFinanceOperatingReportTaxReadiness {
  const source = isRecord(value) ? value : {}

  return {
    expenseCount: normalizeNumber(source.expenseCount),
    approvedExpenseCount: normalizeNumber(source.approvedExpenseCount),
    expenseAmount: normalizeNumber(source.expenseAmount),
    expenseTaxAmount: normalizeNumber(source.expenseTaxAmount),
    validTaxExpenseCount: normalizeNumber(source.validTaxExpenseCount),
    invalidTaxExpenseCount: normalizeNumber(source.invalidTaxExpenseCount),
    uncheckedTaxExpenseCount: normalizeNumber(source.uncheckedTaxExpenseCount),
    notApplicableTaxExpenseCount: normalizeNumber(source.notApplicableTaxExpenseCount),
    invoiceMissingCount: normalizeNumber(source.invoiceMissingCount),
    vendorSettlementCount: normalizeNumber(source.vendorSettlementCount),
    pendingVendorSettlementCount: normalizeNumber(source.pendingVendorSettlementCount),
    vendorSettlementPayableAmount: normalizeNumber(source.vendorSettlementPayableAmount),
    vendorSettlementTaxAmount: normalizeNumber(source.vendorSettlementTaxAmount),
    requiredTaxExpenseCount: normalizeNumber(source.requiredTaxExpenseCount),
    readyExpenseCount: normalizeNumber(source.readyExpenseCount),
    missingTaxValidationCount: normalizeNumber(source.missingTaxValidationCount),
    ready: source.ready === true,
    missingItems: Array.isArray(source.missingItems)
      ? source.missingItems.map(normalizeString).filter(Boolean)
      : []
  }
}

function normalizeOperatingIncidentTypePayload(value: unknown): AdminFinanceOperatingReportIncidentTypeRecord {
  const source = isRecord(value) ? value : {}

  return {
    reportType: normalizeString(source.reportType),
    incidentCount: normalizeNumber(source.incidentCount),
    incidentOrderCount: normalizeNumber(source.incidentOrderCount)
  }
}

function normalizeOperatingStorePayload(value: unknown): AdminFinanceOperatingReportStore {
  const source = isRecord(value) ? value : {}
  const channelSettlementRecords = Array.isArray(source.channelSettlementRecords)
    ? source.channelSettlementRecords
        .map(normalizeOperatingChannelSettlementPayload)
        .filter((item) => Boolean(item.channel))
    : []
  return {
    ...normalizeFinanceOperatingSummary(source),
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    channelSettlementRecords,
    taxReadiness: normalizeOperatingTaxReadinessPayload(source.taxReadiness)
  }
}

function normalizeOperatingCityPayload(value: unknown): AdminFinanceOperatingReportCityRecord {
  const source = isRecord(value) ? value : {}
  const channelSettlementRecords = Array.isArray(source.channelSettlementRecords)
    ? source.channelSettlementRecords
        .map(normalizeOperatingChannelSettlementPayload)
        .filter((item) => Boolean(item.channel))
    : []

  return {
    ...normalizeFinanceOperatingSummary(source),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    channelSettlementRecords,
    taxReadiness: normalizeOperatingTaxReadinessPayload(source.taxReadiness)
  }
}

function normalizeOwnerIncomeRecordPayload(value: unknown): AdminFinanceOperatingReportOwnerIncomeRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    orderId: normalizeString(source.orderId) || undefined,
    orderNo: normalizeString(source.orderNo),
    vehicleId: normalizeString(source.vehicleId),
    vehicleName: normalizeString(source.vehicleName),
    licensePlate: normalizeString(source.licensePlate),
    storeId: normalizeString(source.storeId),
    storeName: normalizeString(source.storeName),
    ownerAccountId: normalizeString(source.ownerAccountId),
    ownerPhone: normalizeString(source.ownerPhone),
    ownerNickname: normalizeString(source.ownerNickname) || null,
    bindingId: normalizeString(source.bindingId),
    revenueSharePercent: normalizeNumber(source.revenueSharePercent),
    orderAmount: normalizeNumber(source.orderAmount),
    refundAmount: normalizeNumber(source.refundAmount),
    netAmount: normalizeNumber(source.netAmount),
    ownerIncome: normalizeNumber(source.ownerIncome),
    platformIncome: normalizeNumber(source.platformIncome),
    orderStatus: normalizeString(source.orderStatus),
    settleDate: normalizeString(source.settleDate)
  }
}

export function normalizeFinancePaymentListPayload(
  payload: Partial<AdminFinancePaymentListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const payments = Array.isArray(source.payments)
    ? source.payments.map(normalizePaymentPayload).filter((item) => Boolean(item.id))
    : []

  return {
    payments,
    pagination: normalizePagination(source.pagination, fallbackPagination, payments.length)
  }
}

export function normalizeFinanceRefundListPayload(
  payload: Partial<AdminFinanceRefundListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const refunds = Array.isArray(source.refunds)
    ? source.refunds.map(normalizeFinanceRefundPayload).filter((item) => Boolean(item.id))
    : []

  return {
    refunds,
    pagination: normalizePagination(source.pagination, fallbackPagination, refunds.length)
  }
}

export function normalizeWalletTransactionListPayload(
  payload: Partial<AdminWalletTransactionListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const transactions = Array.isArray(source.transactions)
    ? source.transactions.map(normalizeWalletTransactionPayload).filter((item) => Boolean(item.id))
    : []

  return {
    transactions,
    pagination: normalizePagination(source.pagination, fallbackPagination, transactions.length)
  }
}

export function normalizeFinanceGuaranteeListPayload(
  payload: Partial<AdminFinanceGuaranteeListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const guarantees = Array.isArray(source.guarantees)
    ? source.guarantees.map(normalizeGuaranteePayload).filter((item) => Boolean(item.id))
    : []

  return {
    guarantees,
    pagination: normalizePagination(source.pagination, fallbackPagination, guarantees.length)
  }
}

export function normalizeFinanceInviteRewardListPayload(
  payload: Partial<AdminFinanceInviteRewardListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const rewards = Array.isArray(source.rewards)
    ? source.rewards.map(normalizeInviteRewardPayload).filter((item) => Boolean(item.id))
    : []

  return {
    rewards,
    pagination: normalizePagination(source.pagination, fallbackPagination, rewards.length)
  }
}

export function normalizeFinancePaymentDetailPayload(
  payload: Partial<AdminFinancePaymentDetailPayload> | unknown
): AdminFinancePaymentDetailPayload {
  const source = isRecord(payload) ? payload : {}

  return {
    payment: normalizePaymentPayload(source.payment),
    order: normalizeRecord(source.order),
    customer: normalizeRecord(source.customer),
    vehicle: normalizeRecord(source.vehicle),
    proofs: Array.isArray(source.proofs) ? source.proofs.map(normalizeRecord) : [],
    refunds: Array.isArray(source.refunds) ? source.refunds.map(normalizeFinanceRefundPayload).filter((item) => Boolean(item.id)) : [],
    walletTransactions: Array.isArray(source.walletTransactions)
      ? source.walletTransactions.map(normalizeWalletTransactionPayload).filter((item) => Boolean(item.id))
      : []
  }
}

export function normalizeFinanceOperatingReportPayload(
  payload: Partial<AdminFinanceOperatingReportPayload> | unknown
): AdminFinanceOperatingReportPayload {
  const source = isRecord(payload) ? payload : {}
  const period = normalizeRecord(source.period)
  const filters = normalizeRecord(source.filters)
  const stores = Array.isArray(source.stores)
    ? source.stores.map(normalizeOperatingStorePayload).filter((item) => Boolean(item.storeId))
    : []
  const cityRecords = Array.isArray(source.cityRecords)
    ? source.cityRecords.map(normalizeOperatingCityPayload).filter((item) => Boolean(item.cityId))
    : []
  const ownerIncomeRecords = Array.isArray(source.ownerIncomeRecords)
    ? source.ownerIncomeRecords.map(normalizeOwnerIncomeRecordPayload).filter((item) => Boolean(item.id))
    : []
  const channelSettlementRecords = Array.isArray(source.channelSettlementRecords)
    ? source.channelSettlementRecords
        .map(normalizeOperatingChannelSettlementPayload)
        .filter((item) => Boolean(item.channel))
    : []
  const incidentTypeRecords = Array.isArray(source.incidentTypeRecords)
    ? source.incidentTypeRecords
        .map(normalizeOperatingIncidentTypePayload)
        .filter((item) => Boolean(item.reportType))
    : []

  return {
    period: {
      from: normalizeString(period.from),
      to: normalizeString(period.to)
    },
    filters: {
      cityId: normalizeString(filters.cityId) || null,
      storeId: normalizeString(filters.storeId) || null
    },
    summary: normalizeFinanceOperatingSummary(source.summary),
    cityRecords,
    stores,
    channelSettlementRecords,
    incidentTypeRecords,
    taxReadiness: normalizeOperatingTaxReadinessPayload(source.taxReadiness),
    ownerIncomeRecords
  }
}

export function normalizeFinanceReconciliationExportPayload(
  payload: Partial<AdminFinanceReconciliationExportPayload> | unknown
): AdminFinanceReconciliationExportPayload {
  const source = isRecord(payload) ? payload : {}
  const summary = normalizeRecord(source.summary)
  const range = normalizeRecord(source.range)
  const rows = Array.isArray(source.rows)
    ? source.rows.map(normalizeReconciliationRowPayload).filter((item) => Boolean(item.category))
    : []

  return {
    generatedAt: normalizeString(source.generatedAt),
    range: {
      from: normalizeString(range.from),
      to: normalizeString(range.to)
    },
    summary: {
      paymentCount: normalizeNumber(summary.paymentCount),
      refundCount: normalizeNumber(summary.refundCount),
      walletTransactionCount: normalizeNumber(summary.walletTransactionCount),
      financialPostingCount: normalizeNumber(summary.financialPostingCount),
      paymentAmount: normalizeNumber(summary.paymentAmount),
      refundAmount: normalizeNumber(summary.refundAmount),
      postingAmount: normalizeNumber(summary.postingAmount),
      walletIncomeAmount: normalizeNumber(summary.walletIncomeAmount),
      walletExpenseAmount: normalizeNumber(summary.walletExpenseAmount)
    },
    rows,
    csvText: normalizeString(source.csvText),
    file: normalizeReconciliationFilePayload(source.file)
  }
}

export function normalizeFinanceChannelReconciliationDiffPayload(
  payload: Partial<AdminFinanceChannelReconciliationDiffPayload> | unknown
): AdminFinanceChannelReconciliationDiffPayload {
  const source = isRecord(payload) ? payload : {}
  const differences = Array.isArray(source.differences)
    ? source.differences.map(normalizeChannelReconciliationDifferencePayload).filter((item) => Boolean(item.id))
    : []

  return {
    batch: normalizeChannelReconciliationDiffBatchPayload(source.batch),
    summary: normalizeChannelReconciliationDiffSummary(source.summary),
    differences
  }
}

export function buildFinanceRefundCreatePlan(input: {
  loading: boolean
  paymentNo: unknown
  amount: unknown
  reason: unknown
  feeItems?: unknown
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.refunds.create', '缺少退款创建权限')
  if (forbidden) {
    return forbidden
  }

  const paymentNo = normalizeString(input.paymentNo)
  const amount = normalizeNumber(input.amount)
  const reason = normalizeString(input.reason)
  const secondConfirmText = normalizeString(input.secondConfirmText)
  const feeItems = Array.isArray(input.feeItems) ? input.feeItems : undefined

  if (!paymentNo) {
    return { status: 'invalid', reason: 'missing_payment_no' } as const
  }
  if (amount <= 0) {
    return { status: 'invalid', reason: 'invalid_amount' } as const
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }
  if (secondConfirmText !== FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT) {
    return { status: 'invalid', reason: 'second_confirm_mismatch' } as const
  }

  return {
    status: 'ready',
    payload: {
      paymentNo,
      amount,
      reason,
      ...(feeItems ? { feeItems } : {}),
      secondConfirmText
    }
  } as const
}

export function buildFinanceRefundReviewPlan(input: {
  loading: boolean
  refund: Partial<AdminFinanceRefundRecord> | null | undefined
  action: unknown
  remark?: unknown
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.refunds.review', '缺少退款审核权限')
  if (forbidden) {
    return forbidden
  }

  const refund = normalizeFinanceRefundPayload(input.refund)
  const action = normalizeAction(input.action)
  const remark = normalizeOptionalString(input.remark)
  const secondConfirmText = normalizeString(input.secondConfirmText)

  if (!refund.id) {
    return { status: 'invalid', reason: 'missing_refund_id' } as const
  }
  if (refund.status !== 'pending') {
    return { status: 'not_reviewable', reason: 'refund_not_pending' } as const
  }
  if (!action) {
    return { status: 'invalid', reason: 'invalid_action' } as const
  }
  if (
    secondConfirmText !==
    (action === 'approve' ? FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT : FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT)
  ) {
    return { status: 'invalid', reason: 'second_confirm_mismatch' } as const
  }

  return {
    status: 'ready',
    payload: {
      id: refund.id,
      action,
      ...(remark ? { remark } : {}),
      secondConfirmText
    }
  } as const
}

export function buildFinanceGuaranteeCreatePlan(input: {
  loading: boolean
  orderNo: unknown
  guaranteeType: unknown
  amount: unknown
  reason: unknown
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.guarantees.manage', '缺少保证金操作权限')
  if (forbidden) {
    return forbidden
  }

  const orderNo = normalizeString(input.orderNo)
  const guaranteeType = normalizeGuaranteeType(input.guaranteeType)
  const amount = normalizeNumber(input.amount)
  const reason = normalizeString(input.reason)
  const secondConfirmText = normalizeString(input.secondConfirmText)

  if (!orderNo) {
    return { status: 'invalid', reason: 'missing_order_no' } as const
  }
  if (!guaranteeType) {
    return { status: 'invalid', reason: 'invalid_guarantee_type' } as const
  }
  if (amount <= 0) {
    return { status: 'invalid', reason: 'invalid_amount' } as const
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }
  if (secondConfirmText !== FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT) {
    return { status: 'invalid', reason: 'second_confirm_mismatch' } as const
  }

  return {
    status: 'ready',
    payload: {
      orderNo,
      guaranteeType,
      amount,
      reason,
      secondConfirmText
    }
  } as const
}

export function buildFinanceGuaranteeActionPlan(input: {
  loading: boolean
  guarantee: Partial<AdminFinanceGuaranteeRecord> | null | undefined
  action: unknown
  amount: unknown
  remark?: unknown
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.guarantees.manage', '缺少保证金操作权限')
  if (forbidden) {
    return forbidden
  }

  const guarantee = normalizeGuaranteePayload(input.guarantee)
  const action = normalizeGuaranteeAction(input.action)
  const amount = normalizeNumber(input.amount)
  const remark = normalizeOptionalString(input.remark)
  const secondConfirmText = normalizeString(input.secondConfirmText)

  if (!guarantee.id) {
    return { status: 'invalid', reason: 'missing_guarantee_id' } as const
  }
  if (['released', 'deducted', 'cancelled'].includes(guarantee.status)) {
    return { status: 'not_actionable', reason: 'guarantee_closed' } as const
  }
  if (!action) {
    return { status: 'invalid', reason: 'invalid_action' } as const
  }
  if (amount <= 0) {
    return { status: 'invalid', reason: 'invalid_amount' } as const
  }
  if (amount > guarantee.frozenAmount) {
    return { status: 'invalid', reason: 'amount_exceeds_frozen' } as const
  }
  if (
    secondConfirmText !==
    (action === 'deduct' ? FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT : FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT)
  ) {
    return { status: 'invalid', reason: 'second_confirm_mismatch' } as const
  }

  return {
    status: 'ready',
    payload: {
      id: guarantee.id,
      action,
      amount,
      ...(remark ? { remark } : {}),
      secondConfirmText
    }
  } as const
}

export function buildFinanceInviteRewardSettlementPlan(input: {
  loading: boolean
  reward: Partial<AdminInviteRewardRecord> | null | undefined
  reason: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(
    input.permissionSet,
    'finance.invite_rewards.settle',
    '缺少邀请奖励结算权限'
  )
  if (forbidden) {
    return forbidden
  }

  const reward = normalizeInviteRewardPayload(input.reward)
  const reason = normalizeString(input.reason)

  if (!reward.id) {
    return { status: 'invalid', reason: 'missing_reward_id' } as const
  }
  if (reward.rewardStatus !== 'pending') {
    return { status: 'not_settleable', reason: 'reward_not_pending' } as const
  }
  if (reward.rewardType !== 'cash') {
    return { status: 'not_settleable', reason: 'reward_not_cash' } as const
  }
  if (reward.riskStatus !== 'clear') {
    return { status: 'not_settleable', reason: 'reward_risk_not_clear' } as const
  }
  if (reward.rewardAmount <= 0) {
    return { status: 'not_settleable', reason: 'reward_amount_not_positive' } as const
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }

  return {
    status: 'ready',
    payload: {
      id: reward.id,
      reason
    }
  } as const
}

export function buildReconciliationExportPlan(input: {
  from?: unknown
  to?: unknown
  status?: unknown
  paymentMethod?: unknown
  orderNo?: unknown
  accountId?: unknown
  permissionSet?: PermissionSet
}) {
  const forbidden = checkActionPermission(input.permissionSet, 'finance.reconciliation.export', '缺少财务对账导出权限')
  if (forbidden) {
    return forbidden
  }

  return {
    status: 'ready',
    query: {
      ...(normalizeOptionalString(input.from) ? { from: normalizeOptionalString(input.from) } : {}),
      ...(normalizeOptionalString(input.to) ? { to: normalizeOptionalString(input.to) } : {}),
      ...(normalizeOptionalString(input.status)?.toLowerCase() === 'all' || !normalizeOptionalString(input.status)
        ? {}
        : { status: normalizeOptionalString(input.status) }),
      ...(normalizeOptionalString(input.paymentMethod)?.toLowerCase() === 'all' || !normalizeOptionalString(input.paymentMethod)
        ? {}
        : { paymentMethod: normalizeOptionalString(input.paymentMethod) }),
      ...(normalizeOptionalString(input.orderNo) ? { orderNo: normalizeOptionalString(input.orderNo) } : {}),
      ...(normalizeOptionalString(input.accountId) ? { accountId: normalizeOptionalString(input.accountId) } : {})
    }
  } as const
}

export function buildChannelReconciliationDiffCreatePlan(input: {
  loading: boolean
  provider?: unknown
  internalFileId?: unknown
  internalCsv?: unknown
  internalFileName?: unknown
  channelStatementCsv?: unknown
  channelStatementFileName?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.reconciliation.channel_diff.manage', '缺少渠道差异管理权限')
  if (forbidden) {
    return forbidden
  }

  const provider = normalizeString(input.provider)
  const internalFileId = normalizeOptionalString(input.internalFileId)
  const internalCsv = normalizeOptionalString(input.internalCsv)
  const internalFileName = normalizeOptionalString(input.internalFileName)
  const channelStatementCsv = normalizeString(input.channelStatementCsv)
  const channelStatementFileName = normalizeOptionalString(input.channelStatementFileName)

  if (!provider) {
    return { status: 'invalid', reason: 'missing_provider' } as const
  }
  if (!internalFileId && !internalCsv) {
    return { status: 'invalid', reason: 'missing_internal_source' } as const
  }
  if (!channelStatementCsv) {
    return { status: 'invalid', reason: 'missing_channel_statement' } as const
  }

  return {
    status: 'ready',
    payload: {
      provider,
      ...(internalFileId ? { internalFileId } : {}),
      ...(internalCsv ? { internalCsv } : {}),
      ...(internalFileName ? { internalFileName } : {}),
      channelStatementCsv,
      ...(channelStatementFileName ? { channelStatementFileName } : {})
    }
  } as const
}

function normalizeChannelDifferenceReviewAction(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'resolve' || normalized === 'ignore' ? normalized : ''
}

export function buildChannelReconciliationDifferenceReviewPlan(input: {
  loading: boolean
  difference: Partial<AdminFinanceChannelReconciliationDifference> | null | undefined
  action?: unknown
  remark?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.reconciliation.channel_diff.manage', '缺少渠道差异管理权限')
  if (forbidden) {
    return forbidden
  }

  const difference = normalizeChannelReconciliationDifferencePayload(input.difference)
  const action = normalizeChannelDifferenceReviewAction(input.action)
  const remark = normalizeString(input.remark)

  if (!difference.id) {
    return { status: 'invalid', reason: 'missing_difference_id' } as const
  }
  if (difference.status !== 'pending_review') {
    return { status: 'not_reviewable', reason: 'difference_not_pending' } as const
  }
  if (!action) {
    return { status: 'invalid', reason: 'invalid_action' } as const
  }
  if (!remark) {
    return { status: 'invalid', reason: 'missing_remark' } as const
  }

  return {
    status: 'ready',
    payload: {
      id: difference.id,
      action,
      remark
    }
  } as const
}

export function buildChannelReconciliationAdjustmentPlan(input: {
  loading: boolean
  difference: Partial<AdminFinanceChannelReconciliationDifference> | null | undefined
  remark?: unknown
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (input.loading) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(input.permissionSet, 'finance.reconciliation.adjust', '缺少渠道对账调整权限')
  if (forbidden) {
    return forbidden
  }

  const difference = normalizeChannelReconciliationDifferencePayload(input.difference)
  const remark = normalizeString(input.remark)
  const secondConfirmText = normalizeString(input.secondConfirmText)

  if (!difference.id) {
    return { status: 'invalid', reason: 'missing_difference_id' } as const
  }
  if (difference.status !== 'resolved') {
    return { status: 'not_adjustable', reason: 'difference_not_resolved' } as const
  }
  if (difference.adjustmentPostingNo || difference.adjustmentPostingId) {
    return { status: 'not_adjustable', reason: 'difference_already_adjusted' } as const
  }
  if (!remark) {
    return { status: 'invalid', reason: 'missing_remark' } as const
  }
  if (secondConfirmText !== CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT) {
    return { status: 'invalid', reason: 'second_confirm_mismatch' } as const
  }

  return {
    status: 'ready',
    payload: {
      id: difference.id,
      remark,
      secondConfirmText
    }
  } as const
}

export function buildFinanceOperatingReportQueryPlan(input: {
  from?: unknown
  to?: unknown
  cityId?: unknown
  storeId?: unknown
}) {
  const from = normalizeOptionalString(input.from)
  const to = normalizeOptionalString(input.to)

  if (!from || !to) {
    return { status: 'invalid', reason: 'missing_period' } as const
  }

  return {
    status: 'ready',
    query: {
      from,
      to,
      ...(normalizeOptionalString(input.cityId)?.toLowerCase() === 'all' || !normalizeOptionalString(input.cityId)
        ? {}
        : { cityId: normalizeOptionalString(input.cityId) }),
      ...(normalizeOptionalString(input.storeId)?.toLowerCase() === 'all' || !normalizeOptionalString(input.storeId)
        ? {}
        : { storeId: normalizeOptionalString(input.storeId) })
    }
  } as const
}
