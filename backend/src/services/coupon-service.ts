import type { Coupon, Prisma, UserCoupon } from '@prisma/client'
import type { PrismaClient } from '@prisma/client'
import { centsToYuan, yuanToCents } from './wallet-service.js'

export const COUPON_CATEGORY_DEFINITIONS = [
  { id: 'all', name: '全部' },
  { id: 'discount', name: '满减券' },
  { id: 'rate', name: '折扣券' },
  { id: 'daily', name: '日租抵扣' },
  { id: 'service', name: '服务费减免' },
  { id: 'special', name: '特殊券种' }
] as const

export const MY_COUPON_STATUS_MAP: Record<string, string> = {
  unused: 'available',
  used: 'used',
  expired: 'expired'
}

const APPLICABLE_PRODUCT_LABELS: Record<string, string> = {
  vehicle: '房车租赁订单',
  campsite: '营地预订订单',
  tour: '旅游线路订单',
  'special-offer': '特惠套餐订单'
}

type CouponProductType = 'vehicle' | 'campsite' | 'tour' | 'special-offer'

export type CouponRecord = Coupon & {
  userCoupons?: Array<Pick<UserCoupon, 'id' | 'status' | 'claimedAt' | 'usedAt' | 'orderId' | 'orderNo' | 'remainingUnits' | 'reservedUnits'>>
}

function pickJsonStringArray(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function toDateOnlyString(date: Date | null | undefined) {
  if (!date) {
    return ''
  }

  return date.toISOString().slice(0, 10)
}

function isCouponExpired(coupon: Pick<Coupon, 'validTo'>) {
  return Boolean(coupon.validTo && coupon.validTo.getTime() < Date.now())
}

function isUserCouponExpired(coupon: Pick<Coupon, 'validTo'>, userCoupon?: Pick<UserCoupon, 'status' | 'usedAt'> | null) {
  return Boolean(userCoupon?.status === 'expired' || isCouponExpired(coupon))
}

function buildCondition(coupon: Pick<Coupon, 'minAmount'>) {
  return coupon.minAmount > 0 ? `满${centsToYuan(coupon.minAmount)}元可用` : '无门槛可用'
}

function buildValidity(coupon: Pick<Coupon, 'validFrom' | 'validTo'>) {
  const validFrom = toDateOnlyString(coupon.validFrom)
  const validTo = toDateOnlyString(coupon.validTo)

  if (validFrom && validTo) {
    return `${validFrom} - ${validTo}`
  }

  if (validTo) {
    return `有效期至${validTo}`
  }

  return '以券面展示为准'
}

function buildScope(coupon: Pick<Coupon, 'scope' | 'applicableProducts'>) {
  if (coupon.scope.trim()) {
    return coupon.scope.trim()
  }

  const productLabels = pickJsonStringArray(coupon.applicableProducts as Prisma.JsonValue)
    .map((item) => APPLICABLE_PRODUCT_LABELS[item])
    .filter(Boolean)

  return productLabels.length > 0 ? productLabels.join('、') : '全品类'
}

export function getCouponApplicableProducts(coupon: Pick<Coupon, 'applicableProducts'>) {
  return pickJsonStringArray(coupon.applicableProducts as Prisma.JsonValue).filter(
    (item): item is CouponProductType =>
      item === 'vehicle' || item === 'campsite' || item === 'tour' || item === 'special-offer'
  )
}

export function resolveCouponStatus(coupon: Pick<Coupon, 'validTo'>, userCoupon?: Pick<UserCoupon, 'status' | 'usedAt'> | null) {
  if (userCoupon?.status === 'used' || userCoupon?.usedAt) {
    return 'used'
  }

  if (isUserCouponExpired(coupon, userCoupon)) {
    return 'expired'
  }

  return 'available'
}

export function toCouponPayload(
  coupon: CouponRecord,
  options?: {
    claimed?: boolean
    userCoupon?: Pick<UserCoupon, 'id' | 'status' | 'claimedAt' | 'usedAt' | 'orderId' | 'orderNo' | 'remainingUnits' | 'reservedUnits'> | null
  }
) {
  const userCoupon = options?.userCoupon ?? coupon.userCoupons?.[0] ?? null
  const status = resolveCouponStatus(coupon, userCoupon)
  const stock = Math.max(0, coupon.stock - coupon.claimedCount)
  const claimed = options?.claimed ?? Boolean(userCoupon)

  return {
    id: coupon.id,
    name: coupon.name,
    type: coupon.type,
    amount: centsToYuan(coupon.amount),
    minAmount: centsToYuan(coupon.minAmount),
    condition: buildCondition(coupon),
    scope: buildScope(coupon),
    validity: buildValidity(coupon),
    validFrom: toDateOnlyString(coupon.validFrom),
    validTo: toDateOnlyString(coupon.validTo),
    description: coupon.description?.trim() || buildCondition(coupon),
    stackRule: coupon.stackRule?.trim() || '以券面说明为准',
    specialLimit: coupon.specialLimit?.trim() || '',
    price: centsToYuan(coupon.price),
    stock,
    claimed,
    soldOut: stock <= 0 || status !== 'available',
    isNew: coupon.isNew,
    isVip: coupon.isVip,
    isHot: coupon.isHot,
    badge: coupon.badge?.trim() || '',
    limitPerUser: coupon.limitPerUser,
    applicableProducts: getCouponApplicableProducts(coupon),
    status,
    usedDate: userCoupon?.usedAt ? userCoupon.usedAt.toISOString().slice(0, 10) : undefined,
    orderId: userCoupon?.orderNo ?? userCoupon?.orderId ?? undefined,
    couponKind: coupon.couponKind,
    unit: coupon.unit,
    quantity: coupon.quantity,
    remainingUnits: userCoupon?.remainingUnits ?? 1,
    reservedUnits: userCoupon?.reservedUnits ?? 0,
    usableDays: coupon.couponKind === 'daily_rental_day' && coupon.unit === 'day'
      ? Math.max(0, userCoupon?.remainingUnits ?? 1)
      : undefined
  }
}

export function paginate<T>(items: T[], page: number, pageSize: number) {
  const normalizedPage = Number.isFinite(page) && page > 0 ? Math.trunc(page) : 1
  const normalizedPageSize = Number.isFinite(pageSize) && pageSize > 0 ? Math.trunc(pageSize) : 10
  const start = (normalizedPage - 1) * normalizedPageSize
  const list = items.slice(start, start + normalizedPageSize)

  return {
    list,
    total: items.length,
    page: normalizedPage,
    pageSize: normalizedPageSize,
    hasMore: start + list.length < items.length
  }
}

export function matchesCouponFilters(
  coupon: Coupon,
  input: {
    category?: string
    productType?: CouponProductType
    orderAmountCents?: number
    includeClaimed?: boolean
    userCoupon?: Pick<UserCoupon, 'status' | 'usedAt'> | null
  }
) {
  if (coupon.status !== 'active') {
    return false
  }

  if (input.category && input.category !== 'all' && coupon.categoryCode !== input.category) {
    return false
  }

  const status = resolveCouponStatus(coupon, input.userCoupon)
  if (coupon.couponKind === 'daily_rental_day' && coupon.unit === 'day' && ((input.userCoupon as Pick<UserCoupon, 'remainingUnits'> | null | undefined)?.remainingUnits ?? 0) <= 0) {
    return false
  }
  if (!input.includeClaimed && status !== 'available') {
    return false
  }

  if (input.productType) {
    const products = getCouponApplicableProducts(coupon)
    if (products.length > 0 && !products.includes(input.productType)) {
      return false
    }
  }

  if (typeof input.orderAmountCents === 'number' && input.orderAmountCents < coupon.minAmount) {
    return false
  }

  if (coupon.claimedCount >= coupon.stock) {
    return false
  }

  return true
}

export async function claimCoupon(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    couponId: string
  }
) {
  const coupon = await tx.coupon.findUnique({
    where: { id: input.couponId }
  })

  if (!coupon || coupon.status !== 'active') {
    throw new Error('优惠券不存在')
  }

  if (isCouponExpired(coupon)) {
    throw new Error('优惠券已过期')
  }

  if (coupon.claimedCount >= coupon.stock) {
    throw new Error('优惠券已领完')
  }

  const existing = await tx.userCoupon.findUnique({
    where: {
      accountId_couponId: {
        accountId: input.accountId,
        couponId: input.couponId
      }
    }
  })

  if (existing) {
    throw new Error('您已领取过该优惠券')
  }

  const reserved = await tx.coupon.updateMany({
    where: {
      id: input.couponId,
      status: 'active',
      claimedCount: { lt: tx.coupon.fields.stock }
    },
    data: {
      claimedCount: {
        increment: 1
      }
    }
  })
  if (reserved.count !== 1) {
    throw new Error('优惠券已领完')
  }

  return tx.userCoupon.create({
    data: {
      accountId: input.accountId,
      couponId: input.couponId,
      status: 'available',
      remainingUnits: 1,
      reservedUnits: 0
    }
  })
}

/** Atomically reserves day units for an order. It never touches amount coupons. */
export async function reserveDailyRentalCoupon(
  tx: Prisma.TransactionClient,
  input: { accountId: string; couponId: string; days: number; orderId: string; orderNo: string }
) {
  if (!Number.isSafeInteger(input.days) || input.days <= 0) throw new Error('日租抵用券使用天数无效')
  const result = await tx.userCoupon.updateMany({
    where: {
      accountId: input.accountId,
      couponId: input.couponId,
      status: 'available',
      coupon: { couponKind: 'daily_rental_day', unit: 'day' },
      remainingUnits: { gte: input.days }
    },
    data: { remainingUnits: { decrement: input.days }, reservedUnits: { increment: input.days }, orderId: input.orderId, orderNo: input.orderNo }
  })
  if (result.count !== 1) throw new Error('日租抵用券不足或不可用')
  return { reservedDays: input.days }
}

export async function releaseDailyRentalCoupon(tx: Prisma.TransactionClient, input: { orderId: string; days: number }) {
  if (!Number.isSafeInteger(input.days) || input.days <= 0) throw new Error('日租抵用券返还天数无效')
  const result = await tx.userCoupon.updateMany({
    where: { orderId: input.orderId, reservedUnits: { gte: input.days } },
    data: { remainingUnits: { increment: input.days }, reservedUnits: { decrement: input.days }, orderId: null, orderNo: null }
  })
  return result.count
}

export async function releaseCouponForCancelledOrder(tx: Prisma.TransactionClient, input: { orderId: string; couponId: string; days?: number }) {
  const coupon = await tx.coupon.findUnique({ where: { id: input.couponId }, select: { couponKind: true, unit: true } })
  if (coupon?.couponKind === 'daily_rental_day' && coupon.unit === 'day') {
    return releaseDailyRentalCoupon(tx, { orderId: input.orderId, days: input.days ?? 0 })
  }
  const updated = await tx.userCoupon.updateMany({
    where: { orderId: input.orderId, couponId: input.couponId, status: 'used' },
    data: { status: 'available', usedAt: null, orderId: null, orderNo: null }
  })
  return updated.count
}

export async function finalizeDailyRentalCoupon(tx: Prisma.TransactionClient, input: { orderId: string; days: number }) {
  if (!Number.isSafeInteger(input.days) || input.days <= 0) throw new Error('日租抵用券核销天数无效')
  const updated = await tx.userCoupon.updateMany({
    where: { orderId: input.orderId, reservedUnits: { gte: input.days } },
    data: { reservedUnits: { decrement: input.days }, status: 'available' }
  })
  if (updated.count !== 1) return 0
  const row = await tx.userCoupon.findFirst({ where: { orderId: input.orderId } })
  if (row && row.remainingUnits === 0 && row.reservedUnits === 0) {
    await tx.userCoupon.update({ where: { id: row.id }, data: { status: 'used', usedAt: new Date(), orderId: null, orderNo: null } })
  }
  return updated.count
}

export async function getCouponAvailability(
  prismaClient: PrismaClient | Prisma.TransactionClient,
  input: {
    accountId?: string
    couponId: string
    orderAmount?: number
    orderId?: string
    productType?: CouponProductType
  }
) {
  const coupon = await prismaClient.coupon.findUnique({
    where: { id: input.couponId }
  })

  if (!coupon || coupon.status !== 'active') {
    return {
      available: false,
      reason: '优惠券不存在'
    }
  }

  const userCoupon = input.accountId
    ? await prismaClient.userCoupon.findUnique({
        where: {
          accountId_couponId: {
            accountId: input.accountId,
            couponId: input.couponId
          }
        }
      })
    : null

  if (input.accountId && !userCoupon) {
    return {
      available: false,
      reason: '请先领取该优惠券'
    }
  }

  const status = resolveCouponStatus(coupon, userCoupon)
  if (coupon.couponKind === 'daily_rental_day' && coupon.unit === 'day' && (userCoupon?.remainingUnits ?? 0) <= 0) {
    return { available: false, reason: '日租抵用券可用天数不足' }
  }
  if (status === 'used') {
    return {
      available: false,
      reason: '优惠券已使用'
    }
  }

  if (status === 'expired') {
    return {
      available: false,
      reason: '优惠券已过期'
    }
  }

  if (typeof input.orderAmount === 'number' && yuanToCents(input.orderAmount) < coupon.minAmount) {
    return {
      available: false,
      reason: `订单金额未满${centsToYuan(coupon.minAmount)}元`
    }
  }

  if (input.productType) {
    const products = getCouponApplicableProducts(coupon)
    if (products.length > 0 && !products.includes(input.productType)) {
      return {
        available: false,
        reason: '优惠券不适用于当前商品'
      }
    }
  }

  void input.orderId

  return {
    available: true,
    reason: ''
  }
}
