import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type { OfferTemplate, OfferTemplateWithHistory, OfferSchedule, OfferAsset, OfferEstimate, OfferEstimateParams, OfferOptionByKind, OfferOptionsPage, OfferOptionsFilter, AdminSpecialOfferDetailPayload, AdminSpecialOfferListPayload, AdminSpecialOfferListQuery, CreateAdminSpecialOfferParams, UpdateAdminSpecialOfferParams } from './types/special-offers'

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

function buildSpecialOfferUpdatePayload(params: UpdateAdminSpecialOfferParams) {
  const input = params as Partial<UpdateAdminSpecialOfferParams> | null | undefined
  const payload: UpdateAdminSpecialOfferParams = {}

  const stringFields = ['expectedUpdatedAt', 'vehicleId', 'pickupStoreId', 'availableStartDate', 'availableEndDate'] as const
  for (const field of stringFields) {
    const normalized = normalizeOptionalStringParam(input?.[field])
    if (normalized) {
      payload[field] = normalized
    }
  }

  const returnStoreIds = normalizeStringArrayBody(input?.returnStoreIds)
  if (returnStoreIds) payload.returnStoreIds = [...new Set(returnStoreIds)]

  if (typeof input?.packagePrice === 'number' && Number.isFinite(input.packagePrice)) {
    payload.packagePrice = input.packagePrice
  }
  if (typeof input?.rentalDays === 'number' && Number.isFinite(input.rentalDays)) {
    payload.rentalDays = input.rentalDays
  }
  if (typeof input?.totalQuota === 'number' && Number.isFinite(input.totalQuota)) {
    payload.totalQuota = input.totalQuota
  }
  if (typeof input?.active === 'boolean') {
    payload.active = input.active
  }
  if (typeof input?.sort === 'number' && Number.isFinite(input.sort)) {
    payload.sort = input.sort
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

export function uploadAdminSpecialOfferAsset(offerId: string, file: File | Blob | { assetId: string }, purpose: 'cover' | 'gallery' | 'detail' | 'video' = 'gallery') {
  const formData = 'assetId' in file ? JSON.stringify({ assetId: file.assetId }) : new FormData()
  if (formData instanceof FormData) formData.set('file', file as Blob)
  return request<{ assetId: string; url: string; purpose: string }>(
    `/admin/v1/special-offers/${encodeRequiredPathParam(offerId, 'offerId')}/assets/upload?purpose=${encodeURIComponent(purpose)}`,
    { method: 'POST', body: formData }
  )
}

const base = '/admin/v1/special-offers'
export function fetchSpecialOfferTemplate() {
  return request<OfferTemplateWithHistory>(base + '/template')
}
export function saveSpecialOfferTemplate(input: OfferTemplate) {
  const { version, announcement, packageIncludes, bookingNotices, turnaroundMinutes } = input
  return request<OfferTemplateWithHistory>(base + '/template', {
    method: 'PUT', body: JSON.stringify({ version, announcement, packageIncludes, bookingNotices, turnaroundMinutes })
  })
}
export function fetchSpecialOfferSchedule(id: string) {
  return request<OfferSchedule>(base + '/' + encodeRequiredPathParam(id, 'offerId') + '/schedule')
}
export function fetchOfferOptions<T extends OfferOptionsFilter>(params: T & { page: number; pageSize: number }) {
  const query = new URLSearchParams({ kind: params.kind, page: String(params.page), pageSize: String(params.pageSize) })
  if (params.kind === 'vehicles') query.set('pickupStoreId', params.pickupStoreId)
  return request<OfferOptionsPage<OfferOptionByKind[T['kind']]>>(base + '/options' + buildQueryString(query))
}
export function estimateSpecialOffer(params: OfferEstimateParams) {
  return request<OfferEstimate>(base + '/estimate', { method: 'POST', body: JSON.stringify(params) })
}
export function fetchSpecialOfferAssets(id: string) {
  return request<OfferAsset[]>(base + '/' + encodeRequiredPathParam(id, 'offerId') + '/assets')
}
export function unlinkSpecialOfferAsset(id: string, asset: OfferAsset) {
  const path = base + '/' + encodeRequiredPathParam(id, 'offerId') + '/assets/' + encodeRequiredPathParam(asset.assetId, 'assetId')
  return request<{removed: boolean}>(path + '?purpose=' + encodeURIComponent(asset.purpose), {method:'DELETE'})
}
