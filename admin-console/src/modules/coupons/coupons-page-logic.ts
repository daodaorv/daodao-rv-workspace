import type { AdminCouponListPayload, AdminCouponOperationSummaryPayload, AdminCouponPreviewPayload, AdminCouponRecord } from '@/api/types/coupons'
import type { PaginationPayload } from '@/api/types/shared'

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
    statusText: normalizeString(source.statusText),
    lifecycleActions: normalizeStringArray(source.lifecycleActions),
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

export function normalizeAdminCouponOperationSummaryPayload(value: unknown): AdminCouponOperationSummaryPayload {
  const source = isRecord(value) ? value : {}
  const lifecycle = isRecord(source.lifecycle) ? source.lifecycle : {}
  const stockSummary = isRecord(source.stockSummary) ? source.stockSummary : {}
  const claimStats = isRecord(source.claimStats) ? source.claimStats : {}

  return {
    couponId: normalizeString(source.couponId),
    lifecycle: {
      status: normalizeString(lifecycle.status),
      statusText: normalizeString(lifecycle.statusText),
      nextActions: normalizeStringArray(lifecycle.nextActions)
    },
    stockSummary: {
      stock: normalizeNumber(stockSummary.stock),
      claimedCount: normalizeNumber(stockSummary.claimedCount),
      availableStock: normalizeNumber(stockSummary.availableStock),
      claimRate: normalizeNumber(stockSummary.claimRate)
    },
    claimStats: {
      total: normalizeNumber(claimStats.total),
      available: normalizeNumber(claimStats.available),
      used: normalizeNumber(claimStats.used),
      expired: normalizeNumber(claimStats.expired),
      unavailable: normalizeNumber(claimStats.unavailable),
      useRate: normalizeNumber(claimStats.useRate)
    },
    riskHints: normalizeStringArray(source.riskHints)
  }
}

export function normalizeAdminCouponPreviewPayload(value: unknown): AdminCouponPreviewPayload {
  const source = isRecord(value) ? value : {}

  return {
    couponId: normalizeString(source.couponId),
    available: normalizeBoolean(source.available),
    discountAmount: normalizeNumber(source.discountAmount),
    payableAmount: normalizeNumber(source.payableAmount),
    explanations: normalizeStringArray(source.explanations),
    blockers: normalizeStringArray(source.blockers),
    riskHints: normalizeStringArray(source.riskHints)
  }
}

export function buildAdminCouponStatusPlan(options: {
  activeCouponId: string
  coupon: AdminCouponRecord | undefined
  status: string
  reason?: string
  canManageLifecycle?: boolean
}) {
  if (options.activeCouponId) {
    return { status: 'busy' } as const
  }

  if (options.canManageLifecycle === false) {
    return { status: 'forbidden', message: 'missing coupon lifecycle permission' } as const
  }

  const couponId = options.coupon?.id.trim() ?? ''
  if (!couponId) {
    return { status: 'invalid', message: 'missing coupon id' } as const
  }

  const nextStatus = normalizeString(options.status)
  if (!nextStatus) {
    return { status: 'invalid', message: 'missing coupon status' } as const
  }

  if (options.coupon?.status === nextStatus) {
    return { status: 'not_changed', message: 'status is unchanged' } as const
  }

  return {
    status: 'ready',
    couponId,
    nextStatus,
    reason: normalizeString(options.reason)
  } as const
}

export function buildAdminCouponCopyPlan(options: {
  activeCouponId: string
  coupon: AdminCouponRecord | undefined
  reason?: string
  canManageLifecycle?: boolean
}) {
  if (options.activeCouponId) {
    return { status: 'busy' } as const
  }

  if (options.canManageLifecycle === false) {
    return { status: 'forbidden', message: 'missing coupon lifecycle permission' } as const
  }

  const couponId = options.coupon?.id.trim() ?? ''
  if (!couponId) {
    return { status: 'invalid', message: 'missing coupon id' } as const
  }

  return {
    status: 'ready',
    couponId,
    reason: normalizeString(options.reason)
  } as const
}

export function buildAdminCouponPreviewPlan(options: {
  activeCouponId: string
  coupon: AdminCouponRecord | undefined
  orderAmount: number
  productType?: string
}) {
  if (options.activeCouponId) {
    return { status: 'busy' } as const
  }

  const couponId = options.coupon?.id.trim() ?? ''
  if (!couponId) {
    return { status: 'invalid', message: 'missing coupon id' } as const
  }

  return {
    status: 'ready',
    couponId,
    orderAmount: Number.isFinite(options.orderAmount) && options.orderAmount >= 0 ? options.orderAmount : 0,
    productType: normalizeString(options.productType)
  } as const
}