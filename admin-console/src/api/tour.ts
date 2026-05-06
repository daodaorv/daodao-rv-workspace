import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type {
  AdminTourDetailPayload,
  AdminTourBookingListPayload,
  AdminTourBookingListQuery,
  AdminTourListQuery,
  AdminTourCancellationPolicy,
  UpdateAdminTourBatchParams,
  UpdateAdminTourProfileParams,
  AdminTourRecord
} from './types'

function buildTourQuery(params?: AdminTourListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status)
    appendOptionalStringParam(query, 'keyword', input.keyword)
  }

  return buildQueryString(query)
}

function buildTourBookingQuery(params?: AdminTourBookingListQuery) {
  const query = new URLSearchParams()

  appendOptionalStringParam(query, 'status', params?.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'batchStatus', params?.batchStatus, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'tourId', params?.tourId)
  appendOptionalPositiveIntegerParam(query, 'page', params?.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', params?.pageSize)

  return buildQueryString(query)
}

function normalizeStringArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : undefined
}

function normalizeCancellationPolicyArrayBody(value: unknown): AdminTourCancellationPolicy[] | undefined {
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

function normalizeDepartureDateBody(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  return normalized && /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : undefined
}

export function fetchAdminTours(params?: AdminTourListQuery) {
  return request<AdminTourRecord[]>(`/admin/v1/tours${buildTourQuery(params)}`)
}

export function fetchAdminTourDetail(tourId: string) {
  return request<AdminTourDetailPayload>(`/admin/v1/tours/${encodeRequiredPathParam(tourId, 'tourId')}`)
}

export function updateAdminTourProfile(data: UpdateAdminTourProfileParams) {
  const input = data as Partial<UpdateAdminTourProfileParams> | null | undefined
  const body: Partial<Omit<UpdateAdminTourProfileParams, 'tourId'>> = {}

  if (typeof input?.pricePerPerson === 'number' && Number.isFinite(input.pricePerPerson) && input.pricePerPerson >= 0) {
    body.pricePerPerson = input.pricePerPerson
  }
  if (typeof input?.childPrice === 'number' && Number.isFinite(input.childPrice) && input.childPrice >= 0) {
    body.childPrice = input.childPrice
  }
  if (typeof input?.minPeople === 'number' && Number.isInteger(input.minPeople) && input.minPeople >= 1) {
    body.minPeople = input.minPeople
  }
  if (typeof input?.maxPeople === 'number' && Number.isInteger(input.maxPeople) && input.maxPeople >= 1) {
    body.maxPeople = input.maxPeople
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
  const priceIncludes = normalizeStringArrayBody(input?.priceIncludes)
  if (priceIncludes) {
    body.priceIncludes = priceIncludes
  }
  const priceExcludes = normalizeStringArrayBody(input?.priceExcludes)
  if (priceExcludes) {
    body.priceExcludes = priceExcludes
  }
  const bookingNotices = normalizeStringArrayBody(input?.bookingNotices)
  if (bookingNotices) {
    body.bookingNotices = bookingNotices
  }
  const cancellationPolicy = normalizeCancellationPolicyArrayBody(input?.cancellationPolicy)
  if (cancellationPolicy) {
    body.cancellationPolicy = cancellationPolicy
  }

  return request<AdminTourDetailPayload>(
    `/admin/v1/tours/${encodeRequiredPathParam(input?.tourId, 'tourId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function updateAdminTourBatch(data: UpdateAdminTourBatchParams) {
  const input = data as Partial<UpdateAdminTourBatchParams> | null | undefined
  const body: Partial<Omit<UpdateAdminTourBatchParams, 'batchId'>> = {}
  const departureDate = normalizeDepartureDateBody(input?.departureDate)

  if (departureDate) {
    body.departureDate = departureDate
  }
  const status = normalizeOptionalStringParam(input?.status)
  if (['recruiting', 'confirmed', 'departed', 'completed', 'cancelled'].includes(status ?? '')) {
    body.status = status as UpdateAdminTourBatchParams['status']
  }
  if (typeof input?.maxPeople === 'number' && Number.isInteger(input.maxPeople) && input.maxPeople >= 1) {
    body.maxPeople = input.maxPeople
  }

  return request<AdminTourDetailPayload>(
    `/admin/v1/tours/batches/${encodeRequiredPathParam(input?.batchId, 'batchId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminTourBookings(params?: AdminTourBookingListQuery) {
  return request<AdminTourBookingListPayload>(`/admin/v1/tours/bookings${buildTourBookingQuery(params)}`)
}
