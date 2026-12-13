import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { AdminInviteRewardListPayload, AdminInviteRewardListQuery, AdminInviteRewardRuleListPayload, AdminInviteRewardRuleRewardType, AdminInviteRewardRuleRecord, AdminInviteRewardRuleTriggerEvent, AdminMarketingShareInviteOperationLogListPayload, AdminMarketingShareInviteOperationLogListQuery, AdminShareAchievementListPayload, AdminShareAchievementRecord, AdminShareInviteSummaryPayload, AdminShareRecordListPayload, AdminShareRecordListQuery, CreateAdminInviteRewardRuleParams, UpdateAdminInviteRewardRuleParams, UpdateAdminInviteRewardStatusParams, UpdateAdminInviteRewardStatusResult, UpdateAdminShareAchievementParams } from './types/marketing'

const rewardStatuses = ['pending', 'approved', 'granted', 'revoked', 'frozen'] as const
const inviteRewardRuleTriggerEvents = ['register', 'first_order_completed', 'hosting_rental_shared_order'] as const
const inviteRewardRuleRewardTypes = ['cash', 'coupon'] as const

function normalizeOptionalNonNegativeInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeOptionalPositiveInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

function normalizeRequiredNonNegativeNumber(value: unknown, fieldName: string) {
  const normalized = typeof value === 'string' ? value.trim() : value
  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new TypeError(`${fieldName} must be non-negative`)
  }

  return parsed
}

function normalizeRewardStatus(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'status')
  if (!rewardStatuses.includes(normalized as (typeof rewardStatuses)[number])) {
    throw new TypeError('status must be pending, approved, granted, revoked, or frozen')
  }

  return normalized as UpdateAdminInviteRewardStatusParams['status']
}

function normalizeInviteRewardRuleTriggerEvent(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'triggerEvent')
  if (!inviteRewardRuleTriggerEvents.includes(normalized as (typeof inviteRewardRuleTriggerEvents)[number])) {
    throw new TypeError('triggerEvent must be register or first_order_completed')
  }

  return normalized as AdminInviteRewardRuleTriggerEvent
}

function normalizeInviteRewardRuleRewardType(value: unknown) {
  const normalized = normalizeRequiredStringParam(value, 'rewardType')
  if (!inviteRewardRuleRewardTypes.includes(normalized as (typeof inviteRewardRuleRewardTypes)[number])) {
    throw new TypeError('rewardType must be cash or coupon')
  }

  return normalized as AdminInviteRewardRuleRewardType
}

function buildShareRecordQuery(params?: AdminShareRecordListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'scene', input.scene, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildInviteRewardQuery(params?: AdminInviteRewardListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'source', input.source, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildOperationLogQuery(params?: AdminMarketingShareInviteOperationLogListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'action', input.action)
    appendOptionalStringParam(query, 'targetType', input.targetType)
    appendOptionalStringParam(query, 'targetId', input.targetId)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeOptionalDateString(value: unknown) {
  if (value === null) return null
  const normalized = normalizeOptionalStringParam(value)
  return normalized || undefined
}

function normalizeOptionalRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function buildShareAchievementUpdatePayload(params: UpdateAdminShareAchievementParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: UpdateAdminShareAchievementParams = {}
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const description = typeof input.description === 'string' ? input.description.trim() : ''
  const icon = typeof input.icon === 'string' ? input.icon.trim() : ''
  const target = normalizeOptionalPositiveInteger(input.target)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  if (name) payload.name = name
  if (description) payload.description = description
  if (icon) payload.icon = icon
  if (typeof target === 'number') payload.target = target
  if (typeof sort === 'number') payload.sort = sort

  if (Object.keys(payload).length === 0) {
    throw new TypeError('share achievement update payload is required')
  }

  payload.reason = normalizeRequiredStringParam(input.reason, 'reason')
  return payload
}

function buildInviteRewardRuleCreatePayload(params: CreateAdminInviteRewardRuleParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const rewardType = normalizeInviteRewardRuleRewardType(input.rewardType)
  const rewardMode = input.rewardMode === 'order_rate' ? 'order_rate' : 'fixed'
  const couponId = normalizeOptionalStringParam(input.couponId)

  if (rewardType === 'coupon' && !couponId) {
    throw new TypeError('couponId is required for coupon rewards')
  }

  const limitPerInviter = normalizeOptionalPositiveInteger(input.limitPerInviter)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const startsAt = normalizeOptionalDateString(input.startsAt)
  const endsAt = normalizeOptionalDateString(input.endsAt)
  const audienceType = normalizeOptionalStringParam(input.audienceType)
  const channelParams = normalizeOptionalRecord(input.channelParams)
  const payload: CreateAdminInviteRewardRuleParams = {
    id: normalizeRequiredStringParam(input.id, 'rule id'),
    name: normalizeRequiredStringParam(input.name, 'rule name'),
    triggerEvent: normalizeInviteRewardRuleTriggerEvent(input.triggerEvent),
    rewardType,
    rewardAmount: normalizeRequiredNonNegativeNumber(input.rewardAmount, 'rewardAmount'),
    rewardMode,
    orderRateBps: input.orderRateBps == null ? null : normalizeRequiredNonNegativeNumber(input.orderRateBps, 'orderRateBps'),
    active: typeof input.active === 'boolean' ? input.active : true
  } as CreateAdminInviteRewardRuleParams

  if (couponId) {
    payload.couponId = couponId
  }
  if (startsAt) payload.startsAt = startsAt
  if (endsAt) payload.endsAt = endsAt
  if (audienceType) payload.audienceType = audienceType
  if (channelParams) payload.channelParams = channelParams
  if (typeof limitPerInviter === 'number') payload.limitPerInviter = limitPerInviter
  if (typeof sort === 'number') payload.sort = sort
  payload.reason = normalizeRequiredStringParam(input.reason, 'reason')

  return payload
}

function buildInviteRewardRuleUpdatePayload(params: UpdateAdminInviteRewardRuleParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: Partial<UpdateAdminInviteRewardRuleParams> = {}

  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const couponId = input.couponId === null ? null : normalizeOptionalStringParam(input.couponId)
  const limitPerInviter = input.limitPerInviter === null ? null : normalizeOptionalPositiveInteger(input.limitPerInviter)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const startsAt = input.startsAt === null ? null : normalizeOptionalDateString(input.startsAt)
  const endsAt = input.endsAt === null ? null : normalizeOptionalDateString(input.endsAt)
  const audienceType = normalizeOptionalStringParam(input.audienceType)
  const channelParams = normalizeOptionalRecord(input.channelParams)

  if (name) payload.name = name
  if (input.triggerEvent !== undefined) payload.triggerEvent = normalizeInviteRewardRuleTriggerEvent(input.triggerEvent)
  if (input.rewardType !== undefined) payload.rewardType = normalizeInviteRewardRuleRewardType(input.rewardType)
  if (input.rewardAmount !== undefined) payload.rewardAmount = normalizeRequiredNonNegativeNumber(input.rewardAmount, 'rewardAmount')
  if (input.rewardMode !== undefined) payload.rewardMode = input.rewardMode === 'order_rate' ? 'order_rate' : 'fixed'
  if (input.orderRateBps !== undefined) payload.orderRateBps = input.orderRateBps == null ? null : normalizeRequiredNonNegativeNumber(input.orderRateBps, 'orderRateBps')
  if (input.couponId !== undefined) payload.couponId = couponId ?? null
  if (input.startsAt !== undefined) payload.startsAt = startsAt ?? null
  if (input.endsAt !== undefined) payload.endsAt = endsAt ?? null
  if (input.audienceType !== undefined && audienceType) payload.audienceType = audienceType
  if (input.channelParams !== undefined && channelParams) payload.channelParams = channelParams
  if (typeof input.active === 'boolean') payload.active = input.active
  if (input.limitPerInviter !== undefined) payload.limitPerInviter = limitPerInviter ?? null
  if (typeof sort === 'number') payload.sort = sort

  if (payload.rewardType === 'coupon' && !payload.couponId) {
    throw new TypeError('couponId is required for coupon rewards')
  }

  if (Object.keys(payload).length === 0) {
    throw new TypeError('invite reward rule update payload is required')
  }

  return {
    ...payload,
    reason: normalizeRequiredStringParam(input.reason, 'reason')
  } as UpdateAdminInviteRewardRuleParams
}

export function fetchAdminShareInviteSummary() {
  return request<AdminShareInviteSummaryPayload>('/admin/v1/marketing/share-invite/summary')
}

export function fetchAdminShareRecords(params?: AdminShareRecordListQuery) {
  return request<AdminShareRecordListPayload>(`/admin/v1/marketing/share-records${buildShareRecordQuery(params)}`)
}

export function fetchAdminInviteRewards(params?: AdminInviteRewardListQuery) {
  return request<AdminInviteRewardListPayload>(`/admin/v1/marketing/invite-rewards${buildInviteRewardQuery(params)}`)
}

export function fetchAdminMarketingShareInviteOperationLogs(params?: AdminMarketingShareInviteOperationLogListQuery) {
  return request<AdminMarketingShareInviteOperationLogListPayload>(
    `/admin/v1/marketing/share-invite/operation-logs${buildOperationLogQuery(params)}`
  )
}

export function fetchAdminInviteRewardRules() {
  return request<AdminInviteRewardRuleListPayload>('/admin/v1/marketing/invite-reward-rules')
}

export function createAdminInviteRewardRule(params: CreateAdminInviteRewardRuleParams) {
  return request<AdminInviteRewardRuleRecord>('/admin/v1/marketing/invite-reward-rules', {
    method: 'POST',
    body: JSON.stringify(buildInviteRewardRuleCreatePayload(params))
  })
}

export function updateAdminInviteRewardRule(ruleId: string, params: UpdateAdminInviteRewardRuleParams) {
  return request<AdminInviteRewardRuleRecord>(
    `/admin/v1/marketing/invite-reward-rules/${encodeRequiredPathParam(ruleId, 'ruleId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildInviteRewardRuleUpdatePayload(params))
    }
  )
}

export function updateAdminInviteRewardStatus(params: UpdateAdminInviteRewardStatusParams) {
  const input = params as Partial<UpdateAdminInviteRewardStatusParams> | null | undefined
  const body = {
    status: normalizeRewardStatus(input?.status),
    reason: normalizeRequiredStringParam(input?.reason, 'reason')
  }

  return request<UpdateAdminInviteRewardStatusResult>(
    `/admin/v1/marketing/invite-rewards/${encodeRequiredPathParam(input?.rewardId, 'rewardId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminShareAchievements() {
  return request<AdminShareAchievementListPayload>('/admin/v1/marketing/share-achievements')
}

export function updateAdminShareAchievement(achievementId: string, params: UpdateAdminShareAchievementParams) {
  return request<AdminShareAchievementRecord>(
    `/admin/v1/marketing/share-achievements/${encodeRequiredPathParam(achievementId, 'achievementId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildShareAchievementUpdatePayload(params))
    }
  )
}
