import type { AdminHelpArticleRecord, AdminHelpCategoryRecord, UpdateAdminHelpArticleParams, UpdateAdminHelpCategoryParams } from '@/api/types/help'
import type { PaginationPayload } from '@/api/types/shared'
import { htmlToRichContentDocument, richContentToEditorHtml, type RichContentDocument } from '@/shared/rich-content'

type UnsafeRecord = Record<string, unknown>

export type HelpArticlePaginationState = PaginationPayload

export type EditableHelpArticleDraft = {
  categoryId: string
  title: string
  summary: string
  draftText: string
  isHot: boolean
  status: 'published' | 'hidden'
  sort: number
}

export type EditableHelpCategoryDraft = {
  name: string
  icon: string
  active: boolean
  sort: number
}

export function evaluateHelpArticlesLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeHelpArticleStatus(value: unknown) {
  const normalized = normalizeString(value)
  return normalized === 'hidden' ? 'hidden' : 'published'
}

export function normalizeHelpFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeHelpCategoryPayload(value: unknown): AdminHelpCategoryRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    icon: normalizeString(source.icon),
    articleCount: normalizeNumber(source.articleCount),
    sort: normalizeNumber(source.sort),
    active: normalizeBoolean(source.active),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeHelpArticlePayload(value: unknown): AdminHelpArticleRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    categoryId: normalizeString(source.categoryId),
    categoryName: normalizeString(source.categoryName),
    title: normalizeString(source.title),
    summary: normalizeString(source.summary),
    richContent: source.richContent ?? null,
    views: normalizeNumber(source.views),
    helpful: normalizeNumber(source.helpful),
    isHot: normalizeBoolean(source.isHot),
    status: normalizeHelpArticleStatus(source.status),
    sort: normalizeNumber(source.sort),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeHelpArticlePagination(
  value: Partial<Record<keyof HelpArticlePaginationState, unknown>> | null | undefined,
  fallback: HelpArticlePaginationState,
  articleCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, articleCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeHelpArticleListPayload(
  payload: {
    articles: unknown
    pagination?: Partial<Record<keyof HelpArticlePaginationState, unknown>> | null
  },
  fallbackPagination: HelpArticlePaginationState
) {
  const articles = Array.isArray(payload.articles)
    ? payload.articles.map(normalizeHelpArticlePayload).filter((article) => Boolean(article.id))
    : []

  return {
    articles,
    pagination: normalizeHelpArticlePagination(payload.pagination, fallbackPagination, articles.length)
  }
}

export function normalizeHelpCategoryListPayload(payload: { categories: unknown }) {
  return {
    categories: Array.isArray(payload.categories)
      ? payload.categories.map(normalizeHelpCategoryPayload).filter((category) => Boolean(category.id))
      : []
  }
}

export function createEditableHelpArticleDraft(article: unknown): EditableHelpArticleDraft {
  const normalized = normalizeHelpArticlePayload(article)

  return {
    categoryId: normalized.categoryId,
    title: normalized.title,
    summary: normalized.summary,
    draftText: richContentToEditorHtml(normalized.richContent as RichContentDocument),
    isHot: normalized.isHot,
    status: normalized.status === 'hidden' ? 'hidden' : 'published',
    sort: normalized.sort
  }
}

export function createEditableHelpCategoryDraft(category: unknown): EditableHelpCategoryDraft {
  const normalized = normalizeHelpCategoryPayload(category)

  return {
    name: normalized.name,
    icon: normalized.icon,
    active: normalized.active,
    sort: normalized.sort
  }
}

export function buildHelpArticleUpdatePlan(options: {
  activeArticleId: string
  allowCreate?: boolean
  articleId: unknown
  categoryId: unknown
  title: unknown
  summary: unknown
  draftText: unknown
  isHot: unknown
  status: unknown
  sort: unknown
}) {
  if (options.activeArticleId) {
    return { status: 'busy' } as const
  }

  const articleId = normalizeString(options.articleId)
  if (!articleId && !options.allowCreate) {
    return { status: 'invalid', message: 'missing article id' } as const
  }

  const categoryId = normalizeString(options.categoryId)
  if (!categoryId) {
    return { status: 'invalid', message: '请选择文章分类' } as const
  }

  const title = normalizeString(options.title)
  if (!title) {
    return { status: 'invalid', message: '请填写文章标题' } as const
  }

  const summary = normalizeString(options.summary)
  if (!summary) {
    return { status: 'invalid', message: '请填写文章摘要' } as const
  }

  const draftText = normalizeString(options.draftText)
  if (!draftText) {
    return { status: 'invalid', message: '请填写文章正文' } as const
  }

  const status = normalizeString(options.status)
  if (status !== 'published' && status !== 'hidden') {
    return { status: 'invalid', message: '请选择发布状态' } as const
  }

  const sort = normalizeNonNegativeInteger(options.sort, 0)
  const payload: UpdateAdminHelpArticleParams = {
    categoryId,
    title,
    summary,
    richContent: htmlToRichContentDocument(draftText),
    isHot: typeof options.isHot === 'boolean' ? options.isHot : false,
    status,
    sort
  }

  return {
    status: 'ready',
    articleId,
    payload
  } as const
}

export function buildHelpCategoryUpdatePlan(options: {
  activeCategoryId: string
  categoryId: unknown
  name: unknown
  icon: unknown
  active: unknown
  sort: unknown
}) {
  if (options.activeCategoryId) {
    return { status: 'busy' } as const
  }

  const categoryId = normalizeString(options.categoryId)
  if (!categoryId) {
    return { status: 'invalid', message: 'missing category id' } as const
  }

  const name = normalizeString(options.name)
  if (!name) {
    return { status: 'invalid', message: '请填写分类名称' } as const
  }

  const icon = normalizeString(options.icon)
  if (!icon) {
    return { status: 'invalid', message: '请填写分类图标' } as const
  }

  const payload: UpdateAdminHelpCategoryParams = {
    name,
    icon,
    active: typeof options.active === 'boolean' ? options.active : true,
    sort: normalizeNonNegativeInteger(options.sort, 0)
  }

  return {
    status: 'ready',
    categoryId,
    payload
  } as const
}

