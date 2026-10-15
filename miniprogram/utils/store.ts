import { resolveImageUrl } from './image-url.ts'

type LooseRecord = Record<string, unknown>

const STORE_IMAGE_FALLBACK = '/static/logo.png'

function asRecord(input: unknown): LooseRecord {
  return input && typeof input === 'object' ? (input as LooseRecord) : {}
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function pickNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function pickStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : []
}

function pickStoreImages(value: unknown) {
  return pickStringArray(value).map((item) => resolveImageUrl(item, STORE_IMAGE_FALLBACK))
}

export function normalizeStoreCity(input: unknown) {
  const record = asRecord(input)
  return {
    id: trimString(record.id),
    name: trimString(record.name),
    storeCount: pickNumber(record.storeCount)
  }
}

export function normalizeStoreCityList(input: unknown) {
  const record = asRecord(input)
  const list = Array.isArray(input) ? input : Array.isArray(record.list) ? record.list : []
  return list.map((item) => normalizeStoreCity(item))
}

export function normalizeStoreItem(input: unknown) {
  const record = asRecord(input)
  const images = pickStoreImages(record.images)
  const image = resolveImageUrl(trimString(record.image) || trimString(record.coverImage) || images[0] || '', STORE_IMAGE_FALLBACK)

  return {
    id: trimString(record.id),
    cityId: trimString(record.cityId),
    cityName: trimString(record.cityName),
    name: trimString(record.name),
    address: trimString(record.address),
    latitude: pickNumber(record.latitude),
    longitude: pickNumber(record.longitude),
    phone: trimString(record.phone),
    businessHours: trimString(record.businessHours),
    openingDate: trimString(record.openingDate),
    images: images.length > 0 ? images : [image],
    facilities: pickStringArray(record.facilities),
    services: pickStringArray(record.services),
    vehicleCount: pickNumber(record.vehicleCount),
    rating: pickNumber(record.rating),
    reviewCount: pickNumber(record.reviewCount),
    isRecommended: Boolean(record.isRecommended),
    supportsCrossStoreReturn: Boolean(record.supportsCrossStoreReturn),
    description: trimString(record.description)
  }
}

export function normalizeStoreList(input: unknown) {
  const record = asRecord(input)
  const list = Array.isArray(input) ? input : Array.isArray(record.list) ? record.list : []
  return list.map((item) => normalizeStoreItem(item))
}

export function normalizeStoreDetail(input: unknown) {
  return normalizeStoreItem(input)
}
