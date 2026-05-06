import type {
  AdminCampsiteBookingRecord,
  AdminCampsiteBookingStatus,
  AdminCampsitePaymentStatus,
  AdminCampsiteRecord
} from '@/api/types'

export type CampsiteBookingPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeCampsiteRecord = Partial<Record<keyof AdminCampsiteRecord, unknown>>
type UnsafeCampsiteBookingRecord = Partial<Record<keyof AdminCampsiteBookingRecord, unknown>>

export function evaluateCampsiteBookingsLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback
}

export function normalizeCampsiteBookingFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeCampsitePayload(item: UnsafeCampsiteRecord): AdminCampsiteRecord {
  return {
    id: normalizeString(item.id),
    cityId: normalizeString(item.cityId),
    cityName: normalizeString(item.cityName),
    name: normalizeString(item.name),
    type: normalizeString(item.type),
    minPrice: normalizeNumber(item.minPrice),
    isHot: normalizeBoolean(item.isHot),
    address: normalizeString(item.address),
    rating: normalizeNumber(item.rating),
    reviewCount: normalizeNumber(item.reviewCount),
    siteTypeCount: normalizeNumber(item.siteTypeCount),
    totalStock: normalizeNumber(item.totalStock),
    bookingCount: normalizeNumber(item.bookingCount)
  }
}

export function normalizeCampsiteBookingPayload(
  item: UnsafeCampsiteBookingRecord
): AdminCampsiteBookingRecord {
  return {
    id: normalizeString(item.id),
    orderNo: normalizeString(item.orderNo),
    status: normalizeString(item.status) as AdminCampsiteBookingStatus,
    statusText: normalizeOptionalString(item.statusText),
    campsiteId: normalizeString(item.campsiteId),
    campsiteName: normalizeString(item.campsiteName),
    siteTypeId: normalizeString(item.siteTypeId),
    siteTypeName: normalizeString(item.siteTypeName),
    checkInDate: normalizeString(item.checkInDate),
    checkOutDate: normalizeString(item.checkOutDate),
    guests: normalizeNumber(item.guests),
    contactName: normalizeString(item.contactName),
    contactPhone: normalizeString(item.contactPhone),
    totalAmount: normalizeNumber(item.totalAmount),
    actualAmount: normalizeNumber(item.actualAmount),
    paymentStatus: normalizeString(item.paymentStatus) as AdminCampsitePaymentStatus,
    paymentMethod: normalizeOptionalString(item.paymentMethod),
    createdAt: normalizeString(item.createdAt)
  }
}

export function normalizeCampsiteBookingPagination(
  value: Partial<Record<keyof CampsiteBookingPaginationState, unknown>> | null | undefined,
  fallback: CampsiteBookingPaginationState,
  bookingCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, bookingCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeCampsiteBookingsPagePayload(
  payload: {
    campsites: unknown
    bookings: unknown
    pagination?: Partial<Record<keyof CampsiteBookingPaginationState, unknown>> | null
  },
  fallbackPagination: CampsiteBookingPaginationState
) {
  const campsites = Array.isArray(payload.campsites)
    ? payload.campsites.map((item) => normalizeCampsitePayload(item as UnsafeCampsiteRecord))
    : []
  const bookings = Array.isArray(payload.bookings)
    ? payload.bookings.map((item) => normalizeCampsiteBookingPayload(item as UnsafeCampsiteBookingRecord))
    : []

  return {
    campsites,
    bookings,
    pagination: normalizeCampsiteBookingPagination(payload.pagination, fallbackPagination, bookings.length)
  }
}
