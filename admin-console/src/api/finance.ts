import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type {
  ActionAdminFinanceGuaranteeParams,
  AdminFinanceInviteRewardListPayload,
  AdminFinanceInviteRewardListQuery,
  AdminFinanceChannelCallbackJobListPayload,
  AdminFinanceChannelCallbackJobListQuery,
  AdminFinanceChannelCallbackJobRecord,
  AdminFinanceChannelCallbackVerificationPayload,
  AdminFinanceGuaranteeListPayload,
  AdminFinanceGuaranteeListQuery,
  AdminFinanceGuaranteeRecord,
  AdminFinancePaymentDetailPayload,
  AdminFinancePaymentListPayload,
  AdminFinancePaymentListQuery,
  AdminFinanceReconciliationExportPayload,
  AdminFinanceReconciliationFileDownloadPayload,
  AdminFinanceReconciliationFileListPayload,
  AdminFinanceReconciliationFileListQuery,
  AdminFinanceReconciliationExportQuery,
  AdminFinanceRefundRecord,
  AdminFinanceRefundListPayload,
  AdminFinanceRefundListQuery,
  AdminWalletTransactionListPayload,
  AdminWalletTransactionListQuery,
  AdminInviteRewardRecord,
  CreateAdminFinanceGuaranteeParams,
  CreateAdminFinanceRefundParams,
  ReviewAdminFinanceRefundParams,
  RetryAdminFinanceChannelCallbackJobParams,
  SettleAdminFinanceInviteRewardParams,
  VerifyAdminFinanceChannelCallbackParams
} from './types'


function buildChannelCallbackJobQuery(params?: AdminFinanceChannelCallbackJobListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'channel', input.channel, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'businessType', input.businessType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'signatureStatus', input.signatureStatus, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'processingStatus', input.processingStatus, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildReconciliationFileQuery(params?: AdminFinanceReconciliationFileListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'channel', input.channel, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'from', input.from)
    appendOptionalStringParam(query, 'to', input.to)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}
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

function normalizePositiveAmount(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TypeError('amount must be positive')
  }
  return amount
}

function normalizeGuaranteeTypeParam(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'guaranteeType')
  if (normalized !== 'rental_deposit' && normalized !== 'violation_deposit') {
    throw new TypeError('guaranteeType must be rental_deposit or violation_deposit')
  }
  return normalized
}

function normalizeGuaranteeActionParam(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'action')
  if (normalized !== 'release' && normalized !== 'deduct') {
    throw new TypeError('action must be release or deduct')
  }
  return normalized
}


export function fetchAdminFinanceChannelCallbackJobs(params?: AdminFinanceChannelCallbackJobListQuery) {
  return request<AdminFinanceChannelCallbackJobListPayload>(
    `/admin/v1/finance/channel-callback-jobs${buildChannelCallbackJobQuery(params)}`
  )
}

export async function verifyAdminFinanceChannelCallback(data: VerifyAdminFinanceChannelCallbackParams) {
  const input = data as Partial<VerifyAdminFinanceChannelCallbackParams> | null | undefined
  const channel = normalizeRequiredStringParam(input?.channel, 'channel')
  if (channel !== 'payment' && channel !== 'insurance' && channel !== 'bank') {
    throw new TypeError('channel must be payment, insurance or bank')
  }
  const businessType = normalizeRequiredStringParam(input?.businessType, 'businessType')
  const externalEventId = normalizeRequiredStringParam(input?.externalEventId, 'externalEventId')
  const payload = input?.payload && typeof input.payload === 'object' && !Array.isArray(input.payload) ? input.payload : null
  if (!payload) {
    throw new TypeError('payload must be an object')
  }
  const mode = typeof input?.mode === 'string' ? input.mode.trim() : undefined
  if (mode && mode !== 'mock' && mode !== 'local_mock' && mode !== 'production') {
    throw new TypeError('mode must be mock, local_mock or production')
  }

  return request<AdminFinanceChannelCallbackVerificationPayload>('/admin/v1/finance/channel-callback-jobs/verify', {
    method: 'POST',
    body: JSON.stringify({
      channel,
      businessType,
      externalEventId,
      payload,
      ...(mode ? { mode } : {}),
      ...(input?.headers ? { headers: input.headers } : {}),
      ...(typeof input?.maxRetries === 'number' ? { maxRetries: input.maxRetries } : {})
    })
  })
}

export async function retryAdminFinanceChannelCallbackJob(data: RetryAdminFinanceChannelCallbackJobParams) {
  const input = data as Partial<RetryAdminFinanceChannelCallbackJobParams> | null | undefined
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : ''
  return request<AdminFinanceChannelCallbackJobListPayload>(
    `/admin/v1/finance/channel-callback-jobs/${encodeRequiredPathParam(input?.id, 'id')}/retry`,
    {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {})
    }
  )
}

export function fetchAdminFinanceReconciliationFiles(params?: AdminFinanceReconciliationFileListQuery) {
  return request<AdminFinanceReconciliationFileListPayload>(
    `/admin/v1/finance/reconciliation/files${buildReconciliationFileQuery(params)}`
  )
}

export function downloadAdminFinanceReconciliationFile(idOrName: string) {
  return request<AdminFinanceReconciliationFileDownloadPayload>(
    `/admin/v1/finance/reconciliation/files/${encodeRequiredPathParam(idOrName, 'idOrName')}/download`
  )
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
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminFinanceRefundRecord>('/admin/v1/finance/refunds', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export async function createAdminFinanceGuarantee(data: CreateAdminFinanceGuaranteeParams) {
  const input = data as Partial<CreateAdminFinanceGuaranteeParams> | null | undefined
  const payload = {
    orderNo: normalizeRequiredStringParam(input?.orderNo, 'orderNo'),
    guaranteeType: normalizeGuaranteeTypeParam(input?.guaranteeType),
    amount: normalizePositiveAmount(input?.amount),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<AdminFinanceGuaranteeRecord>('/admin/v1/finance/guarantees', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export async function reviewAdminFinanceRefund(data: ReviewAdminFinanceRefundParams) {
  const input = data as Partial<ReviewAdminFinanceRefundParams> | null | undefined
  const remark = typeof input?.remark === 'string' ? input.remark.trim() : ''
  const payload: { action: 'approve' | 'reject'; remark?: string } = {
    action: normalizeReviewActionParam(input?.action) as 'approve' | 'reject'
  }

  if (remark) {
    payload.remark = remark
  }

  return request<AdminFinanceRefundRecord>(
    `/admin/v1/finance/refunds/${encodeRequiredPathParam(input?.id, 'id')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }
  )
}

export async function actionAdminFinanceGuarantee(data: ActionAdminFinanceGuaranteeParams) {
  const input = data as Partial<ActionAdminFinanceGuaranteeParams> | null | undefined
  const remark = typeof input?.remark === 'string' ? input.remark.trim() : ''
  const payload: { action: 'release' | 'deduct'; amount: number; remark?: string } = {
    action: normalizeGuaranteeActionParam(input?.action),
    amount: normalizePositiveAmount(input?.amount)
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

export function exportAdminFinanceReconciliation(params?: AdminFinanceReconciliationExportQuery) {
  return request<AdminFinanceReconciliationExportPayload>(
    `/admin/v1/finance/reconciliation/export${buildReconciliationQuery(params)}`
  )
}
