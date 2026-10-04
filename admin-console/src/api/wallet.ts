import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type { ReviewWalletWithdrawalParams, ReviewWalletWithdrawalResult, SubmitWalletTransferResult, WalletWithdrawalListPayload, WalletWithdrawalListQuery } from './types/finance'

function buildWithdrawalQuery(params?: WalletWithdrawalListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

export function fetchWalletWithdrawals(params?: WalletWithdrawalListQuery) {
  return request<WalletWithdrawalListPayload>(`/admin/v1/wallet/withdrawals${buildWithdrawalQuery(params)}`)
}

export function reviewWalletWithdrawal(data: ReviewWalletWithdrawalParams) {
  const input = data as Partial<ReviewWalletWithdrawalParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const body: { action: string; remark?: string; secondConfirmText: string } = {
    action: normalizeReviewActionParam(input?.action),
    secondConfirmText: normalizeRequiredStringParam(input?.secondConfirmText, 'secondConfirmText')
  }

  if (remark) {
    body.remark = remark
  }

  return request<ReviewWalletWithdrawalResult>(
    `/admin/v1/wallet/withdrawals/${encodeRequiredPathParam(input?.id, 'id')}/review`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

export function submitWalletTransfer(id: string) {
  return request<SubmitWalletTransferResult>(
    `/admin/v1/wallet/withdrawals/${encodeRequiredPathParam(id, 'id')}/transfer`,
    { method: 'POST' }
  )
}
