import { request } from './http'
import { normalizeRequiredStringParam } from './params'
import type {
  ContentBannerItem,
  ContentNoticeItem,
  RentalRuleDocument,
  RentalRuleProductType
} from './types'

function requireArray<T>(value: T[], fieldName: string) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${fieldName} must be an array`)
  }

  return value
}

function normalizeRentalRuleDocument(document: RentalRuleDocument) {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new TypeError('rental rules document is required')
  }

  const productType = normalizeRequiredStringParam(document.productType, 'productType') as RentalRuleProductType
  const version = normalizeRequiredStringParam(document.version, 'version')

  if (!Array.isArray(document.sections)) {
    throw new TypeError('sections must be an array')
  }

  return {
    ...document,
    productType,
    version,
    sections: document.sections
  }
}

export function fetchBanners() {
  return request<ContentBannerItem[]>('/v1/miniprogram/banners')
}

export function saveBanners(items: ContentBannerItem[]) {
  const banners = requireArray(items, 'banners')
  return request<ContentBannerItem[]>('/v1/miniprogram/banners', {
    method: 'PUT',
    body: JSON.stringify(banners)
  })
}

export function fetchNotices() {
  return request<ContentNoticeItem[]>('/v1/miniprogram/notices')
}

export function saveNotices(items: ContentNoticeItem[]) {
  const notices = requireArray(items, 'notices')
  return request<ContentNoticeItem[]>('/v1/miniprogram/notices', {
    method: 'PUT',
    body: JSON.stringify(notices)
  })
}

export function fetchRentalRules(productType: RentalRuleProductType) {
  const query = new URLSearchParams({
    productType: normalizeRequiredStringParam(productType, 'productType')
  })
  return request<RentalRuleDocument>(`/v1/rules/rental?${query.toString()}`)
}

export function saveRentalRules(document: RentalRuleDocument) {
  const normalizedDocument = normalizeRentalRuleDocument(document)
  return request<RentalRuleDocument>('/v1/rules/rental', {
    method: 'PUT',
    body: JSON.stringify(normalizedDocument)
  })
}
