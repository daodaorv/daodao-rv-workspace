import { normalizeRichContent } from '../lib/rich-content.js'
import { customAlphabet } from 'nanoid'
import type {
  Campsite,
  CampsiteBooking,
  CampsiteBookingPayment,
  CampsiteSiteType,
  Prisma
} from '@prisma/client'
import { getCouponAvailability } from './coupon-service.js'
import { centsToYuan, yuanToCents } from './hosting-service.js'
import { resolveResourceAttribution } from './cooperation-attribution-service.js'
import { resolveActiveCommissionPlan } from './commission-plan-service.js'
import { resolveDistributionChannel } from './distribution-channel-service.js'
import { snapshotSupplierCostRules } from './supplier-cost-settlement-service.js'

const campsiteOrderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const campsitePaymentNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const CAMPSITE_BOOKING_STATUS_TEXT: Record<string, string> = {
  pending_payment: '待支付',
  paid: '已支付',
  cancelled: '已取消'
}

Object.assign(CAMPSITE_BOOKING_STATUS_TEXT, {
  confirmed: '已确认',
  checked_in: '已入住',
  checked_out: '已离营',
  completed: '已完成'
})

const INSURANCE_PLAN_MAP: Record<
  string,
  {
    price: number
    perPerson: boolean
  }
> = {
  basic: {
    price: 20_00,
    perPerson: true
  },
  plus: {
    price: 60_00,
    perPerson: false
  },
  extreme: {
    price: 120_00,
    perPerson: true
  }
}

const CLEANING_FEE_CENTS = 50_00

type AdditionalServicePayload = {
  id: string
  name: string
  quantity: number
  perPerson: boolean
  price: number
  totalPrice: number
}

type CampsiteRecord = Campsite & {
  city?: {
    id: string
    name: string
  } | null
  siteTypes?: CampsiteSiteType[]
}

type CampsiteBookingRecord = CampsiteBooking & {
  campsite: Campsite
  siteType: CampsiteSiteType
  payments?: CampsiteBookingPayment[]
}

function pickStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function pickObjectArray<T extends Record<string, unknown>>(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is T => Boolean(item && typeof item === 'object')) : []
}

function parseDateOnly(value: string, fallbackHour: number) {
  const date = new Date(`${value}T00:00:00+08:00`)
  if (Number.isNaN(date.getTime())) {
    return null
  }

  date.setHours(fallbackHour, 0, 0, 0)
  return date
}

function getNights(checkInDate: Date, checkOutDate: Date) {
  const diffMs = checkOutDate.getTime() - checkInDate.getTime()
  return Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)))
}

function getStatusText(status: string) {
  return CAMPSITE_BOOKING_STATUS_TEXT[status] ?? status
}

function calculateInsuranceFee(insurancePlanId: string | null | undefined, guests: number) {
  if (!insurancePlanId) {
    return 0
  }

  const plan = INSURANCE_PLAN_MAP[insurancePlanId]
  if (!plan) {
    return 0
  }

  return plan.perPerson ? plan.price * guests : plan.price
}

function calculateAdditionalServicesFee(
  additionalServices: Array<{
    id: string
    name: string
    quantity: number
    perPerson?: boolean
    price?: number
  }>
) {
  return additionalServices.reduce((sum, item) => {
    const price = yuanToCents(item.price ?? 0)
    const quantity = Math.max(0, Number(item.quantity ?? 0))
    return sum + price * quantity
  }, 0)
}

function normalizeAdditionalServices(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id ?? ''),
      name: String(item.name ?? ''),
      quantity: Math.max(0, Number(item.quantity ?? 0)),
      perPerson: Boolean(item.perPerson),
      price: typeof item.price === 'number' ? item.price : Number(item.price ?? 0)
    }))
    .filter((item) => item.id && item.name && item.quantity > 0)
}

function toAdditionalServicesPayload(value: unknown): AdditionalServicePayload[] {
  return normalizeAdditionalServices(value).map((item) => {
    const price = Number(item.price ?? 0)
    const quantity = Math.max(0, Number(item.quantity ?? 0))

    return {
      id: item.id,
      name: item.name,
      quantity,
      perPerson: Boolean(item.perPerson),
      price,
      totalPrice: Number((price * quantity).toFixed(2))
    }
  })
}

function toInsurancePlanPayload(booking: Pick<CampsiteBooking, 'insurancePlanId' | 'insurancePlanName' | 'insuranceFee'>) {
  if (!booking.insurancePlanId && !booking.insurancePlanName && booking.insuranceFee <= 0) {
    return null
  }

  return {
    id: booking.insurancePlanId ?? '',
    name: booking.insurancePlanName ?? '',
    fee: centsToYuan(booking.insuranceFee)
  }
}

function calculateCouponDiscount(amount: number, couponAmount: number) {
  return Math.max(0, Math.min(amount, couponAmount))
}

export function generateCampsiteOrderNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CS${y}${m}${d}${campsiteOrderNoAlphabet()}`
}

export function generateCampsitePaymentNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CP${y}${m}${d}${campsitePaymentNoAlphabet()}`
}

function toFacilityPayload(value: unknown) {
  return pickObjectArray<{ name: string; icon: string }>(value).map((item) => ({
    name: String(item.name ?? ''),
    icon: String(item.icon ?? '')
  }))
}

function toCancellationPolicyPayload(value: unknown) {
  return pickObjectArray<{ condition: string; result: string }>(value).map((item) => ({
    condition: String(item.condition ?? ''),
    result: String(item.result ?? '')
  }))
}

function toReviewPayload(value: unknown) {
  return pickObjectArray<{
    id: string
    userName: string
    userAvatar: string
    rating: number
    content: string
    images?: string[]
    createdAt: string
  }>(value).map((item) => ({
    id: String(item.id ?? ''),
    userName: String(item.userName ?? ''),
    userAvatar: String(item.userAvatar ?? ''),
    rating: Number(item.rating ?? 0),
    content: String(item.content ?? ''),
    images: pickStringArray(item.images),
    createdAt: String(item.createdAt ?? '')
  }))
}

export function toCampsiteListItemPayload(
  campsite: CampsiteRecord & {
    siteTypes?: CampsiteSiteType[]
  }
) {
  const siteTypes = Array.isArray(campsite.siteTypes) ? campsite.siteTypes : []
  const availableSites = siteTypes.reduce((sum, item) => sum + item.totalStock, 0)

  return {
    id: campsite.id,
    name: campsite.name,
    image: campsite.coverImage,
    images: pickStringArray(campsite.images),
    tags: pickStringArray(campsite.tags),
    rating: Number(campsite.rating ?? 0),
    reviewCount: campsite.reviewCount,
    distance: Number(campsite.distance ?? 0),
    price: centsToYuan(campsite.minPrice),
    availableSites,
    isHot: campsite.isHot,
    address: campsite.address,
    type: campsite.type
  }
}

export function toCampsiteDetailPayload(campsite: CampsiteRecord & { siteTypes: CampsiteSiteType[] }) {
  return {
    id: campsite.id,
    name: campsite.name,
    images: pickStringArray(campsite.images),
    rating: Number(campsite.rating ?? 0),
    reviewCount: campsite.reviewCount,
    address: campsite.address,
    distance: Number(campsite.distance ?? 0),
    minPrice: centsToYuan(campsite.minPrice),
    isHot: campsite.isHot,
    announcement: campsite.announcement ?? '',
    features: pickStringArray(campsite.features),
    facilities: toFacilityPayload(campsite.facilities),
    siteTypes: campsite.siteTypes
      .filter((siteType) => siteType.status === 'active')
      .sort((left, right) => left.sort - right.sort)
      .map((siteType) => ({
        id: siteType.id,
        name: siteType.name,
        description: siteType.description,
        area: siteType.area,
        capacity: siteType.capacity,
        price: centsToYuan(siteType.price),
        available: siteType.totalStock
      })),
    description: campsite.description,
    richContent: normalizeRichContent(campsite.richContent),
    checkInNotices: pickStringArray(campsite.checkInNotices),
    cancellationPolicy: toCancellationPolicyPayload(campsite.cancellationPolicy),
    reviews: toReviewPayload(campsite.reviews)
  }
}

function toPaymentSummary(payment?: CampsiteBookingPayment | null) {
  if (!payment) {
    return null
  }

  return {
    paymentNo: payment.paymentNo,
    paymentMethod: payment.paymentMethod,
    paymentStatus: payment.status,
    amount: centsToYuan(payment.amount),
    paidAt: payment.paidAt?.toISOString() ?? null
  }
}

export function toCampsiteBookingPayload(booking: CampsiteBookingRecord) {
  const latestPayment = Array.isArray(booking.payments)
    ? [...booking.payments].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]
    : undefined
  const insurancePlan = toInsurancePlanPayload(booking)
  const additionalServices = toAdditionalServicesPayload(booking.additionalServices)

  return {
    id: booking.id,
    orderId: booking.id,
    orderNo: booking.orderNo,
    orderType: 'campsite',
    status: booking.status,
    statusText: getStatusText(booking.status),
    vehicleId: booking.campsite.id,
    vehicleName: `${booking.campsite.name} - ${booking.siteType.name}`,
    vehicle: {
      id: booking.campsite.id,
      name: booking.campsite.name,
      model: booking.siteType.name,
      images: pickStringArray(booking.campsite.images)
    },
    storeName: booking.campsite.name,
    pickupStoreName: booking.campsite.name,
    returnStoreName: booking.campsite.name,
    campsite: {
      id: booking.campsite.id,
      name: booking.campsite.name,
      image: booking.campsite.coverImage,
      address: booking.campsite.address
    },
    siteType: {
      id: booking.siteType.id,
      name: booking.siteType.name,
      area: booking.siteType.area,
      capacity: booking.siteType.capacity,
      price: centsToYuan(booking.siteType.price)
    },
    checkInDate: booking.checkInDate.toISOString(),
    checkOutDate: booking.checkOutDate.toISOString(),
    startDate: booking.checkInDate.toISOString(),
    endDate: booking.checkOutDate.toISOString(),
    nights: booking.nights,
    guests: booking.guests,
    contactName: booking.contactName,
    contactPhone: booking.contactPhone,
    remark: booking.remark ?? '',
    couponId: booking.couponId ?? null,
    couponDiscount: centsToYuan(booking.couponDiscount),
    insurancePlan,
    insurancePlanId: booking.insurancePlanId ?? null,
    insurancePlanName: booking.insurancePlanName ?? null,
    additionalServices,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
    paymentDeadline: booking.paymentDeadline.toISOString(),
    totalPrice: centsToYuan(booking.totalAmount),
    actualPrice: centsToYuan(booking.actualAmount),
    totalAmount: centsToYuan(booking.totalAmount),
    actualAmount: centsToYuan(booking.actualAmount),
    paymentSummary: toPaymentSummary(latestPayment),
    campsiteFeeDetails: {
      siteFee: centsToYuan(booking.siteFee),
      cleaningFee: centsToYuan(booking.cleaningFee),
      insuranceFee: centsToYuan(booking.insuranceFee),
      servicesFee: centsToYuan(booking.servicesFee),
      couponDiscount: centsToYuan(booking.couponDiscount),
      nights: booking.nights
    }
  }
}

export function toAdminCampsitePayload(
  campsite: CampsiteRecord & {
    siteTypes: CampsiteSiteType[]
    _count?: {
      bookings?: number
    }
  }
) {
  const totalStock = campsite.siteTypes.reduce((sum, item) => sum + item.totalStock, 0)

  return {
    id: campsite.id,
    cityId: campsite.cityId,
    cityName: campsite.city?.name ?? '',
    supplierType: campsite.supplierType,
    supplierName: campsite.supplierName ?? '',
    supplierContactName: campsite.supplierContactName ?? '',
    supplierContactPhone: campsite.supplierContactPhone ?? '',
    supplierProductName: campsite.supplierProductName ?? '',
    supplierProductCode: campsite.supplierProductCode ?? '',
    name: campsite.name,
    type: campsite.type,
    minPrice: centsToYuan(campsite.minPrice),
    isHot: campsite.isHot,
    address: campsite.address,
    rating: Number(campsite.rating ?? 0),
    reviewCount: campsite.reviewCount,
    siteTypeCount: campsite.siteTypes.length,
    totalStock,
    bookingCount: campsite._count?.bookings ?? 0,
    status: campsite.status
  }
}

export function toAdminCampsiteDetailPayload(
  campsite: CampsiteRecord & {
    siteTypes: CampsiteSiteType[]
    _count?: {
      bookings?: number
    }
  }
) {
  return {
    ...toAdminCampsitePayload(campsite),
    coverImage: campsite.coverImage,
    images: pickStringArray(campsite.images),
    tags: pickStringArray(campsite.tags),
    latitude: Number(campsite.latitude ?? 0),
    longitude: Number(campsite.longitude ?? 0),
    announcement: campsite.announcement ?? '',
    description: campsite.description,
    richContent: normalizeRichContent(campsite.richContent),
    features: pickStringArray(campsite.features),
    facilities: toFacilityPayload(campsite.facilities),
    checkInNotices: pickStringArray(campsite.checkInNotices),
    cancellationPolicy: toCancellationPolicyPayload(campsite.cancellationPolicy),
    siteTypes: campsite.siteTypes
      .sort((left, right) => left.sort - right.sort)
      .map((siteType) => ({
        id: siteType.id,
        campsiteId: siteType.campsiteId,
        name: siteType.name,
        description: siteType.description,
        area: siteType.area,
        capacity: siteType.capacity,
        price: centsToYuan(siteType.price),
        totalStock: siteType.totalStock,
        sort: siteType.sort,
        status: siteType.status
      })),
    createdAt: campsite.createdAt.toISOString(),
    updatedAt: campsite.updatedAt.toISOString()
  }
}

export function toAdminCampsiteBookingPayload(booking: CampsiteBookingRecord) {
  const latestPayment = Array.isArray(booking.payments)
    ? [...booking.payments].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]
    : undefined
  const insurancePlan = toInsurancePlanPayload(booking)
  const additionalServices = toAdditionalServicesPayload(booking.additionalServices)

  return {
    id: booking.id,
    orderNo: booking.orderNo,
    status: booking.status,
    statusText: getStatusText(booking.status),
    campsiteId: booking.campsiteId,
    campsiteName: booking.campsite.name,
    siteTypeId: booking.siteTypeId,
    siteTypeName: booking.siteType.name,
    checkInDate: booking.checkInDate.toISOString(),
    checkOutDate: booking.checkOutDate.toISOString(),
    guests: booking.guests,
    contactName: booking.contactName,
    contactPhone: booking.contactPhone,
    insurancePlan,
    insurancePlanId: booking.insurancePlanId ?? null,
    insurancePlanName: booking.insurancePlanName ?? null,
    additionalServices,
    siteFee: centsToYuan(booking.siteFee),
    cleaningFee: centsToYuan(booking.cleaningFee),
    insuranceFee: centsToYuan(booking.insuranceFee),
    servicesFee: centsToYuan(booking.servicesFee),
    couponDiscount: centsToYuan(booking.couponDiscount),
    totalAmount: centsToYuan(booking.totalAmount),
    actualAmount: centsToYuan(booking.actualAmount),
    paymentStatus: latestPayment?.status ?? 'unpaid',
    paymentMethod: latestPayment?.paymentMethod ?? '',
    createdAt: booking.createdAt.toISOString()
  }
}

export async function getAvailableSiteCount(
  tx: Prisma.TransactionClient,
  input: {
    siteTypeId: string
    checkInDate?: Date
    checkOutDate?: Date
    excludeBookingId?: string
  }
) {
  const siteType = await tx.campsiteSiteType.findUnique({
    where: { id: input.siteTypeId }
  })

  if (!siteType) {
    throw new Error('营位类型不存在')
  }

  if (!input.checkInDate || !input.checkOutDate) {
    return siteType.totalStock
  }

  const overlappingCount = await tx.campsiteBooking.count({
    where: {
      siteTypeId: input.siteTypeId,
      status: {
        in: ['pending_payment', 'paid', 'confirmed', 'checked_in']
      },
      ...(input.excludeBookingId
        ? {
            NOT: {
              id: input.excludeBookingId
            }
          }
        : {}),
      checkInDate: {
        lt: input.checkOutDate
      },
      checkOutDate: {
        gt: input.checkInDate
      }
    }
  })

  return Math.max(0, siteType.totalStock - overlappingCount)
}

export async function createCampsiteBooking(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    campsiteId: string
    siteTypeId: string
    checkInDate: string
    checkOutDate: string
    guests: number
    contactName: string
    contactPhone: string
    remark?: string
    couponId?: string
    contactId?: string
    insurancePlanId?: string
    insurancePlanName?: string
    channelCode?: string
    additionalServices?: Array<{
      id: string
      name: string
      quantity: number
      perPerson?: boolean
      price?: number
    }>
  }
) {
  const [account, campsite, siteType] = await Promise.all([
    tx.account.findUnique({
      where: { id: input.accountId },
      select: { id: true }
    }),
    tx.campsite.findFirst({
      where: {
        id: input.campsiteId,
        status: 'active'
      }
    }),
    tx.campsiteSiteType.findFirst({
      where: {
        id: input.siteTypeId,
        campsiteId: input.campsiteId,
        status: 'active'
      }
    })
  ])

  if (!account) {
    throw new Error('用户不存在')
  }

  if (!campsite) {
    throw new Error('营地不存在')
  }

  if (!siteType) {
    throw new Error('营位类型不存在')
  }

  if (input.guests > siteType.capacity) {
    throw new Error('入住人数超过当前营位可容纳上限')
  }

  const checkInDate = parseDateOnly(input.checkInDate, 14)
  const checkOutDate = parseDateOnly(input.checkOutDate, 12)

  if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
    throw new Error('入住离店日期无效')
  }

  const nights = getNights(checkInDate, checkOutDate)
  if (nights <= 0) {
    throw new Error('入住天数至少为 1 晚')
  }

  const remainingCount = await getAvailableSiteCount(tx, {
    siteTypeId: siteType.id,
    checkInDate,
    checkOutDate
  })

  if (remainingCount <= 0) {
    throw new Error('当前日期范围内可预订营位不足')
  }

  const additionalServices = normalizeAdditionalServices(input.additionalServices)
  const siteFee = siteType.price * nights
  const insuranceFee = calculateInsuranceFee(input.insurancePlanId, input.guests)
  const servicesFee = calculateAdditionalServicesFee(additionalServices)
  const totalAmount = siteFee + CLEANING_FEE_CENTS + insuranceFee + servicesFee

  let couponDiscount = 0
  if (input.couponId) {
    const availability = await getCouponAvailability(tx, {
      accountId: input.accountId,
      couponId: input.couponId,
      orderAmount: centsToYuan(totalAmount),
      productType: 'campsite'
    })

    if (!availability.available) {
      throw new Error(availability.reason || '优惠券不可用')
    }

    const coupon = await tx.coupon.findUnique({ where: { id: input.couponId } })
    if (!coupon) {
      throw new Error('优惠券不可用')
    }

    couponDiscount = calculateCouponDiscount(totalAmount, coupon.amount)

    await tx.userCoupon.updateMany({
      where: {
        accountId: input.accountId,
        couponId: input.couponId
      },
      data: {
        status: 'used',
        usedAt: new Date()
      }
    })
  }

  const actualAmount = Math.max(0, totalAmount - couponDiscount)
  const attributionSnapshot = await resolveResourceAttribution(tx, 'campsite', campsite.id)
  const channel = await resolveDistributionChannel(tx, input.channelCode)
  if (channel) attributionSnapshot.partners.push({ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints, config: { channelCode: channel.code, channelId: channel.id } })
  const commissionPlan = await resolveActiveCommissionPlan(tx, 'campsite', [
    { id: 'site_fee', feeType: 'site_fee', name: '营位费', amountCents: siteFee },
    { id: 'cleaning_fee', feeType: 'cleaning_fee', name: '整理服务费', amountCents: CLEANING_FEE_CENTS },
    { id: 'insurance_fee', feeType: 'insurance_fee', name: '保险费', amountCents: insuranceFee },
    { id: 'services_fee', feeType: 'services_fee', name: '附加服务费', amountCents: servicesFee }
  ], 'campsite', campsite.id)
  const supplierCostSnapshot = await snapshotSupplierCostRules(tx, 'campsite', campsite.id)

  return tx.campsiteBooking.create({
    data: {
      orderNo: generateCampsiteOrderNo(),
      campsiteId: campsite.id,
      siteTypeId: siteType.id,
      accountId: input.accountId,
      checkInDate,
      checkOutDate,
      guests: input.guests,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      remark: input.remark ?? null,
      couponId: input.couponId ?? null,
      contactId: input.contactId ?? null,
      insurancePlanId: input.insurancePlanId ?? null,
      insurancePlanName: input.insurancePlanName ?? null,
      additionalServices,
      nights,
      siteFee,
      cleaningFee: CLEANING_FEE_CENTS,
      insuranceFee,
      servicesFee,
      couponDiscount,
      totalAmount,
      actualAmount,
      commissionPlanId: commissionPlan?.planId ?? null,
      commissionPlanVersion: commissionPlan?.planVersion ?? null,
      ...(commissionPlan ? { commissionFeeSnapshot: commissionPlan.feeSnapshot } : {}),
      supplierCostSnapshot: supplierCostSnapshot as unknown as Prisma.InputJsonValue,
      attributionSnapshot: attributionSnapshot as unknown as Prisma.InputJsonValue,
      status: 'pending_payment',
      paymentDeadline: new Date(Date.now() + 15 * 60 * 1000)
    },
    include: {
      campsite: true,
      siteType: true,
      payments: true
    }
  })
}
