import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type { AdminSpecialOfferDetailPayload, AdminSpecialOfferListPayload, AdminSpecialOfferListQuery, CreateAdminSpecialOfferParams, UpdateAdminSpecialOfferParams } from './types/special-offers'

function buildSpecialOfferQuery(params?: AdminSpecialOfferListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? (params as Record<string, unknown>) : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeStringArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
    : undefined
}

function normalizePackageIncludesBody(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined
  }

  const items = value
    .map((item) => {
      const record = item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null
      const name = normalizeOptionalStringParam(record?.name)
      const description = normalizeOptionalStringParam(record?.description)

      if (!name && !description) {
        return null
      }

      if (!name || !description) {
        return null
      }

      return { name, description }
    })
    .filter((item): item is { name: string; description: string } => Boolean(item))

  return items.length > 0 ? items : []
}

function normalizeCancellationPolicyBody(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined
  }

  const items = value
    .map((item) => {
      const record = item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null
      const condition = normalizeOptionalStringParam(record?.condition)
      const result = normalizeOptionalStringParam(record?.result)

      if (!condition && !result) {
        return null
      }

      if (!condition || !result) {
        return null
      }

      return { condition, result }
    })
    .filter((item): item is { condition: string; result: string } => Boolean(item))

  return items.length > 0 ? items : []
}

function buildSpecialOfferUpdatePayload(params: UpdateAdminSpecialOfferParams) {
  const input = params as Partial<UpdateAdminSpecialOfferParams> | null | undefined
  const payload: UpdateAdminSpecialOfferParams = {}

  const stringFields = ['routeKey', 'routeFrom', 'routeTo', 'vehicleId', 'pickupStoreId', 'returnStoreId', 'availableStartDate', 'availableEndDate'] as const
  for (const field of stringFields) {
    const normalized = normalizeOptionalStringParam(input?.[field])
    if (normalized) {
      payload[field] = field === 'routeKey' ? normalized.toLowerCase() : normalized
    }
  }

  if (typeof input?.packagePrice === 'number' && Number.isFinite(input.packagePrice)) {
    payload.packagePrice = input.packagePrice
  }
  if (typeof input?.originalPrice === 'number' && Number.isFinite(input.originalPrice)) {
    payload.originalPrice = input.originalPrice
  }
  if (typeof input?.rentalDays === 'number' && Number.isFinite(input.rentalDays)) {
    payload.rentalDays = input.rentalDays
  }
  if (typeof input?.totalQuota === 'number' && Number.isFinite(input.totalQuota)) {
    payload.totalQuota = input.totalQuota
  }
  if (typeof input?.announcement === 'string' && input.announcement.trim()) {
    payload.announcement = input.announcement.trim()
  }
  if (typeof input?.active === 'boolean') {
    payload.active = input.active
  }
  if (typeof input?.sort === 'number' && Number.isFinite(input.sort)) {
    payload.sort = input.sort
  }

  const packageIncludes = normalizePackageIncludesBody(input?.packageIncludes)
  if (packageIncludes) {
    payload.packageIncludes = packageIncludes
  }

  const bookingNotices = normalizeStringArrayBody(input?.bookingNotices)
  if (bookingNotices) {
    payload.bookingNotices = bookingNotices
  }

  const cancellationPolicy = normalizeCancellationPolicyBody(input?.cancellationPolicy)
  if (cancellationPolicy) {
    payload.cancellationPolicy = cancellationPolicy
  }

  return payload
}

export function fetchAdminSpecialOffers(params?: AdminSpecialOfferListQuery) {
  return request<AdminSpecialOfferListPayload>(`/admin/v1/special-offers${buildSpecialOfferQuery(params)}`)
}

export function fetchAdminSpecialOfferDetail(offerId: string) {
  return request<AdminSpecialOfferDetailPayload>(`/admin/v1/special-offers/${encodeRequiredPathParam(offerId, 'offerId')}`)
}

export function updateAdminSpecialOffer(offerId: string, params: UpdateAdminSpecialOfferParams) {
  return request<AdminSpecialOfferDetailPayload>(
    `/admin/v1/special-offers/${encodeRequiredPathParam(offerId, 'offerId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildSpecialOfferUpdatePayload(params))
    }
  )
}

export function createAdminSpecialOffer(params: CreateAdminSpecialOfferParams | UpdateAdminSpecialOfferParams) {
  return request<AdminSpecialOfferDetailPayload>('/admin/v1/special-offers', {
    method: 'POST',
    body: JSON.stringify(buildSpecialOfferUpdatePayload(params))
  })
}

export function uploadAdminSpecialOfferAsset(offerId: string, file: File | Blob, purpose: 'cover' | 'gallery' | 'detail' | 'video' = 'gallery') {
  const formData = new FormData()
  formData.set('file', file)
  return request<{ assetId: string; url: string; purpose: string }>(
    `/admin/v1/special-offers/${encodeRequiredPathParam(offerId, 'offerId')}/assets/upload?purpose=${encodeURIComponent(purpose)}`,
    { method: 'POST', body: formData }
  )
}
