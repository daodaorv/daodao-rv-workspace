import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type { AdminAgreementVersionListPayload, AdminAgreementVersionListQuery, AdminAgreementVersionRecord, CreateAdminAgreementVersionParams, UpdateAdminAgreementVersionParams } from './types/agreements'
import type { AdminUploadAssetPayload } from './types/shared'
import type { AdminFeedbackTicketListPayload, AdminFeedbackTicketListQuery, AdminFeedbackTicketRecord, AdminHelpArticleListPayload, AdminHelpArticleListQuery, AdminHelpArticleRecord, AdminHelpCategoryListPayload, AdminHelpCategoryListQuery, AdminHelpCategoryRecord, CreateAdminHelpArticleParams, DeleteAdminHelpArticleResult, UpdateAdminFeedbackTicketParams, UpdateAdminHelpArticleParams, UpdateAdminHelpCategoryParams } from './types/help'

function normalizeOptionalNonNegativeInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function normalizeHelpArticleStatus(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    return undefined
  }
  if (normalized !== 'published' && normalized !== 'hidden') {
    throw new TypeError('status must be published or hidden')
  }
  return normalized
}

function normalizeAgreementStatus(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    return undefined
  }
  if (normalized !== 'draft' && normalized !== 'published' && normalized !== 'archived') {
    throw new TypeError('status must be draft, published, or archived')
  }
  return normalized
}

function normalizeFeedbackStatus(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    return undefined
  }
  if (!['pending', 'processing', 'waiting_user', 'resolved', 'closed'].includes(normalized)) {
    throw new TypeError('status must be pending, processing, waiting_user, resolved, or closed')
  }
  return normalized as UpdateAdminFeedbackTicketParams['status']
}

function normalizeFeedbackPriority(value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    return undefined
  }
  if (!['low', 'normal', 'high', 'urgent'].includes(normalized)) {
    throw new TypeError('priority must be low, normal, high, or urgent')
  }
  return normalized as UpdateAdminFeedbackTicketParams['priority']
}

function normalizeRequiredHelpString(value: unknown, fieldName: string) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }
  return normalized
}

function assertHasPatchFields(payload: Record<string, unknown>, fieldName: string) {
  if (Object.keys(payload).length === 0) {
    throw new TypeError(`${fieldName} update payload is required`)
  }
}

function buildHelpCategoryQuery(params?: AdminHelpCategoryListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
  }

  return buildQueryString(query)
}

function buildHelpArticleQuery(params?: AdminHelpArticleListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'categoryId', input.categoryId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildAgreementQuery(params?: AdminAgreementVersionListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'type', input.type, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildFeedbackQuery(params?: AdminFeedbackTicketListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'priority', input.priority, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'category', input.category, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function assignOptionalString(payload: Record<string, unknown>, key: string, value: unknown) {
  const normalized = normalizeOptionalStringParam(value)
  if (normalized) {
    payload[key] = normalized
  }
}

function assignNullableString(payload: Record<string, unknown>, key: string, value: unknown) {
  if (value === null) {
    payload[key] = null
    return
  }
  assignOptionalString(payload, key, value)
}

function buildArticleCreatePayload(params: CreateAdminHelpArticleParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const status = normalizeHelpArticleStatus(input.status)
  const payload: Record<string, unknown> = {
    categoryId: normalizeRequiredHelpString(input.categoryId, 'categoryId'),
    title: normalizeRequiredHelpString(input.title, 'title'),
    summary: normalizeRequiredHelpString(input.summary, 'summary'),
    richContent: input.richContent && typeof input.richContent === 'object' ? input.richContent : (() => { throw new TypeError('richContent is required') })()
  }

  assignOptionalString(payload, 'id', input.id)
  if (typeof input.isHot === 'boolean') payload.isHot = input.isHot
  if (status) payload.status = status
  if (typeof sort === 'number') payload.sort = sort

  return payload as unknown as CreateAdminHelpArticleParams
}

function buildArticleUpdatePayload(params: UpdateAdminHelpArticleParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: UpdateAdminHelpArticleParams = {}
  const categoryId = normalizeOptionalStringParam(input.categoryId)
  const title = normalizeOptionalStringParam(input.title)
  const summary = normalizeOptionalStringParam(input.summary)
  const richContent = input.richContent
  const status = normalizeHelpArticleStatus(input.status)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  if (categoryId) payload.categoryId = categoryId
  if (title) payload.title = title
  if (summary) payload.summary = summary
  if (richContent && typeof richContent === 'object') payload.richContent = richContent
  if (typeof input.isHot === 'boolean') payload.isHot = input.isHot
  if (status) payload.status = status
  if (typeof sort === 'number') payload.sort = sort

  assertHasPatchFields(payload as unknown as Record<string, unknown>, 'help article')
  return payload
}

function buildAgreementCreatePayload(params: CreateAdminAgreementVersionParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const status = normalizeAgreementStatus(input.status)
  const payload: Record<string, unknown> = {
    type: normalizeRequiredHelpString(input.type, 'type'),
    version: normalizeRequiredHelpString(input.version, 'version'),
    title: normalizeRequiredHelpString(input.title, 'title'),
    content: normalizeRequiredHelpString(input.content, 'content')
  }

  assignOptionalString(payload, 'summary', input.summary)
  if (status) payload.status = status
  assignOptionalString(payload, 'effectiveAt', input.effectiveAt)

  return payload as unknown as CreateAdminAgreementVersionParams
}

function buildAgreementUpdatePayload(params: UpdateAdminAgreementVersionParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: Record<string, unknown> = {}
  const status = normalizeAgreementStatus(input.status)

  assignOptionalString(payload, 'title', input.title)
  assignOptionalString(payload, 'summary', input.summary)
  assignOptionalString(payload, 'content', input.content)
  if (status) payload.status = status
  assignNullableString(payload, 'effectiveAt', input.effectiveAt)

  if (Object.keys(payload).length === 0) {
    throw new TypeError('agreement version update payload is required')
  }

  return payload as UpdateAdminAgreementVersionParams
}

function normalizeOptionalStringArray(value: unknown, fieldName: string) {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    throw new TypeError(`${fieldName} must be an array`)
  }
  return value.map((item) => normalizeOptionalStringParam(item)).filter((item): item is string => Boolean(item))
}

function buildFeedbackUpdatePayload(params: UpdateAdminFeedbackTicketParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: Record<string, unknown> = {}
  const status = normalizeFeedbackStatus(input.status)
  const priority = normalizeFeedbackPriority(input.priority)

  if (status) payload.status = status
  if (priority) payload.priority = priority
  assignNullableString(payload, 'assigneeId', input.assigneeId)
  const tags = normalizeOptionalStringArray(input.tags, 'tags')
  if (tags) payload.tags = tags
  assignNullableString(payload, 'linkedOrderId', input.linkedOrderId)
  assignNullableString(payload, 'linkedVehicleId', input.linkedVehicleId)
  assignNullableString(payload, 'linkedAftersaleId', input.linkedAftersaleId)
  assignNullableString(payload, 'quickReplyId', input.quickReplyId)
  assignOptionalString(payload, 'handleRemark', input.handleRemark)

  if (Object.keys(payload).length === 0) {
    throw new TypeError('feedback ticket update payload is required')
  }

  return payload as UpdateAdminFeedbackTicketParams
}

function buildCategoryUpdatePayload(params: UpdateAdminHelpCategoryParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: UpdateAdminHelpCategoryParams = {}
  const name = normalizeOptionalStringParam(input.name)
  const icon = normalizeOptionalStringParam(input.icon)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  if (name) payload.name = name
  if (icon) payload.icon = icon
  if (typeof sort === 'number') payload.sort = sort
  if (typeof input.active === 'boolean') payload.active = input.active

  assertHasPatchFields(payload as Record<string, unknown>, 'help category')
  return payload
}

export function fetchAdminHelpCategories(params?: AdminHelpCategoryListQuery) {
  return request<AdminHelpCategoryListPayload>(`/admin/v1/help/categories${buildHelpCategoryQuery(params)}`)
}

export function updateAdminHelpCategory(categoryId: string, params: UpdateAdminHelpCategoryParams) {
  return request<AdminHelpCategoryRecord>(
    `/admin/v1/help/categories/${encodeRequiredPathParam(categoryId, 'categoryId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildCategoryUpdatePayload(params))
    }
  )
}

export function fetchAdminHelpArticles(params?: AdminHelpArticleListQuery) {
  return request<AdminHelpArticleListPayload>(`/admin/v1/help/articles${buildHelpArticleQuery(params)}`)
}

export function fetchAdminHelpArticleDetail(articleId: string) {
  return request<AdminHelpArticleRecord>(`/admin/v1/help/articles/${encodeRequiredPathParam(articleId, 'articleId')}`)
}

export function updateAdminHelpArticle(articleId: string, params: UpdateAdminHelpArticleParams) {
  return request<AdminHelpArticleRecord>(
    `/admin/v1/help/articles/${encodeRequiredPathParam(articleId, 'articleId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildArticleUpdatePayload(params))
    }
  )
}

export function uploadAdminHelpArticleAsset(articleId: string, file: File, kind: 'image' | 'video' = 'image') {
  const formData = new FormData()
  formData.append('file', file)
  const purpose = kind === 'video' ? 'video' : 'gallery'
  return request<AdminUploadAssetPayload & { assetId: string }>(
    `/admin/v1/help/articles/${encodeRequiredPathParam(articleId, 'articleId')}/assets/upload?purpose=${purpose}`,
    { method: 'POST', body: formData }
  )
}

export function createAdminHelpArticle(params: CreateAdminHelpArticleParams) {
  return request<AdminHelpArticleRecord>('/admin/v1/help/articles', {
    method: 'POST',
    body: JSON.stringify(buildArticleCreatePayload(params))
  })
}

export function deleteAdminHelpArticle(articleId: string) {
  return request<DeleteAdminHelpArticleResult>(
    `/admin/v1/help/articles/${encodeRequiredPathParam(articleId, 'articleId')}`,
    { method: 'DELETE' }
  )
}

export function fetchAdminAgreementVersions(params?: AdminAgreementVersionListQuery) {
  return request<AdminAgreementVersionListPayload>(`/admin/v1/help/agreements${buildAgreementQuery(params)}`)
}

export function createAdminAgreementVersion(params: CreateAdminAgreementVersionParams) {
  return request<AdminAgreementVersionRecord>('/admin/v1/help/agreements', {
    method: 'POST',
    body: JSON.stringify(buildAgreementCreatePayload(params))
  })
}

export function updateAdminAgreementVersion(agreementId: string, params: UpdateAdminAgreementVersionParams) {
  return request<AdminAgreementVersionRecord>(
    `/admin/v1/help/agreements/${encodeRequiredPathParam(agreementId, 'agreementId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildAgreementUpdatePayload(params))
    }
  )
}

export function fetchAdminFeedbackTickets(params?: AdminFeedbackTicketListQuery) {
  return request<AdminFeedbackTicketListPayload>(`/admin/v1/help/feedback${buildFeedbackQuery(params)}`)
}

export function fetchAdminFeedbackTicketDetail(ticketId: string) {
  return request<AdminFeedbackTicketRecord>(`/admin/v1/help/feedback/${encodeRequiredPathParam(ticketId, 'ticketId')}`, { method: 'GET' })
}

export function updateAdminFeedbackTicket(ticketId: string, params: UpdateAdminFeedbackTicketParams) {
  return request<AdminFeedbackTicketRecord>(
    `/admin/v1/help/feedback/${encodeRequiredPathParam(ticketId, 'ticketId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildFeedbackUpdatePayload(params))
    }
  )
}
