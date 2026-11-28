type LooseRecord = Record<string, unknown>

export function getApplicableRentalCouponDays(rentalDays: number, usableDays?: number | null, remainingUnits?: number | null) {
  const eligibleDays = usableDays ?? remainingUnits ?? 0
  return Number.isFinite(rentalDays) && Number.isFinite(eligibleDays)
    ? Math.max(0, Math.floor(Math.min(rentalDays, eligibleDays)))
    : 0
}

export type CouponType = 'discount' | 'rate' | 'daily' | 'service' | 'special'
export type CouponStatus = 'available' | 'used' | 'expired'
export type CouponKind = 'amount_discount' | 'daily_rental_day' | string
export type CouponProductType = 'vehicle' | 'campsite' | 'tour' | 'special-offer'

export interface CouponCategoryItem {
  id: string
  name: string
}

export interface CouponMallItem {
  id: string
  name: string
  type: CouponType
  amount: number
  minAmount: number
  condition: string
  scope: string
  validity: string
  validFrom: string
  validTo: string
  description: string
  stackRule: string
  specialLimit: string
  price: number
  stock: number
  claimed: boolean
  soldOut: boolean
  isNew: boolean
  isVip: boolean
  isHot: boolean
  badge: string
  limitPerUser: number
  applicableProducts: CouponProductType[]
  couponKind: CouponKind
  unit: string
  quantity: number
  remainingUnits: number
  reservedUnits: number
  usableDays?: number
}

export interface UserCouponItem extends CouponMallItem {
  status: CouponStatus
  usedDate?: string
  orderId?: string
}

export interface CouponListPayload<T> {
  list: T[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export const COUPON_QUERY_PAGE_SIZE_LIMIT = 50

const DEFAULT_CATEGORY_ITEMS: CouponCategoryItem[] = [
  { id: 'all', name: '全部' },
  { id: 'discount', name: '满减券' },
  { id: 'rate', name: '折扣券' },
  { id: 'daily', name: '日租抵扣' },
  { id: 'service', name: '服务费减免' },
  { id: 'special', name: '特殊券种' }
]

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function coerceString(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  return trimString(value)
}

function pickLooseRecord(value: unknown): LooseRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as LooseRecord) : {}
}

function pickArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function pickNumber(value: unknown, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }

  return fallback
}

function pickPositiveInteger(value: unknown, fallback: number) {
  const parsed = Math.trunc(pickNumber(value, fallback))
  return parsed > 0 ? parsed : fallback
}

export function normalizeCouponListParams<T extends { page?: number; pageSize?: number }>(
  params?: T
): T | undefined {
  if (!params) {
    return undefined
  }

  const page = pickPositiveInteger(params.page, 1)
  const pageSize = Math.min(pickPositiveInteger(params.pageSize, COUPON_QUERY_PAGE_SIZE_LIMIT), COUPON_QUERY_PAGE_SIZE_LIMIT)

  return {
    ...params,
    page,
    pageSize
  }
}

function pickBoolean(value: unknown) {
  return value === true || value === 'true' || value === 1 || value === '1'
}

function normalizeCouponType(value: unknown): CouponType {
  const normalized = trimString(value).toLowerCase()

  if (normalized === 'rate' || normalized === 'daily' || normalized === 'service' || normalized === 'special') {
    return normalized
  }

  return 'discount'
}

function inferMinAmount(condition: string, fallbackValue: unknown) {
  const direct = pickNumber(fallbackValue, 0)
  if (direct > 0) {
    return direct
  }

  const match = condition.match(/满\s*(\d+(?:\.\d+)?)\s*元/)
  return match ? Number(match[1]) : 0
}

function normalizeDateString(value: unknown) {
  const normalized = trimString(value)
  return normalized ? normalized : ''
}

function isPastDate(dateString: string) {
  if (!dateString) {
    return false
  }

  const timestamp = Date.parse(dateString)
  return Number.isFinite(timestamp) ? timestamp < Date.now() : false
}

function normalizeCouponProducts(value: unknown, scope: string): CouponProductType[] {
  const explicit = pickArray(value)
    .map((item) => trimString(item).toLowerCase())
    .map((item) => {
      if (item === 'vehicle' || item === 'campsite' || item === 'tour' || item === 'special-offer') {
        return item
      }

      return ''
    })
    .filter((item): item is CouponProductType => Boolean(item))

  if (explicit.length > 0) {
    return explicit
  }

  const normalizedScope = scope.replace(/\s+/g, '')
  const inferred: CouponProductType[] = []

  if (normalizedScope.includes('房车')) {
    inferred.push('vehicle')
  }
  if (normalizedScope.includes('营地')) {
    inferred.push('campsite')
  }
  if (normalizedScope.includes('旅游')) {
    inferred.push('tour')
  }

  return Array.from(new Set(inferred))
}

function buildScope(products: CouponProductType[], fallback: string) {
  if (fallback) {
    return fallback
  }

  if (products.length === 0) {
    return '全品类'
  }

  const labelMap: Record<CouponProductType, string> = {
    vehicle: '房车租赁订单',
    campsite: '营地预订订单',
    tour: '旅游线路订单',
    'special-offer': '特惠套餐订单'
  }

  return products.map((item) => labelMap[item]).join('、')
}

function buildCondition(minAmount: number, fallback: string) {
  if (fallback) {
    return fallback
  }

  return minAmount > 0 ? `满${minAmount}元可用` : '无门槛可用'
}

function buildValidity(validFrom: string, validTo: string, fallback: string) {
  if (fallback) {
    return fallback
  }

  if (validFrom && validTo) {
    return `${validFrom} - ${validTo}`
  }

  if (validTo) {
    return `有效期至${validTo}`
  }

  return '以券面展示为准'
}

function extractListContainer(input: unknown): LooseRecord {
  const record = pickLooseRecord(input)
  const dataRecord = pickLooseRecord(record.data)

  return Object.keys(dataRecord).length > 0 ? dataRecord : record
}

function extractList(input: unknown) {
  if (Array.isArray(input)) {
    return input
  }

  const container = extractListContainer(input)
  const candidates = ['list', 'records', 'rows', 'items', 'coupons']

  for (const key of candidates) {
    const value = container[key]
    if (Array.isArray(value)) {
      return value
    }
  }

  return []
}

function extractPaging(input: unknown, listLength: number): CouponListPayload<never> {
  const container = extractListContainer(input)
  const page = pickPositiveInteger(container.page ?? container.pageNo ?? container.current, 1)
  const pageSize = pickPositiveInteger(container.pageSize ?? container.limit ?? container.size, listLength || 10)
  const total = pickPositiveInteger(container.total, listLength)
  const hasMore = typeof container.hasMore === 'boolean'
    ? container.hasMore
    : page * pageSize < total

  return {
    list: [],
    total,
    page,
    pageSize,
    hasMore
  }
}

export function normalizeCouponStatus(value: unknown, validTo = '', usedDate = ''): CouponStatus {
  const normalized = trimString(value).toLowerCase()

  if (normalized === 'used' || normalized === 'consumed' || normalized === 'redeemed' || Boolean(usedDate)) {
    return 'used'
  }

  if (normalized === 'expired' || normalized === 'invalid' || normalized === 'disabled') {
    return 'expired'
  }

  if (validTo && isPastDate(validTo)) {
    return 'expired'
  }

  return 'available'
}

export function normalizeCouponMallItem(input: unknown): CouponMallItem {
  const record = pickLooseRecord(input)
  const validFrom = normalizeDateString(record.validFrom ?? record.startAt ?? record.startDate ?? record.claimedAt ?? record.receivedAt)
  const validTo = normalizeDateString(record.validTo ?? record.endAt ?? record.endDate ?? record.expiryDate ?? record.expireAt)
  const scope = trimString(record.scope)
  const applicableProducts = normalizeCouponProducts(record.applicableProducts ?? record.productTypes ?? record.applicableScopes, scope)
  const minAmount = inferMinAmount(trimString(record.condition), record.minAmount ?? record.thresholdAmount ?? record.minimumAmount)
  const condition = buildCondition(minAmount, trimString(record.condition))
  const type = normalizeCouponType(record.type ?? record.category)
  const stock = pickNumber(record.stock ?? record.remainingStock ?? record.inventory, 0)
  const claimed = pickBoolean(record.claimed ?? record.hasClaimed ?? record.received)
  const soldOut = pickBoolean(record.soldOut ?? record.isSoldOut) || stock === 0

  return {
    id: coerceString(record.id ?? record.couponId ?? record.templateId),
    name: trimString(record.name ?? record.title) || '优惠券',
    type,
    amount: pickNumber(record.amount ?? record.discountAmount ?? record.faceValue, 0),
    minAmount,
    condition,
    scope: buildScope(applicableProducts, scope),
    validity: buildValidity(validFrom, validTo, trimString(record.validity ?? record.validityText)),
    validFrom,
    validTo,
    description: trimString(record.description ?? record.desc) || condition,
    stackRule: trimString(record.stackRule ?? record.stackingRule) || '以券面说明为准',
    specialLimit: trimString(record.specialLimit ?? record.limitRule),
    price: pickNumber(record.price ?? record.salePrice ?? record.payAmount, 0),
    stock,
    claimed,
    soldOut,
    isNew: pickBoolean(record.isNew ?? record.newUserOnly),
    isVip: pickBoolean(record.isVip ?? record.memberOnly),
    isHot: pickBoolean(record.isHot ?? record.hot),
    badge: trimString(record.badge),
    limitPerUser: pickPositiveInteger(record.limitPerUser ?? record.userLimit ?? record.claimLimit, 0),
    applicableProducts,
    couponKind: trimString(record.couponKind) || 'amount_discount',
    unit: trimString(record.unit) || 'amount',
    quantity: pickPositiveInteger(record.quantity, 1),
    remainingUnits: Math.max(0, Math.trunc(pickNumber(record.remainingUnits, 1))),
    reservedUnits: Math.max(0, Math.trunc(pickNumber(record.reservedUnits, 0))),
    usableDays: trimString(record.couponKind) === 'daily_rental_day' && trimString(record.unit) === 'day'
      ? Math.min(1, Math.max(0, Math.trunc(pickNumber(record.usableDays ?? record.remainingUnits, 1))))
      : undefined
  }
}

export function normalizeUserCouponItem(input: unknown, fallbackStatus?: CouponStatus): UserCouponItem {
  const record = pickLooseRecord(input)
  const base = normalizeCouponMallItem(input)
  const usedDate = normalizeDateString(record.usedDate ?? record.usedAt)
  const status = fallbackStatus ?? normalizeCouponStatus(record.status, base.validTo, usedDate)

  return {
    ...base,
    status,
    usedDate: usedDate || undefined,
    orderId: coerceString(record.orderId ?? record.orderNo) || undefined,
    claimed: base.claimed || status !== 'available',
    soldOut: base.soldOut || status !== 'available'
  }
}

export function normalizeCouponListPayload<T>(input: unknown, mapper: (item: unknown) => T): CouponListPayload<T> {
  const list = extractList(input)
    .filter((item) => item && typeof item === 'object')
    .map((item) => mapper(item))

  const paging = extractPaging(input, list.length)

  return {
    list,
    total: Math.max(paging.total, list.length),
    page: paging.page,
    pageSize: paging.pageSize,
    hasMore: paging.hasMore
  }
}

export function normalizeCouponDetailPayload(input: unknown) {
  const record = extractListContainer(input)
  return normalizeCouponMallItem(record)
}

export function normalizeCouponCategories(input: unknown) {
  const list = extractList(input)
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const record = pickLooseRecord(item)
      return {
        id: trimString(record.id ?? record.code),
        name: trimString(record.name ?? record.label)
      }
    })
    .filter((item) => item.id && item.name)

  return list.length > 0 ? list : DEFAULT_CATEGORY_ITEMS
}

export function getDefaultCouponCategories() {
  return DEFAULT_CATEGORY_ITEMS.map((item) => ({ ...item }))
}

export function isCouponExpiringSoon(validTo: string, status?: CouponStatus) {
  if (!validTo || status && status !== 'available') {
    return false
  }

  const expiresAt = Date.parse(validTo)
  if (!Number.isFinite(expiresAt)) {
    return false
  }

  const diffDays = Math.ceil((expiresAt - Date.now()) / (1000 * 60 * 60 * 24))
  return diffDays > 0 && diffDays <= 7
}

export function getCouponExpiryDays(validTo: string) {
  const expiresAt = Date.parse(validTo)
  if (!Number.isFinite(expiresAt)) {
    return 0
  }

  return Math.max(0, Math.ceil((expiresAt - Date.now()) / (1000 * 60 * 60 * 24)))
}
