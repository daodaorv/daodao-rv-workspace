import type { AdminInviteRewardRecord, AdminInviteRewardRuleRecord, AdminInviteRewardRuleRewardType, AdminInviteRewardRuleTriggerEvent, AdminMarketingShareInviteOperationLogRecord, AdminShareAchievementRecord, AdminShareInviteAttributionSummary, AdminShareInviteAccount, AdminShareInviteConversionQualitySummary, AdminShareInviteTopInviterRecord, AdminShareSceneFunnelRecord, AdminShareRecord, CreateAdminInviteRewardRuleParams, UpdateAdminInviteRewardRuleParams, UpdateAdminInviteRewardStatusParams, UpdateAdminShareAchievementParams } from '@/api/types/marketing'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

const rewardStatuses = ['pending', 'approved', 'granted', 'revoked', 'frozen'] as const
const inviteRewardRuleTriggerEvents = ['register', 'first_order_completed', 'hosting_rental_shared_order'] as const
const inviteRewardRuleRewardTypes = ['cash', 'coupon'] as const

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNullableString(value: unknown) {
  if (value === null) return null
  const normalized = normalizeString(value)
  return normalized || null
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {}
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.map(normalizeString).filter(Boolean)
}

function normalizeAttributionSummaryPayload(value: unknown): AdminShareInviteAttributionSummary {
  const source = isRecord(value) ? value : {}

  return {
    attributedGrossRevenue: normalizeNumber(source.attributedGrossRevenue),
    attributedRefundAmount: normalizeNumber(source.attributedRefundAmount),
    attributedNetRevenue: normalizeNumber(source.attributedNetRevenue),
    rewardPoolAmount: normalizeNumber(source.rewardPoolAmount),
    rewardPoolRoi: normalizeNumber(source.rewardPoolRoi),
    rewardPoolCostRate: normalizeNumber(source.rewardPoolCostRate)
  }
}

function normalizeConversionQualitySummaryPayload(value: unknown): AdminShareInviteConversionQualitySummary {
  const source = isRecord(value) ? value : {}

  return {
    viewToRegistrationRate: normalizeNumber(source.viewToRegistrationRate),
    registrationToPaidRate: normalizeNumber(source.registrationToPaidRate),
    paidToCompletedRate: normalizeNumber(source.paidToCompletedRate),
    rewardCostPerRegistration: normalizeNumber(source.rewardCostPerRegistration),
    rewardCostPerPaidAccount: normalizeNumber(source.rewardCostPerPaidAccount),
    rewardCostPerCompletedAccount: normalizeNumber(source.rewardCostPerCompletedAccount),
    netRevenuePerRegistration: normalizeNumber(source.netRevenuePerRegistration),
    netRevenuePerPaidAccount: normalizeNumber(source.netRevenuePerPaidAccount),
    netRevenuePerCompletedAccount: normalizeNumber(source.netRevenuePerCompletedAccount)
  }
}

function normalizeShareSceneFunnelPayload(value: unknown): AdminShareSceneFunnelRecord {
  const source = isRecord(value) ? value : {}

  return {
    scene: normalizeString(source.scene),
    shareCount: normalizeNumber(source.shareCount),
    viewCount: normalizeNumber(source.viewCount),
    conversionCount: normalizeNumber(source.conversionCount),
    clickConversionRate: normalizeNumber(source.clickConversionRate),
    shareConversionRate: normalizeNumber(source.shareConversionRate)
  }
}

function normalizeTopInviterPayload(value: unknown): AdminShareInviteTopInviterRecord {
  const source = isRecord(value) ? value : {}

  return {
    accountId: normalizeString(source.accountId),
    account: normalizeAccount(source.account),
    registrationCount: normalizeNumber(source.registrationCount),
    paidOrderCount: normalizeNumber(source.paidOrderCount),
    completedOrderCount: normalizeNumber(source.completedOrderCount),
    grossRevenue: normalizeNumber(source.grossRevenue),
    refundAmount: normalizeNumber(source.refundAmount),
    netRevenue: normalizeNumber(source.netRevenue),
    rewardPoolAmount: normalizeNumber(source.rewardPoolAmount),
    rewardPoolRoi: normalizeNumber(source.rewardPoolRoi),
    rewardPoolCostRate: normalizeNumber(source.rewardPoolCostRate)
  }
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 1 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizePagination(value: unknown, fallback: PaginationPayload): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, fallback.total),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

function normalizeAccount(value: unknown): AdminShareInviteAccount | null {
  if (!isRecord(value)) {
    return null
  }

  const id = normalizeString(value.id)
  if (!id) {
    return null
  }

  return {
    id,
    phone: normalizeString(value.phone),
    nickname: normalizeString(value.nickname),
    avatar: normalizeString(value.avatar),
    inviteCode: normalizeString(value.inviteCode)
  }
}

function normalizeRewardStatus(value: unknown) {
  const normalized = normalizeString(value)
  return rewardStatuses.includes(normalized as (typeof rewardStatuses)[number]) ? normalized : ''
}

function normalizeInviteRewardRuleTriggerEvent(value: unknown): AdminInviteRewardRuleTriggerEvent {
  const normalized = normalizeString(value)
  return inviteRewardRuleTriggerEvents.includes(normalized as (typeof inviteRewardRuleTriggerEvents)[number])
    ? (normalized as AdminInviteRewardRuleTriggerEvent)
    : 'register'
}

function normalizeInviteRewardRuleRewardType(value: unknown): AdminInviteRewardRuleRewardType {
  const normalized = normalizeString(value)
  return inviteRewardRuleRewardTypes.includes(normalized as (typeof inviteRewardRuleRewardTypes)[number])
    ? (normalized as AdminInviteRewardRuleRewardType)
    : 'cash'
}

export function evaluateAdminShareInviteLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminShareInviteFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminShareInviteSummaryPayload(value: unknown) {
  const source = isRecord(value) ? value : {}

  return {
    totalShares: normalizeNumber(source.totalShares),
    totalViews: normalizeNumber(source.totalViews),
    totalConversions: normalizeNumber(source.totalConversions),
    totalRegistrations: normalizeNumber(source.totalRegistrations),
    totalOrders: normalizeNumber(source.totalOrders),
    totalPaidOrders: normalizeNumber(source.totalPaidOrders),
    totalCompletedOrders: normalizeNumber(source.totalCompletedOrders),
    clickConversionRate: normalizeNumber(source.clickConversionRate),
    registrationConversionRate: normalizeNumber(source.registrationConversionRate),
    paidOrderConversionRate: normalizeNumber(source.paidOrderConversionRate),
    completedOrderConversionRate: normalizeNumber(source.completedOrderConversionRate),
    inviteRewardCount: normalizeNumber(source.inviteRewardCount),
    pendingRewardCount: normalizeNumber(source.pendingRewardCount),
    approvedRewardCount: normalizeNumber(source.approvedRewardCount),
    grantedRewardCount: normalizeNumber(source.grantedRewardCount),
    revokedRewardCount: normalizeNumber(source.revokedRewardCount),
    frozenRewardCount: normalizeNumber(source.frozenRewardCount),
    pendingRewardAmount: normalizeNumber(source.pendingRewardAmount),
    approvedRewardAmount: normalizeNumber(source.approvedRewardAmount),
    grantedRewardAmount: normalizeNumber(source.grantedRewardAmount),
    attributionSummary: normalizeAttributionSummaryPayload(source.attributionSummary),
    conversionQualitySummary: normalizeConversionQualitySummaryPayload(source.conversionQualitySummary),
    shareSceneFunnels: Array.isArray(source.shareSceneFunnels)
      ? source.shareSceneFunnels.map(normalizeShareSceneFunnelPayload).filter((item) => Boolean(item.scene))
      : [],
    topInviters: Array.isArray(source.topInviters)
      ? source.topInviters.map(normalizeTopInviterPayload).filter((item) => Boolean(item.accountId))
      : []
  }
}

export function normalizeAdminShareRecordPayload(value: unknown): AdminShareRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    accountId: normalizeString(source.accountId),
    scene: normalizeString(source.scene),
    method: normalizeString(source.method),
    businessId: normalizeString(source.businessId),
    shareTime: normalizeString(source.shareTime),
    viewCount: normalizeNumber(source.viewCount),
    conversionCount: normalizeNumber(source.conversionCount),
    account: normalizeAccount(source.account)
  }
}

export function normalizeAdminShareRecordListPayload(
  payload: { records?: unknown; pagination?: unknown },
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}

  return {
    records: Array.isArray(source.records)
      ? source.records.map(normalizeAdminShareRecordPayload).filter((record) => Boolean(record.id))
      : [],
    pagination: normalizePagination(source.pagination, fallbackPagination)
  }
}

export function normalizeAdminInviteRewardPayload(value: unknown): AdminInviteRewardRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    inviterAccountId: normalizeString(source.inviterAccountId),
    invitedAccountId: normalizeString(source.invitedAccountId),
    rewardAmount: normalizeNumber(source.rewardAmount),
    rewardStatus: normalizeString(source.rewardStatus),
    rewardSource: normalizeString(source.rewardSource),
    rewardType: normalizeString(source.rewardType) || 'cash',
    ruleId: normalizeNullableString(source.ruleId),
    couponId: normalizeNullableString(source.couponId),
    orderId: normalizeNullableString(source.orderId),
    orderNo: normalizeNullableString(source.orderNo),
    settledAt: normalizeNullableString(source.settledAt),
    reviewStatus: normalizeString(source.reviewStatus),
    lifecycleStatus: normalizeString(source.lifecycleStatus),
    riskStatus: normalizeString(source.riskStatus) || 'clear',
    riskReasons: normalizeStringArray(source.riskReasons),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt),
    inviter: normalizeAccount(source.inviter),
    invited: normalizeAccount(source.invited)
  }
}

export function normalizeAdminInviteRewardListPayload(
  payload: { rewards?: unknown; pagination?: unknown },
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}

  return {
    rewards: Array.isArray(source.rewards)
      ? source.rewards.map(normalizeAdminInviteRewardPayload).filter((reward) => Boolean(reward.id))
      : [],
    pagination: normalizePagination(source.pagination, fallbackPagination)
  }
}

export function normalizeAdminShareAchievementPayload(value: unknown): AdminShareAchievementRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    description: normalizeString(source.description),
    icon: normalizeString(source.icon),
    target: normalizePositiveInteger(source.target, 1),
    sort: normalizeNonNegativeInteger(source.sort, 0),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminShareAchievementListPayload(payload: { achievements?: unknown }) {
  const source = isRecord(payload) ? payload : {}

  return {
    achievements: Array.isArray(source.achievements)
      ? source.achievements.map(normalizeAdminShareAchievementPayload).filter((achievement) => Boolean(achievement.id))
      : []
  }
}

export function normalizeAdminInviteRewardRulePayload(value: unknown): AdminInviteRewardRuleRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    triggerEvent: normalizeInviteRewardRuleTriggerEvent(source.triggerEvent),
    ...(source.rewardMode === 'order_rate' ? { rewardMode: 'order_rate' as const, orderRateBps: source.orderRateBps == null ? null : Number(source.orderRateBps) } : {}),
    rewardType: normalizeInviteRewardRuleRewardType(source.rewardType),
    rewardAmount: normalizeNumber(source.rewardAmount),
    couponId: normalizeString(source.couponId),
    startsAt: normalizeNullableString(source.startsAt),
    endsAt: normalizeNullableString(source.endsAt),
    audienceType: normalizeString(source.audienceType) || 'all',
    channelParams: normalizeRecord(source.channelParams),
    campaignStatus: normalizeString(source.campaignStatus) || 'active',
    active: normalizeBoolean(source.active),
    limitPerInviter:
      source.limitPerInviter === null ? null : normalizePositiveInteger(source.limitPerInviter, 0) || null,
    sort: normalizeNonNegativeInteger(source.sort, 0),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminMarketingShareInviteOperationLogPayload(value: unknown): AdminMarketingShareInviteOperationLogRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    module: normalizeString(source.module) || 'marketing',
    action: normalizeString(source.action),
    actorId: normalizeString(source.actorId),
    actorPhone: normalizeString(source.actorPhone),
    actorName: normalizeString(source.actorName),
    targetType: normalizeString(source.targetType),
    targetId: normalizeString(source.targetId),
    reason: normalizeString(source.reason),
    before: isRecord(source.before) ? source.before : null,
    after: isRecord(source.after) ? source.after : null,
    metadata: isRecord(source.metadata) ? source.metadata : null,
    createdAt: normalizeString(source.createdAt)
  }
}

export function normalizeAdminMarketingShareInviteOperationLogListPayload(
  payload: { logs?: unknown; pagination?: unknown },
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}

  return {
    logs: Array.isArray(source.logs)
      ? source.logs.map(normalizeAdminMarketingShareInviteOperationLogPayload).filter((log) => Boolean(log.id))
      : [],
    pagination: normalizePagination(source.pagination, fallbackPagination)
  }
}

export function normalizeAdminInviteRewardRuleListPayload(payload: { rules?: unknown }) {
  const source = isRecord(payload) ? payload : {}

  return {
    rules: Array.isArray(source.rules)
      ? source.rules.map(normalizeAdminInviteRewardRulePayload).filter((rule) => Boolean(rule.id))
      : []
  }
}

export function buildAdminInviteRewardStatusPlan(options: {
  activeRewardId: string
  rewardId: unknown
  status: unknown
  reason: unknown
}) {
  if (options.activeRewardId) {
    return { status: 'busy' } as const
  }

  const rewardId = normalizeString(options.rewardId)
  if (!rewardId) {
    return { status: 'invalid', message: 'missing reward id' } as const
  }

  const status = normalizeRewardStatus(options.status)
  if (!status) {
    return { status: 'invalid', message: 'invalid reward status' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  return {
    status: 'ready',
    rewardId,
    payload: {
      status,
      reason
    } as UpdateAdminInviteRewardStatusParams
  } as const
}

export function buildAdminShareAchievementUpdatePlan(options: {
  activeAchievementId: string
  achievementId: unknown
  name: unknown
  description: unknown
  icon: unknown
  target: unknown
  sort: unknown
  reason: unknown
}) {
  if (options.activeAchievementId) {
    return { status: 'busy' } as const
  }

  const achievementId = normalizeString(options.achievementId)
  if (!achievementId) {
    return { status: 'invalid', message: 'missing achievement id' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: 'name is required' } as const
  }

  const description = normalizeString(options.description)
  if (!description) {
    return { status: 'invalid', message: 'description is required' } as const
  }

  const icon = normalizeString(options.icon)
  if (!icon) {
    return { status: 'invalid', message: 'icon is required' } as const
  }

  const target = Number(options.target)
  if (!Number.isInteger(target) || target < 1) {
    return { status: 'invalid', message: 'target must be positive' } as const
  }

  const sort = Number(options.sort)
  if (!Number.isInteger(sort) || sort < 0) {
    return { status: 'invalid', message: 'sort must be non-negative' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  return {
    status: 'ready',
    achievementId,
    payload: {
      name,
      description,
      icon,
      target,
      sort,
      reason
    } as UpdateAdminShareAchievementParams
  } as const
}

export function buildAdminInviteRewardRuleCreatePlan(options: {
  activeRuleId: string
  id: unknown
  name: unknown
  triggerEvent: unknown
  rewardType: unknown
  rewardAmount: unknown
  rewardMode?: unknown
  orderRateBps?: unknown
  couponId?: unknown
  startsAt?: unknown
  endsAt?: unknown
  audienceType?: unknown
  channelParams?: unknown
  active: unknown
  limitPerInviter?: unknown
  sort?: unknown
  reason: unknown
}) {
  if (options.activeRuleId) {
    return { status: 'busy' } as const
  }

  const id = normalizeString(options.id)
  if (!id) {
    return { status: 'invalid', message: 'rule id is required' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: 'rule name is required' } as const
  }

  const triggerEvent = normalizeString(options.triggerEvent)
  if (!inviteRewardRuleTriggerEvents.includes(triggerEvent as (typeof inviteRewardRuleTriggerEvents)[number])) {
    return { status: 'invalid', message: 'invalid trigger event' } as const
  }

  const rewardType = normalizeString(options.rewardType)
  if (!inviteRewardRuleRewardTypes.includes(rewardType as (typeof inviteRewardRuleRewardTypes)[number])) {
    return { status: 'invalid', message: 'invalid reward type' } as const
  }

  const rewardAmount = Number(options.rewardAmount)
  if (!Number.isFinite(rewardAmount) || rewardAmount < 0) {
    return { status: 'invalid', message: 'reward amount must be non-negative' } as const
  }
  const rewardMode = options.rewardMode === 'order_rate' ? 'order_rate' : 'fixed'
  const orderRateBps = options.orderRateBps == null || options.orderRateBps === '' ? null : Number(options.orderRateBps)
  if (rewardMode === 'order_rate' && (triggerEvent === 'register' || orderRateBps == null || !Number.isInteger(orderRateBps) || orderRateBps < 0 || orderRateBps > 10000)) return { status: 'invalid', message: '请选用订单事件并填写有效奖励比例' } as const

  const couponId = normalizeString(options.couponId)
  if (rewardType === 'coupon' && !couponId) {
    return { status: 'invalid', message: 'coupon id is required' } as const
  }

  const limitPerInviter = Number(options.limitPerInviter)
  if (options.limitPerInviter !== undefined && options.limitPerInviter !== '' && (!Number.isInteger(limitPerInviter) || limitPerInviter < 1)) {
    return { status: 'invalid', message: 'limit per inviter must be positive' } as const
  }

  const sort = Number(options.sort)
  if (options.sort !== undefined && options.sort !== '' && (!Number.isInteger(sort) || sort < 0)) {
    return { status: 'invalid', message: 'sort must be non-negative' } as const
  }

  const startsAt = normalizeString(options.startsAt)
  const endsAt = normalizeString(options.endsAt)
  const audienceType = normalizeString(options.audienceType)
  const channelParams = normalizeRecord(options.channelParams)

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  const payload: CreateAdminInviteRewardRuleParams = {
    id,
    name,
    triggerEvent: triggerEvent as AdminInviteRewardRuleTriggerEvent,
    rewardType: rewardType as AdminInviteRewardRuleRewardType,
    rewardAmount,
    rewardMode,
    orderRateBps,
    active: normalizeBoolean(options.active, true)
  } as CreateAdminInviteRewardRuleParams

  if (couponId) payload.couponId = couponId
  if (startsAt) payload.startsAt = startsAt
  if (endsAt) payload.endsAt = endsAt
  if (audienceType) payload.audienceType = audienceType
  if (Object.keys(channelParams).length > 0) payload.channelParams = channelParams
  if (Number.isInteger(limitPerInviter) && limitPerInviter >= 1) payload.limitPerInviter = limitPerInviter
  if (Number.isInteger(sort) && sort >= 0) payload.sort = sort
  payload.reason = reason

  return {
    status: 'ready',
    payload
  } as const
}

export function buildAdminInviteRewardRuleUpdatePlan(options: {
  activeRuleId: string
  ruleId: unknown
  name?: unknown
  triggerEvent?: unknown
  rewardType?: unknown
  rewardAmount?: unknown
  rewardMode?: unknown
  orderRateBps?: unknown
  couponId?: unknown
  startsAt?: unknown
  endsAt?: unknown
  audienceType?: unknown
  channelParams?: unknown
  active?: unknown
  limitPerInviter?: unknown
  sort?: unknown
  reason: unknown
}) {
  if (options.activeRuleId) {
    return { status: 'busy' } as const
  }

  const ruleId = normalizeString(options.ruleId)
  if (!ruleId) {
    return { status: 'invalid', message: 'rule id is required' } as const
  }

  const payload: Partial<UpdateAdminInviteRewardRuleParams> = {}
  const name = normalizeString(options.name)
  const triggerEvent = normalizeString(options.triggerEvent)
  const rewardType = normalizeString(options.rewardType)
  const couponId = normalizeString(options.couponId)
  const startsAt = normalizeString(options.startsAt)
  const endsAt = normalizeString(options.endsAt)
  const audienceType = normalizeString(options.audienceType)
  const channelParams = normalizeRecord(options.channelParams)

  if (name) payload.name = name
  if (options.triggerEvent !== undefined && triggerEvent) {
    if (!inviteRewardRuleTriggerEvents.includes(triggerEvent as (typeof inviteRewardRuleTriggerEvents)[number])) {
      return { status: 'invalid', message: 'invalid trigger event' } as const
    }
    payload.triggerEvent = triggerEvent as AdminInviteRewardRuleTriggerEvent
  }
  if (options.rewardType !== undefined && rewardType) {
    if (!inviteRewardRuleRewardTypes.includes(rewardType as (typeof inviteRewardRuleRewardTypes)[number])) {
      return { status: 'invalid', message: 'invalid reward type' } as const
    }
    payload.rewardType = rewardType as AdminInviteRewardRuleRewardType
  }
  if (options.rewardAmount !== undefined) {
    const rewardAmount = Number(options.rewardAmount)
    if (!Number.isFinite(rewardAmount) || rewardAmount < 0 || (rewardAmount === 0 && payload.rewardType !== 'coupon')) {
      return { status: 'invalid', message: 'reward amount must be non-negative' } as const
    }
    payload.rewardAmount = rewardAmount
  }
  if (options.rewardMode !== undefined || options.orderRateBps !== undefined) {
    const rewardMode = options.rewardMode === 'order_rate' ? 'order_rate' : 'fixed'
    const orderRateBps = options.orderRateBps == null || options.orderRateBps === '' ? null : Number(options.orderRateBps)
    if (rewardMode === 'order_rate' && (orderRateBps == null || !Number.isInteger(orderRateBps) || orderRateBps < 0 || orderRateBps > 10000)) return { status: 'invalid', message: '请输入有效订单奖励比例' } as const
    payload.rewardMode = rewardMode; payload.orderRateBps = orderRateBps
  }
  if (options.couponId !== undefined) payload.couponId = couponId || null
  if (options.startsAt !== undefined) payload.startsAt = startsAt || null
  if (options.endsAt !== undefined) payload.endsAt = endsAt || null
  if (options.audienceType !== undefined && audienceType) payload.audienceType = audienceType
  if (options.channelParams !== undefined) payload.channelParams = channelParams
  if (typeof options.active === 'boolean') payload.active = options.active
  if (options.limitPerInviter === null) {
    payload.limitPerInviter = null
  } else if (options.limitPerInviter !== undefined && options.limitPerInviter !== '') {
    const limitPerInviter = Number(options.limitPerInviter)
    if (!Number.isInteger(limitPerInviter) || limitPerInviter < 1) {
      return { status: 'invalid', message: 'limit per inviter must be positive' } as const
    }
    payload.limitPerInviter = limitPerInviter
  }
  if (options.sort !== undefined && options.sort !== '') {
    const sort = Number(options.sort)
    if (!Number.isInteger(sort) || sort < 0) {
      return { status: 'invalid', message: 'sort must be non-negative' } as const
    }
    payload.sort = sort
  }

  if (payload.rewardType === 'coupon' && !payload.couponId) {
    return { status: 'invalid', message: 'coupon id is required' } as const
  }

  const reason = normalizeString(options.reason)
  if (!reason) {
    return { status: 'invalid', message: 'reason is required' } as const
  }

  return {
    status: 'ready',
    ruleId,
    payload: {
      ...payload,
      reason
    } as UpdateAdminInviteRewardRuleParams
  } as const
}
