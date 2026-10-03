import type { WalletWithdrawalAccountType, WalletWithdrawalApplicant, WalletWithdrawalListPayload, WalletWithdrawalRecord, WalletWithdrawalStatus } from '@/api/types/finance'

export type WalletWithdrawalReviewAction = 'approve' | 'reject'
type PermissionSet = ReadonlySet<string>

export const WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT = '确认通过提现审核'
export const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'

export type WalletWithdrawalPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeWalletWithdrawalListPayload = Partial<{
  withdrawals: unknown
  pagination: Partial<Record<keyof WalletWithdrawalPaginationState, unknown>> | null
}>
type UnsafeWalletWithdrawalRecord = Partial<Record<keyof WalletWithdrawalRecord, unknown>>
type UnsafeWalletWithdrawalApplicant = Partial<Record<keyof WalletWithdrawalApplicant, unknown>>

export function evaluateWalletWithdrawalLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null) {
    return null
  }

  return typeof value === 'string' ? value : undefined
}

function normalizeTransfer(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const transfer = value as Record<string, unknown>
  return {
    transferNo: normalizeString(transfer.transferNo),
    provider: normalizeString(transfer.provider),
    status: normalizeString(transfer.status),
    channelBillNo: normalizeNullableString(transfer.channelBillNo),
    packageInfo: normalizeNullableString(transfer.packageInfo),
    failureMessage: normalizeNullableString(transfer.failureMessage),
    notifyReceivedAt: normalizeNullableString(transfer.notifyReceivedAt),
    succeededAt: normalizeNullableString(transfer.succeededAt)
  }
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

export function normalizeWalletWithdrawalStatusFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

function normalizeWalletWithdrawalApplicant(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const applicant = value as UnsafeWalletWithdrawalApplicant

  return {
    id: normalizeString(applicant.id),
    nickname: normalizeString(applicant.nickname),
    phone: normalizeString(applicant.phone)
  }
}

export function normalizeWalletWithdrawalPayload(
  item: UnsafeWalletWithdrawalRecord
): WalletWithdrawalRecord {
  return {
    id: normalizeString(item.id),
    withdrawalNo: normalizeString(item.withdrawalNo),
    accountId: normalizeString(item.accountId),
    amount: normalizeNumber(item.amount),
    accountType: normalizeString(item.accountType) as WalletWithdrawalAccountType,
    accountInfo: normalizeString(item.accountInfo),
    status: normalizeString(item.status) as WalletWithdrawalStatus,
    reviewRemark: normalizeNullableString(item.reviewRemark),
    reviewedAt: normalizeNullableString(item.reviewedAt),
    createdAt: normalizeString(item.createdAt),
    applicant: normalizeWalletWithdrawalApplicant(item.applicant)
    ,transfer: normalizeTransfer(item.transfer)
  }
}

export function normalizeWalletWithdrawalPagination(
  value: Partial<Record<keyof WalletWithdrawalPaginationState, unknown>> | null | undefined,
  fallback: WalletWithdrawalPaginationState,
  withdrawalCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, withdrawalCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeWalletWithdrawalListPayload(
  payload: UnsafeWalletWithdrawalListPayload | WalletWithdrawalListPayload,
  fallbackPagination: WalletWithdrawalPaginationState
) {
  const withdrawals = Array.isArray(payload.withdrawals)
    ? payload.withdrawals.map((item) => normalizeWalletWithdrawalPayload(item as UnsafeWalletWithdrawalRecord))
    : []

  return {
    withdrawals,
    pagination: normalizeWalletWithdrawalPagination(payload.pagination, fallbackPagination, withdrawals.length)
  }
}

export function canReviewWalletWithdrawal(withdrawal: WalletWithdrawalRecord) {
  return withdrawal.status === 'pending'
}

export function buildWalletWithdrawalReviewPlan(options: {
  activeWithdrawalId: string
  activeAction: WalletWithdrawalReviewAction | ''
  withdrawal: WalletWithdrawalRecord
  action: WalletWithdrawalReviewAction
  secondConfirmText?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeWithdrawalId || options.activeAction) {
    return {
      status: 'busy'
    } as const
  }

  if (options.permissionSet && !options.permissionSet.has('wallet.withdrawals.review')) {
    return {
      status: 'forbidden',
      actionCode: 'wallet.withdrawals.review',
      message: '缺少提现审核权限'
    } as const
  }

  const withdrawalId = options.withdrawal.id.trim()

  if (!withdrawalId) {
    return {
      status: 'invalid',
      reason: 'missing_withdrawal_id',
      message: '缺少提现申请 ID'
    } as const
  }

  if (!canReviewWalletWithdrawal(options.withdrawal)) {
    return {
      status: 'not_reviewable',
      message: '当前提现申请不支持审核'
    } as const
  }

  const secondConfirmText = normalizeString(options.secondConfirmText).trim()
  const expectedSecondConfirmText =
    options.action === 'approve'
      ? WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
      : WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT

  if (secondConfirmText !== expectedSecondConfirmText) {
    return {
      status: 'invalid',
      reason: 'second_confirm_mismatch',
      message: '提现审核二次确认未完成'
    } as const
  }

  return {
    status: 'ready',
    withdrawalId,
    withdrawalNo: options.withdrawal.withdrawalNo.trim() || withdrawalId,
    action: options.action,
    secondConfirmText
  } as const
}
