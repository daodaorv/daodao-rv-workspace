import { resolveVehicleImageUrl } from './image-url.ts'

export interface SpecialOfferRoute {
  from: string
  to: string
}

export interface SpecialOfferDateRange {
  start: string
  end: string
}

export interface SpecialOfferVehicleSpecification {
  label: string
  value: string
}

export interface SpecialOfferVehicle {
  id: string
  name: string
  type: string
  image: string
  images: string[]
  seats: number
  beds: number
  features: string[]
  specifications: SpecialOfferVehicleSpecification[]
}

export interface SpecialOfferStore {
  id: string
  name: string
  address: string
}

export interface SpecialOfferPackageInclude {
  name: string
  description: string
}

export interface SpecialOfferCancellationPolicy {
  condition: string
  result: string
}

export interface SpecialOfferListItem {
  id: string
  route: SpecialOfferRoute
  vehicle: SpecialOfferVehicle
  packagePrice: number
  originalPrice: number
  rentalDays: number
  availableTimeRange: SpecialOfferDateRange
  remainingQuota: number
  totalQuota: number
}

export interface SpecialOfferDetail extends SpecialOfferListItem {
  announcement: string
  pickupStore: SpecialOfferStore
  returnStores: SpecialOfferStore[]
  packageIncludes: SpecialOfferPackageInclude[]
  bookingNotices: string[]
  cancellationPolicy: SpecialOfferCancellationPolicy[]
}

export interface SpecialOfferListParams {
  route?: string
  priceRange?: string
  sortBy?: string
  page?: number
  limit?: number
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function toTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return fallback
}

function toPositiveInteger(value: unknown, fallback = 0): number {
  const parsed = Math.floor(toNumber(value, fallback))
  return parsed > 0 ? parsed : fallback
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => toTrimmedString(item))
    .filter(Boolean)
}

function toVehicleImageArray(value: unknown): string[] {
  return toStringArray(value).map((item) => resolveVehicleImageUrl(item))
}

function normalizeDateRange(raw: unknown): SpecialOfferDateRange {
  const record = toRecord(raw)
  return {
    start: toTrimmedString(record?.start),
    end: toTrimmedString(record?.end)
  }
}

function normalizeVehicle(raw: unknown): SpecialOfferVehicle {
  const record = toRecord(raw)
  const rawImage = toTrimmedString(record?.image)
  const images = toVehicleImageArray(record?.images)
  const image = rawImage ? resolveVehicleImageUrl(rawImage) : ''
  const normalizedImages = images.length > 0 ? images : image ? [image] : []
  const specificationList = Array.isArray(record?.specifications)
    ? record.specifications
        .map((item) => {
          const spec = toRecord(item)
          const label = toTrimmedString(spec?.label)
          const value = toTrimmedString(spec?.value)
          if (!label && !value) {
            return null
          }
          return {
            label,
            value
          }
        })
        .filter(Boolean) as SpecialOfferVehicleSpecification[]
    : []

  return {
    id: toTrimmedString(record?.id ?? record?.vehicleId),
    name: toTrimmedString(record?.name),
    type: toTrimmedString(record?.type),
    image: image || normalizedImages[0] || '',
    images: normalizedImages,
    seats: toPositiveInteger(record?.seats, 0),
    beds: toPositiveInteger(record?.beds, 0),
    features: toStringArray(record?.features),
    specifications: specificationList
  }
}

function normalizeStore(raw: unknown): SpecialOfferStore {
  const record = toRecord(raw)
  return {
    id: toTrimmedString(record?.id ?? record?.storeId),
    name: toTrimmedString(record?.name),
    address: toTrimmedString(record?.address)
  }
}

function normalizeRoute(raw: unknown): SpecialOfferRoute {
  const record = toRecord(raw)
  return {
    from: toTrimmedString(record?.from),
    to: toTrimmedString(record?.to)
  }
}

function normalizeRentalDays(raw: Record<string, unknown> | null): number {
  return toPositiveInteger(raw?.rentalDays ?? raw?.fixedRentalDays, 1)
}

export function normalizeSpecialOfferListItem(raw: unknown): SpecialOfferListItem | null {
  const record = toRecord(raw)
  const id = toTrimmedString(record?.id)

  if (!id) {
    return null
  }

  return {
    id,
    route: normalizeRoute(record?.route),
    vehicle: normalizeVehicle(record?.vehicle),
    packagePrice: toNumber(record?.packagePrice),
    originalPrice: toNumber(record?.originalPrice),
    rentalDays: normalizeRentalDays(record),
    availableTimeRange: normalizeDateRange(record?.availableTimeRange),
    remainingQuota: toPositiveInteger(record?.remainingQuota, 0),
    totalQuota: toPositiveInteger(record?.totalQuota, 0)
  }
}

export function normalizeSpecialOfferDetail(raw: unknown): SpecialOfferDetail | null {
  const base = normalizeSpecialOfferListItem(raw)
  const record = toRecord(raw)

  if (!base || !record) {
    return null
  }

  const packageIncludes = Array.isArray(record.packageIncludes)
    ? record.packageIncludes
        .map((item) => {
          const include = toRecord(item)
          const name = toTrimmedString(include?.name)
          const description = toTrimmedString(include?.description)
          if (!name && !description) {
            return null
          }
          return { name, description }
        })
        .filter(Boolean) as SpecialOfferPackageInclude[]
    : []

  const cancellationPolicy = Array.isArray(record.cancellationPolicy)
    ? record.cancellationPolicy
        .map((item) => {
          const policy = toRecord(item)
          const condition = toTrimmedString(policy?.condition)
          const result = toTrimmedString(policy?.result)
          if (!condition && !result) {
            return null
          }
          return { condition, result }
        })
        .filter(Boolean) as SpecialOfferCancellationPolicy[]
    : []

  return {
    ...base,
    announcement: toTrimmedString(record.announcement),
    pickupStore: normalizeStore(record.pickupStore),
    returnStores: Array.isArray(record.returnStores)
      ? record.returnStores.map(normalizeStore).filter(store => store.id)
      : [],
    packageIncludes,
    bookingNotices: toStringArray(record.bookingNotices),
    cancellationPolicy
  }
}

export function sanitizeSpecialOfferListParams(params: SpecialOfferListParams): SpecialOfferListParams {
  const route = toTrimmedString(params.route)
  const priceRange = toTrimmedString(params.priceRange)
  const sortBy = toTrimmedString(params.sortBy)
  const page = toPositiveInteger(params.page, 1)
  const limit = toPositiveInteger(params.limit, 20)

  return {
    route: route || undefined,
    priceRange: priceRange || undefined,
    sortBy: sortBy || undefined,
    page,
    limit
  }
}

export function createEmptySpecialOfferDetail(): SpecialOfferDetail {
  return {
    id: '',
    route: {
      from: '',
      to: ''
    },
    vehicle: {
      id: '',
      name: '',
      type: '',
      image: '',
      images: [],
      seats: 0,
      beds: 0,
      features: [],
      specifications: []
    },
    packagePrice: 0,
    originalPrice: 0,
    rentalDays: 1,
    availableTimeRange: {
      start: '',
      end: ''
    },
    remainingQuota: 0,
    totalQuota: 0,
    announcement: '',
    pickupStore: {
      id: '',
      name: '',
      address: ''
    },
    returnStores: [],
    packageIncludes: [],
    bookingNotices: [],
    cancellationPolicy: []
  }
}

export function buildSpecialOfferPickupDateTime(date: string, time: string): string {
  const normalizedDate = toTrimmedString(date)
  const normalizedTime = toTrimmedString(time)

  if (!normalizedDate || !normalizedTime) {
    return ''
  }

  return `${normalizedDate}T${normalizedTime}:00+08:00`
}
