import { customAlphabet } from 'nanoid'
import type {
  Prisma,
  Tour,
  TourBatch,
  TourBooking,
  TourBookingPayment,
  TourFeeCatalogItem
} from '@prisma/client'
import { centsToYuan, yuanToCents } from './hosting-service.js'
import { resolveResourceAttribution } from './cooperation-attribution-service.js'
import { resolveActiveCommissionPlan } from './commission-plan-service.js'
import { resolveDistributionChannel } from './distribution-channel-service.js'
import { snapshotSupplierCostRules } from './supplier-cost-settlement-service.js'

const tourOrderNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const tourPaymentNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const TOUR_BOOKING_STATUS_TEXT: Record<string, string> = {
  pending_payment: '待支付',
  paid: '已支付',
  cancelled: '已取消'
}

const TOUR_BATCH_STATUS_TEXT: Record<string, string> = {
  recruiting: '招募中',
  confirmed: '已成团',
  departed: '已出发',
  completed: '已完成',
  cancelled: '已取消'
}

Object.assign(TOUR_BOOKING_STATUS_TEXT, {
  confirmed: '已确认',
  departed: '已出发',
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
    price: 50_00,
    perPerson: true
  },
  standard: {
    price: 120_00,
    perPerson: true
  },
  premium: {
    price: 260_00,
    perPerson: true
  }
}

type AdditionalServicePayload = {
  id: string
  name: string
  quantity: number
  perPerson: boolean
  price: number
  totalPrice: number
}

type TourRecord = Tour & {
  batches?: TourBatch[]
  feeItems?: TourFeeCatalogItem[]
  _count?: {
    bookings?: number
  }
}

type TourBookingRecord = TourBooking & {
  tour: Tour
  batch: TourBatch
  payments?: TourBookingPayment[]
}

function pickStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function pickObjectArray<T extends Record<string, unknown>>(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is T => Boolean(item && typeof item === 'object')) : []
}

function sortBatches(batches: TourBatch[]) {
  return [...batches].sort((left, right) => left.departureDate.getTime() - right.departureDate.getTime())
}

function toDateOnlyString(date: Date) {
  return date.toISOString().slice(0, 10)
}

function buildStartDate(batchDate: Date) {
  const value = new Date(batchDate)
  value.setHours(9, 0, 0, 0)
  return value
}

function buildEndDate(batchDate: Date, days: number) {
  const value = buildStartDate(batchDate)
  value.setDate(value.getDate() + Math.max(days - 1, 0))
  value.setHours(18, 0, 0, 0)
  return value
}

function getPrimaryBatch(batches: TourBatch[]) {
  const sorted = sortBatches(batches)
  const active = sorted.find((item) => ['recruiting', 'confirmed', 'departed'].includes(item.status))
  return active ?? sorted[0] ?? null
}

function getBookingStatusText(status: string) {
  return TOUR_BOOKING_STATUS_TEXT[status] ?? status
}

function getBatchStatusText(status: string) {
  return TOUR_BATCH_STATUS_TEXT[status] ?? status
}

export function isTourFeeActiveAt(item: Pick<TourFeeCatalogItem, 'status' | 'effectiveFrom' | 'effectiveTo'>, at = new Date()) {
  if (item.status !== 'active') return false
  if (item.effectiveFrom && item.effectiveFrom > at) return false
  if (item.effectiveTo && item.effectiveTo < at) return false
  return true
}

function calculateInsuranceFee(insurancePlanId: string | null | undefined, guests: number, children = 0, feeItems?: TourFeeCatalogItem[]) {
  if (!insurancePlanId) {
    return 0
  }

  const catalogItem = feeItems?.find((item) => isTourFeeActiveAt(item) && (item.code === insurancePlanId || item.id === insurancePlanId))
  if (catalogItem) {
    if (catalogItem.pricingUnit === 'per_child') return catalogItem.priceCents * children
    if (catalogItem.pricingUnit === 'per_order' || catalogItem.pricingUnit === 'fixed') return catalogItem.priceCents
    return catalogItem.priceCents * guests
  }
  if (feeItems?.some((item) => isTourFeeActiveAt(item) && item.feeType === 'insurance_fee')) return 0
  const plan = INSURANCE_PLAN_MAP[insurancePlanId]
  return plan ? (plan.perPerson ? plan.price * guests : plan.price) : 0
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

export function resolveCatalogServiceItems(
  value: Array<{ id: string; name: string; quantity: number; perPerson?: boolean; price?: number }>,
  feeItems?: TourFeeCatalogItem[]
) {
  const catalog = feeItems?.filter((item) => isTourFeeActiveAt(item) && item.feeType === 'services_fee') ?? []
  if (!catalog.length) return value
  return value.flatMap((item) => {
    const catalogItem = catalog.find((candidate) => candidate.code === item.id || candidate.id === item.id)
    if (!catalogItem) return []
    return [{
      ...item,
      name: catalogItem.name,
      perPerson: catalogItem.pricingUnit === 'per_person' || catalogItem.pricingUnit === 'per_child',
      price: centsToYuan(catalogItem.priceCents)
    }]
  })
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

function toInsurancePlanPayload(booking: Pick<TourBooking, 'insurancePlanId' | 'insurancePlanName' | 'insuranceFee'>) {
  if (!booking.insurancePlanId && !booking.insurancePlanName && booking.insuranceFee <= 0) {
    return null
  }

  return {
    id: booking.insurancePlanId ?? '',
    name: booking.insurancePlanName ?? '',
    fee: centsToYuan(booking.insuranceFee)
  }
}

function toItineraryPayload(value: unknown) {
  return pickObjectArray<{
    title: string
    content: string
    highlights?: string[]
  }>(value).map((item) => ({
    title: String(item.title ?? ''),
    content: String(item.content ?? ''),
    highlights: pickStringArray(item.highlights)
  }))
}

function toCancellationPolicyPayload(value: unknown) {
  return pickObjectArray<{ condition: string; result: string }>(value).map((item) => ({
    condition: String(item.condition ?? ''),
    result: String(item.result ?? '')
  }))
}

function toBatchPayload(batch: TourBatch) {
  return {
    id: batch.id,
    departureDate: toDateOnlyString(batch.departureDate),
    status: batch.status,
    currentPeople: batch.currentPeople,
    maxPeople: batch.maxPeople
  }
}

function toAdminTourBatchPayload(batch: TourBatch) {
  return {
    id: batch.id,
    tourId: batch.tourId,
    departureDate: toDateOnlyString(batch.departureDate),
    status: batch.status,
    currentPeople: batch.currentPeople,
    maxPeople: batch.maxPeople,
    createdAt: batch.createdAt.toISOString(),
    updatedAt: batch.updatedAt.toISOString()
  }
}

export function generateTourOrderNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TR${y}${m}${d}${tourOrderNoAlphabet()}`
}

export function generateTourPaymentNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TP${y}${m}${d}${tourPaymentNoAlphabet()}`
}

export function toTourListItemPayload(
  tour: TourRecord & {
    batches?: TourBatch[]
  }
) {
  const batches = Array.isArray(tour.batches) ? tour.batches : []
  const primaryBatch = getPrimaryBatch(batches)

  return {
    id: tour.id,
    title: tour.title,
    image: tour.coverImage,
    images: pickStringArray(tour.images),
    tags: pickStringArray(tour.tags),
    days: tour.days,
    minPeople: tour.minPeople,
    maxPeople: primaryBatch?.maxPeople ?? tour.maxPeople,
    currentPeople: primaryBatch?.currentPeople ?? 0,
    price: centsToYuan(tour.pricePerPerson),
    childPrice: centsToYuan(tour.childPrice),
    status: primaryBatch?.status ?? 'recruiting',
    isHot: tour.isHot,
    available: primaryBatch ? Math.max(0, primaryBatch.maxPeople - primaryBatch.currentPeople) : 0
  }
}

export function toTourDetailPayload(
  tour: TourRecord & {
    batches: TourBatch[]
  }
) {
  return {
    id: tour.id,
    title: tour.title,
    images: pickStringArray(tour.images),
    tags: pickStringArray(tour.tags),
    duration: tour.days,
    minPeople: tour.minPeople,
    maxPeople: tour.maxPeople,
    destination: tour.destination,
    pricePerPerson: centsToYuan(tour.pricePerPerson),
    childPrice: centsToYuan(tour.childPrice),
    isHot: tour.isHot,
    announcement: tour.announcement ?? '',
    batches: sortBatches(tour.batches).map(toBatchPayload),
    itinerary: toItineraryPayload(tour.itinerary),
    priceIncludes: pickStringArray(tour.priceIncludes),
    priceExcludes: pickStringArray(tour.priceExcludes),
    bookingNotices: pickStringArray(tour.bookingNotices),
    cancellationPolicy: toCancellationPolicyPayload(tour.cancellationPolicy),
    fees: (tour.feeItems ?? []).filter((item) => isTourFeeActiveAt(item)).map((item) => ({
      id: item.code,
      name: item.name,
      description: item.description ?? '',
      feeType: item.feeType,
      pricingUnit: item.pricingUnit,
      price: centsToYuan(item.priceCents),
      excludeFromCommission: item.excludeFromCommission
    }))
  }
}

function toPaymentSummary(payment?: TourBookingPayment | null) {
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

export function toTourBookingPayload(booking: TourBookingRecord) {
  const latestPayment = Array.isArray(booking.payments)
    ? [...booking.payments].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]
    : undefined
  const startDate = buildStartDate(booking.batch.departureDate)
  const endDate = buildEndDate(booking.batch.departureDate, booking.tour.days)
  const insurancePlan = toInsurancePlanPayload(booking)
  const additionalServices = toAdditionalServicesPayload(booking.additionalServices)

  return {
    id: booking.id,
    orderId: booking.id,
    orderNo: booking.orderNo,
    orderType: 'tour',
    status: booking.status,
    statusText: getBookingStatusText(booking.status),
    batchStatus: booking.batch.status,
    batchStatusText: getBatchStatusText(booking.batch.status),
    vehicleId: booking.tour.id,
    vehicleName: booking.tour.title,
    vehicle: {
      id: booking.tour.id,
      name: booking.tour.title,
      model: `${booking.tour.days}天${Math.max(booking.tour.days - 1, 0)}晚`,
      images: pickStringArray(booking.tour.images)
    },
    storeName: booking.tour.destination,
    pickupStoreName: booking.tour.destination,
    returnStoreName: booking.tour.destination,
    tour: {
      id: booking.tour.id,
      title: booking.tour.title,
      image: booking.tour.coverImage,
      destination: booking.tour.destination,
      days: booking.tour.days
    },
    batch: {
      id: booking.batch.id,
      departureDate: toDateOnlyString(booking.batch.departureDate),
      status: booking.batch.status,
      currentPeople: booking.batch.currentPeople,
      maxPeople: booking.batch.maxPeople
    },
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    pickupTime: startDate.toISOString(),
    returnTime: endDate.toISOString(),
    adults: booking.adults,
    children: booking.children,
    guests: booking.guests,
    contactName: booking.contactName,
    contactPhone: booking.contactPhone,
    idCard: booking.idCard,
    emergencyContact: booking.emergencyContact,
    emergencyPhone: booking.emergencyPhone,
    remark: booking.remark ?? '',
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
    tourFeeDetails: {
      adultFee: centsToYuan(booking.adultFee),
      childFee: centsToYuan(booking.childFee),
      insuranceFee: centsToYuan(booking.insuranceFee),
      servicesFee: centsToYuan(booking.servicesFee),
      couponDiscount: centsToYuan(booking.couponDiscount)
    }
  }
}

export function toAdminTourPayload(
  tour: TourRecord & {
    batches: TourBatch[]
    _count?: {
      bookings?: number
    }
  }
) {
  const activeBatchCount = tour.batches.filter((item) => item.status !== 'completed' && item.status !== 'cancelled').length

  return {
    id: tour.id,
    supplierType: tour.supplierType,
    supplierName: tour.supplierName ?? '',
    supplierContactName: tour.supplierContactName ?? '',
    supplierContactPhone: tour.supplierContactPhone ?? '',
    supplierProductName: tour.supplierProductName ?? '',
    supplierProductCode: tour.supplierProductCode ?? '',
    title: tour.title,
    destination: tour.destination,
    days: tour.days,
    minPeople: tour.minPeople,
    maxPeople: tour.maxPeople,
    minPrice: centsToYuan(tour.pricePerPerson),
    childPrice: centsToYuan(tour.childPrice),
    isHot: tour.isHot,
    status: tour.status,
    batchCount: tour.batches.length,
    activeBatchCount,
    bookingCount: tour._count?.bookings ?? 0,
    createdAt: tour.createdAt.toISOString(),
    updatedAt: tour.updatedAt.toISOString()
  }
}

export function toAdminTourDetailPayload(
  tour: TourRecord & {
    batches: TourBatch[]
    _count?: {
      bookings?: number
    }
  }
) {
  return {
    ...toAdminTourPayload(tour),
    coverImage: tour.coverImage,
    images: pickStringArray(tour.images),
    tags: pickStringArray(tour.tags),
    pricePerPerson: centsToYuan(tour.pricePerPerson),
    announcement: tour.announcement ?? '',
    itinerary: toItineraryPayload(tour.itinerary),
    priceIncludes: pickStringArray(tour.priceIncludes),
    priceExcludes: pickStringArray(tour.priceExcludes),
    bookingNotices: pickStringArray(tour.bookingNotices),
    cancellationPolicy: toCancellationPolicyPayload(tour.cancellationPolicy),
    batches: sortBatches(tour.batches).map(toAdminTourBatchPayload)
  }
}

export function toAdminTourBookingPayload(booking: TourBookingRecord) {
  const latestPayment = Array.isArray(booking.payments)
    ? [...booking.payments].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0]
    : undefined
  const insurancePlan = toInsurancePlanPayload(booking)
  const additionalServices = toAdditionalServicesPayload(booking.additionalServices)

  return {
    id: booking.id,
    orderNo: booking.orderNo,
    status: booking.status,
    statusText: getBookingStatusText(booking.status),
    batchStatus: booking.batch.status,
    batchStatusText: getBatchStatusText(booking.batch.status),
    tourId: booking.tourId,
    tourTitle: booking.tour.title,
    destination: booking.tour.destination,
    batchId: booking.batchId,
    batchDate: toDateOnlyString(booking.batch.departureDate),
    adults: booking.adults,
    children: booking.children,
    guests: booking.guests,
    contactName: booking.contactName,
    contactPhone: booking.contactPhone,
    insurancePlan,
    insurancePlanId: booking.insurancePlanId ?? null,
    insurancePlanName: booking.insurancePlanName ?? null,
    additionalServices,
    adultFee: centsToYuan(booking.adultFee),
    childFee: centsToYuan(booking.childFee),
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

export function calculateTourBookingAmounts(input: {
  pricePerPerson: number
  childPrice: number
  adults: number
  children: number
  insurancePlanId?: string | null
  additionalServices?: Array<{
    id: string
    name: string
    quantity: number
    perPerson?: boolean
    price?: number
  }>
  feeItems?: TourFeeCatalogItem[]
}) {
  const adultFee = input.pricePerPerson * input.adults
  const childFee = input.childPrice * input.children
  const guests = input.adults + input.children
  const insuranceFee = calculateInsuranceFee(input.insurancePlanId, guests, input.children, input.feeItems)
  const services = resolveCatalogServiceItems(input.additionalServices ?? [], input.feeItems)
  const servicesFee = calculateAdditionalServicesFee(services)
  const couponDiscount = 0
  const totalAmount = adultFee + childFee + insuranceFee + servicesFee
  const actualAmount = Math.max(0, totalAmount - couponDiscount)

  return {
    adultFee,
    childFee,
    insuranceFee,
    servicesFee,
    couponDiscount,
    totalAmount,
    actualAmount
  }
}

export async function createTourBooking(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    tourId: string
    batchId: string
    adults: number
    children: number
    contactName: string
    contactPhone: string
    idCard: string
    emergencyContact: string
    emergencyPhone: string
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
  const guests = input.adults + input.children
  if (guests <= 0) {
    throw new Error('出行人数至少为 1 人')
  }

  const [account, tour, batch] = await Promise.all([
    tx.account.findUnique({
      where: { id: input.accountId },
      select: { id: true }
    }),
    tx.tour.findFirst({
      where: {
        id: input.tourId,
      status: 'active'
      },
      include: { feeItems: true }
    }),
    tx.tourBatch.findFirst({
      where: {
        id: input.batchId,
        tourId: input.tourId,
        status: 'recruiting'
      }
    })
  ])

  if (!account) {
    throw new Error('用户不存在')
  }

  if (!tour) {
    throw new Error('旅游线路不存在')
  }

  if (!batch) {
    throw new Error('旅游批次不可预订')
  }

  if (batch.currentPeople + guests > batch.maxPeople) {
    throw new Error('当前批次可预订名额不足')
  }

  const additionalServices = normalizeAdditionalServices(input.additionalServices)
  const pricedAdditionalServices = resolveCatalogServiceItems(additionalServices, tour.feeItems)
  const amounts = calculateTourBookingAmounts({
    pricePerPerson: tour.pricePerPerson,
    childPrice: tour.childPrice,
    adults: input.adults,
    children: input.children,
    insurancePlanId: input.insurancePlanId,
    additionalServices: pricedAdditionalServices,
    feeItems: tour.feeItems
  })

  const selectedInsurance = tour.feeItems.find(item => isTourFeeActiveAt(item) && item.feeType === 'insurance_fee' && (item.code === input.insurancePlanId || item.id === input.insurancePlanId))
  const commissionFeeItems = [
    { id: 'adult_fee', feeType: 'adult_fee', name: '成人费用', amountCents: amounts.adultFee, excludeFromCommission: tour.feeItems.some(item => item.feeType === 'adult_fee' && item.excludeFromCommission) },
    { id: 'child_fee', feeType: 'child_fee', name: '儿童费用', amountCents: amounts.childFee, excludeFromCommission: tour.feeItems.some(item => item.feeType === 'child_fee' && item.excludeFromCommission) },
    { id: 'insurance_fee', feeType: 'insurance_fee', name: selectedInsurance?.name ?? input.insurancePlanName ?? '保险费', amountCents: amounts.insuranceFee, excludeFromCommission: selectedInsurance?.excludeFromCommission ?? false },
    ...pricedAdditionalServices.map((item) => {
      const catalogItem = tour.feeItems.find(fee => isTourFeeActiveAt(fee) && fee.feeType === 'services_fee' && (fee.code === item.id || fee.id === item.id))
      return { id: item.id, feeType: 'services_fee', name: item.name, amountCents: yuanToCents(item.price) * item.quantity, excludeFromCommission: catalogItem?.excludeFromCommission ?? false }
    })
  ]
  const commissionPlan = await resolveActiveCommissionPlan(tx, 'tour', commissionFeeItems, 'tour', tour.id)
  const supplierCostSnapshot = await snapshotSupplierCostRules(tx, 'tour', tour.id)
  const booking = await tx.tourBooking.create({
    data: {
      orderNo: generateTourOrderNo(),
      tourId: tour.id,
      batchId: batch.id,
      accountId: input.accountId,
      adults: input.adults,
      children: input.children,
      guests,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      idCard: input.idCard,
      emergencyContact: input.emergencyContact,
      emergencyPhone: input.emergencyPhone,
      remark: input.remark ?? null,
      couponId: input.couponId ?? null,
      contactId: input.contactId ?? null,
      insurancePlanId: input.insurancePlanId ?? null,
      insurancePlanName: selectedInsurance?.name ?? input.insurancePlanName ?? null,
      additionalServices: pricedAdditionalServices,
      adultFee: amounts.adultFee,
      childFee: amounts.childFee,
      insuranceFee: amounts.insuranceFee,
      servicesFee: amounts.servicesFee,
      couponDiscount: amounts.couponDiscount,
      totalAmount: amounts.totalAmount,
      actualAmount: amounts.actualAmount,
      commissionPlanId: commissionPlan?.planId ?? null,
      commissionPlanVersion: commissionPlan?.planVersion ?? null,
      ...(commissionPlan ? { commissionFeeSnapshot: commissionPlan.feeSnapshot } : {}),
      supplierCostSnapshot: supplierCostSnapshot as unknown as Prisma.InputJsonValue,
      attributionSnapshot: (await (async () => { const snapshot = await resolveResourceAttribution(tx, 'tour', tour.id); const channel = await resolveDistributionChannel(tx, input.channelCode); if (channel) snapshot.partners.push({ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints, config: { channelCode: channel.code, channelId: channel.id } }); return snapshot })()) as unknown as Prisma.InputJsonValue,
      status: 'pending_payment',
      paymentDeadline: new Date(Date.now() + 15 * 60 * 1000)
    },
    include: {
      tour: true,
      batch: true,
      payments: true
    }
  })

  await tx.tourBatch.update({
    where: { id: batch.id },
    data: {
      currentPeople: {
        increment: guests
      }
    }
  })

  return {
    ...booking,
    batch: { ...batch, currentPeople: batch.currentPeople + guests }
  }
}
