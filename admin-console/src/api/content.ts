import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeRequiredStringParam
} from './params'
import type { AdminUploadAssetPayload } from './types/shared'
import type { ContentPageBlockRecord, ContentPageListPayload, ContentPageListQuery, ContentPagePreviewPayload, ContentPageRecord, ContentBannerItem, CreateContentPageParams, PublishContentPageParams, ContentNoticeItem, RollbackContentPageParams, SaveContentPageDraftParams } from './types/content'
import type { RentalRuleDocument, RentalRuleProductType } from './types/rental-rules'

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

function buildContentPageQuery(params?: ContentPageListQuery) {
  const query = new URLSearchParams()
  appendOptionalStringParam(query, 'channel', params?.channel, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'status', params?.status, { omitValues: ['all'] })
  appendOptionalStringParam(query, 'keyword', params?.keyword)
  appendOptionalPositiveIntegerParam(query, 'page', params?.page)
  appendOptionalPositiveIntegerParam(query, 'pageSize', params?.pageSize)
  return buildQueryString(query)
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeOptionalNumber(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function normalizeContentPageBlock(block: ContentPageBlockRecord) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    throw new TypeError('content page block is required')
  }
  const id = normalizeOptionalString(block.id)
  const type = normalizeRequiredStringParam(block.type, 'type')
  const config = block.config && typeof block.config === 'object' && !Array.isArray(block.config) ? block.config : {}

  return {
    id: id || undefined,
    type,
    title: normalizeOptionalString(block.title),
    sort: normalizeOptionalNumber(block.sort),
    enabled: block.enabled !== false,
    config
  }
}

function normalizeContentPageBlocks(blocks: unknown) {
  if (!Array.isArray(blocks)) {
    throw new TypeError('blocks must be an array')
  }
  return blocks.map((block) => normalizeContentPageBlock(block as ContentPageBlockRecord))
}

function normalizeCreateContentPagePayload(params: CreateContentPageParams) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new TypeError('content page create payload is required')
  }
  return {
    key: normalizeRequiredStringParam(params.key, 'key'),
    title: normalizeRequiredStringParam(params.title, 'title'),
    channel: normalizeOptionalString(params.channel) || 'miniprogram',
    description: normalizeOptionalString(params.description)
  }
}

function normalizePublishParams(params?: PublishContentPageParams) {
  return {
    remark: normalizeOptionalString(params?.remark)
  }
}

function normalizeRollbackParams(params: RollbackContentPageParams) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new TypeError('content page rollback payload is required')
  }
  const versionNo = normalizeOptionalNumber(params.versionNo)
  if (!Number.isInteger(versionNo) || versionNo < 1) {
    throw new TypeError('versionNo must be a positive integer')
  }
  return {
    versionNo,
    remark: normalizeOptionalString(params.remark)
  }
}

function normalizeSaveDraftParams(params: SaveContentPageDraftParams) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new TypeError('content page draft payload is required')
  }
  return {
    blocks: normalizeContentPageBlocks(params.blocks),
    action: params.action === 'publish' ? 'publish' : 'save_draft',
    remark: normalizeOptionalString(params.remark)
  }
}

export function fetchContentPages(params?: ContentPageListQuery) {
  return request<ContentPageListPayload>(`/admin/v1/content/pages${buildContentPageQuery(params)}`)
}

export function createContentPage(params: CreateContentPageParams) {
  return request<ContentPageRecord>('/admin/v1/content/pages', {
    method: 'POST',
    body: JSON.stringify(normalizeCreateContentPagePayload(params))
  })
}

export function fetchContentPage(pageKey: string) {
  return request<ContentPageRecord>(`/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}`)
}

export function saveContentPageDraft(pageKey: string, params: SaveContentPageDraftParams) {
  return request<ContentPageRecord>(`/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}/draft`, {
    method: 'PUT',
    body: JSON.stringify(normalizeSaveDraftParams(params))
  })
}

export function previewContentPage(pageKey: string, versionNo?: number) {
  const query = new URLSearchParams()
  appendOptionalPositiveIntegerParam(query, 'versionNo', versionNo)
  return request<ContentPagePreviewPayload>(
    `/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}/preview${buildQueryString(query)}`
  )
}

export function publishContentPage(pageKey: string, params?: PublishContentPageParams) {
  return request<ContentPageRecord>(`/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}/publish`, {
    method: 'POST',
    body: JSON.stringify(normalizePublishParams(params))
  })
}

export function rollbackContentPage(pageKey: string, params: RollbackContentPageParams) {
  return request<ContentPageRecord>(`/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}/rollback`, {
    method: 'POST',
    body: JSON.stringify(normalizeRollbackParams(params))
  })
}

export function offlineContentPage(pageKey: string, params?: PublishContentPageParams) {
  return request<ContentPageRecord>(`/admin/v1/content/pages/${encodeRequiredPathParam(pageKey, 'pageKey')}/offline`, {
    method: 'POST',
    body: JSON.stringify(normalizePublishParams(params))
  })
}

export function uploadContentAsset(file: File, pageKey?: string, purpose: 'cover' | 'gallery' | 'detail' | 'video' = 'gallery') {
  const formData = new FormData()
  formData.append('file', file)

  const normalizedPageKey = pageKey ? normalizeRequiredStringParam(pageKey, 'pageKey') : ''
  const query = normalizedPageKey ? `?${new URLSearchParams({ pageKey: normalizedPageKey, purpose }).toString()}` : ''
  return request<AdminUploadAssetPayload>(`/admin/v1/content/assets/upload${query}`, {
    method: 'POST',
    body: formData
  })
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

export function uploadRentalRuleAsset(productType: RentalRuleProductType, sectionId: string, file: File, kind: 'image' | 'video' = 'image') {
  const formData = new FormData()
  formData.append('file', file)
  const purpose = kind === 'video' ? 'video' : 'gallery'
  const query = new URLSearchParams({ productType, sectionId, purpose }).toString()
  return request<AdminUploadAssetPayload & { assetId: string }>(`/v1/rules/rental/assets/upload?${query}`, { method: 'POST', body: formData })
}

export function saveRentalRules(document: RentalRuleDocument) {
  const normalizedDocument = normalizeRentalRuleDocument(document)
  return request<RentalRuleDocument>('/v1/rules/rental', {
    method: 'PUT',
    body: JSON.stringify(normalizedDocument)
  })
}
