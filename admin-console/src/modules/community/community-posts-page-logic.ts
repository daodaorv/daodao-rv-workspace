import type { AdminCommunityAuthor, AdminCommunityCommentRecord, AdminCommunityPostRecord, ReviewAdminCommunityPostParams } from '@/api/types/community'
import type { PaginationPayload } from '@/api/types/shared'
import { richContentPlainText } from '@/shared/rich-content'

type UnsafeRecord = Record<string, unknown>

export type CommunityPostPaginationState = PaginationPayload

export function evaluateCommunityPostsLoad(state: { loading: boolean }) {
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

function normalizeAuthor(value: unknown): AdminCommunityAuthor {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    nickname: normalizeString(source.nickname),
    avatar: normalizeString(source.avatar),
    phone: normalizeString(source.phone)
  }
}

export function normalizeCommunityPostFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeCommunityCommentPayload(value: unknown): AdminCommunityCommentRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    postId: normalizeString(source.postId),
    authorId: normalizeString(source.authorId),
    author: normalizeAuthor(source.author),
    content: normalizeString(source.content),
    ...(typeof source.status==='string'?{status:source.status}:{}),
    ...(typeof source.checkVersion === 'number' ? { checkVersion: source.checkVersion } : {}),
    ...(typeof source.checkStatus==='string'?{checkStatus:source.checkStatus}:{}),
    likeCount: normalizeNumber(source.likeCount),
    parentId: normalizeString(source.parentId) || null,
    createdAt: normalizeString(source.createdAt)
  }
}

export function normalizeCommunityPostPayload(value: unknown): AdminCommunityPostRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    authorId: normalizeString(source.authorId),
    author: normalizeAuthor(source.author),
    type: normalizeString(source.type),
    status: normalizeString(source.status),
    checkStatus: normalizeString(source.checkStatus),
    mediaStatus: normalizeString(source.mediaStatus),
    title: normalizeString(source.title),
    richContent: source.richContent ?? null,
    displayContent: richContentPlainText(source.richContent),
    images: normalizeStringArray(source.images),
    tags: normalizeStringArray(source.tags),
    location: normalizeString(source.location),
    relatedProduct: isRecord(source.relatedProduct) ? source.relatedProduct : null,
    viewCount: normalizeNumber(source.viewCount),
    likeCount: normalizeNumber(source.likeCount),
    commentCount: normalizeNumber(source.commentCount),
    favoriteCount: normalizeNumber(source.favoriteCount),
    isFeatured: normalizeBoolean(source.isFeatured),
    comments: Array.isArray(source.comments)
      ? source.comments.map(normalizeCommunityCommentPayload).filter((comment) => Boolean(comment.id))
      : [],
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCommunityPostPagination(
  value: Partial<Record<keyof CommunityPostPaginationState, unknown>> | null | undefined,
  fallback: CommunityPostPaginationState,
  postCount: number
) {
  return {
    current: normalizePositiveInteger(value?.current, fallback.current),
    pageSize: normalizePositiveInteger(value?.pageSize, fallback.pageSize),
    total: normalizeNonNegativeInteger(value?.total, postCount),
    pages: normalizeNonNegativeInteger(value?.pages, fallback.pages)
  }
}

export function normalizeCommunityPostListPayload(
  payload: {
    posts: unknown
    pagination?: Partial<Record<keyof CommunityPostPaginationState, unknown>> | null
  },
  fallbackPagination: CommunityPostPaginationState
) {
  const posts = Array.isArray(payload.posts)
    ? payload.posts.map(normalizeCommunityPostPayload).filter((post) => Boolean(post.id))
    : []

  return {
    posts,
    pagination: normalizeCommunityPostPagination(payload.pagination, fallbackPagination, posts.length)
  }
}

export function buildCommunityPostReviewPlan(options: {
  activePostId: string
  postId: unknown
  action: unknown
  remark?: unknown
}) {
  if (options.activePostId) {
    return { status: 'busy' } as const
  }

  const postId = normalizeString(options.postId)
  if (!postId) {
    return { status: 'invalid', message: '缺少帖子编号' } as const
  }

  const action = normalizeString(options.action)
  if (action !== 'reject') {
    return { status: 'invalid', message: '仅支持下架' } as const
  }

  const payload: ReviewAdminCommunityPostParams = {
    postId,
    action,
    remark: normalizeString(options.remark) || undefined
  }

  return {
    status: 'ready',
    postId,
    payload
  } as const
}
