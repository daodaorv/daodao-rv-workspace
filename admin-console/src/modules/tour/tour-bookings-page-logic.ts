import type {
  AdminTourBatchStatus,
  AdminTourBookingRecord,
  AdminTourBookingStatus,
  AdminTourPaymentStatus,
  AdminTourRecord
} from '@/api/types'

export type TourBookingPaginationState = {
  current: number
  pageSize: number
  total: number
  pages: number
}

type UnsafeTourRecord = Partial<Record<keyof AdminTourRecord, unknown>>
type UnsafeTourBookingRecord = Partial<Record<keyof AdminTourBookingRecord, unknown>>

export function evaluateTourBookingsLoad(state: { loading: boolean }) {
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
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

export function normalizeTourBookingFilter(value: unknown) {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeTourPayload(item: UnsafeTourRecord): AdminTourRecord {
  return {
    id: normalizeString(item.id),
    title: normalizeString(item.title),
    destination: normalizeString(item.destination),
    days: normalizeNumber(item.days),
    minPeople: normalizeNumber(item.minPeople),
    maxPeople: normalizeNumber(item.maxPeople),
    minPrice: normalizeNumber(item.minPrice),
    childPrice: normalizeNumber(item.childPrice),
    isHot: normalizeBoolean(item.isHot),
    status: normalizeString(item.status),
    batchCount: normalizeNumber(item.batchCount),
    activeBatchCount: normalizeNumber(item.activeBatchCount),
    bookingCount: normalizeNumber(item.bookingCount),
    createdAt: normalizeString(item.createdAt),
    updatedAt: normalizeString(item.updatedAt)
  }
}

export function normalizeTourBookingPayload(item: UnsafeTourBookingRecord): AdminTourBookingRecord {
  return {
    id: normalizeString(item.id),
    orderNo: normalizeString(item.orderNo),
    status: normalizeString(item.status) as AdminTourBookingStatus,
    statusText: normalizeOptionalString(item.statusText),
    batchStatus: normalizeString(item.batchStatus) as AdminTourBatchStatus,
    batchStatusText: normalizeOptionalString(item.batchStatusText),
    tourId: normalizeString(item.tourId),
    tourTitle: normalizeString(item.tourTitle),
    destination: normalizeString(item.destination),
    batchId: normalizeString(item.batchId),
    batchDate: normalizeString(item.batchDate),
    adults: normalizeNumber(item.adults),
    children: normalizeNumber(item.children),
    guests: normalizeNumber(item.guests),
    contactName: normalizeString(item.contactName),
    contactPhone: normalizeString(item.contactPhone),
    totalAmount: normalizeNumber(item.totalAmount),
    actualAmount: normalizeNumber(item.actualAmount),
    paymentStatus: normalizeString(item.paymentStatus) as AdminTourPaymentStatus,
    paymentMethod: normalizeOptionalString(item.paymentMethod),
    createdAt: normalizeString(item.createdAt)
  }
}

export function normalizeTourBookingPagination(
  value: Partial<Record<keyof TourBookingPaginationState, unknown>> | null | undefined,
  fallback: TourBookingPaginationState,
  bookingCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, bookingCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeTourBookingsPagePayload(
  payload: {
    tours: unknown
    bookings: unknown
    pagination?: Partial<Record<keyof TourBookingPaginationState, unknown>> | null
  },
  fallbackPagination: TourBookingPaginationState
) {
  const tours = Array.isArray(payload.tours)
    ? payload.tours.map((item) => normalizeTourPayload(item as UnsafeTourRecord))
    : []
  const bookings = Array.isArray(payload.bookings)
    ? payload.bookings.map((item) => normalizeTourBookingPayload(item as UnsafeTourBookingRecord))
    : []

  return {
    tours,
    bookings,
    pagination: normalizeTourBookingPagination(payload.pagination, fallbackPagination, bookings.length)
  }
}
