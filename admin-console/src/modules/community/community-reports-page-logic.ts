import type { AdminCommunityAuthor, AdminCommunityCommentPostSummary, AdminCommunityModeratedCommentRecord, AdminCommunityReportRecord, AdminCommunityReportTargetSummary, HandleAdminCommunityReportParams, ReviewAdminCommunityCommentParams } from '@/api/types/community'
import type { PaginationPayload } from '@/api/types/shared'

type UnsafeRecord = Record<string, unknown>

export type CommunityReportsPaginationState = PaginationPayload

export function evaluateCommunityReportsLoad(state: { loading: boolean }) {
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

function normalizePositiveInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback
}

function normalizeNonNegativeInteger(value: unknown, fallback: number) {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback
}

function normalizeAuthor(value: unknown): AdminCommunityAuthor {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    nickname: normalizeString(source.nickname),
    avatar: normalizeString(source.avatar),
    phone: normalizeString(source.phone)
  }
}

function normalizePostSummary(value: unknown): AdminCommunityCommentPostSummary {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    title: normalizeString(source.title),
    type: normalizeString(source.type),
    status: normalizeString(source.status)
  }
}

function normalizeReportTarget(value: unknown, targetId: unknown): AdminCommunityReportTargetSummary {
  const source = isRecord(value) ? value : {}
  const commentSource = isRecord(source.comment) ? source.comment : {}

  return {
    comment: source.comment
      ? {
          id: normalizeString(commentSource.id),
          content: normalizeString(commentSource.content),
          ...(commentSource.id === targetId && typeof commentSource.checkVersion === 'number' ? { checkVersion: commentSource.checkVersion } : {}),
          ...(commentSource.id === targetId && typeof commentSource.checkStatus === 'string' ? { checkStatus: commentSource.checkStatus } : {}),
          status: normalizeString(commentSource.status)
        }
      : null,
    post: source.post ? normalizePostSummary(source.post) : null
  }
}

export function normalizeCommunityModerationFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

function normalizePagination(
  value: Partial<Record<keyof CommunityReportsPaginationState, unknown>> | null | undefined,
  fallback: CommunityReportsPaginationState,
  itemCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, itemCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeCommunityCommentModerationPayload(value: unknown): AdminCommunityModeratedCommentRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    postId: normalizeString(source.postId),
    authorId: normalizeString(source.authorId),
    author: normalizeAuthor(source.author),
    post: normalizePostSummary(source.post),
    content: normalizeString(source.content),
    ...(typeof source.checkVersion === 'number' ? { checkVersion: source.checkVersion } : {}),
    ...(typeof source.checkStatus==='string'?{checkStatus:source.checkStatus}:{}),
    status: normalizeString(source.status),
    likeCount: normalizeNumber(source.likeCount),
    parentId: normalizeString(source.parentId) || null,
    reviewedAt: normalizeString(source.reviewedAt) || null,
    reviewReason: normalizeString(source.reviewReason),
    createdAt: normalizeString(source.createdAt)
  }
}

export function normalizeCommunityCommentModerationListPayload(
  payload: {
    comments: unknown
    pagination?: Partial<Record<keyof CommunityReportsPaginationState, unknown>> | null
  },
  fallbackPagination: CommunityReportsPaginationState
) {
  const comments = Array.isArray(payload.comments)
    ? payload.comments.map(normalizeCommunityCommentModerationPayload).filter((comment) => Boolean(comment.id))
    : []

  return {
    comments,
    pagination: normalizePagination(payload.pagination, fallbackPagination, comments.length)
  }
}

export function normalizeCommunityReportPayload(value: unknown): AdminCommunityReportRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    reporterId: normalizeString(source.reporterId),
    targetType: normalizeString(source.targetType),
    targetId: normalizeString(source.targetId),
    reason: normalizeString(source.reason),
    description: normalizeString(source.description),
    status: normalizeString(source.status),
    handledAction: normalizeString(source.handledAction),
    handledRemark: normalizeString(source.handledRemark),
    handledAt: normalizeString(source.handledAt) || null,
    reporter: normalizeAuthor(source.reporter),
    handler: source.handler ? normalizeAuthor(source.handler) : null,
    target: normalizeReportTarget(source.target, source.targetId),
    createdAt: normalizeString(source.createdAt)
  }
}

export function normalizeCommunityReportListPayload(
  payload: {
    reports: unknown
    pagination?: Partial<Record<keyof CommunityReportsPaginationState, unknown>> | null
  },
  fallbackPagination: CommunityReportsPaginationState
) {
  const reports = Array.isArray(payload.reports)
    ? payload.reports.map(normalizeCommunityReportPayload).filter((report) => Boolean(report.id))
    : []

  return {
    reports,
    pagination: normalizePagination(payload.pagination, fallbackPagination, reports.length)
  }
}

export function buildCommunityCommentReviewPlan(options: {
  activeCommentId: string
  commentId: unknown
  action: unknown
  reason?: unknown
}) {
  if (options.activeCommentId) {
    return { status: 'busy' } as const
  }

  const commentId = normalizeString(options.commentId)
  if (!commentId) {
    return { status: 'invalid', message: 'missing comment id' } as const
  }

  const action = normalizeString(options.action)
  if (action !== 'hide') {
    return { status: 'invalid', message: 'invalid comment review action' } as const
  }

  const payload: ReviewAdminCommunityCommentParams = {
    commentId,
    action,
    reason: normalizeString(options.reason) || undefined
  }

  return {
    status: 'ready',
    commentId,
    payload
  } as const
}

export function buildCommunityReportHandlePlan(options: {
  activeReportId: string
  reportId: unknown
  action: unknown
  remark?: unknown
}) {
  if (options.activeReportId) {
    return { status: 'busy' } as const
  }

  const reportId = normalizeString(options.reportId)
  if (!reportId) {
    return { status: 'invalid', message: 'missing report id' } as const
  }

  const action = normalizeString(options.action)
  if (!['resolve', 'reject', 'hide_comment', 'take_down_post'].includes(action)) {
    return { status: 'invalid', message: 'invalid report handle action' } as const
  }

  const payload: HandleAdminCommunityReportParams = {
    reportId,
    action: action as HandleAdminCommunityReportParams['action'],
    remark: normalizeString(options.remark) || undefined
  }

  return {
    status: 'ready',
    reportId,
    payload
  } as const
}
