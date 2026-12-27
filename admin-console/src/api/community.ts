import { request, requestBlob } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam
} from './params'
import type { AdminCommunityCommentListPayload, AdminCommunityCommentListQuery, AdminCommunityRecommendationListPayload, AdminCommunityRecommendationListQuery, AdminCommunityRecommendationRecord, AdminCommunityTopicListPayload, AdminCommunityTopicListQuery, AdminCommunityTopicRecord, AdminCommunityPostListPayload, AdminCommunityPostListQuery, AdminCommunityPostRecord, AdminCommunityReportListPayload, AdminCommunityReportListQuery, CreateAdminCommunityRecommendationParams, CreateAdminCommunityTopicParams, HandleAdminCommunityReportParams, HandleAdminCommunityReportResult, ReviewAdminCommunityCommentParams, ReviewAdminCommunityCommentResult, ReviewAdminCommunityPostParams, ReviewAdminCommunityPostResult, UpdateAdminCommunityRecommendationParams, UpdateAdminCommunityTopicParams } from './types/community'

function buildCommunityPostQuery(params?: AdminCommunityPostListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status)
    appendOptionalStringParam(query, 'type', input.type)
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildCommunityCommentQuery(params?: AdminCommunityCommentListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status)
    appendOptionalStringParam(query, 'type', input.type)
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildCommunityReportQuery(params?: AdminCommunityReportListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status)
    appendOptionalStringParam(query, 'targetType', input.targetType)
    appendOptionalStringParam(query, 'reason', input.reason)
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function buildCommunityTopicQuery(params?: AdminCommunityTopicListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
  }

  return buildQueryString(query)
}

function buildCommunityRecommendationQuery(params?: AdminCommunityRecommendationListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'slot', input.slot, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

function normalizeOptionalNonNegativeInteger(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (typeof normalized === 'string' && !normalized) {
    return undefined
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined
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

function buildTopicCreatePayload(params: CreateAdminCommunityTopicParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const sort = normalizeOptionalNonNegativeInteger(input.sort)
  const payload: CreateAdminCommunityTopicParams = {
    name: normalizeRequiredCommunityString(input.name, 'name')
  }

  const description = normalizeOptionalStringParam(input.description)
  if (description) payload.description = description
  if (typeof sort === 'number') payload.sort = sort
  if (typeof input.active === 'boolean') payload.active = input.active

  return payload
}

function buildTopicUpdatePayload(params: UpdateAdminCommunityTopicParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: Record<string, unknown> = {}
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  assignOptionalString(payload, 'name', input.name)
  assignOptionalString(payload, 'description', input.description)
  if (typeof sort === 'number') payload.sort = sort
  if (typeof input.active === 'boolean') payload.active = input.active

  if (Object.keys(payload).length === 0) {
    throw new TypeError('community topic update payload is required')
  }

  return payload
}

function buildRecommendationCreatePayload(params: CreateAdminCommunityRecommendationParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: Record<string, unknown> = {
    slot: normalizeRequiredCommunityString(input.slot, 'slot'),
    postId: normalizeRequiredCommunityString(input.postId, 'postId')
  }
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  assignOptionalString(payload, 'title', input.title)
  assignOptionalString(payload, 'reason', input.reason)
  if (typeof sort === 'number') payload.sort = sort
  if (typeof input.active === 'boolean') payload.active = input.active
  assignNullableString(payload, 'startsAt', input.startsAt)
  assignNullableString(payload, 'endsAt', input.endsAt)

  return payload as unknown as CreateAdminCommunityRecommendationParams
}

function buildRecommendationUpdatePayload(params: UpdateAdminCommunityRecommendationParams) {
  const input = params && typeof params === 'object' ? params as unknown as Record<string, unknown> : {}
  const payload: Record<string, unknown> = {}
  const sort = normalizeOptionalNonNegativeInteger(input.sort)

  assignOptionalString(payload, 'slot', input.slot)
  assignOptionalString(payload, 'title', input.title)
  assignOptionalString(payload, 'reason', input.reason)
  if (typeof sort === 'number') payload.sort = sort
  if (typeof input.active === 'boolean') payload.active = input.active
  assignNullableString(payload, 'startsAt', input.startsAt)
  assignNullableString(payload, 'endsAt', input.endsAt)

  if (Object.keys(payload).length === 0) {
    throw new TypeError('community recommendation update payload is required')
  }

  return payload as unknown as UpdateAdminCommunityRecommendationParams
}

function normalizeCommentReviewActionParam(value: unknown, fieldName = 'action'): 'hide' {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }
  if (normalized !== 'hide') {
    throw new TypeError(`${fieldName} 仅允许隐藏`)
  }
  return normalized
}

function normalizeReportHandleActionParam(value: unknown, fieldName = 'action') {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }
  if (!['resolve', 'reject', 'hide_comment', 'take_down_post'].includes(normalized)) {
    throw new TypeError(`${fieldName} must be resolve, reject, hide_comment, or take_down_post`)
  }
  return normalized as HandleAdminCommunityReportParams['action']
}

function normalizeRequiredCommunityString(value: unknown, fieldName: string) {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }
  return normalized
}

export function fetchAdminCommunityPosts(params?: AdminCommunityPostListQuery) {
  return request<AdminCommunityPostListPayload>(`/admin/v1/community/posts${buildCommunityPostQuery(params)}`)
}

export function fetchAdminCommunityPostDetail(postId: string) {
  return request<AdminCommunityPostRecord>(`/admin/v1/community/posts/${encodeRequiredPathParam(postId, 'postId')}`)
}

export function reviewAdminCommunityPost(data: ReviewAdminCommunityPostParams) {
  const input = data as Partial<ReviewAdminCommunityPostParams> | null | undefined
  const action = normalizeReviewActionParam(input?.action)
  if(action!=='reject') throw new TypeError('仅允许下架帖子')
  const body: Partial<Omit<ReviewAdminCommunityPostParams, 'postId'>> = {
    action
  }
  const remark = normalizeOptionalStringParam(input?.remark)

  if (remark) {
    body.remark = remark
  }

  return request<ReviewAdminCommunityPostResult>(
    `/admin/v1/community/posts/${encodeRequiredPathParam(input?.postId, 'postId')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminCommunityComments(params?: AdminCommunityCommentListQuery) {
  return request<AdminCommunityCommentListPayload>(`/admin/v1/community/comments${buildCommunityCommentQuery(params)}`)
}

export function reviewAdminCommunityComment(data: ReviewAdminCommunityCommentParams) {
  const input = data as Partial<ReviewAdminCommunityCommentParams> | null | undefined
  const action = normalizeCommentReviewActionParam(input?.action)
  const body: Partial<Omit<ReviewAdminCommunityCommentParams, 'commentId'>> = {
    action
  }
  const reason = normalizeOptionalStringParam(input?.reason)

  if (reason) {
    body.reason = reason
  }

  return request<ReviewAdminCommunityCommentResult>(
    `/admin/v1/community/comments/${encodeRequiredPathParam(input?.commentId, 'commentId')}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminCommunityReports(params?: AdminCommunityReportListQuery) {
  return request<AdminCommunityReportListPayload>(`/admin/v1/community/reports${buildCommunityReportQuery(params)}`)
}

export function handleAdminCommunityReport(data: HandleAdminCommunityReportParams) {
  const input = data as Partial<HandleAdminCommunityReportParams> | null | undefined
  const action = normalizeReportHandleActionParam(input?.action)
  const body: Partial<Omit<HandleAdminCommunityReportParams, 'reportId'>> = {
    action
  }
  const remark = normalizeOptionalStringParam(input?.remark)

  if (remark) {
    body.remark = remark
  }

  return request<HandleAdminCommunityReportResult>(
    `/admin/v1/community/reports/${encodeRequiredPathParam(input?.reportId, 'reportId')}/handle`,
    {
      method: 'PATCH',
      body: JSON.stringify(body)
    }
  )
}

export function fetchAdminCommunityTopics(params?: AdminCommunityTopicListQuery) {
  return request<AdminCommunityTopicListPayload>(`/admin/v1/community/topics${buildCommunityTopicQuery(params)}`)
}

export function createAdminCommunityTopic(params: CreateAdminCommunityTopicParams) {
  return request<AdminCommunityTopicRecord>('/admin/v1/community/topics', {
    method: 'POST',
    body: JSON.stringify(buildTopicCreatePayload(params))
  })
}

export function updateAdminCommunityTopic(topicId: string, params: UpdateAdminCommunityTopicParams) {
  return request<AdminCommunityTopicRecord>(
    `/admin/v1/community/topics/${encodeRequiredPathParam(topicId, 'topicId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildTopicUpdatePayload(params))
    }
  )
}

export function fetchAdminCommunityRecommendations(params?: AdminCommunityRecommendationListQuery) {
  return request<AdminCommunityRecommendationListPayload>(
    `/admin/v1/community/recommendations${buildCommunityRecommendationQuery(params)}`
  )
}

export function createAdminCommunityRecommendation(params: CreateAdminCommunityRecommendationParams) {
  return request<AdminCommunityRecommendationRecord>('/admin/v1/community/recommendations', {
    method: 'POST',
    body: JSON.stringify(buildRecommendationCreatePayload(params))
  })
}

export function updateAdminCommunityRecommendation(
  recommendationId: string,
  params: UpdateAdminCommunityRecommendationParams
) {
  return request<AdminCommunityRecommendationRecord>(
    `/admin/v1/community/recommendations/${encodeRequiredPathParam(recommendationId, 'recommendationId')}`,
    {
      method: 'PATCH',
      body: JSON.stringify(buildRecommendationUpdatePayload(params))
    }
  )
}

export function deleteAdminCommunityRecommendation(recommendationId: string) {
  return request<{ id: string; deleted: boolean }>(
    `/admin/v1/community/recommendations/${encodeRequiredPathParam(recommendationId, 'recommendationId')}`,
    { method: 'DELETE' }
  )
}

export function setAdminCommunityFeatured(postId:string,isFeatured:boolean) {
  return request<{post:AdminCommunityPostRecord}>(`/admin/v1/community/posts/${encodeRequiredPathParam(postId,'postId')}/featured`,{method:'PATCH',body:JSON.stringify({isFeatured})})
}
export async function previewCommunityImages(images:string[]):Promise<string[]> {
  const paths=images.filter(path=>/^\/v1\/community\/images\/[\w-]+\/\d+\/[\w-]+$/.test(path))
  return (await Promise.all(paths.map(async path=>{
    try { return URL.createObjectURL(await requestBlob(path,{cache:'no-store'})) } catch { return '' }
  }))).filter(Boolean)
}
