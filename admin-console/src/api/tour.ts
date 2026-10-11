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
import type { AddAdminTourImageParams, AdminTourBatchCalendarItem, AdminTourBatchCalendarPayload, AdminTourBatchCalendarQuery, AdminTourBookingListPayload, AdminTourBookingListQuery, AdminTourBookingRefundPayload, AdminTourListQuery, AdminTourCancellationPolicy, AdminTourDetailPayload, CreateAdminTourBookingRefundParams, DeleteAdminTourImageParams, ReorderAdminTourImagesParams, ReviewAdminTourRefundParams, UpdateAdminTourBatchParams, UpdateAdminTourBatchCalendarParams, UpdateAdminTourBookingStatusParams, UpdateAdminTourBookingStatusResult, UpdateAdminTourProfileParams, AdminTourRecord, CreateAdminTourParams, AdminTourSupplierLine, CreateAdminTourSupplierLineParams } from './types/tours'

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

function buildCalendarQuery(params?: AdminTourBatchCalendarQuery) {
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

function normalizeCalendarStatus(value: unknown): AdminTourBatchCalendarItem['status'] {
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
      const adultPrice = normalizeNonNegativeNumberBody(item.adultPrice)
      const childPrice = normalizeNonNegativeNumberBody(item.childPrice)
      const stock = normalizeNonNegativeIntegerBody(item.stock)

      if (!date || typeof adultPrice !== 'number' || typeof childPrice !== 'number' || typeof stock !== 'number') {
        return null
      }

      const remark = normalizeOptionalStringParam(item.remark)
      return {
        date,
        adultPrice,
        childPrice,
        stock,
        status: normalizeCalendarStatus(item.status),
        ...(remark ? { remark } : {})
      }
    })
    .filter((item): item is AdminTourBatchCalendarItem => Boolean(item))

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

function appendOptionalNullableStringBody(body: Record<string, unknown>, key: string, value: unknown) {
  if (value === undefined) {
    return
  }
  body[key] = normalizeOptionalStringParam(value) ?? null
}

function normalizeDepartureDateBody(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  return normalized && /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : undefined
}

export function fetchAdminTours(params?: AdminTourListQuery) {
  return request<AdminTourRecord[]>(`/admin/v1/tours${buildTourQuery(params)}`)
}

export function createAdminTour(data: CreateAdminTourParams) {
  return request<AdminTourDetailPayload>('/admin/v1/tours', { method: 'POST', body: JSON.stringify(data) })
}

export function fetchAdminTourSuppliers(tourId: string) {
  return request<AdminTourSupplierLine[]>(`/admin/v1/tours/${encodeRequiredPathParam(tourId, 'tourId')}/suppliers`)
}

export function saveAdminTourSupplierLine(data: CreateAdminTourSupplierLineParams) {
  return request<AdminTourSupplierLine>(`/admin/v1/tours/${encodeRequiredPathParam(data.tourId, 'tourId')}/suppliers`, { method: 'POST', body: JSON.stringify({ supplierProductId: data.supplierProductId, role: data.role, costRule: data.costRule ?? {}, basisPoints: data.basisPoints ?? null }) })
}

export function removeAdminTourSupplierLine(tourId: string, lineId: string) {
  return request<AdminTourSupplierLine>(`/admin/v1/tours/${encodeRequiredPathParam(tourId, 'tourId')}/suppliers/${encodeRequiredPathParam(lineId, 'lineId')}`, { method: 'DELETE' })
}

export function fetchAdminTourDetail(tourId: string) {
  return request<AdminTourDetailPayload>(`/admin/v1/tours/${encodeRequiredPathParam(tourId, 'tourId')}`)
}

export function updateAdminTourProfile(data: UpdateAdminTourProfileParams) {
  const input = data as Partial<UpdateAdminTourProfileParams> | null | undefined
  const body: Partial<Omit<UpdateAdminTourProfileParams, 'tourId'>> = {}

  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierType', input?.supplierType)
  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierName', input?.supplierName)
  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierContactName', input?.supplierContactName)
  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierContactPhone', input?.supplierContactPhone)
  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierProductName', input?.supplierProductName)
  appendOptionalNullableStringBody(body as Record<string, unknown>, 'supplierProductCode', input?.supplierProductCode)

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

export function addAdminTourImage(data: AddAdminTourImageParams) {
  const input = data as Partial<AddAdminTourImageParams> | null | undefined
  const url = normalizeRequiredStringParam(input?.url, 'image url')
  const sort = normalizeOptionalPositiveIntegerParam(input?.sort)

  return request<AdminTourDetailPayload>(
    `/admin/v1/tours/${encodeRequiredPathParam(input?.tourId, 'tourId')}/images`,
    {
      method: 'POST',
      body: JSON.stringify({
        url,
        ...(typeof sort === 'number' ? { sort } : {})
      })
    }
  )
}

export function uploadAdminTourImage(tourId: string, file: File, purpose: 'gallery' | 'cover' = 'gallery') {
  const form = new FormData()
  form.append('file', file)
  return request<{ assetId: string; url: string; tour: AdminTourDetailPayload }>(
    `/admin/v1/tours/${encodeRequiredPathParam(tourId, 'tourId')}/images/upload?purpose=${purpose}`,
    { method: 'POST', body: form }
  )
}

export function reorderAdminTourImages(data: ReorderAdminTourImagesParams) {
  const input = data as Partial<ReorderAdminTourImagesParams> | null | undefined
  const images = normalizeImageArrayBody(input?.images)

  if (images.length === 0) {
    throw new TypeError('images are required')
  }

  return request<AdminTourDetailPayload>(
    `/admin/v1/tours/${encodeRequiredPathParam(input?.tourId, 'tourId')}/images/order`,
    {
      method: 'PATCH',
      body: JSON.stringify({ images })
    }
  )
}

export function deleteAdminTourImage(data: DeleteAdminTourImageParams) {
  const input = data as Partial<DeleteAdminTourImageParams> | null | undefined

  return request<AdminTourDetailPayload>(
    `/admin/v1/tours/${encodeRequiredPathParam(input?.tourId, 'tourId')}/images`,
    {
      method: 'DELETE',
      body: JSON.stringify({
        url: normalizeRequiredStringParam(input?.url, 'image url')
      })
    }
  )
}

export function fetchAdminTourBatchCalendar(params: AdminTourBatchCalendarQuery) {
  return request<AdminTourBatchCalendarPayload>(
    `/admin/v1/tours/batches/${encodeRequiredPathParam(params?.batchId, 'batchId')}/calendar${buildCalendarQuery(params)}`
  )
}

export function updateAdminTourBatchCalendar(data: UpdateAdminTourBatchCalendarParams) {
  const input = data as Partial<UpdateAdminTourBatchCalendarParams> | null | undefined

  return request<AdminTourBatchCalendarPayload>(
    `/admin/v1/tours/batches/${encodeRequiredPathParam(input?.batchId, 'batchId')}/calendar`,
    {
      method: 'PUT',
      body: JSON.stringify({
        items: normalizeCalendarItemsBody(input?.items)
      })
    }
  )
}

export function createAdminTourBookingRefund(data: CreateAdminTourBookingRefundParams) {
  const input = data as Partial<CreateAdminTourBookingRefundParams> | null | undefined

  return request<AdminTourBookingRefundPayload>(
    `/admin/v1/tours/bookings/${encodeRequiredPathParam(input?.orderNo, 'orderNo')}/refunds`,
    {
      method: 'POST',
      body: JSON.stringify({
        amount: normalizePositiveNumberBody(input?.amount, 'amount'),
        reason: normalizeRequiredStringParam(input?.reason, 'reason')
      })
    }
  )
}

export function reviewAdminTourRefund(data: ReviewAdminTourRefundParams) {
  const input = data as Partial<ReviewAdminTourRefundParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)

  return request<AdminTourBookingRefundPayload>(
    `/admin/v1/tours/refunds/${encodeRequiredPathParam(input?.refundNo, 'refundNo')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        action: normalizeReviewActionParam(input?.action),
        ...(remark ? { remark } : {})
      })
    }
  )
}

export function fetchAdminTourBookings(params?: AdminTourBookingListQuery) {
  return request<AdminTourBookingListPayload>(`/admin/v1/tours/bookings${buildTourBookingQuery(params)}`)
}

export function updateAdminTourBookingStatus(data: UpdateAdminTourBookingStatusParams) {
  const input = data as Partial<UpdateAdminTourBookingStatusParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)

  return request<UpdateAdminTourBookingStatusResult>(
    `/admin/v1/tours/bookings/${encodeRequiredPathParam(input?.orderNo, 'orderNo')}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: normalizeRequiredStringParam(input?.status, 'status'),
        ...(remark ? { remark } : {})
      })
    }
  )
}
