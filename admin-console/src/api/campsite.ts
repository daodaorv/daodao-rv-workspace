import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type {
  AdminCampsiteBookingListPayload,
  AdminCampsiteBookingListQuery,
  AdminCampsiteDetailPayload,
  AdminCampsiteListQuery,
  AdminCampsiteRecord,
  UpdateAdminCampsiteProfileParams,
  UpdateAdminCampsiteSiteTypeParams
} from './types'

function buildCampsiteQuery(params?: AdminCampsiteListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status)
    appendOptionalStringParam(query, 'keyword', input.keyword)
  }

  return buildQueryString(query)
}

function buildBookingQuery(params?: AdminCampsiteBookingListQuery) {
  const query = new URLSearchParams()

  appendOptionalStringParam(query, 'status', params?.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'campsiteId', params?.campsiteId)
  appendOptionalPositiveIntegerParam(query, 'page', params?.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', params?.pageSize)

  return buildQueryString(query)
}

function normalizeStringArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : undefined
}

function normalizeFacilityArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
        .map((item) => ({
          name: normalizeOptionalStringParam(item.name) ?? '',
          icon: normalizeOptionalStringParam(item.icon) ?? ''
        }))
        .filter((item) => item.name)
    : undefined
}

function normalizeCancellationPolicyArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
        .map((item) => ({
          condition: normalizeOptionalStringParam(item.condition) ?? '',
          result: normalizeOptionalStringParam(item.result) ?? ''
        }))
        .filter((item) => item.condition && item.result)
    : undefined
}

export function fetchAdminCampsites(params?: AdminCampsiteListQuery) {
  return request<AdminCampsiteRecord[]>(`/admin/v1/campsites${buildCampsiteQuery(params)}`)
}

export function fetchAdminCampsiteDetail(campsiteId: string) {
  return request<AdminCampsiteDetailPayload>(`/admin/v1/campsites/${encodeRequiredPathParam(campsiteId, 'campsiteId')}`)
}

export function updateAdminCampsiteProfile(data: UpdateAdminCampsiteProfileParams) {
  const input = data as Partial<UpdateAdminCampsiteProfileParams> | null | undefined
  const body: Partial<Omit<UpdateAdminCampsiteProfileParams, 'campsiteId'>> = {}

  if (typeof input?.minPrice === 'number' && Number.isFinite(input.minPrice) && input.minPrice >= 0) {
    body.minPrice = input.minPrice
  }
  if (typeof input?.isHot === 'boolean') {
    body.isHot = input.isHot
  }
  const status = normalizeOptionalStringParam(input?.status)
  if (status === 'active' || status === 'inactive') {
    body.status = status
  }
  if (input && Object.prototype.hasOwnProperty.call(input, 'announcement')) {
    body.announcement = normalizeOptionalStringParam(input.announcement) ?? null
  }

  const tags = normalizeStringArrayBody(input?.tags)
  if (tags) {
    body.tags = tags
  }
  const features = normalizeStringArrayBody(input?.features)
  if (features) {
    body.features = features
  }
  const checkInNotices = normalizeStringArrayBody(input?.checkInNotices)
  if (checkInNotices) {
    body.checkInNotices = checkInNotices
  }
  const facilities = normalizeFacilityArrayBody(input?.facilities)
  if (facilities) {
    body.facilities = facilities
  }
  const cancellationPolicy = normalizeCancellationPolicyArrayBody(input?.cancellationPolicy)
  if (cancellationPolicy) {
    body.cancellationPolicy = cancellationPolicy
  }

  return request<AdminCampsiteDetailPayload>(
    `/admin/v1/campsites/${encodeRequiredPathParam(input?.campsiteId, 'campsiteId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminCampsiteSiteType(data: UpdateAdminCampsiteSiteTypeParams) {
  const input = data as Partial<UpdateAdminCampsiteSiteTypeParams> | null | undefined
  const body: Partial<Omit<UpdateAdminCampsiteSiteTypeParams, 'siteTypeId'>> = {}

  if (typeof input?.price === 'number' && Number.isFinite(input.price) && input.price >= 0) {
    body.price = input.price
  }
  if (typeof input?.totalStock === 'number' && Number.isInteger(input.totalStock) && input.totalStock >= 0) {
    body.totalStock = input.totalStock
  }
  const status = normalizeOptionalStringParam(input?.status)
  if (status === 'active' || status === 'inactive') {
    body.status = status
  }

  return request<AdminCampsiteDetailPayload>(
    `/admin/v1/campsites/site-types/${encodeRequiredPathParam(input?.siteTypeId, 'siteTypeId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminCampsiteBookings(params?: AdminCampsiteBookingListQuery) {
  return request<AdminCampsiteBookingListPayload>(
    `/admin/v1/campsites/bookings${buildBookingQuery(params)}`
  )
}
