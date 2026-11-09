import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { AdminUserWalletFreezeActionParams, AdminUserWalletFreezeActionResult, AdminUserExportPayload, AdminUserDetailPayload, AdminInviteRelationAction, AdminUserListPayload, AdminUserListQuery, AdminUserRiskLevel, CreateAdminUserWalletFreezeParams, UpdateAdminUserInviteRelationParams, UpdateAdminUserInviteRelationResult, UpdateAdminUserRiskParams, UpdateAdminUserRiskResult, UpdateAdminUserStatusParams, UpdateAdminUserStatusResult } from './types/users'
import type { AdminUserMembershipSummaryPayload, AdminUserMembershipSummaryQuery } from './types/users'

function buildUserQuery(params?: AdminUserListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'userType', input.userType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'riskLevel', input.riskLevel, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeRiskLevelParam(value: unknown): AdminUserRiskLevel {
  const normalized = normalizeRequiredStringParam(value, 'riskLevel')
  if (!['normal', 'watch', 'restricted', 'blocked'].includes(normalized)) {
    throw new TypeError('riskLevel must be normal, watch, restricted or blocked')
  }

  return normalized as AdminUserRiskLevel
}

function normalizeInviteRelationActionParam(value: unknown): AdminInviteRelationAction {
  const normalized = normalizeRequiredStringParam(value, 'action')
  if (!['freeze', 'clear', 'restore', 'rebind'].includes(normalized)) {
    throw new TypeError('action must be freeze, clear, restore or rebind')
  }

  return normalized as AdminInviteRelationAction
}

function normalizeStringArrayParam(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const result: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const normalized = normalizeOptionalStringParam(item)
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

function normalizePositiveAmountParam(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  const amount = typeof normalized === 'number' ? normalized : Number(normalized)

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TypeError('amount must be positive')
  }

  return amount
}

export function fetchAdminUsers(params?: AdminUserListQuery) {
  return request<AdminUserListPayload>(`/admin/v1/users${buildUserQuery(params)}`)
}

export function exportAdminUsers(params?: AdminUserListQuery) {
  return request<AdminUserExportPayload>(`/admin/v1/users/export${buildUserQuery(params)}`)
}

export function fetchAdminUserDetail(accountId: string) {
  return request<AdminUserDetailPayload>(`/admin/v1/users/${encodeRequiredPathParam(accountId, 'accountId')}`)
}

export function fetchAdminUserMembershipSummary(accountId: string, params: AdminUserMembershipSummaryQuery = {}) {
  const id = encodeRequiredPathParam(accountId, 'accountId')
  const query = new URLSearchParams()
  for (const [key, maximum] of [['eventPage', 100000], ['eventPageSize', 50]] as const) {
    const value = params[key]
    if (value === undefined) continue
    if (!Number.isInteger(value) || value < 1 || value > maximum) throw new TypeError(`${key} must be a positive integer no greater than ${maximum}`)
    query.set(key, String(value))
  }
  return request<AdminUserMembershipSummaryPayload>(`/admin/v1/users/${id}/membership-summary${buildQueryString(query)}`)
}

export function updateAdminUserStatus(data: UpdateAdminUserStatusParams) {
  const input = data as Partial<UpdateAdminUserStatusParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const body: { status: string; reason?: string } = {
    status: normalizeRequiredStringParam(input?.status, 'status')
  }

  if (reason) {
    body.reason = reason
  }

  return request<UpdateAdminUserStatusResult>(
    `/admin/v1/users/${encodeRequiredPathParam(input?.accountId, 'accountId')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminUserRisk(data: UpdateAdminUserRiskParams) {
  const input = data as Partial<UpdateAdminUserRiskParams> | null | undefined
  const riskRemark = normalizeOptionalStringParam(input?.riskRemark)
  const body: {
    riskLevel: AdminUserRiskLevel
    riskTags: string[]
    riskRemark?: string
    reason?: string
    secondConfirmText?: string
  } = {
    riskLevel: normalizeRiskLevelParam(input?.riskLevel),
    riskTags: normalizeStringArrayParam(input?.riskTags)
  }

  if (riskRemark) {
    body.riskRemark = riskRemark
  }
  body.reason = normalizeRequiredStringParam(input?.reason, 'reason')
  const secondConfirmText = normalizeOptionalStringParam(input?.secondConfirmText)
  if (secondConfirmText) {
    body.secondConfirmText = secondConfirmText
  }

  return request<UpdateAdminUserRiskResult>(
    `/admin/v1/users/${encodeRequiredPathParam(input?.accountId, 'accountId')}/risk`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminUserInviteRelation(data: UpdateAdminUserInviteRelationParams) {
  const input = data as Partial<UpdateAdminUserInviteRelationParams> | null | undefined
  const action = normalizeInviteRelationActionParam(input?.action)
  const referrerAccountId = normalizeOptionalStringParam(input?.referrerAccountId)
  const inviteCode = normalizeOptionalStringParam(input?.inviteCode)
  const reason = normalizeRequiredStringParam(input?.reason, 'reason')
  const body: {
    action: AdminInviteRelationAction
    referrerAccountId?: string
    inviteCode?: string
    reason?: string
  } = {
    action
  }

  if (action === 'rebind' && !referrerAccountId && !inviteCode) {
    throw new TypeError('rebind requires referrerAccountId or inviteCode')
  }

  if (referrerAccountId) {
    body.referrerAccountId = referrerAccountId
  }
  if (inviteCode) {
    body.inviteCode = inviteCode
  }
  body.reason = reason

  return request<UpdateAdminUserInviteRelationResult>(
    `/admin/v1/users/${encodeRequiredPathParam(input?.accountId, 'accountId')}/invite-relation`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function createAdminUserWalletFreeze(data: CreateAdminUserWalletFreezeParams) {
  const input = data as Partial<CreateAdminUserWalletFreezeParams> | null | undefined
  const relatedType = normalizeOptionalStringParam(input?.relatedType)
  const relatedId = normalizeOptionalStringParam(input?.relatedId)
  const reason = normalizeRequiredStringParam(input?.reason, 'reason')
  const body: {
    amount: number
    freezeType: string
    relatedType?: string
    relatedId?: string
    reason?: string
  } = {
    amount: normalizePositiveAmountParam(input?.amount),
    freezeType: normalizeRequiredStringParam(input?.freezeType, 'freezeType')
  }

  if (relatedType) {
    body.relatedType = relatedType
  }
  if (relatedId) {
    body.relatedId = relatedId
  }
  body.reason = reason

  return request<AdminUserWalletFreezeActionResult>(
    `/admin/v1/users/${encodeRequiredPathParam(input?.accountId, 'accountId')}/wallet-freezes`,
    {
      method: 'POST',
      body: JSON.stringify(body)
    }
  )
}

function buildWalletFreezeActionBody(data: AdminUserWalletFreezeActionParams) {
  const input = data as Partial<AdminUserWalletFreezeActionParams> | null | undefined

  return {
    accountId: encodeRequiredPathParam(input?.accountId, 'accountId'),
    freezeId: encodeRequiredPathParam(input?.freezeId, 'freezeId'),
    body: JSON.stringify({
      reason: normalizeRequiredStringParam(input?.reason, 'reason')
    })
  }
}

export function releaseAdminUserWalletFreeze(data: AdminUserWalletFreezeActionParams) {
  const { accountId, freezeId, body } = buildWalletFreezeActionBody(data)

  return request<AdminUserWalletFreezeActionResult>(
    `/admin/v1/users/${accountId}/wallet-freezes/${freezeId}/release`,
    {
      method: 'POST',
      body
    }
  )
}

export function deductAdminUserWalletFreeze(data: AdminUserWalletFreezeActionParams) {
  const { accountId, freezeId, body } = buildWalletFreezeActionBody(data)

  return request<AdminUserWalletFreezeActionResult>(
    `/admin/v1/users/${accountId}/wallet-freezes/${freezeId}/deduct`,
    {
      method: 'POST',
      body
    }
  )
}
