import type { AdminSpecialOfferCancellationPolicyRecord, AdminSpecialOfferListPayload, AdminSpecialOfferPackageIncludeRecord, AdminSpecialOfferRecord, UpdateAdminSpecialOfferParams } from '@/api/types/special-offers'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

export type EditableAdminSpecialOfferDraft = {
  vehicleId: string
  pickupStoreId: string
  returnStoreIds: string[]
  packagePrice: number
  rentalDays: number
  totalQuota: number
  availableStartDate: string
  availableEndDate: string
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

  return {
    id: normalizeString(source.id),
    saleReason: normalizeString(source.saleReason),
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
    returnStores: Array.isArray(source.returnStores)
      ? source.returnStores.filter(isRecord).map((store) => ({
          id: normalizeString(store.id),
          name: normalizeString(store.name),
          address: normalizeString(store.address)
        })).filter((store) => Boolean(store.id))
      : [],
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
    vehicleId: normalized.vehicle.id,
    pickupStoreId: normalized.pickupStore.id,
    returnStoreIds: normalized.returnStores.map((store) => store.id),
    packagePrice: normalized.packagePrice,
    rentalDays: normalized.rentalDays,
    totalQuota: normalized.totalQuota,
    availableStartDate: normalized.availableTimeRange.start,
    availableEndDate: normalized.availableTimeRange.end,
    active: normalized.active,
    sort: normalized.sort
  }
}

export function buildAdminSpecialOfferUpdatePlan(options: {
  activeOfferId: string
  allowCreate?: boolean
  bookedCount?: number
  offerId: unknown
  vehicleId: unknown
  pickupStoreId: unknown
  returnStoreIds: unknown
  packagePrice: unknown
  rentalDays: unknown
  totalQuota: unknown
  availableStartDate: unknown
  availableEndDate: unknown
  active: unknown
  sort: unknown
}) {
  if (options.activeOfferId) {
    return { status: 'busy' } as const
  }

  const offerId = normalizeString(options.offerId)
  if (!offerId && !options.allowCreate) {
    return { status: 'invalid', message: '缺少套餐编号' } as const
  }

  const vehicleId = normalizeString(options.vehicleId)
  if (!vehicleId) {
    return { status: 'invalid', message: '请选择关联车辆' } as const
  }

  const pickupStoreId = normalizeString(options.pickupStoreId)
  if (!pickupStoreId) {
    return { status: 'invalid', message: '请选择取车门店' } as const
  }

  const returnStoreIds = [...new Set(normalizeStringArray(options.returnStoreIds))]
  if (!returnStoreIds.length) {
    return { status: 'invalid', message: '请至少选择一个候选还车门店' } as const
  }

  const packagePrice = normalizeNonNegativeInteger(options.packagePrice, -1)
  if (packagePrice < 1) {
    return { status: 'invalid', message: '套餐价至少为 1 元' } as const
  }
  const rentalDays = normalizePositiveInteger(options.rentalDays, 0)
  if (rentalDays <= 0 || rentalDays > 30) {
    return { status: 'invalid', message: '租期应为 1 至 30 天' } as const
  }

  const totalQuota = normalizeNonNegativeInteger(options.totalQuota, -1)
  if (totalQuota < 0) {
    return { status: 'invalid', message: '请填写活动总名额' } as const
  }

  if (totalQuota < (options.bookedCount ?? 0)) {
    return { status: 'invalid', message: '活动总名额不能低于已占名额' } as const
  }
  if (options.active && totalQuota === 0) {
    return { status: 'invalid', message: '启用套餐前请设置正数名额' } as const
  }

  const availableStartDate = normalizeString(options.availableStartDate)
  const availableEndDate = normalizeString(options.availableEndDate)
  if (!availableStartDate || !availableEndDate) {
    return { status: 'invalid', message: '请填写可售日期' } as const
  }
  if (availableEndDate < availableStartDate) {
    return { status: 'invalid', message: '可售结束日期不能早于开始日期' } as const
  }

  const payload: UpdateAdminSpecialOfferParams = {
    vehicleId,
    pickupStoreId,
    returnStoreIds,
    packagePrice,
    rentalDays,
    totalQuota,
    availableStartDate,
    availableEndDate,
    active: normalizeBoolean(options.active),
    sort: normalizeNonNegativeInteger(options.sort, 0)
  }

  return {
    status: 'ready',
    offerId,
    payload
  } as const
}

export function renderOfferText(text: string, context: {days: number; price: number; pickup: string; destination: string}) {
  const values: Record<string,string> = {
    '租期天数': String(context.days), '套餐价': String(context.price),
    '取车门店': context.pickup || '待选取车门店', '还车门店': context.destination || '待选还车门店'
  }
  return text.replace(/\{(租期天数|取车门店|还车门店|套餐价)\}/g, (_, key: string) => values[key])
}
