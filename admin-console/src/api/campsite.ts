import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalPositiveIntegerParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type { AddAdminCampsiteImageParams, AdminCampsiteBookingListPayload, AdminCampsiteBookingListQuery, AdminCampsiteBookingRefundPayload, AdminCampsiteDetailPayload, AdminCampsiteSiteCalendarItem, AdminCampsiteSiteCalendarPayload, AdminCampsiteSiteCalendarQuery, AdminCampsiteListQuery, AdminCampsiteRecord, CreateAdminCampsiteParams, CreateAdminCampsiteBookingRefundParams, DeleteAdminCampsiteImageParams, ReorderAdminCampsiteImagesParams, ReviewAdminCampsiteRefundParams, UpdateAdminCampsiteBookingStatusParams, UpdateAdminCampsiteBookingStatusResult, UpdateAdminCampsiteSiteCalendarParams, UpdateAdminCampsiteProfileParams, UpdateAdminCampsiteSiteTypeParams } from './types/campsites'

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

function buildCalendarQuery(params?: AdminCampsiteSiteCalendarQuery) {
  const query = new URLSearchParams()

  appendOptionalStringParam(query, 'startDate', params?.startDate)
  appendOptionalStringParam(query, 'endDate', params?.endDate)

  return buildQueryString(query)
}

function normalizePositiveNumberBody(value: unknown, fieldName: string) {
  const parsed = typeof value === 'number' ? value : Number(value)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new TypeError(`${fieldName} must be positive`)
  }

  return parsed
}

function normalizeNonNegativeNumberBody(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeNonNegativeIntegerBody(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeImageArrayBody(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => normalizeOptionalStringParam(item)).filter((item): item is string => Boolean(item))
    : []
}

function normalizeCalendarStatus(value: unknown): AdminCampsiteSiteCalendarItem['status'] {
  const normalized = normalizeOptionalStringParam(value)
  return normalized === 'closed' ? 'closed' : 'available'
}

function normalizeCalendarItemsBody(value: unknown) {
  if (!Array.isArray(value)) {
    throw new TypeError('calendar items are required')
  }

  const items = value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item) => {
      const date = normalizeOptionalStringParam(item.date)
      const price = normalizeNonNegativeNumberBody(item.price)
      const stock = normalizeNonNegativeIntegerBody(item.stock)

      if (!date || typeof price !== 'number' || typeof stock !== 'number') {
        return null
      }

      const remark = normalizeOptionalStringParam(item.remark)
      return {
        date,
        price,
        stock,
        status: normalizeCalendarStatus(item.status),
        ...(remark ? { remark } : {})
      }
    })
    .filter((item): item is AdminCampsiteSiteCalendarItem => Boolean(item))

  if (items.length === 0) {
    throw new TypeError('calendar items are required')
  }

  return items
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

export function createCampsiteSiteType(id: string, site: { name: string; description: string; area: number; capacity: number; price: number; totalStock: number }) {
  return request<{ id: string }>(`/admin/v1/campsites/${encodeURIComponent(id)}/site-types`, { method: 'POST', body: JSON.stringify(site) })
}

export function fetchCampsiteBookingOptions() {
  return request<Array<{ id: string; name: string }>>('/admin/v1/campsites/booking-options')
}

export function fetchCampsiteStoreOptions() {
  return request<Array<{ id: string; name: string }>>('/admin/v1/campsites/store-options')
}

export function createAdminCampsite(params: CreateAdminCampsiteParams) {
  return request<AdminCampsiteDetailPayload>('/admin/v1/campsites', { method: 'POST', body: JSON.stringify(params) })
}

export function fetchAdminCampsiteDetail(campsiteId: string) {
  return request<AdminCampsiteDetailPayload>(`/admin/v1/campsites/${encodeRequiredPathParam(campsiteId, 'campsiteId')}`)
}

export function updateAdminCampsiteProfile(data: UpdateAdminCampsiteProfileParams) {
  const input = data as Partial<UpdateAdminCampsiteProfileParams> | null | undefined
  const body: Partial<Omit<UpdateAdminCampsiteProfileParams, 'campsiteId'>> = {}

  if (input?.responsibleStoreId) body.responsibleStoreId = input.responsibleStoreId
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

export function addAdminCampsiteImage(data: AddAdminCampsiteImageParams) {
  const input = data as Partial<AddAdminCampsiteImageParams> | null | undefined
  const url = normalizeRequiredStringParam(input?.url, 'image url')
  const sort = normalizeOptionalPositiveIntegerParam(input?.sort)

  return request<AdminCampsiteDetailPayload>(
    `/admin/v1/campsites/${encodeRequiredPathParam(input?.campsiteId, 'campsiteId')}/images`,
    {
      method: 'POST',
      body: JSON.stringify({
        url,
        ...(typeof sort === 'number' ? { sort } : {})
      })
    }
  )
}

export function uploadAdminCampsiteImage(campsiteId: string, file: File, purpose: 'gallery' | 'cover' = 'gallery') {
  const form = new FormData()
  form.append('file', file)
  return request<{ assetId: string; url: string; campsite: AdminCampsiteDetailPayload }>(
    `/admin/v1/campsites/${encodeRequiredPathParam(campsiteId, 'campsiteId')}/images/upload?purpose=${purpose}`,
    { method: 'POST', body: form }
  )
}

export function reorderAdminCampsiteImages(data: ReorderAdminCampsiteImagesParams) {
  const input = data as Partial<ReorderAdminCampsiteImagesParams> | null | undefined
  const images = normalizeImageArrayBody(input?.images)

  if (images.length === 0) {
    throw new TypeError('images are required')
  }

  return request<AdminCampsiteDetailPayload>(
    `/admin/v1/campsites/${encodeRequiredPathParam(input?.campsiteId, 'campsiteId')}/images/order`,
    {
      method: 'PATCH',
      body: JSON.stringify({ images })
    }
  )
}

export function deleteAdminCampsiteImage(data: DeleteAdminCampsiteImageParams) {
  const input = data as Partial<DeleteAdminCampsiteImageParams> | null | undefined

  return request<AdminCampsiteDetailPayload>(
    `/admin/v1/campsites/${encodeRequiredPathParam(input?.campsiteId, 'campsiteId')}/images`,
    {
      method: 'DELETE',
      body: JSON.stringify({
        url: normalizeRequiredStringParam(input?.url, 'image url')
      })
    }
  )
}

export function fetchAdminCampsiteSiteCalendar(params: AdminCampsiteSiteCalendarQuery) {
  return request<AdminCampsiteSiteCalendarPayload>(
    `/admin/v1/campsites/site-types/${encodeRequiredPathParam(params?.siteTypeId, 'siteTypeId')}/calendar${buildCalendarQuery(params)}`
  )
}

export function updateAdminCampsiteSiteCalendar(data: UpdateAdminCampsiteSiteCalendarParams) {
  const input = data as Partial<UpdateAdminCampsiteSiteCalendarParams> | null | undefined

  return request<AdminCampsiteSiteCalendarPayload>(
    `/admin/v1/campsites/site-types/${encodeRequiredPathParam(input?.siteTypeId, 'siteTypeId')}/calendar`,
    {
      method: 'PUT',
      body: JSON.stringify({
        items: normalizeCalendarItemsBody(input?.items)
      })
    }
  )
}

export function createAdminCampsiteBookingRefund(data: CreateAdminCampsiteBookingRefundParams & { requestKey: string }) {
  const input = data

  return request<AdminCampsiteBookingRefundPayload>(
    `/admin/v1/campsites/bookings/${encodeRequiredPathParam(input?.orderNo, 'orderNo')}/refunds`,
    {
      method: 'POST',
      body: JSON.stringify({
        amount: normalizePositiveNumberBody(input?.amount, 'amount'),
        requestKey: normalizeRequiredStringParam(input?.requestKey, 'requestKey'),
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function queryAdminCampsiteRefund(refundNo: string) {
  return request<AdminCampsiteBookingRefundPayload>(`/admin/v1/campsites/refunds/${encodeRequiredPathParam(refundNo, 'refundNo')}/query`, { method: 'POST' })
}

export function reviewAdminCampsiteRefund(data: ReviewAdminCampsiteRefundParams) {
  const input = data as Partial<ReviewAdminCampsiteRefundParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)

  return request<AdminCampsiteBookingRefundPayload>(
    `/admin/v1/campsites/refunds/${encodeRequiredPathParam(input?.refundNo, 'refundNo')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        action: normalizeReviewActionParam(input?.action),
        ...(remark ? { remark } : {})
      })
    }
  )
}

export function fetchAdminCampsiteBookings(params?: AdminCampsiteBookingListQuery) {
  return request<AdminCampsiteBookingListPayload>(
    `/admin/v1/campsites/bookings${buildBookingQuery(params)}`
  )
}

export function updateAdminCampsiteBookingStatus(data: UpdateAdminCampsiteBookingStatusParams) {
  const input = data as Partial<UpdateAdminCampsiteBookingStatusParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)

  return request<UpdateAdminCampsiteBookingStatusResult>(
    `/admin/v1/campsites/bookings/${encodeRequiredPathParam(input?.orderNo, 'orderNo')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: normalizeRequiredStringParam(input?.status, 'status'),
        ...(remark ? { remark } : {})
      })
    }
  )
}
