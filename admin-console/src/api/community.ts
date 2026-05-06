import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeReviewActionParam
} from './params'
import type {
  AdminCommunityCommentListPayload,
  AdminCommunityCommentListQuery,
  AdminCommunityPostListPayload,
  AdminCommunityPostListQuery,
  AdminCommunityPostRecord,
  AdminCommunityReportListPayload,
  AdminCommunityReportListQuery,
  HandleAdminCommunityReportParams,
  HandleAdminCommunityReportResult,
  ReviewAdminCommunityCommentParams,
  ReviewAdminCommunityCommentResult,
  ReviewAdminCommunityPostParams,
  ReviewAdminCommunityPostResult
} from './types'

function buildCommunityPostQuery(params?: AdminCommunityPostListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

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
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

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
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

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

function normalizeCommentReviewActionParam(value: unknown, fieldName = 'action') {
  const normalized = normalizeOptionalStringParam(value)
  if (!normalized) {
    throw new TypeError(`${fieldName} is required`)
  }
  if (normalized !== 'hide' && normalized !== 'restore') {
    throw new TypeError(`${fieldName} must be hide or restore`)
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

export function fetchAdminCommunityPosts(params?: AdminCommunityPostListQuery) {
  return request<AdminCommunityPostListPayload>(`/admin/v1/community/posts${buildCommunityPostQuery(params)}`)
}

export function fetchAdminCommunityPostDetail(postId: string) {
  return request<AdminCommunityPostRecord>(`/admin/v1/community/posts/${encodeRequiredPathParam(postId, 'postId')}`)
}

export function reviewAdminCommunityPost(data: ReviewAdminCommunityPostParams) {
  const input = data as Partial<ReviewAdminCommunityPostParams> | null | undefined
  const action = normalizeReviewActionParam(input?.action)
  const body: Partial<Omit<ReviewAdminCommunityPostParams, 'postId'>> = {
    action
  }
  const remark = normalizeOptionalStringParam(input?.remark)

  if (remark) {
    body.remark = remark
  }
  if (typeof input?.isFeatured === 'boolean') {
    body.isFeatured = input.isFeatured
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
