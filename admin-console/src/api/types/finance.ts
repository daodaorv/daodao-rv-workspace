import type { AdminInviteRewardListPayload, AdminInviteRewardListQuery } from './marketing'
import type { PaginationPayload } from './shared'

export type WalletWithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'transfer_failed'

export type WalletWithdrawalAccountType = 'wechat' | 'alipay' | 'bank'

export interface WalletWithdrawalApplicant {
  id: string
  nickname: string
  phone: string
}

export interface WalletWithdrawalRecord {
  id: string
  withdrawalNo: string
  accountId: string
  amount: number
  accountType: WalletWithdrawalAccountType
  accountInfo: string
  status: WalletWithdrawalStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  createdAt: string
  applicant?: WalletWithdrawalApplicant | null
  transfer?: WalletTransferRecord | null
}

export interface WalletTransferRecord {
  transferNo: string
  provider: string
  status: string
  channelBillNo?: string | null
  packageInfo?: string | null
  failureMessage?: string | null
  notifyReceivedAt?: string | null
  succeededAt?: string | null
}

export interface WalletWithdrawalListQuery {
  status?: WalletWithdrawalStatus
  page?: number
  pageSize?: number
}

export interface WalletWithdrawalListPayload {
  withdrawals: WalletWithdrawalRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export interface ReviewWalletWithdrawalParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
  secondConfirmText: string
}

export interface ReviewWalletWithdrawalResult {
  id: string
  withdrawalNo: string
  action: 'approve' | 'reject'
  status: WalletWithdrawalStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  restoredAmount: number
}

export interface SubmitWalletTransferResult {
  id: string
  transferNo: string
  withdrawalId: string
  status: string
  channelBillNo?: string | null
  packageInfo?: string | null
}

export interface AdminFinancePaymentRecord {
  id: string
  paymentNo: string
  orderId: string
  orderNo: string
  paymentMethod: string
  status: string
  amount: number
  paidAt?: string | null
  customer: Record<string, unknown>
  order: Record<string, unknown>
  vehicle?: Record<string, unknown>
  proofSummary?: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminFinancePaymentListPayload {
  payments: AdminFinancePaymentRecord[]
  pagination: PaginationPayload
}

export interface AdminFinancePaymentListQuery {
  status?: string
  paymentMethod?: string
  orderNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface AdminFinanceRefundRecord {
  canRecoverLateReceipt?: boolean
  id: string
  refundNo: string
  paymentId?: string
  paymentNo: string
  orderId?: string
  orderNo: string
  accountId?: string
  amount: number
  feeItems?: unknown[]
  reason: string
  status: string
  provider?: string | null
  reviewRemark?: string | null
  reviewedAt?: string | null
  createdAt: string
  updatedAt?: string
  payment?: Record<string, unknown>
  order?: Record<string, unknown>
  customer?: Record<string, unknown>
  reviewer?: Record<string, unknown> | null
  walletTransaction?: Record<string, unknown> | null
}

export interface AdminFinanceRefundListPayload {
  refunds: AdminFinanceRefundRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceRefundListQuery {
  status?: string
  orderNo?: string
  paymentNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface CreateAdminFinanceRefundParams {
  paymentNo: string
  amount: number
  reason: string
  feeItems?: Array<{ id: string; feeType: string; name: string; amountCents: number; excludeFromCommission: boolean }>
  secondConfirmText: string
}

export interface ReviewAdminFinanceRefundParams {
  id: string
  action: 'approve' | 'reject'
  remark?: string
  bankRefundReference?: string
  secondConfirmText: string
}

export type AdminFinanceGuaranteeType = 'rental_deposit' | 'violation_deposit'

export type AdminFinanceGuaranteeAction = 'release' | 'deduct'

export interface AdminFinanceGuaranteeRecord {
  id: string
  guaranteeNo: string
  orderId: string
  orderNo: string
  accountId: string
  guaranteeType: string
  status: string
  amount: number
  frozenAmount: number
  deductedAmount: number
  releasedAmount: number
  reason: string
  operationRemark?: string | null
  operatedAt?: string | null
  operatedById?: string | null
  createdAt: string
  updatedAt?: string
  order?: Record<string, unknown>
  customer?: Record<string, unknown>
  operator?: Record<string, unknown> | null
  refunds: AdminFinanceGuaranteeRefundRecord[]
}

export interface AdminFinanceGuaranteeRefundRecord {
  id: string
  refundNo: string
  paymentNo: string
  provider: string
  amount: number
  reason: string
  status: string
  reviewedAt?: string | null
  reviewedById?: string | null
  channelRefundNo?: string | null
  failureMessage?: string | null
  submittedAt?: string | null
  succeededAt?: string | null
  createdAt: string
}

export interface AdminFinanceGuaranteeListPayload {
  guarantees: AdminFinanceGuaranteeRecord[]
  pagination: PaginationPayload
}

export interface AdminFinanceGuaranteeListQuery {
  guaranteeType?: string
  status?: string
  orderNo?: string
  accountId?: string
  page?: number
  pageSize?: number
}

export interface ActionAdminFinanceGuaranteeParams {
  id: string
  action: AdminFinanceGuaranteeAction
  amount: number
  remark?: string
  secondConfirmText: string
}

export interface AdminFinancePaymentDetailPayload {
  payment: AdminFinancePaymentRecord
  order: Record<string, unknown>
  customer: Record<string, unknown>
  vehicle?: Record<string, unknown>
  proofs: Array<Record<string, unknown>>
  refunds: AdminFinanceRefundRecord[]
  walletTransactions: AdminWalletTransactionRecord[]
}

export interface AdminFinanceOperatingReportQuery {
  from?: string
  to?: string
  cityId?: string
  storeId?: string
}

export interface AdminFinanceOperatingReportSummary {
  storeCount: number
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  channelCount?: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportChannelSettlementRecord {
  channel: string
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
}

export interface AdminFinanceOperatingReportTaxReadiness {
  expenseCount: number
  approvedExpenseCount: number
  expenseAmount: number
  expenseTaxAmount: number
  validTaxExpenseCount: number
  invalidTaxExpenseCount: number
  uncheckedTaxExpenseCount: number
  notApplicableTaxExpenseCount: number
  invoiceMissingCount: number
  vendorSettlementCount: number
  pendingVendorSettlementCount: number
  vendorSettlementPayableAmount: number
  vendorSettlementTaxAmount: number
  requiredTaxExpenseCount: number
  readyExpenseCount: number
  missingTaxValidationCount: number
  ready: boolean
  missingItems: string[]
}

export interface AdminFinanceOperatingReportStore {
  storeId: string
  storeName: string
  cityId: string
  cityName: string
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  channelSettlementRecords?: AdminFinanceOperatingReportChannelSettlementRecord[]
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportCityRecord {
  cityId: string
  cityName: string
  storeCount: number
  orderCount: number
  paymentCount: number
  refundCount: number
  grossRevenue: number
  refundAmount: number
  netRevenue: number
  ownerIncome: number
  platformGrossMargin: number
  grossMarginRate: number
  totalOrderCount?: number
  cancelledOrderCount?: number
  cancellationRate?: number
  incidentCount?: number
  incidentOrderCount?: number
  incidentRate?: number
  accidentIncidentCount?: number
  accidentOrderCount?: number
  accidentRate?: number
  channelSettlementRecords?: AdminFinanceOperatingReportChannelSettlementRecord[]
  taxReadiness?: AdminFinanceOperatingReportTaxReadiness
}

export interface AdminFinanceOperatingReportIncidentTypeRecord {
  reportType: string
  incidentCount: number
  incidentOrderCount: number
}

export interface AdminFinanceOperatingReportOwnerIncomeRecord {
  id: string
  orderId?: string
  orderNo: string
  vehicleId: string
  vehicleName: string
  licensePlate?: string
  storeId: string
  storeName: string
  ownerAccountId: string
  ownerPhone: string
  ownerNickname?: string | null
  bindingId?: string
  revenueSharePercent: number
  orderAmount: number
  refundAmount: number
  netAmount: number
  ownerIncome: number
  platformIncome: number
  orderStatus: string
  settleDate: string
}

export interface AdminFinanceOperatingReportPayload {
  period: {
    from: string
    to: string
  }
  filters?: {
    cityId?: string | null
    storeId?: string | null
  }
  summary: AdminFinanceOperatingReportSummary
  cityRecords: AdminFinanceOperatingReportCityRecord[]
  stores: AdminFinanceOperatingReportStore[]
  channelSettlementRecords: AdminFinanceOperatingReportChannelSettlementRecord[]
  incidentTypeRecords: AdminFinanceOperatingReportIncidentTypeRecord[]
  taxReadiness: AdminFinanceOperatingReportTaxReadiness
  ownerIncomeRecords: AdminFinanceOperatingReportOwnerIncomeRecord[]
}

export interface AdminFinanceReconciliationSummary {
  paymentCount: number
  refundCount: number
  walletTransactionCount: number
  financialPostingCount?: number
  paymentAmount: number
  refundAmount: number
  postingAmount?: number
  walletIncomeAmount?: number
  walletExpenseAmount?: number
}

export interface AdminFinanceReconciliationRow {
  category: string
  paymentNo?: string
  refundId?: string
  refundNo?: string
  orderNo?: string
  accountId?: string
  source?: string
  status?: string
  amount: number
  postingNo?: string
  postingType?: string
  direction?: string
  debitAccountCode?: string
  debitAccountName?: string
  creditAccountCode?: string
  creditAccountName?: string
  occurredAt?: string
  description?: string
  relatedType?: string | null
  relatedId?: string | null
}

export interface AdminFinanceReconciliationFile {
  id: string
  fileNo: string
  fileName: string
  contentType: string
  byteSize: number
  rowCount: number
  downloadUrl: string
  createdAt: string
}

export interface AdminFinanceReconciliationExportPayload {
  generatedAt: string
  range: {
    from?: string | null
    to?: string | null
  }
  summary: AdminFinanceReconciliationSummary
  rows: AdminFinanceReconciliationRow[]
  csvText: string
  file?: AdminFinanceReconciliationFile | null
}

export interface AdminFinanceReconciliationFileDownloadPayload {
  csvText: string
  contentType: string
  fileName: string
}

export interface AdminFinanceReconciliationExportQuery {
  from?: string
  to?: string
  status?: string
  paymentMethod?: string
  orderNo?: string
  accountId?: string
}

export interface CreateAdminFinanceChannelReconciliationDiffParams {
  provider: string
  internalFileId?: string
  internalCsv?: string
  internalFileName?: string
  channelStatementCsv: string
  channelStatementFileName?: string
}

export interface AdminFinanceChannelReconciliationDiffBatch {
  id: string
  batchNo: string
  provider: string
  status: string
  internalFileId?: string | null
  internalFileName?: string | null
  channelStatementFileName: string
  differenceCount: number
  pendingDifferenceCount?: number
  createdAt: string
}

export interface AdminFinanceChannelReconciliationDiffSummary {
  internalCount: number
  channelCount: number
  matchedCount: number
  amountMismatchCount: number
  internalMissingCount: number
  channelMissingCount: number
  duplicateChannelTransactionCount: number
  totalDifferenceCount: number
}

export interface AdminFinanceChannelReconciliationDifference {
  id: string
  type: string
  transactionId: string
  internalAmount?: number | null
  channelAmount?: number | null
  internalStatus?: string | null
  channelStatus?: string | null
  channelRowCount?: number | null
  reviewAction: string
  reviewRemark?: string | null
  reviewedById?: string | null
  reviewedAt?: string | null
  adjustmentPostingId?: string | null
  adjustmentPostingNo?: string | null
  adjustmentRemark?: string | null
  adjustedById?: string | null
  adjustedAt?: string | null
  status: string
}

export interface AdminFinanceChannelReconciliationDiffPayload {
  batch: AdminFinanceChannelReconciliationDiffBatch
  summary: AdminFinanceChannelReconciliationDiffSummary
  differences: AdminFinanceChannelReconciliationDifference[]
}

export interface ReviewAdminFinanceChannelReconciliationDifferenceParams {
  id: string
  action: 'resolve' | 'ignore'
  remark: string
}

export interface AdminFinanceChannelReconciliationDifferenceReviewPayload {
  batch: AdminFinanceChannelReconciliationDiffBatch
  difference: AdminFinanceChannelReconciliationDifference
}

export interface CreateAdminFinanceChannelReconciliationAdjustmentParams {
  id: string
  remark: string
  secondConfirmText: string
}

export interface AdminFinanceFinancialPostingRecord {
  id: string
  postingNo: string
  postingType: string
  direction: string
  status: string
  amount: number
  relatedType: string
  relatedId: string
  channel?: string | null
  channelTransactionNo?: string | null
  debitAccountCode?: string | null
  debitAccountName?: string | null
  creditAccountCode?: string | null
  creditAccountName?: string | null
  description: string
  postedAt: string
}

export interface AdminFinanceChannelReconciliationAdjustmentPayload {
  difference: AdminFinanceChannelReconciliationDifference
  posting: AdminFinanceFinancialPostingRecord
}

export interface AdminWalletTransactionRecord {
  id: string
  accountId: string
  type: string
  source: string
  status: string
  amount: number
  balanceAfter: number
  description: string
  relatedType?: string | null
  relatedId?: string | null
  account: Record<string, unknown>
  createdAt: string
  updatedAt?: string
}

export interface AdminWalletTransactionListPayload {
  transactions: AdminWalletTransactionRecord[]
  pagination: PaginationPayload
}

export interface AdminWalletAdjustmentResult extends AdminWalletTransactionRecord {}
export interface CreateAdminWalletRechargeParams { accountId: string; amount: number; reason: string; idempotencyKey: string }
export interface CreateAdminWalletReversalParams { transactionId: string; reason: string; idempotencyKey: string }

export interface AdminWalletTransactionListQuery {
  type?: string
  status?: string
  source?: string
  fundingType?: 'recharge_principal' | 'recharge_bonus' | 'commission'
  accountId?: string
  page?: number
  pageSize?: number
}

export interface AdminFinanceInviteRewardListQuery extends AdminInviteRewardListQuery {}

export interface AdminFinanceInviteRewardListPayload extends AdminInviteRewardListPayload {}

export interface SettleAdminFinanceInviteRewardParams {
  id: string
  reason: string
}
