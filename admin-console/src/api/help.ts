import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam
} from './params'
import type {
  AdminHelpArticleListPayload,
  AdminHelpArticleListQuery,
  AdminHelpArticleRecord,
  AdminHelpCategoryListPayload,
  AdminHelpCategoryListQuery,
  AdminHelpCategoryRecord,
  UpdateAdminHelpArticleParams,
  UpdateAdminHelpCategoryParams
} from './types'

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

function assertHasPatchFields(payload: Record<string, unknown>, fieldName: string) {
  if (Object.keys(payload).length === 0) {
    throw new TypeError(`${fieldName} update payload is required`)
  }
}

function buildHelpCategoryQuery(params?: AdminHelpCategoryListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
  }

  return buildQueryString(query)
}

function buildHelpArticleQuery(params?: AdminHelpArticleListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'categoryId', input.categoryId, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildArticleUpdatePayload(params: UpdateAdminHelpArticleParams) {
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : {}
  const payload: UpdateAdminHelpArticleParams = {}
  const categoryId = normalizeOptionalStringParam(input.categoryId)
  const title = normalizeOptionalStringParam(input.title)
  const summary = normalizeOptionalStringParam(input.summary)
  const content = normalizeOptionalStringParam(input.content)
  const status = normalizeHelpArticleStatus(input.status)
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  if (categoryId) payload.categoryId = categoryId
  if (title) payload.title = title
  if (summary) payload.summary = summary
  if (content) payload.content = content
  if (typeof input.isHot === 'boolean') payload.isHot = input.isHot
  if (status) payload.status = status
  if (typeof sort === 'number') payload.sort = sort

  assertHasPatchFields(payload as Record<string, unknown>, 'help article')
  return payload
}

function buildCategoryUpdatePayload(params: UpdateAdminHelpCategoryParams) {
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : {}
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
