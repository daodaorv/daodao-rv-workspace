import { request } from './http'
import { normalizeRequiredStringParam } from './params'
import type {
  AdminHomeContentDraft,
  AdminHomeContentPreviewPayload,
  ContentBannerItem,
  ContentNoticeItem,
  PublishAdminHomeContentParams,
  PublishAdminHomeContentPayload,
  RentalRuleDocument,
  RentalRuleProductType,
  RollbackAdminHomeContentParams,
  RollbackAdminHomeContentPayload
} from './types'

function requireArray<T>(value: T[], fieldName: string) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${fieldName} must be an array`)
  }

  return value
}


function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeBannerItems(items: ContentBannerItem[]) {
  return requireArray(items, 'banners').map((item, index) => ({
    ...(normalizeOptionalString(item.id) ? { id: normalizeOptionalString(item.id) } : {}),
    ...(normalizeOptionalString(item.title) ? { title: normalizeOptionalString(item.title) } : {}),
    image: normalizeRequiredStringParam(item.image, 'image'),
    ...(normalizeOptionalString(item.link) ? { link: normalizeOptionalString(item.link) } : {}),
    sort: typeof item.sort === 'number' ? item.sort : index
  }))
}

function normalizeNoticeItems(items: ContentNoticeItem[]) {
  return requireArray(items, 'notices').map((item, index) => ({
    ...(normalizeOptionalString(item.id) ? { id: normalizeOptionalString(item.id) } : {}),
    content: normalizeRequiredStringParam(item.content, 'content'),
    ...(normalizeOptionalString(item.link) ? { link: normalizeOptionalString(item.link) } : {}),
    sort: typeof item.sort === 'number' ? item.sort : index
  }))
}

function normalizeHomeContentDraft(params: AdminHomeContentDraft) {
  const input = params && typeof params === 'object' ? params : { banners: [], notices: [] }
  return {
    banners: normalizeBannerItems(input.banners),
    notices: normalizeNoticeItems(input.notices)
  }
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
export function previewAdminHomeContent(params: AdminHomeContentDraft) {
  return request<AdminHomeContentPreviewPayload>('/admin/v1/content/home/preview', {
    method: 'POST',
    body: JSON.stringify(normalizeHomeContentDraft(params))
  })
}

export function publishAdminHomeContent(params: PublishAdminHomeContentParams) {
  return request<PublishAdminHomeContentPayload>('/admin/v1/content/home/publish', {
    method: 'POST',
    body: JSON.stringify({
      ...normalizeHomeContentDraft(params),
      reason: normalizeRequiredStringParam(params.reason, 'reason')
    })
  })
}

export function rollbackAdminHomeContent(params: RollbackAdminHomeContentParams) {
  return request<RollbackAdminHomeContentPayload>('/admin/v1/content/home/rollback', {
    method: 'POST',
    body: JSON.stringify({
      snapshotId: normalizeRequiredStringParam(params.snapshotId, 'snapshotId'),
      reason: normalizeRequiredStringParam(params.reason, 'reason')
    })
  })
}
