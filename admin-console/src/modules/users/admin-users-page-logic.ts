import type { AdminUserDetailPayload, AdminInviteRelationAction, AdminUserListPayload, AdminUserRecord, AdminUserRiskLevel, UpdateAdminUserInviteRelationParams, AdminUserWalletFreezeActionParams, AdminUserWalletFreezeLedgerRecord, AdminUserSummary, CreateAdminUserWalletFreezeParams, UpdateAdminUserRiskParams } from '@/api/types/users'
import type { PaginationPayload } from '@/api/types/shared'

export const USER_RISK_BLOCK_SECOND_CONFIRM_TEXT = '确认阻断用户下单'

type UnsafeRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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

function normalizeStringArray(value: unknown) {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,，]/)
      : []
  const result: string[] = []
  const seen = new Set<string>()

  for (const item of values) {
    const normalized = normalizeString(item)
    if (!normalized || seen.has(normalized)) {
      continue
    }

    seen.add(normalized)
    result.push(normalized)
    if (result.length >= 10) {
      break
    }
  }

  return result
}

function normalizeRiskLevel(value: unknown): AdminUserRiskLevel {
  const normalized = normalizeString(value)
  return ['normal', 'watch', 'restricted', 'blocked'].includes(normalized)
    ? normalized as AdminUserRiskLevel
    : 'normal'
}

export function evaluateAdminUserLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminUserStatusFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

function cleanFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

function positiveInteger(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

export function buildAdminUserExportPlan(input: {
  exporting: boolean
  filters: Record<string, unknown>
}) {
  if (input.exporting) {
    return { status: 'busy' } as const
  }

  const query = {
    keyword: cleanFilter(input.filters.keyword),
    userType: cleanFilter(input.filters.userType),
    status: cleanFilter(input.filters.status),
    riskLevel: cleanFilter(input.filters.riskLevel),
    pageSize: positiveInteger(input.filters.pageSize)
  }

  return {
    status: 'ready',
    query: Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined))
  } as const
}

function normalizeSummary(value: unknown): AdminUserSummary {
  const source = isRecord(value) ? value : {}

  return {
    orderCount: normalizeNumber(source.orderCount),
    couponCount: normalizeNumber(source.couponCount),
    contactCount: normalizeNumber(source.contactCount),
    walletTransactionCount: normalizeNumber(source.walletTransactionCount),
    walletWithdrawalCount: normalizeNumber(source.walletWithdrawalCount),
    hostingVehicleCount: normalizeNumber(source.hostingVehicleCount),
    crowdfundingSubscriptionCount: normalizeNumber(source.crowdfundingSubscriptionCount)
  }
}

function normalizeRecordArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter(isRecord).map((item) => Object.fromEntries(Object.entries(item).map(([key, field]) => [
        key,
        typeof field === 'string' ? field.trim() : field
      ])))
    : []
}

function normalizeAssetOverview(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    walletTransactionCount: normalizeNumber(source.walletTransactionCount),
    inviteRewardLedgerCount: normalizeNumber(source.inviteRewardLedgerCount),
    ratingReviewCount: normalizeNumber(source.ratingReviewCount),
    shareRecordCount: normalizeNumber(source.shareRecordCount),
    shareViewCount: normalizeNumber(source.shareViewCount),
    shareConversionCount: normalizeNumber(source.shareConversionCount),
    ratingRewardPoints: normalizeNumber(source.ratingRewardPoints)
  }
}

function normalizeWalletFreezeLedger(value: unknown): AdminUserWalletFreezeLedgerRecord | null {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    freezeNo: normalizeString(value.freezeNo),
    accountId: normalizeString(value.accountId),
    freezeType: normalizeString(value.freezeType),
    status: normalizeString(value.status),
    amount: normalizeNumber(value.amount),
    remainingAmount: normalizeNumber(value.remainingAmount),
    deductedAmount: normalizeNumber(value.deductedAmount),
    releasedAmount: normalizeNumber(value.releasedAmount),
    reason: normalizeString(value.reason) || null,
    releaseReason: normalizeString(value.releaseReason) || null,
    deductReason: normalizeString(value.deductReason) || null,
    relatedType: normalizeString(value.relatedType) || null,
    relatedId: normalizeString(value.relatedId) || null,
    operatedAt: normalizeString(value.operatedAt) || null,
    operatedById: normalizeString(value.operatedById) || null,
    operator: isRecord(value.operator) ? value.operator : null,
    createdAt: normalizeString(value.createdAt),
    updatedAt: normalizeString(value.updatedAt)
  }
}

function normalizeInvitePayload(value: unknown) {
  const source = isRecord(value) ? value : {}
  const relation = isRecord(source.relation)
    ? {
        accountId: normalizeString(source.relation.accountId),
        status: normalizeString(source.relation.status),
        referredById: normalizeString(source.relation.referredById) || null,
        referredAt: normalizeString(source.relation.referredAt) || null,
        remark: normalizeString(source.relation.remark) || null,
        updatedAt: normalizeString(source.relation.updatedAt) || null,
        updatedById: normalizeString(source.relation.updatedById) || null
      }
    : null
  const referrer = isRecord(source.referrer)
    ? {
        id: normalizeString(source.referrer.id),
        phone: normalizeString(source.referrer.phone),
        nickname: normalizeString(source.referrer.nickname),
        inviteCode: normalizeString(source.referrer.inviteCode)
      }
    : null

  return {
    relation,
    referrer,
    invitedAccounts: normalizeRecordArray(source.invitedAccounts)
  }
}

export function normalizeAdminUserPayload(value: unknown): AdminUserRecord {
  const source = isRecord(value) ? value : {}
  const driverLicense = isRecord(source.driverLicense)
    ? {
        id: normalizeString(source.driverLicense.id),
        licenseNo: normalizeString(source.driverLicense.licenseNo),
        frontImage: normalizeString(source.driverLicense.frontImage),
        backImage: normalizeString(source.driverLicense.backImage),
        status: normalizeString(source.driverLicense.status),
        sensitiveMasked: Boolean(source.driverLicense.sensitiveMasked),
        createdAt: normalizeString(source.driverLicense.createdAt),
        updatedAt: normalizeString(source.driverLicense.updatedAt)
      }
    : null

  return {
    id: normalizeString(source.id),
    phone: normalizeString(source.phone),
    nickname: normalizeString(source.nickname),
    avatar: normalizeString(source.avatar),
    userType: normalizeString(source.userType),
    status: normalizeString(source.status),
    riskLevel: normalizeRiskLevel(source.riskLevel),
    riskTags: normalizeStringArray(source.riskTags),
    riskRemark: normalizeString(source.riskRemark) || null,
    riskUpdatedAt: normalizeString(source.riskUpdatedAt) || null,
    riskUpdatedById: normalizeString(source.riskUpdatedById) || null,
    roles: Array.isArray(source.roles) ? source.roles as AdminUserRecord['roles'] : [],
    balance: normalizeNumber(source.balance),
    member: isRecord(source.member) ? source.member as AdminUserRecord['member'] : undefined,
    inviteCode: normalizeString(source.inviteCode),
    inviteRelationStatus: normalizeString(source.inviteRelationStatus),
    referredById: normalizeString(source.referredById) || null,
    referredAt: normalizeString(source.referredAt) || null,
    driverLicense,
    summary: normalizeSummary(source.summary),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminUserDetailPayload(value: unknown): AdminUserDetailPayload & {
  assetOverview: ReturnType<typeof normalizeAssetOverview>
  walletTransactions: Array<Record<string, unknown>>
  walletFreezeLedgers: AdminUserWalletFreezeLedgerRecord[]
  invite: ReturnType<typeof normalizeInvitePayload>
  inviteRewardLedgers: Array<Record<string, unknown>>
  ratingReviews: Array<Record<string, unknown>>
  shareRecords: Array<Record<string, unknown>>
} {
  const source = isRecord(value) ? value : {}

  return {
    ...normalizeAdminUserPayload(source),
    contacts: normalizeRecordArray(source.contacts),
    recentOrders: normalizeRecordArray(source.recentOrders),
    wallet: isRecord(source.wallet)
      ? {
          balance: normalizeNumber(source.wallet.balance),
          frozenAmount: normalizeNumber(source.wallet.frozenAmount),
          manualFrozenAmount: normalizeNumber(source.wallet.manualFrozenAmount),
          availableBalance: normalizeNumber(source.wallet.availableBalance),
          totalIncome: normalizeNumber(source.wallet.totalIncome),
          totalExpense: normalizeNumber(source.wallet.totalExpense)
        }
      : undefined,
    coupons: normalizeRecordArray(source.coupons),
    hostingBindings: normalizeRecordArray(source.hostingBindings),
    crowdfundingSubscriptions: normalizeRecordArray(source.crowdfundingSubscriptions),
    assetOverview: normalizeAssetOverview(source.assetOverview),
    walletTransactions: normalizeRecordArray(source.walletTransactions),
    walletFreezeLedgers: Array.isArray(source.walletFreezeLedgers)
      ? source.walletFreezeLedgers
          .map(normalizeWalletFreezeLedger)
          .filter((item): item is AdminUserWalletFreezeLedgerRecord => Boolean(item))
      : [],
    invite: normalizeInvitePayload(source.invite),
    inviteRewardLedgers: normalizeRecordArray(source.inviteRewardLedgers),
    ratingReviews: normalizeRecordArray(source.ratingReviews),
    shareRecords: normalizeRecordArray(source.shareRecords)
  }
}

export function buildUserDetailSections(detail: ReturnType<typeof normalizeAdminUserDetailPayload>) {
  return [
    {
      key: 'overview',
      title: '资产概览',
      rows: [
        `钱包流水 ${detail.assetOverview.walletTransactionCount}`,
        `邀请奖励 ${detail.assetOverview.inviteRewardLedgerCount}`,
        `评价 ${detail.assetOverview.ratingReviewCount}`,
        `分享 ${detail.assetOverview.shareRecordCount}`
      ]
    },
    {
      key: 'walletFreezes',
      title: '钱包冻结',
      rows: detail.walletFreezeLedgers
    },
    {
      key: 'wallet',
      title: '钱包流水',
      rows: detail.walletTransactions
    },
    {
      key: 'invite',
      title: '邀请关系',
      rows: [
        detail.invite.relation
          ? `关系状态 ${detail.invite.relation.status || 'unknown'}`
          : '关系状态 unknown',
        detail.invite.referrer ? `上级 ${detail.invite.referrer.nickname || detail.invite.referrer.phone}` : '无上级邀请人',
        `邀请用户 ${detail.invite.invitedAccounts.length}`,
        ...detail.inviteRewardLedgers
      ]
    },
    {
      key: 'ratings',
      title: '评价资产',
      rows: detail.ratingReviews
    },
    {
      key: 'shares',
      title: '分享资产',
      rows: detail.shareRecords
    }
  ] as const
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

export function normalizeAdminUserListPayload(
  payload: Partial<AdminUserListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const users = Array.isArray(source.users)
    ? source.users.map(normalizeAdminUserPayload).filter((user) => Boolean(user.id))
    : []

  return {
    users,
    pagination: normalizePagination(source.pagination, fallbackPagination, users.length)
  }
}

function isRiskLevel(value: string): value is AdminUserRiskLevel {
  return ['normal', 'watch', 'restricted', 'blocked'].includes(value)
}

function isInviteRelationAction(value: string): value is AdminInviteRelationAction {
  return ['freeze', 'clear', 'restore', 'rebind'].includes(value)
}

export function buildDriverLicenseReviewPlan(options: {
  activeUserId: string
  user: AdminUserRecord | undefined
  action: 'approve' | 'reject'
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = options.user?.id.trim() ?? ''
  if (!accountId) {
    return { status: 'invalid', message: 'missing user id' } as const
  }

  if (options.user?.driverLicense?.status !== 'pending') {
    return { status: 'not_reviewable', message: 'driver license is not pending' } as const
  }

  return {
    status: 'ready',
    accountId,
    action: options.action
  } as const
}

export function buildAdminUserRiskUpdatePlan(options: {
  activeUserId: string
  user: AdminUserRecord | undefined
  form: {
    riskLevel: unknown
    riskTags?: unknown
    riskRemark?: unknown
    reason?: unknown
    secondConfirmText?: unknown
  }
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = options.user?.id.trim() ?? ''
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_user_id' } as const
  }

  const riskLevel = normalizeString(options.form.riskLevel)
  if (!isRiskLevel(riskLevel)) {
    return { status: 'invalid', reason: 'invalid_risk_level' } as const
  }

  const reason = normalizeString(options.form.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }

  const riskRemark = normalizeString(options.form.riskRemark)
  const secondConfirmText = normalizeString(options.form.secondConfirmText)
  const currentRiskLevel = options.user?.riskLevel ?? 'normal'
  const isBlockingOrderCreation = riskLevel === 'blocked' && currentRiskLevel !== 'blocked'
  if (isBlockingOrderCreation && secondConfirmText !== USER_RISK_BLOCK_SECOND_CONFIRM_TEXT) {
    return { status: 'invalid', reason: 'missing_second_confirm' } as const
  }

  const payload: UpdateAdminUserRiskParams = {
    accountId,
    riskLevel,
    riskTags: normalizeStringArray(options.form.riskTags),
    riskRemark,
    reason
  }
  if (isBlockingOrderCreation) {
    payload.secondConfirmText = secondConfirmText
  }

  return {
    status: 'ready',
    payload
  } as const
}

export function buildAdminUserStatusPlan(options: {
  activeUserId: string
  user: AdminUserRecord | undefined
  status: 'active' | 'disabled' | 'frozen'
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = options.user?.id.trim() ?? ''
  if (!accountId) {
    return { status: 'invalid', message: 'missing user id' } as const
  }

  if (options.user?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  return {
    status: 'ready',
    accountId,
    nextStatus: options.status
  } as const
}

export function buildAdminUserInviteRelationPlan(options: {
  activeUserId: string
  detail: ReturnType<typeof normalizeAdminUserDetailPayload> | undefined
  form: {
    action: unknown
    reason?: unknown
    referrerAccountId?: unknown
    inviteCode?: unknown
  }
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = options.detail?.id.trim() ?? ''
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_user_id' } as const
  }

  const action = normalizeString(options.form.action)
  if (!isInviteRelationAction(action)) {
    return { status: 'invalid', reason: 'invalid_action' } as const
  }

  const reason = normalizeString(options.form.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }

  const referrerAccountId = normalizeString(options.form.referrerAccountId)
  const inviteCode = normalizeString(options.form.inviteCode)
  if (action === 'rebind' && !referrerAccountId && !inviteCode) {
    return { status: 'invalid', reason: 'missing_referrer' } as const
  }

  const payload: UpdateAdminUserInviteRelationParams = {
    accountId,
    action,
    reason
  }

  if (referrerAccountId) {
    payload.referrerAccountId = referrerAccountId
  }
  if (inviteCode) {
    payload.inviteCode = inviteCode
  }

  return {
    status: 'ready',
    payload
  } as const
}

function normalizePositiveAmount(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(normalizeString(value))

  return Number.isFinite(amount) && amount > 0 ? amount : undefined
}

function normalizeWalletFreezeActionReason(value: unknown) {
  return normalizeString(value)
}

export function buildAdminUserWalletFreezeCreatePlan(options: {
  activeUserId: string
  detail: ReturnType<typeof normalizeAdminUserDetailPayload> | undefined
  form: {
    amount: unknown
    freezeType: unknown
    relatedType?: unknown
    relatedId?: unknown
    reason?: unknown
  }
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = options.detail?.id.trim() ?? ''
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_user_id' } as const
  }

  const amount = normalizePositiveAmount(options.form.amount)
  if (!amount) {
    return { status: 'invalid', reason: 'invalid_amount' } as const
  }

  const freezeType = normalizeString(options.form.freezeType)
  if (!freezeType) {
    return { status: 'invalid', reason: 'missing_freeze_type' } as const
  }

  const reason = normalizeWalletFreezeActionReason(options.form.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }

  const availableBalance = options.detail?.wallet?.availableBalance ?? options.detail?.wallet?.balance ?? 0

  if (amount > availableBalance) {
    return { status: 'invalid', reason: 'amount_exceeds_available_balance' } as const
  }

  const relatedType = normalizeString(options.form.relatedType)
  const relatedId = normalizeString(options.form.relatedId)
  const payload: CreateAdminUserWalletFreezeParams = {
    accountId,
    amount,
    freezeType,
    reason
  }

  if (relatedType) {
    payload.relatedType = relatedType
  }
  if (relatedId) {
    payload.relatedId = relatedId
  }

  return {
    status: 'ready',
    payload
  } as const
}

function buildWalletFreezeActionPlan(options: {
  activeUserId: string
  accountId: string
  freeze: AdminUserWalletFreezeLedgerRecord | undefined
  reason: unknown
}) {
  if (options.activeUserId) {
    return { status: 'busy' } as const
  }

  const accountId = normalizeString(options.accountId)
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_user_id' } as const
  }

  const freezeId = normalizeString(options.freeze?.id)
  if (!freezeId) {
    return { status: 'invalid', reason: 'missing_freeze_id' } as const
  }

  if (options.freeze?.status !== 'active') {
    return { status: 'invalid', reason: 'freeze_not_active' } as const
  }

  const reason = normalizeWalletFreezeActionReason(options.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' } as const
  }

  const payload: AdminUserWalletFreezeActionParams = {
    accountId,
    freezeId,
    reason
  }

  return {
    status: 'ready',
    payload
  } as const
}

export function buildAdminUserWalletFreezeReleasePlan(options: {
  activeUserId: string
  accountId: string
  freeze: AdminUserWalletFreezeLedgerRecord | undefined
  reason: unknown
}) {
  return buildWalletFreezeActionPlan(options)
}

export function buildAdminUserWalletFreezeDeductPlan(options: {
  activeUserId: string
  accountId: string
  freeze: AdminUserWalletFreezeLedgerRecord | undefined
  reason: unknown
}) {
  return buildWalletFreezeActionPlan(options)
}
