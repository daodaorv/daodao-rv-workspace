import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import type { Prisma, PrismaClient, Store } from '@prisma/client'

export const SPECIAL_OFFER_REMARK_PREFIX = '[special-offer]'
export const SPECIAL_OFFER_ACTIVE_ORDER_STATUSES = ['pending', 'paid', 'confirmed', 'ready', 'in_use'] as const

const INSURANCE_FEE_CENTS_PER_DAY: Record<string, number> = {
  basic: 5_000,
  standard: 8_000,
  full: 12_000,
  comprehensive: 12_000
}

type SpecialOfferVehicleRecord = Prisma.VehicleGetPayload<{
  include: {
    store: {
      include: {
        city: true
      }
    }
  }
}>

type SpecialOfferStoreRecord = Store

type SpecialOfferProductRecord = Prisma.SpecialOfferProductGetPayload<{
  include: {
    vehicle: {
      include: {
        store: {
          include: {
            city: true
          }
        }
      }
    }
    pickupStore: true
    returnStore: true
  }
}>

type SpecialOfferListQuery = {
  route?: string
  priceRange?: string
  sortBy?: string
  page: number
  limit: number
}

type SpecialOfferAdminListQuery = {
  status?: string
  keyword?: string
  page: number
  pageSize: number
}

type SpecialOfferPayload = {
  id: string
  routeKey: string
  route: {
    from: string
    to: string
  }
  vehicle: ReturnType<typeof toVehiclePayload>
  packagePrice: number
  originalPrice: number
  rentalDays: number
  availableTimeRange: {
    start: string
    end: string
  }
  remainingQuota: number
  totalQuota: number
}

type SpecialOfferDetailPayload = SpecialOfferPayload & {
  announcement: string
  pickupStore: ReturnType<typeof toStorePayload>
  returnStore: ReturnType<typeof toStorePayload>
  packageIncludes: Array<{ name: string; description: string }>
  bookingNotices: string[]
  cancellationPolicy: Array<{ condition: string; result: string }>
}

type SpecialOfferAdminPayload = SpecialOfferDetailPayload & {
  active: boolean
  sort: number
  bookedCount: number
  createdAt: string
  updatedAt: string
}

function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function toTrimmedString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function toPositiveInteger(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? Math.floor(value) : Number.parseInt(String(value ?? ''), 10)
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed
  }

  return fallback
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.map((item) => toTrimmedString(item)).filter(Boolean)
}

function toPackageIncludes(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      const record = toRecord(item)
      const name = toTrimmedString(record?.name)
      const description = toTrimmedString(record?.description)

      if (!name && !description) {
        return null
      }

      return { name, description }
    })
    .filter(Boolean) as Array<{ name: string; description: string }>
}

function toCancellationPolicy(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      const record = toRecord(item)
      const condition = toTrimmedString(record?.condition)
      const result = toTrimmedString(record?.result)

      if (!condition && !result) {
        return null
      }

      return { condition, result }
    })
    .filter(Boolean) as Array<{ condition: string; result: string }>
}

export function parsePickupDateTime(pickupDate: string, pickupTime?: string) {
  const normalizedDate = toTrimmedString(pickupDate)
  const normalizedTime = toTrimmedString(pickupTime) || '09:00'
  const withSeconds = /^\d{2}:\d{2}$/.test(normalizedTime) ? `${normalizedTime}:00` : normalizedTime
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) ? `${normalizedDate}T${withSeconds}` : `${normalizedDate} ${withSeconds}`
  const parsed = new Date(normalized)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function parseDateOnly(value: string) {
  const normalized = toTrimmedString(value)
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? new Date(`${normalized}T00:00:00`) : new Date(normalized)

  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()))
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

export function getDateString(date: Date) {
  return date.toISOString().slice(0, 10)
}

function normalizeInsuranceType(value?: string) {
  const normalized = toTrimmedString(value).toLowerCase()
  if (!normalized) {
    return undefined
  }

  if (normalized === 'comprehensive') {
    return 'full'
  }

  if (normalized === 'basic' || normalized === 'standard' || normalized === 'full') {
    return normalized
  }

  return undefined
}

function buildVehicleSpecifications(vehicle: SpecialOfferVehicleRecord) {
  return [
    { label: '车型', value: getVehicleTypeLabel(vehicle.vehicleType) },
    { label: '座位数', value: `${vehicle.seats}座` },
    { label: '床位数', value: `${vehicle.beds}床` },
    { label: '变速箱', value: vehicle.transmission === 'automatic' ? '自动挡' : vehicle.transmission }
  ]
}

function toVehiclePayload(vehicle: SpecialOfferVehicleRecord) {
  const images = Array.isArray(vehicle.images)
    ? vehicle.images.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
  const features = Array.isArray(vehicle.features)
    ? vehicle.features.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []

  return {
    id: vehicle.id,
    name: vehicle.name,
    type: getVehicleTypeLabel(vehicle.vehicleType),
    typeCode: normalizeVehicleType(vehicle.vehicleType),
    image: vehicle.image,
    images,
    seats: vehicle.seats,
    beds: vehicle.beds,
    features,
    specifications: buildVehicleSpecifications(vehicle)
  }
}

function toStorePayload(store: SpecialOfferStoreRecord) {
  return {
    id: store.id,
    name: store.name,
    address: store.address
  }
}

function matchesPriceRange(amountCents: number, priceRange?: string) {
  if (!priceRange) {
    return true
  }

  const [minRaw, maxRaw] = priceRange.split('-')
  const amount = centsToYuan(amountCents)
  const min = minRaw ? Number(minRaw) : undefined
  const max = maxRaw ? Number(maxRaw) : undefined

  if (typeof min === 'number' && !Number.isNaN(min) && amount < min) {
    return false
  }

  if (typeof max === 'number' && !Number.isNaN(max) && maxRaw !== '' && amount > max) {
    return false
  }

  return true
}

export function buildSpecialOfferRemark(offerId: string, extraRemark?: string) {
  const suffix = toTrimmedString(extraRemark)
  return suffix ? `${SPECIAL_OFFER_REMARK_PREFIX}${offerId} ${suffix}` : `${SPECIAL_OFFER_REMARK_PREFIX}${offerId}`
}

export async function countSpecialOfferOrders(
  prisma: PrismaClient,
  offerId: string,
  options?: { pickupDate?: string }
) {
  return prisma.order.count({
    where: {
      remarks: {
        contains: `${SPECIAL_OFFER_REMARK_PREFIX}${offerId}`
      },
      status: {
        in: [...SPECIAL_OFFER_ACTIVE_ORDER_STATUSES]
      },
      ...(options?.pickupDate
        ? {
            pickupTime: {
              gte: new Date(`${options.pickupDate}T00:00:00`),
              lt: new Date(`${options.pickupDate}T23:59:59.999`)
            }
          }
        : {})
    }
  })
}

async function findSpecialOfferRecord(prisma: PrismaClient, offerId: string, includeInactive = false) {
  const offer = await prisma.specialOfferProduct.findUnique({
    where: { id: offerId },
    include: {
      vehicle: {
        include: {
          store: {
            include: {
              city: true
            }
          }
        }
      },
      pickupStore: true,
      returnStore: true
    }
  })

  if (!offer) {
    return null
  }

  if (!includeInactive && !offer.active) {
    return null
  }

  return offer
}

export async function findPublicSpecialOfferById(prisma: PrismaClient, offerId: string) {
  return findSpecialOfferRecord(prisma, offerId)
}

export async function findAdminSpecialOfferById(prisma: PrismaClient, offerId: string) {
  return findSpecialOfferRecord(prisma, offerId, true)
}

function toPublicOfferPayload(offer: SpecialOfferProductRecord, bookedCount: number): SpecialOfferPayload {
  return {
    id: offer.id,
    routeKey: offer.routeKey,
    route: {
      from: offer.routeFrom,
      to: offer.routeTo
    },
    vehicle: toVehiclePayload(offer.vehicle),
    packagePrice: centsToYuan(offer.packagePriceCents),
    originalPrice: centsToYuan(offer.originalPriceCents),
    rentalDays: offer.rentalDays,
    availableTimeRange: {
      start: offer.availableStartDate,
      end: offer.availableEndDate
    },
    remainingQuota: Math.max(offer.totalQuota - bookedCount, 0),
    totalQuota: offer.totalQuota
  }
}

function toPublicOfferDetailPayload(offer: SpecialOfferProductRecord, bookedCount: number): SpecialOfferDetailPayload {
  return {
    ...toPublicOfferPayload(offer, bookedCount),
    announcement: offer.announcement,
    pickupStore: toStorePayload(offer.pickupStore),
    returnStore: toStorePayload(offer.returnStore),
    packageIncludes: toPackageIncludes(offer.packageIncludes),
    bookingNotices: toStringArray(offer.bookingNotices),
    cancellationPolicy: toCancellationPolicy(offer.cancellationPolicy)
  }
}

export function toAdminSpecialOfferPayload(offer: SpecialOfferProductRecord, bookedCount: number): SpecialOfferAdminPayload {
  return {
    ...toPublicOfferDetailPayload(offer, bookedCount),
    active: offer.active,
    sort: offer.sort,
    bookedCount,
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt.toISOString()
  }
}

export function calculateSpecialOfferPrice(
  offer: SpecialOfferProductRecord,
  insuranceType?: string,
  couponDiscountCents = 0
) {
  const normalizedInsuranceType = normalizeInsuranceType(insuranceType)
  const insuranceFeeCents = (normalizedInsuranceType ? (INSURANCE_FEE_CENTS_PER_DAY[normalizedInsuranceType] ?? 0) : 0) * offer.rentalDays
  const serviceFeeCents = 0
  const originalAmountCents = offer.packagePriceCents + insuranceFeeCents + serviceFeeCents
  const discountCents = Math.min(Math.max(0, couponDiscountCents), originalAmountCents)
  const totalAmountCents = originalAmountCents - discountCents

  return {
    insuranceType: normalizedInsuranceType,
    packageFeeCents: offer.packagePriceCents,
    insuranceFeeCents,
    serviceFeeCents,
    originalAmountCents,
    discountCents,
    totalAmountCents
  }
}

export function buildSpecialOfferBreakdown(
  offer: SpecialOfferProductRecord,
  insuranceFeeCents: number,
  serviceFeeCents: number,
  discountCents: number
) {
  const breakdown = [
    {
      name: '套餐费用',
      amount: centsToYuan(offer.packagePriceCents),
      description: `${offer.routeFrom}→${offer.routeTo} ${offer.rentalDays}天${offer.rentalDays - 1}晚`
    }
  ]

  if (insuranceFeeCents > 0) {
    breakdown.push({
      name: '保险费用',
      amount: centsToYuan(insuranceFeeCents),
      description: '按所选保险方案计费'
    })
  }

  if (serviceFeeCents > 0) {
    breakdown.push({
      name: '附加服务',
      amount: centsToYuan(serviceFeeCents),
      description: '当前特惠套餐暂不支持附加服务加价'
    })
  }

  if (discountCents > 0) {
    breakdown.push({
      name: '优惠减免',
      amount: -centsToYuan(discountCents),
      description: '优惠券抵扣'
    })
  }

  return breakdown
}

export async function listPublicSpecialOffers(
  prisma: PrismaClient,
  query: SpecialOfferListQuery
) {
  const route = query.route?.toLowerCase()

  const offers = await prisma.specialOfferProduct.findMany({
    where: {
      active: true,
      ...(route ? { routeKey: route } : {})
    },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      vehicle: {
        include: {
          store: {
            include: {
              city: true
            }
          }
        }
      },
      pickupStore: true,
      returnStore: true
    }
  })

  const summaries: SpecialOfferPayload[] = (
    await Promise.all(
      offers.map(async (offer) => {
        const bookedCount = await countSpecialOfferOrders(prisma, offer.id)
        return toPublicOfferPayload(offer, bookedCount)
      })
    )
  ).filter((offer) => matchesPriceRange(Math.round(offer.packagePrice * 100), query.priceRange))

  if (query.sortBy === 'price-asc') {
    summaries.sort((a, b) => a.packagePrice - b.packagePrice)
  } else if (query.sortBy === 'price-desc') {
    summaries.sort((a, b) => b.packagePrice - a.packagePrice)
  } else if (query.sortBy === 'quota') {
    summaries.sort((a, b) => a.remainingQuota - b.remainingQuota)
  } else {
    summaries.sort((a, b) => a.originalPrice - b.originalPrice)
  }

  const skip = (query.page - 1) * query.limit
  const list = summaries.slice(skip, skip + query.limit)
  const total = summaries.length

  return {
    list,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit)
    }
  }
}

export async function getPublicSpecialOfferDetail(prisma: PrismaClient, offerId: string) {
  const offer = await findPublicSpecialOfferById(prisma, offerId)
  if (!offer) {
    return null
  }

  const bookedCount = await countSpecialOfferOrders(prisma, offer.id)
  return toPublicOfferDetailPayload(offer, bookedCount)
}

export async function getPublicSpecialOfferAvailability(
  prisma: PrismaClient,
  offerId: string,
  pickupDate: string
) {
  const offer = await findPublicSpecialOfferById(prisma, offerId)
  if (!offer) {
    return null
  }

  const pickupDateOnly = parseDateOnly(pickupDate)
  if (!pickupDateOnly) {
    return {
      available: false,
      remainingQuota: 0,
      message: '取车日期无效'
    }
  }

  const dateString = getDateString(pickupDateOnly)
  if (dateString < offer.availableStartDate || dateString > offer.availableEndDate) {
    return {
      available: false,
      remainingQuota: 0,
      message: '所选日期不在套餐可预订范围内'
    }
  }

  const bookedCount = await countSpecialOfferOrders(prisma, offer.id, { pickupDate: dateString })
  const remainingQuota = Math.max(offer.totalQuota - bookedCount, 0)

  return {
    available: remainingQuota > 0,
    remainingQuota,
    message: remainingQuota > 0 ? '该日期可预订' : '该日期名额已满'
  }
}

export function isSpecialOfferWithinRange(offer: SpecialOfferProductRecord, pickupTime: Date) {
  const dateString = getDateString(pickupTime)
  return dateString >= offer.availableStartDate && dateString <= offer.availableEndDate
}

export async function listAdminSpecialOffers(
  prisma: PrismaClient,
  query: SpecialOfferAdminListQuery
) {
  const where: Prisma.SpecialOfferProductWhereInput = {
    ...(query.status === 'active' ? { active: true } : {}),
    ...(query.status === 'inactive' ? { active: false } : {})
  }

  if (query.keyword) {
    where.OR = [
      { id: { contains: query.keyword } },
      { routeKey: { contains: query.keyword } },
      { routeFrom: { contains: query.keyword } },
      { routeTo: { contains: query.keyword } },
      { announcement: { contains: query.keyword } },
      { vehicle: { name: { contains: query.keyword } } },
      { vehicle: { brand: { contains: query.keyword } } },
      { pickupStore: { name: { contains: query.keyword } } },
      { returnStore: { name: { contains: query.keyword } } }
    ]
  }

  const skip = (query.page - 1) * query.pageSize

  const [total, offers] = await Promise.all([
    prisma.specialOfferProduct.count({ where }),
    prisma.specialOfferProduct.findMany({
      where,
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      skip,
      take: query.pageSize,
      include: {
        vehicle: {
          include: {
            store: {
              include: {
                city: true
              }
            }
          }
        },
        pickupStore: true,
        returnStore: true
      }
    })
  ])

  const list: SpecialOfferAdminPayload[] = await Promise.all(
    offers.map(async (offer) => {
      const bookedCount = await countSpecialOfferOrders(prisma, offer.id)
      return toAdminSpecialOfferPayload(offer, bookedCount)
    })
  )

  return {
    offers: list,
    pagination: {
      current: query.page,
      pageSize: query.pageSize,
      total,
      pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
    }
  }
}
