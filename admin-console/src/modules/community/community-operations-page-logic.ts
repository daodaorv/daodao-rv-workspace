import type { AdminCommunityRecommendationPostSummary, AdminCommunityRecommendationRecord, AdminCommunityTopicRecord, CreateAdminCommunityRecommendationParams, CreateAdminCommunityTopicParams, UpdateAdminCommunityRecommendationParams, UpdateAdminCommunityTopicParams } from '@/api/types/community'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

export type CommunityOperationsPaginationState = PaginationPayload

export type EditableCommunityTopicDraft = {
  name: string
  description: string
  active: boolean
  sort: number
}

export type EditableCommunityRecommendationDraft = {
  slot: string
  postId: string
  title: string
  reason: string
  active: boolean
  sort: number
  startsAt: string
  endsAt: string
}

export function evaluateCommunityOperationsLoad(state: { loading: boolean }) {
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

function normalizeBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => normalizeString(item)).filter(Boolean)
    : []
}

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeNullableString(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || null
}

function normalizeSort(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(normalizeString(value))
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0
}

export function normalizeCommunityOperationsFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeCommunityTopicPayload(value: unknown): AdminCommunityTopicRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    name: normalizeString(source.name),
    description: normalizeString(source.description),
    sort: normalizeNumber(source.sort),
    active: normalizeBoolean(source.active),
    postCount: normalizeNumber(source.postCount),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCommunityTopicListPayload(payload: { topics: unknown }) {
  return {
    topics: Array.isArray(payload.topics)
      ? payload.topics.map(normalizeCommunityTopicPayload).filter((topic) => Boolean(topic.id))
      : []
  }
}

function normalizeCommunityRecommendationPostPayload(value: unknown): AdminCommunityRecommendationPostSummary | null {
  const source = isRecord(value) ? value : null
  if (!source) {
    return null
  }

  return {
    id: normalizeString(source.id),
    title: normalizeString(source.title),
    type: normalizeString(source.type),
    status: normalizeString(source.status),
    images: normalizeStringArray(source.images),
    tags: normalizeStringArray(source.tags),
    isFeatured: normalizeBoolean(source.isFeatured)
  }
}

export function normalizeCommunityRecommendationPayload(value: unknown): AdminCommunityRecommendationRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    slot: normalizeString(source.slot),
    postId: normalizeString(source.postId),
    title: normalizeString(source.title),
    reason: normalizeString(source.reason),
    sort: normalizeNumber(source.sort),
    active: normalizeBoolean(source.active),
    startsAt: normalizeNullableString(source.startsAt),
    endsAt: normalizeNullableString(source.endsAt),
    post: normalizeCommunityRecommendationPostPayload(source.post),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCommunityRecommendationPagination(
  value: Partial<Record<keyof CommunityOperationsPaginationState, unknown>> | null | undefined,
  fallback: CommunityOperationsPaginationState,
  itemCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, itemCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeCommunityRecommendationListPayload(
  payload: {
    recommendations: unknown
    pagination?: Partial<Record<keyof CommunityOperationsPaginationState, unknown>> | null
  },
  fallbackPagination: CommunityOperationsPaginationState
) {
  const recommendations = Array.isArray(payload.recommendations)
    ? payload.recommendations.map(normalizeCommunityRecommendationPayload).filter((item) => Boolean(item.id))
    : []

  return {
    recommendations,
    pagination: normalizeCommunityRecommendationPagination(payload.pagination, fallbackPagination, recommendations.length)
  }
}

export function createEditableCommunityTopicDraft(topic: unknown): EditableCommunityTopicDraft {
  const source = isRecord(topic) ? topic : {}

  return {
    name: normalizeString(source.name),
    description: normalizeString(source.description),
    active: normalizeBoolean(source.active, true),
    sort: normalizeSort(source.sort)
  }
}

export function createEditableCommunityRecommendationDraft(recommendation: unknown): EditableCommunityRecommendationDraft {
  const source = isRecord(recommendation) ? recommendation : {}

  return {
    slot: normalizeString(source.slot),
    postId: normalizeString(source.postId),
    title: normalizeString(source.title),
    reason: normalizeString(source.reason),
    active: normalizeBoolean(source.active, true),
    sort: normalizeSort(source.sort),
    startsAt: normalizeString(source.startsAt),
    endsAt: normalizeString(source.endsAt)
  }
}

export function buildCommunityTopicSavePlan(options: {
  activeTopicId: string
  topicId?: unknown
  draft: EditableCommunityTopicDraft
}) {
  if (options.activeTopicId) {
    return { status: 'busy' } as const
  }

  const name = normalizeString(options.draft.name)
  if (!name) {
    return { status: 'invalid', message: '请填写话题名称' } as const
  }

  const payload: CreateAdminCommunityTopicParams | UpdateAdminCommunityTopicParams = {
    name,
    active: normalizeBoolean(options.draft.active, true),
    sort: normalizeSort(options.draft.sort)
  }
  const description = normalizeString(options.draft.description)
  if (description) {
    payload.description = description
  }

  const topicId = normalizeString(options.topicId)
  return topicId
    ? { status: 'ready', mode: 'update', topicId, payload } as const
    : { status: 'ready', mode: 'create', payload: payload as CreateAdminCommunityTopicParams } as const
}

export function buildCommunityRecommendationSavePlan(options: {
  activeRecommendationId: string
  recommendationId?: unknown
  draft: EditableCommunityRecommendationDraft
}) {
  if (options.activeRecommendationId) {
    return { status: 'busy' } as const
  }

  const slot = normalizeString(options.draft.slot)
  if (!slot) {
    return { status: 'invalid', message: '请填写推荐位编码' } as const
  }

  const recommendationId = normalizeString(options.recommendationId)
  const postId = normalizeString(options.draft.postId)
  if (!recommendationId && !postId) {
    return { status: 'invalid', message: '请填写社区帖子 ID' } as const
  }

  const payload: Record<string, unknown> = {
    slot,
    active: normalizeBoolean(options.draft.active, true),
    sort: normalizeSort(options.draft.sort)
  }
  if (!recommendationId) payload.postId = postId
  for (const key of ['title', 'reason', 'startsAt', 'endsAt'] as const) {
    const value = normalizeString(options.draft[key])
    if (value) payload[key] = value
  }

  return recommendationId
    ? { status: 'ready', mode: 'update', recommendationId, payload: payload as unknown as UpdateAdminCommunityRecommendationParams } as const
    : { status: 'ready', mode: 'create', payload: payload as unknown as CreateAdminCommunityRecommendationParams } as const
}

export function buildCommunityRecommendationDeletePlan(options: {
  activeRecommendationId: string
  recommendationId: unknown
}) {
  if (options.activeRecommendationId) {
    return { status: 'busy' } as const
  }

  const recommendationId = normalizeString(options.recommendationId)
  if (!recommendationId) {
    return { status: 'invalid', message: 'missing recommendation id' } as const
  }

  return { status: 'ready', recommendationId } as const
}
