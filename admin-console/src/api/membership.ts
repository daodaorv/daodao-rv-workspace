import { request } from './http'
import {
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { AdjustAdminMembershipGrowthParams, AdminMembershipBenefitListPayload, AdminMembershipBenefitListQuery, AdminMembershipBenefitRecord, AdminMembershipEntitlementActionParams, AdminMembershipEntitlementConsumeParams, AdminMembershipEntitlementRecord, AdminMembershipGrowthLedgerListPayload, AdminMembershipGrowthLedgerListQuery, AdminMembershipOrderListPayload, AdminMembershipOrderListQuery, AdminMembershipPackageListPayload, AdminMembershipPackageListQuery, AdminMembershipPackageRecord, AdminMembershipRefundListPayload, AdminMembershipRefundListQuery, AdminMembershipUserEntitlementsPayload, AdminMembershipUserEntitlementsQuery, CreateAdminMembershipRefundParams, CreateAdminMembershipBenefitParams, CreateAdminMembershipPackageParams, ReviewAdminMembershipRefundParams, UpdateAdminMembershipBenefitParams, UpdateAdminMembershipPackageParams, GrantAdminMembershipParams } from './types/membership'

function assertHasPatchFields(payload: Record<string, unknown>, fieldName: string) {
  if (Object.keys(payload).length === 0) {
    throw new TypeError(`${fieldName} update payload is required`)
  }
}

function normalizeOptionalNonNegativeInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined
  }

  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
}

function buildPackageQuery(params?: AdminMembershipPackageListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
  }

  return buildQueryString(query)
}

function buildUserEntitlementsQuery(params: AdminMembershipUserEntitlementsQuery) {
  const query = new URLSearchParams()
  const keyword = normalizeOptionalStringParam((params as unknown as Record<string, unknown>).keyword)
  if (!keyword) {
    throw new TypeError('keyword is required')
  }
  query.set('keyword', keyword)
  return buildQueryString(query)
}

function appendOptionalIntegerParam(query: URLSearchParams, key: string, value: unknown) {
  const normalized = normalizeOptionalPositiveInteger(value)
  if (typeof normalized === 'number') {
    query.set(key, String(normalized))
  }
}

function buildOrderQuery(params?: AdminMembershipOrderListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null
  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderType', input.orderType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalIntegerParam(query, 'page', input.page)
    appendOptionalIntegerParam(query, 'pageSize', input.pageSize)
  }
  return buildQueryString(query)
}

function buildRefundQuery(params?: AdminMembershipRefundListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null
  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalIntegerParam(query, 'page', input.page)
    appendOptionalIntegerParam(query, 'pageSize', input.pageSize)
  }
  return buildQueryString(query)
}

function buildGrowthLedgerQuery(params?: AdminMembershipGrowthLedgerListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null
  if (input) {
    appendOptionalStringParam(query, 'accountId', input.accountId)
    appendOptionalStringParam(query, 'eventType', input.eventType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalIntegerParam(query, 'page', input.page)
    appendOptionalIntegerParam(query, 'pageSize', input.pageSize)
  }
  return buildQueryString(query)
}

function buildCreateRefundPayload(params: CreateAdminMembershipRefundParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const orderNo = normalizeOptionalStringParam(input.orderNo)
  const reason = normalizeOptionalStringParam(input.reason)
  const amount = normalizeOptionalPositiveInteger(input.amount)
  if (!orderNo) throw new TypeError('orderNo is required')
  if (typeof amount !== 'number') throw new TypeError('refund amount must be a positive integer')
  if (!reason) throw new TypeError('refund reason is required')
  return { orderNo, amount, reason }
}

function buildReviewRefundPayload(params: ReviewAdminMembershipRefundParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const action = input.action === 'approve' || input.action === 'reject' ? input.action : undefined
  const remark = normalizeOptionalStringParam(input.remark)
  if (!action) throw new TypeError('refund review action is required')
  return remark ? { action, remark } : { action }
}

function buildAdjustGrowthPayload(params: AdjustAdminMembershipGrowthParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const accountId = normalizeOptionalStringParam(input.accountId)
  const reason = normalizeOptionalStringParam(input.reason)
  const sourceId = normalizeOptionalStringParam(input.sourceId)
  const points = Number(input.points)
  if (!accountId) throw new TypeError('accountId is required')
  if (!Number.isInteger(points) || points === 0) throw new TypeError('growth points must be a non-zero integer')
  if (!reason) throw new TypeError('growth adjustment reason is required')
  return sourceId ? { accountId, points, reason, sourceId } : { accountId, points, reason }
}
function buildBenefitQuery(params?: AdminMembershipBenefitListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'type', input.type, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
  }

  return buildQueryString(query)
}

function buildPackageUpdatePayload(params: UpdateAdminMembershipPackageParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: UpdateAdminMembershipPackageParams = {}
  const name = normalizeOptionalStringParam(input.name)
  const autoRenewDescription = normalizeOptionalStringParam(input.autoRenewDescription)
  const price = normalizeOptionalNonNegativeInteger(input.price)
  const originalPrice = normalizeOptionalNonNegativeInteger(input.originalPrice)
  const durationMonths = normalizeOptionalNonNegativeInteger(input.durationMonths)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const benefitIds = normalizeStringArray(input.benefitIds)

  if (name) payload.name = name
  if (typeof price === 'number') payload.price = price
  if (typeof originalPrice === 'number') payload.originalPrice = originalPrice
  if (typeof durationMonths === 'number') payload.durationMonths = durationMonths
  if (typeof input.isRecommended === 'boolean') payload.isRecommended = input.isRecommended
  if (typeof input.active === 'boolean') payload.active = input.active
  if (typeof input.autoRenewEnabled === 'boolean') payload.autoRenewEnabled = input.autoRenewEnabled
  if (autoRenewDescription) payload.autoRenewDescription = autoRenewDescription
  if (typeof sort === 'number') payload.sort = sort
  if (benefitIds !== undefined) payload.benefitIds = benefitIds

  assertHasPatchFields(payload as Record<string, unknown>, 'membership package')
  return payload
}

function normalizeOptionalPositiveInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

function normalizeRequiredReason(value: unknown) {
  const reason = normalizeOptionalStringParam(value)
  if (!reason) {
    throw new TypeError('entitlement action reason is required')
  }
  return reason
}

function buildBenefitUpdatePayload(params: UpdateAdminMembershipBenefitParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const payload: UpdateAdminMembershipBenefitParams = {}
  const name = normalizeOptionalStringParam(input.name)
  const description = normalizeOptionalStringParam(input.description)
  const icon = normalizeOptionalStringParam(input.icon)
  const value = normalizeOptionalStringParam(input.value)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  if (name) payload.name = name
  if (description) payload.description = description
  if (icon) payload.icon = icon
  if (typeof input.type === 'string' && input.type.trim()) payload.type = input.type.trim() as UpdateAdminMembershipBenefitParams['type']
  const grantQuantity = normalizeOptionalPositiveInteger(input.grantQuantity)
  const validityDays = normalizeOptionalPositiveInteger(input.validityDays)

  if (value) payload.value = value
  if (typeof grantQuantity === 'number') payload.grantQuantity = grantQuantity
  if (typeof validityDays === 'number') payload.validityDays = validityDays
  if (typeof input.active === 'boolean') payload.active = input.active
  if (typeof sort === 'number') payload.sort = sort

  assertHasPatchFields(payload as Record<string, unknown>, 'membership benefit')
  return payload
}

function buildEntitlementTarget(input: Record<string, unknown>) {
  const supplied = [input.accountId, input.expectedVersion, input.idempotencyKey].filter(value => value !== undefined).length
  if (supplied === 0) return {}
  if (supplied !== 3 || !Number.isInteger(input.expectedVersion) || Number(input.expectedVersion) < 0) throw new TypeError('accountId, expectedVersion and idempotencyKey are required together')
  return { accountId: normalizeRequiredStringParam(input.accountId, 'accountId'), expectedVersion: Number(input.expectedVersion), idempotencyKey: normalizeRequiredStringParam(input.idempotencyKey, 'idempotencyKey') }
}

function buildConsumePayload(params: AdminMembershipEntitlementConsumeParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  const quantity = normalizeOptionalPositiveInteger(input.quantity)
  if (typeof quantity !== 'number') {
    throw new TypeError('consume quantity must be a positive integer')
  }

  return {
    ...buildEntitlementTarget(input),
    quantity,
    reason: normalizeRequiredReason(input.reason)
  }
}

function buildEntitlementActionPayload(params: AdminMembershipEntitlementActionParams) {
  const input = params && typeof params === 'object' ? (params as unknown as Record<string, unknown>) : {}
  return {
    ...buildEntitlementTarget(input),
    reason: normalizeRequiredReason(input.reason)
  }
}


export function fetchAdminMembershipOrders(params?: AdminMembershipOrderListQuery) {
  return request<AdminMembershipOrderListPayload>(`/admin/v1/membership/orders${buildOrderQuery(params)}`)
}

export function fetchAdminMembershipRefunds(params?: AdminMembershipRefundListQuery) {
  return request<AdminMembershipRefundListPayload>(`/admin/v1/membership/refunds${buildRefundQuery(params)}`)
}

export function createAdminMembershipRefund(params: CreateAdminMembershipRefundParams) {
  return request<AdminMembershipRefundListPayload['refunds'][number]>('/admin/v1/membership/refunds', {
    method: 'POST',
    body: JSON.stringify(buildCreateRefundPayload(params))
  })
}

export function reviewAdminMembershipRefund(refundId: string, params: ReviewAdminMembershipRefundParams) {
  return request<AdminMembershipRefundListPayload['refunds'][number]>(
    `/admin/v1/membership/refunds/${encodeRequiredPathParam(refundId, 'refundId')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildReviewRefundPayload(params))
    }
  )
}

export function fetchAdminMembershipGrowthLedgers(params?: AdminMembershipGrowthLedgerListQuery) {
  return request<AdminMembershipGrowthLedgerListPayload>(
    `/admin/v1/membership/growth-ledgers${buildGrowthLedgerQuery(params)}`
  )
}

export function adjustAdminMembershipGrowth(params: AdjustAdminMembershipGrowthParams) {
  return request<AdminMembershipGrowthLedgerListPayload['ledgers'][number]>('/admin/v1/membership/growth-ledgers/adjust', {
    method: 'POST',
    body: JSON.stringify(buildAdjustGrowthPayload(params))
  })
}
export function fetchAdminMembershipPackages(params?: AdminMembershipPackageListQuery) {
  return request<AdminMembershipPackageListPayload>(`/admin/v1/membership/packages${buildPackageQuery(params)}`)
}

export function createAdminMembershipPackage(params: CreateAdminMembershipPackageParams) {
  return request<AdminMembershipPackageRecord>('/admin/v1/membership/packages', { method: 'POST', body: JSON.stringify(params) })
}

export function updateAdminMembershipPackage(packageId: string, params: UpdateAdminMembershipPackageParams) {
  return request<AdminMembershipPackageRecord>(
    `/admin/v1/membership/packages/${encodeRequiredPathParam(packageId, 'packageId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildPackageUpdatePayload(params))
    }
  )
}

export function fetchAdminMembershipBenefits(params?: AdminMembershipBenefitListQuery) {
  return request<AdminMembershipBenefitListPayload>(`/admin/v1/membership/benefits${buildBenefitQuery(params)}`)
}

export function createAdminMembershipBenefit(params: CreateAdminMembershipBenefitParams) {
  return request<AdminMembershipBenefitRecord>('/admin/v1/membership/benefits', { method: 'POST', body: JSON.stringify(params) })
}

export function updateAdminMembershipBenefit(benefitId: string, params: UpdateAdminMembershipBenefitParams) {
  return request<AdminMembershipBenefitRecord>(
    `/admin/v1/membership/benefits/${encodeRequiredPathParam(benefitId, 'benefitId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildBenefitUpdatePayload(params))
    }
  )
}

export function fetchAdminMembershipUserEntitlements(params: AdminMembershipUserEntitlementsQuery) {
  return request<AdminMembershipUserEntitlementsPayload>(
    `/admin/v1/membership/user-entitlements${buildUserEntitlementsQuery(params)}`
  )
}

export function grantAdminMembership(params: GrantAdminMembershipParams) {
  const accountId = normalizeRequiredStringParam(params.accountId, 'accountId')
  const packageId = normalizeRequiredStringParam(params.packageId, 'packageId')
  const reason = normalizeRequiredStringParam(params.reason, 'reason')
  if (!accountId || !packageId || !reason) throw new TypeError('会员授予参数不完整')
  return request<{ accountId: string; packageId: string; memberStartedAt: string; memberEndsAt: string; entitlementIds: string[] }>('/admin/v1/membership/manual-grants', {
    method: 'POST',
    body: JSON.stringify({ accountId, packageId, reason, idempotencyKey: normalizeRequiredStringParam(params.idempotencyKey, 'idempotencyKey') || crypto.randomUUID() })
  })
}

export function consumeAdminMembershipEntitlement(
  entitlementId: string,
  params: AdminMembershipEntitlementConsumeParams
) {
  return request<AdminMembershipEntitlementRecord>(
    `/admin/v1/membership/entitlements/${encodeRequiredPathParam(entitlementId, 'entitlementId')}/consume`,
    {
      method: 'POST',
      body: JSON.stringify(buildConsumePayload(params))
    }
  )
}

export function freezeAdminMembershipEntitlement(
  entitlementId: string,
  params: AdminMembershipEntitlementActionParams
) {
  return request<AdminMembershipEntitlementRecord>(
    `/admin/v1/membership/entitlements/${encodeRequiredPathParam(entitlementId, 'entitlementId')}/freeze`,
    {
      method: 'POST',
      body: JSON.stringify(buildEntitlementActionPayload(params))
    }
  )
}

export function revokeAdminMembershipEntitlement(
  entitlementId: string,
  params: AdminMembershipEntitlementActionParams
) {
  return request<AdminMembershipEntitlementRecord>(
    `/admin/v1/membership/entitlements/${encodeRequiredPathParam(entitlementId, 'entitlementId')}/revoke`,
    {
      method: 'POST',
      body: JSON.stringify(buildEntitlementActionPayload(params))
    }
  )
}
