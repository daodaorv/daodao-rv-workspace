import { request } from './http'
import {
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type {
  AdminMembershipBenefitListPayload,
  AdminMembershipBenefitListQuery,
  AdminMembershipBenefitRecord,
  AdminMembershipPackageListPayload,
  AdminMembershipPackageListQuery,
  AdminMembershipPackageRecord,
  UpdateAdminMembershipBenefitParams,
  UpdateAdminMembershipPackageParams
} from './types'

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
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : {}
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

function buildBenefitUpdatePayload(params: UpdateAdminMembershipBenefitParams) {
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : {}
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
  if (value) payload.value = value
  if (typeof input.active === 'boolean') payload.active = input.active
  if (typeof sort === 'number') payload.sort = sort

  assertHasPatchFields(payload as Record<string, unknown>, 'membership benefit')
  return payload
}

export function fetchAdminMembershipPackages(params?: AdminMembershipPackageListQuery) {
  return request<AdminMembershipPackageListPayload>(`/admin/v1/membership/packages${buildPackageQuery(params)}`)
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

export function updateAdminMembershipBenefit(benefitId: string, params: UpdateAdminMembershipBenefitParams) {
  return request<AdminMembershipBenefitRecord>(
    `/admin/v1/membership/benefits/${encodeRequiredPathParam(benefitId, 'benefitId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildBenefitUpdatePayload(params))
    }
  )
}
