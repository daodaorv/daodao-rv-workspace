import { resolveImageUrl } from './image-url.ts'

export const TOUR_PAYMENT_METHODS = ['balance', 'wechat', 'alipay'] as const

export type TourPaymentMethod = (typeof TOUR_PAYMENT_METHODS)[number]

type LooseRecord = Record<string, unknown>

const TOUR_IMAGE_FALLBACK = '/static/images/tour-1.jpg'

function asRecord(input: unknown): LooseRecord {
  return input && typeof input === 'object' ? (input as LooseRecord) : {}
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function pickNumber(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value
    }
  }
  return 0
}

function pickStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : []
}

function pickResolvedImageArray(value: unknown) {
  return pickStringArray(value).map((item) => resolveImageUrl(item, TOUR_IMAGE_FALLBACK))
}

function normalizeBatch(input: unknown) {
  const record = asRecord(input)
  return {
    id: trimString(record.id),
    departureDate: trimString(record.departureDate),
    status: trimString(record.status) || 'recruiting',
    currentPeople: pickNumber(record.currentPeople),
    maxPeople: pickNumber(record.maxPeople)
  }
}

function normalizeItineraryDay(input: unknown) {
  const record = asRecord(input)
  return {
    title: trimString(record.title),
    content: trimString(record.content),
    highlights: pickStringArray(record.highlights)
  }
}

function normalizeCancellationPolicy(input: unknown) {
  const record = asRecord(input)
  return {
    condition: trimString(record.condition),
    result: trimString(record.result)
  }
}

export interface TourOrderCacheInput {
  orderId: string
  orderNo: string
  amount: number
  tourId: string
  tourTitle: string
  batchId: string
  batchDate: string
  startDate: string
  endDate: string
}

export interface TourOrderCacheRecord extends TourOrderCacheInput {
  orderType: 'tour'
}

export function getTourOrderCacheKey(orderNo: string) {
  return `tour_order_${orderNo}`
}

export function buildTourOrderCache(input: TourOrderCacheInput): TourOrderCacheRecord {
  return {
    orderType: 'tour',
    orderId: input.orderId,
    orderNo: input.orderNo,
    amount: input.amount,
    tourId: input.tourId,
    tourTitle: input.tourTitle,
    batchId: input.batchId,
    batchDate: input.batchDate,
    startDate: input.startDate,
    endDate: input.endDate
  }
}

export function normalizeTourListItem(input: unknown) {
  const record = asRecord(input)
  const images = pickResolvedImageArray(record.images)
  const image = resolveImageUrl(trimString(record.image) || trimString(record.coverImage) || images[0] || '', TOUR_IMAGE_FALLBACK)

  return {
    id: trimString(record.id),
    title: trimString(record.title),
    image,
    images: images.length > 0 ? images : [image],
    tags: pickStringArray(record.tags),
    days: pickNumber(record.days, record.duration),
    minPeople: pickNumber(record.minPeople),
    maxPeople: pickNumber(record.maxPeople),
    currentPeople: pickNumber(record.currentPeople),
    price: pickNumber(record.price, record.pricePerPerson),
    childPrice: pickNumber(record.childPrice),
    status: trimString(record.status) || 'recruiting',
    isHot: Boolean(record.isHot),
    available: pickNumber(record.available)
  }
}

export function normalizeTourListResponse(input: unknown) {
  const record = asRecord(input)
  return {
    list: Array.isArray(record.list) ? record.list.map((item) => normalizeTourListItem(item)) : [],
    total: pickNumber(record.total),
    page: pickNumber(record.page),
    pageSize: pickNumber(record.pageSize),
    hasMore: Boolean(record.hasMore)
  }
}

export function normalizeTourDetail(input: unknown) {
  const record = asRecord(input)
  const images = pickResolvedImageArray(record.images)
  const firstImage = resolveImageUrl(trimString(record.image) || trimString(record.coverImage) || images[0] || '', TOUR_IMAGE_FALLBACK)

  return {
    id: trimString(record.id),
    title: trimString(record.title),
    images: images.length > 0 ? images : [firstImage],
    tags: pickStringArray(record.tags),
    duration: pickNumber(record.duration, record.days),
    minPeople: pickNumber(record.minPeople),
    maxPeople: pickNumber(record.maxPeople),
    destination: trimString(record.destination),
    pricePerPerson: pickNumber(record.pricePerPerson, record.price),
    childPrice: pickNumber(record.childPrice),
    isHot: Boolean(record.isHot),
    announcement: trimString(record.announcement),
    batches: Array.isArray(record.batches) ? record.batches.map((item) => normalizeBatch(item)) : [],
    itinerary: Array.isArray(record.itinerary) ? record.itinerary.map((item) => normalizeItineraryDay(item)) : [],
    priceIncludes: pickStringArray(record.priceIncludes),
    priceExcludes: pickStringArray(record.priceExcludes),
    bookingNotices: pickStringArray(record.bookingNotices),
    cancellationPolicy: Array.isArray(record.cancellationPolicy)
      ? record.cancellationPolicy.map((item) => normalizeCancellationPolicy(item))
      : [],
    fees: Array.isArray(record.fees)
      ? record.fees
          .filter((item): item is LooseRecord => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            id: trimString(item.id),
            name: trimString(item.name),
            description: trimString(item.description),
            ...(item.descriptionContent ? { descriptionContent: item.descriptionContent } : {}),
            feeType: trimString(item.feeType),
            pricingUnit: trimString(item.pricingUnit),
            price: pickNumber(item.price),
            excludeFromCommission: Boolean(item.excludeFromCommission)
          }))
          .filter((item) => item.id && item.name)
      : []
  }
}
