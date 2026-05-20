import { resolveAvatarUrl, resolveImageUrl } from './image-url.ts'

export const CAMPSITE_PAYMENT_METHODS = ['balance', 'wechat', 'alipay'] as const

export type CampsitePaymentMethod = (typeof CAMPSITE_PAYMENT_METHODS)[number]

type LooseRecord = Record<string, unknown>

const CAMPSITE_IMAGE_FALLBACK = '/static/images/campsite-1.jpg'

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
  return pickStringArray(value).map((item) => resolveImageUrl(item, CAMPSITE_IMAGE_FALLBACK))
}

function normalizeFacility(input: unknown) {
  const record = asRecord(input)
  return {
    name: trimString(record.name),
    icon: trimString(record.icon)
  }
}

function normalizeSiteType(input: unknown) {
  const record = asRecord(input)
  return {
    id: trimString(record.id),
    name: trimString(record.name),
    description: trimString(record.description),
    area: pickNumber(record.area),
    capacity: pickNumber(record.capacity),
    price: pickNumber(record.price),
    available: pickNumber(record.available)
  }
}

function normalizeCancellationPolicy(input: unknown) {
  const record = asRecord(input)
  return {
    condition: trimString(record.condition),
    result: trimString(record.result)
  }
}

function normalizeReview(input: unknown) {
  const record = asRecord(input)
  return {
    id: trimString(record.id),
    userName: trimString(record.userName),
    userAvatar: resolveAvatarUrl(trimString(record.userAvatar)),
    rating: pickNumber(record.rating),
    content: trimString(record.content),
    images: pickResolvedImageArray(record.images),
    createdAt: trimString(record.createdAt)
  }
}

export interface CampsiteOrderCacheInput {
  orderId: string
  orderNo: string
  amount: number
  campsiteId: string
  campsiteName: string
  siteTypeId: string
  siteTypeName: string
  checkInDate: string
  checkOutDate: string
}

export interface CampsiteOrderCacheRecord extends CampsiteOrderCacheInput {
  orderType: 'campsite'
}

export function getCampsiteOrderCacheKey(orderNo: string) {
  return `campsite_order_${orderNo}`
}

export function buildCampsiteOrderCache(input: CampsiteOrderCacheInput): CampsiteOrderCacheRecord {
  return {
    orderType: 'campsite',
    orderId: input.orderId,
    orderNo: input.orderNo,
    amount: input.amount,
    campsiteId: input.campsiteId,
    campsiteName: input.campsiteName,
    siteTypeId: input.siteTypeId,
    siteTypeName: input.siteTypeName,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate
  }
}

export function normalizeCampsiteListItem(input: unknown) {
  const record = asRecord(input)
  const images = pickResolvedImageArray(record.images)
  const image = resolveImageUrl(trimString(record.image) || trimString(record.coverImage) || images[0] || '', CAMPSITE_IMAGE_FALLBACK)

  return {
    id: trimString(record.id),
    name: trimString(record.name),
    image,
    images: images.length > 0 ? images : [image],
    tags: pickStringArray(record.tags),
    rating: pickNumber(record.rating),
    reviewCount: pickNumber(record.reviewCount),
    distance: pickNumber(record.distance),
    price: pickNumber(record.price, record.minPrice),
    availableSites: pickNumber(record.availableSites, record.available),
    isHot: Boolean(record.isHot),
    address: trimString(record.address)
  }
}

export function normalizeCampsiteListResponse(input: unknown) {
  const record = asRecord(input)
  return {
    list: Array.isArray(record.list) ? record.list.map((item) => normalizeCampsiteListItem(item)) : [],
    total: pickNumber(record.total),
    page: pickNumber(record.page),
    pageSize: pickNumber(record.pageSize),
    hasMore: Boolean(record.hasMore)
  }
}

export function normalizeCampsiteDetail(input: unknown) {
  const record = asRecord(input)
  const images = pickResolvedImageArray(record.images)
  const firstImage = resolveImageUrl(trimString(record.image) || trimString(record.coverImage) || images[0] || '', CAMPSITE_IMAGE_FALLBACK)

  return {
    id: trimString(record.id),
    name: trimString(record.name),
    images: images.length > 0 ? images : [firstImage],
    rating: pickNumber(record.rating),
    reviewCount: pickNumber(record.reviewCount),
    address: trimString(record.address),
    distance: pickNumber(record.distance),
    minPrice: pickNumber(record.minPrice, record.price),
    isHot: Boolean(record.isHot),
    announcement: trimString(record.announcement),
    features: pickStringArray(record.features),
    facilities: Array.isArray(record.facilities) ? record.facilities.map((item) => normalizeFacility(item)) : [],
    siteTypes: Array.isArray(record.siteTypes) ? record.siteTypes.map((item) => normalizeSiteType(item)) : [],
    description: trimString(record.description),
    descriptionHtml: trimString(record.descriptionHtml),
    checkInNotices: pickStringArray(record.checkInNotices),
    cancellationPolicy: Array.isArray(record.cancellationPolicy)
      ? record.cancellationPolicy.map((item) => normalizeCancellationPolicy(item))
      : [],
    reviews: Array.isArray(record.reviews) ? record.reviews.map((item) => normalizeReview(item)) : []
  }
}

export function normalizeCampsiteReviewsResponse(input: unknown) {
  const record = asRecord(input)
  return {
    list: Array.isArray(record.list) ? record.list.map((item) => normalizeReview(item)) : [],
    total: pickNumber(record.total),
    hasMore: Boolean(record.hasMore)
  }
}
