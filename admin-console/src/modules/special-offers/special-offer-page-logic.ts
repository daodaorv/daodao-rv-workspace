import type { AdminSpecialOfferCancellationPolicyRecord, AdminSpecialOfferListPayload, AdminSpecialOfferPackageIncludeRecord, AdminSpecialOfferRecord, UpdateAdminSpecialOfferParams } from '@/api/types/special-offers'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

export type EditableAdminSpecialOfferDraft = {
  routeKey: string
  routeFrom: string
  routeTo: string
  vehicleId: string
  pickupStoreId: string
  returnStoreId: string
  packagePrice: number
  originalPrice: number
  rentalDays: number
  totalQuota: number
  availableStartDate: string
  availableEndDate: string
  announcement: string
  packageIncludesText: string
  bookingNoticesText: string
  cancellationPolicyText: string
  active: boolean
  sort: number
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function normalizePackageIncludes(value: unknown): AdminSpecialOfferPackageIncludeRecord[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      const source = isRecord(item) ? item : {}
      const name = normalizeString(source.name)
      const description = normalizeString(source.description)

      if (!name && !description) {
        return null
      }

      return {
        name,
        description
      }
    })
    .filter(Boolean) as AdminSpecialOfferPackageIncludeRecord[]
}

function normalizeCancellationPolicy(value: unknown): AdminSpecialOfferCancellationPolicyRecord[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      const source = isRecord(item) ? item : {}
      const condition = normalizeString(source.condition)
      const result = normalizeString(source.result)

      if (!condition && !result) {
        return null
      }

      return {
        condition,
        result
      }
    })
    .filter(Boolean) as AdminSpecialOfferCancellationPolicyRecord[]
}

function serializePackageIncludes(items: AdminSpecialOfferPackageIncludeRecord[]) {
  return items.map((item) => `${item.name} | ${item.description}`).join('\n')
}

function serializeCancellationPolicy(items: AdminSpecialOfferCancellationPolicyRecord[]) {
  return items.map((item) => `${item.condition} | ${item.result}`).join('\n')
}

function serializeStringList(items: string[]) {
  return items.join('\n')
}

function splitStructuredLine(line: string) {
  const separatorIndex = line.indexOf('|')
  const fullWidthIndex = line.indexOf('｜')
  const index = separatorIndex >= 0 ? separatorIndex : fullWidthIndex

  if (index < 0) {
    return null
  }

  const left = line.slice(0, index).trim()
  const right = line.slice(index + 1).trim()

  if (!left || !right) {
    return null
  }

  return { left, right }
}

function parsePackageIncludesText(value: unknown) {
  const text = normalizeString(value)
  if (!text) {
    return []
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => splitStructuredLine(line))
    .filter(Boolean)
    .map((item) => ({
      name: item!.left,
      description: item!.right
    }))
}

function parseStringListText(value: unknown) {
  const text = normalizeString(value)
  if (!text) {
    return []
  }

  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

function parseCancellationPolicyText(value: unknown) {
  const text = normalizeString(value)
  if (!text) {
    return []
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => splitStructuredLine(line))
    .filter(Boolean)
    .map((item) => ({
      condition: item!.left,
      result: item!.right
    }))
}

export function evaluateAdminSpecialOfferLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminSpecialOfferStatusFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminSpecialOfferPayload(value: unknown): AdminSpecialOfferRecord {
  const source = isRecord(value) ? value : {}
  const route = isRecord(source.route) ? source.route : {}
  const vehicle = isRecord(source.vehicle) ? source.vehicle : {}
  const availableTimeRange = isRecord(source.availableTimeRange) ? source.availableTimeRange : {}
  const pickupStore = isRecord(source.pickupStore) ? source.pickupStore : {}
  const returnStore = isRecord(source.returnStore) ? source.returnStore : {}

  return {
    id: normalizeString(source.id),
    routeKey: normalizeString(source.routeKey),
    route: {
      from: normalizeString(route.from),
      to: normalizeString(route.to)
    },
    vehicle: {
      id: normalizeString(vehicle.id),
      name: normalizeString(vehicle.name),
      vehicleType: normalizeString(vehicle.vehicleType),
      image: normalizeString(vehicle.image),
      images: Array.isArray(vehicle.images)
        ? vehicle.images
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
        : [],
      seats: normalizeNumber(vehicle.seats),
      beds: normalizeNumber(vehicle.beds),
      features: Array.isArray(vehicle.features)
        ? vehicle.features
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
        : [],
      specifications: Array.isArray(vehicle.specifications)
        ? vehicle.specifications.map((item) => {
            const spec = isRecord(item) ? item : {}
            return {
              label: normalizeString(spec.label),
              value: normalizeString(spec.value)
            }
          })
        : []
    },
    packagePrice: normalizeNumber(source.packagePrice),
    originalPrice: normalizeNumber(source.originalPrice),
    rentalDays: normalizePositiveInteger(source.rentalDays, 1),
    availableTimeRange: {
      start: normalizeString(availableTimeRange.start),
      end: normalizeString(availableTimeRange.end)
    },
    remainingQuota: normalizeNonNegativeInteger(source.remainingQuota, 0),
    totalQuota: normalizeNonNegativeInteger(source.totalQuota, 0),
    announcement: normalizeString(source.announcement),
    pickupStore: {
      id: normalizeString(pickupStore.id),
      name: normalizeString(pickupStore.name),
      address: normalizeString(pickupStore.address)
    },
    returnStore: {
      id: normalizeString(returnStore.id),
      name: normalizeString(returnStore.name),
      address: normalizeString(returnStore.address)
    },
    packageIncludes: normalizePackageIncludes(source.packageIncludes),
    bookingNotices: normalizeStringArray(source.bookingNotices),
    cancellationPolicy: normalizeCancellationPolicy(source.cancellationPolicy),
    active: normalizeBoolean(source.active),
    sort: normalizeNonNegativeInteger(source.sort, 0),
    bookedCount: normalizeNonNegativeInteger(source.bookedCount, 0),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminSpecialOfferListPayload(
  payload: Partial<AdminSpecialOfferListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const offers = Array.isArray(source.offers)
    ? source.offers.map(normalizeAdminSpecialOfferPayload).filter((offer) => Boolean(offer.id))
    : []
  const paginationSource = isRecord(source.pagination) ? source.pagination : {}

  return {
    offers,
    pagination: {
      current: normalizePositiveInteger(paginationSource.current, fallbackPagination.current),
      pageSize: normalizePositiveInteger(paginationSource.pageSize, fallbackPagination.pageSize),
      total: normalizeNonNegativeInteger(paginationSource.total, offers.length),
      pages: normalizeNonNegativeInteger(paginationSource.pages, fallbackPagination.pages)
    }
  }
}

export function createEditableAdminSpecialOfferDraft(offerRecord: unknown): EditableAdminSpecialOfferDraft {
  const normalized = normalizeAdminSpecialOfferPayload(offerRecord)

  return {
    routeKey: normalized.routeKey,
    routeFrom: normalized.route.from,
    routeTo: normalized.route.to,
    vehicleId: normalized.vehicle.id,
    pickupStoreId: normalized.pickupStore.id,
    returnStoreId: normalized.returnStore.id,
    packagePrice: normalized.packagePrice,
    originalPrice: normalized.originalPrice,
    rentalDays: normalized.rentalDays,
    totalQuota: normalized.totalQuota,
    availableStartDate: normalized.availableTimeRange.start,
    availableEndDate: normalized.availableTimeRange.end,
    announcement: normalized.announcement,
    packageIncludesText: serializePackageIncludes(normalized.packageIncludes),
    bookingNoticesText: serializeStringList(normalized.bookingNotices),
    cancellationPolicyText: serializeCancellationPolicy(normalized.cancellationPolicy),
    active: normalized.active,
    sort: normalized.sort
  }
}

export function buildAdminSpecialOfferUpdatePlan(options: {
  activeOfferId: string
  allowCreate?: boolean
  offerId: unknown
  routeKey: unknown
  routeFrom: unknown
  routeTo: unknown
  vehicleId: unknown
  pickupStoreId: unknown
  returnStoreId: unknown
  packagePrice: unknown
  originalPrice: unknown
  rentalDays: unknown
  totalQuota: unknown
  availableStartDate: unknown
  availableEndDate: unknown
  announcement: unknown
  packageIncludesText: unknown
  bookingNoticesText: unknown
  cancellationPolicyText: unknown
  active: unknown
  sort: unknown
}) {
  if (options.activeOfferId) {
    return { status: 'busy' } as const
  }

  const offerId = normalizeString(options.offerId)
  if (!offerId && !options.allowCreate) {
    return { status: 'invalid', message: 'missing special offer id' } as const
  }

  const routeKey = normalizeString(options.routeKey).toLowerCase()
  if (!routeKey) {
    return { status: 'invalid', message: '请填写线路编码' } as const
  }

  const routeFrom = normalizeString(options.routeFrom)
  if (!routeFrom) {
    return { status: 'invalid', message: '请填写出发城市' } as const
  }

  const routeTo = normalizeString(options.routeTo)
  if (!routeTo) {
    return { status: 'invalid', message: '请填写到达城市' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  if (!vehicleId) {
    return { status: 'invalid', message: '请选择关联车辆' } as const
  }

  const pickupStoreId = normalizeString(options.pickupStoreId)
  if (!pickupStoreId) {
    return { status: 'invalid', message: '请选择取车门店' } as const
  }

  const returnStoreId = normalizeString(options.returnStoreId)
  if (!returnStoreId) {
    return { status: 'invalid', message: '请选择还车门店' } as const
  }

  const packagePrice = normalizeNonNegativeInteger(options.packagePrice, -1)
  const originalPrice = normalizeNonNegativeInteger(options.originalPrice, -1)
  if (packagePrice < 0) {
    return { status: 'invalid', message: '请填写套餐价格' } as const
  }
  if (originalPrice < 0) {
    return { status: 'invalid', message: '请填写原价' } as const
  }
  if (originalPrice < packagePrice) {
    return { status: 'invalid', message: '原价不能低于套餐价' } as const
  }

  const rentalDays = normalizePositiveInteger(options.rentalDays, 0)
  if (rentalDays <= 0) {
    return { status: 'invalid', message: '请填写租期天数' } as const
  }

  const totalQuota = normalizeNonNegativeInteger(options.totalQuota, -1)
  if (totalQuota < 0) {
    return { status: 'invalid', message: '请填写总库存' } as const
  }

  const availableStartDate = normalizeString(options.availableStartDate)
  const availableEndDate = normalizeString(options.availableEndDate)
  if (!availableStartDate || !availableEndDate) {
    return { status: 'invalid', message: '请填写可售日期' } as const
  }
  if (availableEndDate < availableStartDate) {
    return { status: 'invalid', message: '可售结束日期不能早于开始日期' } as const
  }

  const announcement = normalizeString(options.announcement)
  if (!announcement) {
    return { status: 'invalid', message: '请填写套餐公告' } as const
  }

  const packageIncludes = parsePackageIncludesText(options.packageIncludesText)
  if (packageIncludes.length === 0) {
    return { status: 'invalid', message: '请填写套餐包含内容' } as const
  }

  const bookingNotices = parseStringListText(options.bookingNoticesText)
  if (bookingNotices.length === 0) {
    return { status: 'invalid', message: '请填写预订须知' } as const
  }

  const cancellationPolicy = parseCancellationPolicyText(options.cancellationPolicyText)
  if (cancellationPolicy.length === 0) {
    return { status: 'invalid', message: '请填写退款规则' } as const
  }

  const payload: UpdateAdminSpecialOfferParams = {
    routeKey,
    routeFrom,
    routeTo,
    vehicleId,
    pickupStoreId,
    returnStoreId,
    packagePrice,
    originalPrice,
    rentalDays,
    totalQuota,
    availableStartDate,
    availableEndDate,
    announcement,
    packageIncludes,
    bookingNotices,
    cancellationPolicy,
    active: normalizeBoolean(options.active),
    sort: normalizeNonNegativeInteger(options.sort, 0)
  }

  return {
    status: 'ready',
    offerId,
    payload
  } as const
}
