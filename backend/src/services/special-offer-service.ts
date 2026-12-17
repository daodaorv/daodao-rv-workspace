import { hostingAllowsNewRental } from './hosting-rental-admission.js'
import { normalizeVehicleType, getVehicleTypeLabel } from '../lib/vehicle-types.js'
import type { Prisma, PrismaClient, Store } from '@prisma/client'
import { checkRentalInventory } from './rental-inventory.js'
import { currentTemplate, renderTerms, type OfferTemplate } from './special-offer-terms.js'
import { chinaDate } from './vehicle-rental-pricing-service.js'

export const SPECIAL_OFFER_CANCELLATION_POLICY = [
  { condition: '未付款取消或超时', result: '关闭订单并释放车辆档期，无扣款' },
  { condition: '付款后用户主动取消', result: '套餐费全额扣留，已付增选收费按原支付渠道退回' },
  { condition: '因平台原因取消', result: '已付款项按原支付渠道全额退回' }
]
export const SPECIAL_OFFER_RETURN_POLICY_NOTICE = '特惠套餐不支持续租。只有按时还到订单指定门店才享受套餐价；逾期或错还时，整个实际租期按普通租赁重算，另计约定路线异地还车费。错还另计实际门店至指定门店的异地还车费及调拨运输等费用。已付套餐费仅抵扣重算租金，最多抵至零。'

type SpecialOfferVehicleRecord = Prisma.VehicleGetPayload<{
  include: {
    store: {
      include: {
        city: true
      }
    }
  }
}>

type SpecialOfferStoreRecord = Store & { city: { name: string } }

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
    pickupStore: { include: { city: true } }
    returnStores: { include: { store: { include: { city: true } } } }
  }
}>

type SpecialOfferListQuery = {
  cityId?: string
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
  route: {
    from: string
    to: string
  }
  vehicle: ReturnType<typeof toVehiclePayload>
  packagePrice: number
  originalPrice: number | null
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
  saleReason: string
  createdAt: string
  updatedAt: string
}

function centsToYuan(value: number) {
  return Number((value / 100).toFixed(2))
}

function toTrimmedString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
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
    cityId: store.cityId, cityName: store.city.name, supportsCrossStoreReturn: store.supportsCrossStoreReturn,
    businessHours: store.businessHours,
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

async function bookedCounts(db: Prisma.TransactionClient, ids: string[]) {
  const rows = await db.order.groupBy({ by: ['specialOfferId'], where: { specialOfferId: { in: ids }, status: { notIn: ['cancelled', 'refunded'] } }, _count: { _all: true } })
  return new Map(rows.map(row => [row.specialOfferId, row._count._all]))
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
      pickupStore: { include: { city: true } },
      returnStores: { include: { store: { include: { city: true } } } }
    }
  })

  if (!offer) {
    return null
  }

  if (!includeInactive && (!offer.active || offer.availableEndDate < getDateString(new Date()) || ['offline', 'retired'].includes(offer.vehicle.status) || offer.pickupStore.status !== 'active' || !offer.returnStores.some(({ store }) => store.status === 'active'))) {
    return null
  }

  if (!includeInactive) offer.returnStores = offer.returnStores.filter(row => row.store.status === 'active')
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
    route: {
      from: offer.pickupStore.city.name,
      to: [...new Set(offer.returnStores.map(row => row.store.city.name))].sort().join('、')
    },
    vehicle: images?.length ? { ...vehicle, image: images[0]!, images } : vehicle,
    packagePrice: centsToYuan(offer.packagePriceCents),
    originalPrice: offer.originalPriceCents === null ? null : centsToYuan(offer.originalPriceCents),
    rentalDays: offer.rentalDays,
    availableTimeRange: {
      start: offer.availableStartDate,
      end: offer.availableEndDate
    },
    remainingQuota: Math.max(offer.totalQuota - bookedCount, 0),
    totalQuota: offer.totalQuota
  }
}

function toPublicOfferDetailPayload(offer: SpecialOfferProductRecord, bookedCount: number, template: OfferTemplate, includeInactiveStores = false, images?: string[]): SpecialOfferDetailPayload {
  return {
    ...toPublicOfferPayload(offer, bookedCount, images),
    ...renderTerms(template, offer),
    pickupStore: toStorePayload(offer.pickupStore),
    returnStores: offer.returnStores.filter(({ store }) => includeInactiveStores || store.status === 'active').map(({ store }) => toStorePayload(store)),
    cancellationPolicy: SPECIAL_OFFER_CANCELLATION_POLICY
  }
}

export function toAdminSpecialOfferPayload(offer: SpecialOfferProductRecord, bookedCount: number, template: OfferTemplate): SpecialOfferAdminPayload {
  return {
    ...toPublicOfferDetailPayload(offer, bookedCount, template, true),
    saleReason: !offer.active ? '未启用' : offer.availableEndDate < getDateString(new Date()) ? '已过期'
      : bookedCount >= offer.totalQuota ? '名额已满'
      : ['maintenance', 'offline', 'retired'].includes(offer.vehicle.status) ? '车辆暂停出租'
      : offer.pickupStore.status !== 'active' || !offer.returnStores.some(row => row.store.status === 'active') ? '门店不可用' : '',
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
      description: `${offer.pickupStore.name}出发， ${offer.rentalDays}天${offer.rentalDays - 1}晚`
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
      description: '按所选增值服务及门店费用计费'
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

  const offers = await prisma.specialOfferProduct.findMany({
    where: {
      active: true,
      availableEndDate: { gte: getDateString(new Date()) },
      pickupStore: { status: 'active' },
      vehicle: { ...hostingAllowsNewRental, status: { notIn: ['offline', 'retired'] } },
      returnStores: { some: { store: { status: 'active' } } },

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
      pickupStore: { include: { city: true } },
      returnStores: { include: { store: { include: { city: true } } } }
    }
  })

  const images = await listSpecialOfferImages(prisma, offers.map(offer => offer.id))
  const cities = [...new Map(offers.map(o => [o.pickupStore.cityId, { id: o.pickupStore.cityId, name: o.pickupStore.city.name }])).values()]
  const counts = await bookedCounts(prisma, offers.map(o => o.id))
  const summaries: SpecialOfferPayload[] = offers.filter(o => !query.cityId || o.pickupStore.cityId === query.cityId)
    .map(offer => toPublicOfferPayload({ ...offer, returnStores: offer.returnStores.filter(row => row.store.status === 'active') }, counts.get(offer.id) ?? 0, images.get(offer.id)))
    .filter((offer) => matchesPriceRange(Math.round(offer.packagePrice * 100), query.priceRange))

  if (query.sortBy === 'price-asc') {
    summaries.sort((a, b) => a.packagePrice - b.packagePrice)
  } else if (query.sortBy === 'price-desc') {
    summaries.sort((a, b) => b.packagePrice - a.packagePrice)
  } else if (query.sortBy === 'quota') {
    summaries.sort((a, b) => a.remainingQuota - b.remainingQuota)
  }

  const skip = (query.page - 1) * query.limit
  const list = summaries.slice(skip, skip + query.limit)
  const total = summaries.length

  return {
    list, cities,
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
  return toPublicOfferDetailPayload(offer, bookedCount, await currentTemplate(prisma), false, images.get(offer.id))
}

// 与小程序保持一致，仅解析门店已明确配置的单段营业时间。
export function specialOfferStoreHours(hours: string): { open: number; close: number } {
  const match = /^(\d{1,2}):([0-5]\d)\s*[-~至—]\s*(\d{1,2}):([0-5]\d)$/.exec(hours.trim())
  if (!match) return { open: 0, close: 1440 }
  const open = Number(match[1]) * 60 + Number(match[2])
  const close = Number(match[3]) * 60 + Number(match[4])
  return close <= open || close > 1440 ? { open: 0, close: 1440 } : { open, close }
}

function outsideStoreHours(hours: string, time: Date) {
  const { open, close } = specialOfferStoreHours(hours)
  if (open === 0 && close === 1440) return false
  const minutes = (time.getTime() / 60000 + 480) % 1440
  return minutes < open || minutes > close
}

export async function getPublicSpecialOfferAvailability(
  prisma: Prisma.TransactionClient,
  offerId: string,
  pickupDate: string,
  pickupTime?: string,
  returnStoreId?: string
) {
  const offer = await findPublicSpecialOfferById(prisma, offerId)
  if (!offer) return null
  const start = parsePickupDateTime(pickupDate, pickupTime)
  const remainingQuota = Math.max(0, offer.totalQuota - await countSpecialOfferOrders(prisma, offer.id))
  const failed = (reason: string, message: string) => ({ vehicleId: offer.vehicleId, available: false, remainingQuota, reason, message, returnOptions: [] })
  if (!remainingQuota) return failed('sold_out', '套餐名额已满')
  if (!start || start.getTime() <= Date.now() || !isSpecialOfferWithinRange(offer, start)) return failed('invalid_time', '所选日期不在套餐可预订范围内')
  if (outsideStoreHours(offer.pickupStore.businessHours, start)) return failed('pickup_closed', '所选时间不在取车门店营业时间内')
  const returnTime = addDays(start, offer.rentalDays)
  const returnOptions = await Promise.all(offer.returnStores.map(async ({ store }) => {
    if (outsideStoreHours(store.businessHours, returnTime)) return { storeId: store.id, available: false, reason: 'return_closed', message: '所选时间不在还车门店营业时间内' }
    const result = await checkRentalInventory(prisma, { vehicleId: offer.vehicleId, pickupStoreId: offer.pickupStoreId, returnStoreId: store.id, pickupTime: start, returnTime })
    return { storeId: store.id, available: result.available, reason: result.reason, message: result.available ? '该时段可预订' : result.message }
  }))
  const selected = returnStoreId ? returnOptions.find(o => o.storeId === returnStoreId) : returnOptions.find(o => o.available) ?? returnOptions[0]
  return selected ? { ...selected, vehicleId: offer.vehicleId, remainingQuota, returnOptions } : failed('invalid_store', '请选择可用还车门店')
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
      { pickupStore: { city: { name: { contains: query.keyword } } } },
      { returnStores: { some: { store: { city: { name: { contains: query.keyword } } } } } },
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
        pickupStore: { include: { city: true } },
        returnStores: { include: { store: { include: { city: true } } } }
      }
    })
  ])

  const [counts, template] = await Promise.all([bookedCounts(prisma, offers.map(o => o.id)), currentTemplate(prisma)])
  const list = offers.map(o => toAdminSpecialOfferPayload(o, counts.get(o.id) ?? 0, template))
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
