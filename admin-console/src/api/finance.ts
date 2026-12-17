import { request, requestText } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type { ActionAdminFinanceGuaranteeParams, CreateAdminFinanceChannelReconciliationAdjustmentParams, CreateAdminFinanceChannelReconciliationDiffParams, AdminFinanceInviteRewardListPayload, AdminFinanceChannelReconciliationAdjustmentPayload, AdminFinanceChannelReconciliationDiffPayload, AdminFinanceInviteRewardListQuery, AdminFinanceGuaranteeListPayload, AdminFinanceGuaranteeListQuery, AdminFinanceGuaranteeRecord, AdminFinanceOperatingReportPayload, AdminFinanceOperatingReportQuery, AdminFinancePaymentDetailPayload, AdminFinancePaymentListPayload, AdminFinancePaymentListQuery, AdminFinanceReconciliationExportPayload, AdminFinanceReconciliationExportQuery, AdminFinanceReconciliationFileDownloadPayload, AdminFinanceRefundRecord, AdminFinanceRefundListPayload, AdminFinanceRefundListQuery, ReviewAdminFinanceChannelReconciliationDifferenceParams, AdminFinanceChannelReconciliationDifferenceReviewPayload, AdminWalletTransactionListPayload, AdminWalletTransactionListQuery, CreateAdminFinanceRefundParams, ReviewAdminFinanceRefundParams, SettleAdminFinanceInviteRewardParams, CreateAdminWalletRechargeParams, CreateAdminWalletReversalParams, AdminWalletAdjustmentResult } from './types/finance'
import type { AdminInviteRewardRecord } from './types/marketing'

function buildPaymentQuery(params?: AdminFinancePaymentListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'paymentMethod', input.paymentMethod, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildWalletTransactionQuery(params?: AdminWalletTransactionListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'type', input.type, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'source', input.source, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'fundingType', input.fundingType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildRefundQuery(params?: AdminFinanceRefundListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'paymentNo', input.paymentNo)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildGuaranteeQuery(params?: AdminFinanceGuaranteeListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'guaranteeType', input.guaranteeType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildInviteRewardQuery(params?: AdminFinanceInviteRewardListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'source', input.source, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildReconciliationQuery(params?: AdminFinanceReconciliationExportQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'from', input.from)
    appendOptionalStringParam(query, 'to', input.to)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'paymentMethod', input.paymentMethod, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'accountId', input.accountId)
  }

  return buildQueryString(query)
}

function buildOperatingReportQuery(params?: AdminFinanceOperatingReportQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'from', input.from)
    appendOptionalStringParam(query, 'to', input.to)
    appendOptionalStringParam(query, 'cityId', input.cityId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'storeId', input.storeId, { omitValues: ['all'] })
  }

  return buildQueryString(query)
}

function normalizePositiveAmount(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TypeError('amount must be positive')
  }
  return amount
}

function normalizeGuaranteeActionParam(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'action')
  if (normalized !== 'release' && normalized !== 'deduct') {
    throw new TypeError('action must be release or deduct')
  }
  return normalized
}

function normalizeChannelReconciliationReviewActionParam(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'action')
  if (normalized !== 'resolve' && normalized !== 'ignore') {
    throw new TypeError('action must be resolve or ignore')
  }
  return normalized
}

export function fetchAdminFinancePayments(params?: AdminFinancePaymentListQuery) {
  return request<AdminFinancePaymentListPayload>(`/admin/v1/finance/payments${buildPaymentQuery(params)}`)
}

export function fetchAdminFinancePaymentDetail(idOrNo: string) {
  return request<AdminFinancePaymentDetailPayload>(
    `/admin/v1/finance/payments/${encodeRequiredPathParam(idOrNo, 'idOrNo')}`
  )
}

export function fetchAdminFinanceRefunds(params?: AdminFinanceRefundListQuery) {
  return request<AdminFinanceRefundListPayload>(`/admin/v1/finance/refunds${buildRefundQuery(params)}`)
}

export function fetchAdminFinanceGuarantees(params?: AdminFinanceGuaranteeListQuery) {
  return request<AdminFinanceGuaranteeListPayload>(`/admin/v1/finance/guarantees${buildGuaranteeQuery(params)}`)
}

export function reviewAdminFinanceGuaranteeRefund(input: { guaranteeId: string; refundNo: string; action: 'approve' | 'reject'; remark?: string }) {
  const remark = input.remark?.trim() || undefined
  if (input.action === 'reject' && !remark) throw new TypeError('拒绝保证金退款必须填写原因')
  return request(`/admin/v1/finance/guarantees/${encodeRequiredPathParam(input.guaranteeId, 'guaranteeId')}/refunds/${encodeRequiredPathParam(input.refundNo, 'refundNo')}/review`, {
    method: 'PATCH', body: JSON.stringify({ action: input.action, ...(remark ? { remark } : {}) })
  })
}

export function refreshAdminFinanceGuaranteeRefund(input: { guaranteeId: string; refundNo: string }) {
  return request(`/admin/v1/finance/guarantees/${encodeRequiredPathParam(input.guaranteeId, 'guaranteeId')}/refunds/${encodeRequiredPathParam(input.refundNo, 'refundNo')}/refresh`, { method: 'POST', body: '{}' })
}

export function fetchAdminFinanceInviteRewards(params?: AdminFinanceInviteRewardListQuery) {
  return request<AdminFinanceInviteRewardListPayload>(
    `/admin/v1/finance/invite-rewards${buildInviteRewardQuery(params)}`
  )
}

export async function createAdminFinanceRefund(data: CreateAdminFinanceRefundParams) {
  const input = data as Partial<CreateAdminFinanceRefundParams> | null | undefined
  const payload = {
    paymentNo: normalizeRequiredStringParam(input?.paymentNo, 'paymentNo'),
    amount: normalizePositiveAmount(input?.amount),
    reason: normalizeRequiredStringParam(input?.reason, 'reason'),
    ...(Array.isArray(input?.feeItems) ? { feeItems: input?.feeItems } : {}),
    secondConfirmText: normalizeRequiredStringParam(input?.secondConfirmText, 'secondConfirmText')
  }

  return request<AdminFinanceRefundRecord>('/admin/v1/finance/refunds', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export async function reviewAdminFinanceRefund(data: ReviewAdminFinanceRefundParams) {
  const input = data as Partial<ReviewAdminFinanceRefundParams> | null | undefined
  const remark = typeof input?.remark === 'string' ? input.remark.trim() : ''
  const bankRefundReference = normalizeOptionalStringParam(input?.bankRefundReference)
  const payload: { action: 'approve' | 'reject'; remark?: string; bankRefundReference?: string; secondConfirmText: string } = {
    action: normalizeReviewActionParam(input?.action) as 'approve' | 'reject',
    secondConfirmText: normalizeRequiredStringParam(input?.secondConfirmText, 'secondConfirmText')
  }

  if (remark) {
    payload.remark = remark
  }
  if (bankRefundReference) payload.bankRefundReference = bankRefundReference

  return request<AdminFinanceRefundRecord>(
    `/admin/v1/finance/refunds/${encodeRequiredPathParam(input?.id, 'id')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  )
}

export function queryAdminFinanceRefund(id: string) {
  return request<AdminFinanceRefundRecord>(`/admin/v1/finance/refunds/${encodeRequiredPathParam(id, 'id')}/query`, {
    method: 'POST'
  })
}

export function recoverAdminLateReceiptRefund(id: string, secondConfirmText: string) {
  return request<AdminFinanceRefundRecord>(`/admin/v1/finance/refunds/${encodeRequiredPathParam(id, 'id')}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'recover', secondConfirmText })
  })
}

export async function actionAdminFinanceGuarantee(data: ActionAdminFinanceGuaranteeParams) {
  const input = data as Partial<ActionAdminFinanceGuaranteeParams> | null | undefined
  const remark = typeof input?.remark === 'string' ? input.remark.trim() : ''
  const payload: { action: 'release' | 'deduct'; amount: number; remark?: string; secondConfirmText: string } = {
    action: normalizeGuaranteeActionParam(input?.action),
    amount: normalizePositiveAmount(input?.amount),
    secondConfirmText: normalizeRequiredStringParam(input?.secondConfirmText, 'secondConfirmText')
  }

  if (remark) {
    payload.remark = remark
  }

  return request<AdminFinanceGuaranteeRecord>(
    `/admin/v1/finance/guarantees/${encodeRequiredPathParam(input?.id, 'id')}/action`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  )
}

export async function settleAdminFinanceInviteReward(data: SettleAdminFinanceInviteRewardParams) {
  const input = data as Partial<SettleAdminFinanceInviteRewardParams> | null | undefined
  const payload = {
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminInviteRewardRecord>(
    `/admin/v1/finance/invite-rewards/${encodeRequiredPathParam(input?.id, 'id')}/settle`,
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  )
}

export function fetchAdminWalletTransactions(params?: AdminWalletTransactionListQuery) {
  return request<AdminWalletTransactionListPayload>(
    `/admin/v1/finance/wallet-transactions${buildWalletTransactionQuery(params)}`
  )
}

export function createAdminWalletRecharge(data: CreateAdminWalletRechargeParams) {
  const input = data as Partial<CreateAdminWalletRechargeParams> | null | undefined
  const amount = normalizePositiveAmount(input?.amount)
  return request<AdminWalletAdjustmentResult>('/admin/v1/finance/wallet/recharges', { method: 'POST', body: JSON.stringify({
    accountId: normalizeRequiredStringParam(input?.accountId, 'accountId'), amount,
    reason: normalizeRequiredStringParam(input?.reason, 'reason'), idempotencyKey: normalizeRequiredStringParam(input?.idempotencyKey, 'idempotencyKey')
  }) })
}

export function createAdminWalletReversal(data: CreateAdminWalletReversalParams) {
  const input = data as Partial<CreateAdminWalletReversalParams> | null | undefined
  return request<AdminWalletAdjustmentResult>('/admin/v1/finance/wallet/reversals', { method: 'POST', body: JSON.stringify({
    transactionId: normalizeRequiredStringParam(input?.transactionId, 'transactionId'),
    reason: normalizeRequiredStringParam(input?.reason, 'reason'), idempotencyKey: normalizeRequiredStringParam(input?.idempotencyKey, 'idempotencyKey')
  }) })
}

export function exportAdminFinanceReconciliation(params?: AdminFinanceReconciliationExportQuery) {
  return request<AdminFinanceReconciliationExportPayload>(
    `/admin/v1/finance/reconciliation/export${buildReconciliationQuery(params)}`
  )
}

export async function createAdminFinanceChannelReconciliationDiff(
  data: CreateAdminFinanceChannelReconciliationDiffParams
) {
  const input = data as Partial<CreateAdminFinanceChannelReconciliationDiffParams> | null | undefined
  const channelStatementFileName = normalizeOptionalStringParam(input?.channelStatementFileName)
  const internalCsv = normalizeOptionalStringParam(input?.internalCsv)
  const internalFileId = normalizeOptionalStringParam(input?.internalFileId)
  const internalFileName = normalizeOptionalStringParam(input?.internalFileName)
  const payload: CreateAdminFinanceChannelReconciliationDiffParams = {
    provider: normalizeRequiredStringParam(input?.provider, 'provider'),
    channelStatementCsv: normalizeRequiredStringParam(input?.channelStatementCsv, 'channelStatementCsv')
  }

  if (internalFileId) {
    payload.internalFileId = internalFileId
  }
  if (internalCsv) {
    payload.internalCsv = internalCsv
  }
  if (internalFileName) {
    payload.internalFileName = internalFileName
  }
  if (channelStatementFileName) {
    payload.channelStatementFileName = channelStatementFileName
  }

  if (!payload.internalFileId && !payload.internalCsv) {
    throw new TypeError('internalFileId or internalCsv is required')
  }

  return request<AdminFinanceChannelReconciliationDiffPayload>('/admin/v1/finance/reconciliation/channel-diffs', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export async function reviewAdminFinanceChannelReconciliationDifference(
  data: ReviewAdminFinanceChannelReconciliationDifferenceParams
) {
  const input = data as Partial<ReviewAdminFinanceChannelReconciliationDifferenceParams> | null | undefined
  const payload = {
    action: normalizeChannelReconciliationReviewActionParam(input?.action),
    remark: normalizeRequiredStringParam(input?.remark, 'remark')
  }

  return request<AdminFinanceChannelReconciliationDifferenceReviewPayload>(
    `/admin/v1/finance/reconciliation/channel-differences/${encodeRequiredPathParam(input?.id, 'differenceId')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  )
}

export async function createAdminFinanceChannelReconciliationAdjustment(
  data: CreateAdminFinanceChannelReconciliationAdjustmentParams
) {
  const input = data as Partial<CreateAdminFinanceChannelReconciliationAdjustmentParams> | null | undefined
  const payload = {
    remark: normalizeRequiredStringParam(input?.remark, 'remark'),
    secondConfirmText: normalizeRequiredStringParam(input?.secondConfirmText, 'secondConfirmText')
  }

  return request<AdminFinanceChannelReconciliationAdjustmentPayload>(
    `/admin/v1/finance/reconciliation/channel-differences/${encodeRequiredPathParam(input?.id, 'differenceId')}/adjustment`,
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  )
}

export function fetchAdminFinanceOperatingReport(params?: AdminFinanceOperatingReportQuery) {
  return request<AdminFinanceOperatingReportPayload>(
    `/admin/v1/finance/operating-report${buildOperatingReportQuery(params)}`
  )
}

function parseDownloadFileName(value: string | null) {
  if (!value) {
    return ''
  }

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1].trim())
  }

  const quotedMatch = value.match(/filename="?([^";]+)"?/i)
  return quotedMatch?.[1]?.trim() ?? ''
}

export async function downloadAdminFinanceReconciliationFile(
  id: string
): Promise<AdminFinanceReconciliationFileDownloadPayload> {
  const response = await requestText(
    `/admin/v1/finance/reconciliation/files/${encodeRequiredPathParam(id, 'reconciliationFileId')}/download`
  )

  return {
    csvText: await response.text(),
    contentType: response.headers.get('content-type') ?? '',
    fileName: parseDownloadFileName(response.headers.get('content-disposition'))
  }
}
