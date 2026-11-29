import { hostingAllowsNewRental, requireListedHostingForRental } from './hosting-rental-admission.js'
import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import type { Prisma, PrismaClient, Store } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { chinaDate } from './vehicle-rental-pricing-service.js'

export const SPECIAL_OFFER_REMARK_PREFIX = '[special-offer]'
export const SPECIAL_OFFER_CANCELLATION_POLICY = [
  { condition: '未付款取消或超时', result: '关闭订单并释放车辆档期，无扣款' },
  { condition: '付款后用户主动取消', result: '套餐费全额扣留，已付增选收费按原支付渠道退回' },
  { condition: '因平台原因取消', result: '已付款项按原支付渠道全额退回' }
]
export const SPECIAL_OFFER_RETURN_POLICY_NOTICE = '特惠套餐不支持续租。只有按时还到订单指定门店才享受套餐价；逾期或错还时，整个实际租期按普通租赁重算，另计约定路线异地还车费。错还另计实际门店至指定门店的异地还车费及调拨运输等费用。已付套餐费仅抵扣重算租金，最多抵至零。'

export async function hasUnfinishedSpecialOfferCleaning(db: Prisma.TransactionClient, vehicleId: string) {
  return Boolean(await db.fulfillmentTask.findFirst({
    where: { taskType: 'cleaning', status: { in: ['pending', 'accepted', 'in_progress'] }, order: { vehicleId, specialOfferId: { not: null } } },
    select: { id: true }
  }))
}
export async function isRentalInventoryWindowAvailable(db: Prisma.TransactionClient, vehicleId: string, pickupTime: Date, returnTime: Date, now = new Date()) {
  if (await hasUnfinishedSpecialOfferCleaning(db, vehicleId)) return false
  const [overlappingLock, overlappingOrder] = await Promise.all([
    db.vehicleLock.findFirst({ where: { vehicleId, releasedAt: null, expiresAt: { gt: now }, startDate: { lt: returnTime }, endDate: { gt: pickupTime } }, select: { id: true } }),
    db.order.findFirst({ where: {
      vehicleId,
      status: { notIn: ['cancelled', 'refunded', 'completed'] },
      pickupTime: { lt: returnTime },
      OR: [
        { returnTime: { gt: pickupTime } },
        { status: 'in_use', returnTime: { lte: now }, specialOfferId: { not: null } }
      ]
    }, select: { id: true } })
  ])
  return !overlappingLock && !overlappingOrder
}

export async function assertRentalInventoryWindow(tx: Prisma.TransactionClient, vehicleId: string, pickupTime: Date, returnTime: Date) {
  await tx.$queryRaw`SELECT id FROM \`Vehicle\` WHERE id = ${vehicleId} FOR UPDATE`
  await requireListedHostingForRental(tx, vehicleId)
  if (!await isRentalInventoryWindowAvailable(tx, vehicleId, pickupTime, returnTime)) {
    throw createBusinessHttpError(409, '车辆在所选租期内已被占用')
  }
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
    returnStores: { include: { store: true } }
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
  returnStores: Array<ReturnType<typeof toStorePayload>>
  packageIncludes: Array<{ name: string; description: string }>
  bookingNotices: string[]
  cancellationPolicy: Array<{ condition: string; result: string }>
}

type SpecialOfferAdminPayload = SpecialOfferDetailPayload & {
  returnStoreIds: string[]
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


export function parsePickupDateTime(pickupDate: string, pickupTime?: string) {
  const normalizedDate = toTrimmedString(pickupDate)
  const normalizedTime = toTrimmedString(pickupTime) || '09:00'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(normalizedTime)) return null
  const withSeconds = /^\d{2}:\d{2}$/.test(normalizedTime) ? `${normalizedTime}:00` : normalizedTime
  const parsed = new Date(`${normalizedDate}T${withSeconds}+08:00`)
  return !Number.isFinite(parsed.getTime()) || getDateString(parsed) !== normalizedDate ? null : parsed
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

export function getDateString(date: Date) {
  return chinaDate(date.getTime())
}

export function normalizeInsuranceType(value?: string) {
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
  prisma: Prisma.TransactionClient,
  offerId: string
) {
  return prisma.order.count({
    where: {
      specialOfferId: offerId,
      status: { notIn: ['cancelled', 'refunded'] }
    }
  })
}

async function findSpecialOfferRecord(prisma: Prisma.TransactionClient, offerId: string, includeInactive = false) {
  const offer = await prisma.specialOfferProduct.findFirst({
    where: { id: offerId, ...(includeInactive ? {} : { vehicle: hostingAllowsNewRental }) },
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
      returnStores: { include: { store: true } }
    }
  })

  if (!offer) {
    return null
  }

  if (!includeInactive && (!offer.active || offer.availableEndDate < getDateString(new Date()) || offer.vehicle.storeId !== offer.pickupStoreId || ['offline', 'retired'].includes(offer.vehicle.status) || offer.pickupStore.status !== 'active' || !offer.returnStores.some(({ store }) => store.status === 'active'))) {
    return null
  }

  return offer
}

export async function findPublicSpecialOfferById(prisma: Prisma.TransactionClient, offerId: string) {
  return findSpecialOfferRecord(prisma, offerId)
}

export async function findAdminSpecialOfferById(prisma: Prisma.TransactionClient, offerId: string) {
  return findSpecialOfferRecord(prisma, offerId, true)
}

async function listSpecialOfferImages(db: PrismaClient, offerIds: string[]) {
  const rows = await db.fileAssetReference.findMany({
    where: { ownerType: 'special_offer', ownerId: { in: offerIds }, visibility: 'public', purpose: { in: ['cover', 'gallery', 'detail'] } },
    include: { asset: { select: { url: true, mimeType: true } } },
    orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }]
  })
  const images = new Map<string, string[]>()
  for (const row of rows) {
    if (!row.asset.mimeType.startsWith('image/') || !row.asset.url) continue
    const urls = images.get(row.ownerId) ?? []
    if (row.purpose === 'cover') urls.unshift(row.asset.url)
    else urls.push(row.asset.url)
    images.set(row.ownerId, urls)
  }
  return images
}

function toPublicOfferPayload(offer: SpecialOfferProductRecord, bookedCount: number, images?: string[]): SpecialOfferPayload {
  const vehicle = toVehiclePayload(offer.vehicle)
  return {
    id: offer.id,
    routeKey: offer.routeKey,
    route: {
      from: offer.routeFrom,
      to: offer.routeTo
    },
    vehicle: images?.length ? { ...vehicle, image: images[0]!, images } : vehicle,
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

function toPublicOfferDetailPayload(offer: SpecialOfferProductRecord, bookedCount: number, includeInactiveStores = false, images?: string[]): SpecialOfferDetailPayload {
  return {
    ...toPublicOfferPayload(offer, bookedCount, images),
    announcement: offer.announcement,
    pickupStore: toStorePayload(offer.pickupStore),
    returnStores: offer.returnStores.filter(({ store }) => includeInactiveStores || store.status === 'active').map(({ store }) => toStorePayload(store)),
    packageIncludes: toPackageIncludes(offer.packageIncludes),
    bookingNotices: includeInactiveStores ? toStringArray(offer.bookingNotices) : [...toStringArray(offer.bookingNotices), SPECIAL_OFFER_RETURN_POLICY_NOTICE],
    cancellationPolicy: SPECIAL_OFFER_CANCELLATION_POLICY
  }
}

export function toAdminSpecialOfferPayload(offer: SpecialOfferProductRecord, bookedCount: number): SpecialOfferAdminPayload {
  return {
    ...toPublicOfferDetailPayload(offer, bookedCount, true),
    returnStoreIds: offer.returnStores.map(({ storeId }) => storeId),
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
  couponDiscountCents = 0,
  insuranceFeePerDayCents?: number,
  insuranceChargeAmountCents?: number,
  serviceFeeCents = 0
) {
  const normalizedInsuranceType = normalizeInsuranceType(insuranceType)
  const insuranceFeeCents = normalizedInsuranceType
    ? (insuranceChargeAmountCents ?? (insuranceFeePerDayCents ?? 0) * offer.rentalDays)
    : 0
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
      availableEndDate: { gte: getDateString(new Date()) },
      pickupStore: { status: 'active' },
      vehicle: { ...hostingAllowsNewRental, status: { notIn: ['offline', 'retired'] } },
      returnStores: { some: { store: { status: 'active' } } },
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
      returnStores: { include: { store: true } }
    }
  })

  const images = await listSpecialOfferImages(prisma, offers.map(offer => offer.id))
  const summaries: SpecialOfferPayload[] = (
    await Promise.all(
      offers.filter(offer => offer.vehicle.storeId === offer.pickupStoreId).map(async (offer) => {
        const bookedCount = await countSpecialOfferOrders(prisma, offer.id)
        return toPublicOfferPayload(offer, bookedCount, images.get(offer.id))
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

  const [bookedCount, images] = await Promise.all([countSpecialOfferOrders(prisma, offer.id), listSpecialOfferImages(prisma, [offer.id])])
  return toPublicOfferDetailPayload(offer, bookedCount, false, images.get(offer.id))
}

export async function getPublicSpecialOfferAvailability(
  prisma: Prisma.TransactionClient,
  offerId: string,
  pickupDate: string,
  pickupTime?: string
) {
  const offer = await findPublicSpecialOfferById(prisma, offerId)
  if (!offer) {
    return null
  }

  const pickupDateOnly = parsePickupDateTime(pickupDate, pickupTime)
  if (!pickupDateOnly) {
    return {
      available: false,
      remainingQuota: 0,
      message: '取车日期无效'
    }
  }

  const dateString = getDateString(pickupDateOnly)
  if (pickupDateOnly.getTime() <= Date.now() || dateString < offer.availableStartDate || dateString > offer.availableEndDate) {
    return {
      available: false,
      remainingQuota: 0,
      message: '所选日期不在套餐可预订范围内'
    }
  }

  const bookedCount = await countSpecialOfferOrders(prisma, offer.id)
  const remainingQuota = Math.max(offer.totalQuota - bookedCount, 0)
  const available = remainingQuota > 0 && await isRentalInventoryWindowAvailable(prisma, offer.vehicleId, pickupDateOnly, addDays(pickupDateOnly, offer.rentalDays))

  return {
    available,
    remainingQuota: available ? remainingQuota : 0,
    message: available ? '该时段可预订' : '所选时段车辆不可预订'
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
      { returnStores: { some: { store: { name: { contains: query.keyword } } } } }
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
        returnStores: { include: { store: true } }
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
