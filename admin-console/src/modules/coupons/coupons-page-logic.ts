import type {
  AdminCouponListPayload,
  AdminCouponRecord,
  PaginationPayload
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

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

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

export function evaluateAdminCouponLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

export function normalizeAdminCouponStatusFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

export function normalizeAdminCouponCategoryFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized && normalized !== 'all' ? normalized : undefined
}

function normalizePagination(value: unknown, fallback: PaginationPayload, count: number): PaginationPayload {
  const source = isRecord(value) ? value : {}

  return {
    current: normalizePositiveInteger(source.current, fallback.current),
    pageSize: normalizePositiveInteger(source.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(source.total, count),
    pages: normalizeNonNegativeInteger(source.pages, fallback.pages)
  }
}

export function normalizeAdminCouponPayload(value: unknown): AdminCouponRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    type: normalizeString(source.type),
    amount: normalizeNumber(source.amount),
    minAmount: normalizeNumber(source.minAmount),
    scope: normalizeString(source.scope),
    description: normalizeString(source.description),
    stackRule: normalizeString(source.stackRule),
    specialLimit: normalizeString(source.specialLimit),
    price: normalizeNumber(source.price),
    stock: normalizeNumber(source.stock),
    claimedCount: normalizeNumber(source.claimedCount),
    availableStock: normalizeNumber(source.availableStock),
    limitPerUser: normalizeNumber(source.limitPerUser),
    validFrom: normalizeString(source.validFrom),
    validTo: normalizeString(source.validTo),
    badge: normalizeString(source.badge),
    isNew: normalizeBoolean(source.isNew),
    isVip: normalizeBoolean(source.isVip),
    isHot: normalizeBoolean(source.isHot),
    categoryCode: normalizeString(source.categoryCode),
    categoryName: normalizeString(source.categoryName),
    applicableProducts: normalizeStringArray(source.applicableProducts),
    status: normalizeString(source.status),
    claimedUserCount: normalizeNumber(source.claimedUserCount),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeAdminCouponListPayload(
  payload: Partial<AdminCouponListPayload> | unknown,
  fallbackPagination: PaginationPayload
) {
  const source = isRecord(payload) ? payload : {}
  const coupons = Array.isArray(source.coupons)
    ? source.coupons.map(normalizeAdminCouponPayload).filter((item) => Boolean(item.id))
    : []

  return {
    coupons,
    pagination: normalizePagination(source.pagination, fallbackPagination, coupons.length)
  }
}

export function buildAdminCouponStatusPlan(options: {
  activeCouponId: string
  coupon: AdminCouponRecord | undefined
  status: 'active' | 'inactive'
}) {
  if (options.activeCouponId) {
    return { status: 'busy' } as const
  }

  const couponId = options.coupon?.id.trim() ?? ''
  if (!couponId) {
    return { status: 'invalid', message: 'missing coupon id' } as const
  }

  if (options.coupon?.status === options.status) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  return {
    status: 'ready',
    couponId,
    nextStatus: options.status
  } as const
}
