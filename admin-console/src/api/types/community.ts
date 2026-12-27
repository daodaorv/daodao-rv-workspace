import type { PaginationPayload } from './shared'

export type AdminCommunityPostType = 'GUIDE' | 'EXPERIENCE' | 'ACTIVITY' | 'QA' | (string & {})

export type AdminCommunityPostStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | (string & {})

export type AdminCommunityCommentStatus = 'PENDING' | 'REJECTED' | 'PUBLISHED' | 'HIDDEN' | (string & {})

export type AdminCommunityReportStatus = 'pending' | 'handled' | 'rejected' | (string & {})

export type AdminCommunityReportTargetType = 'post' | 'comment' | (string & {})

export interface AdminCommunityAuthor {
  id: string
  nickname: string
  avatar: string
  phone: string
}

export interface AdminCommunityCommentRecord {
  id: string
  postId: string
  authorId: string
  author: AdminCommunityAuthor
  content: string
  checkStatus?: string
  checkVersion?: number
  status?: AdminCommunityCommentStatus
  likeCount: number
  parentId?: string | null
  reviewedAt?: string | null
  reviewReason?: string
  createdAt: string
}

export interface AdminCommunityCommentPostSummary {
  id: string
  title: string
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
}

export interface AdminCommunityModeratedCommentRecord extends AdminCommunityCommentRecord {
  status: AdminCommunityCommentStatus
  post: AdminCommunityCommentPostSummary
}

export interface AdminCommunityPostRecord {
  id: string
  authorId: string
  author: AdminCommunityAuthor
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
  title: string
  richContent: unknown
  displayContent: string
  images: string[]
  tags: string[]
  location: string
  relatedProduct?: Record<string, unknown> | null
  viewCount: number
  likeCount: number
  commentCount: number
  favoriteCount: number
  isFeatured: boolean
  checkStatus?: string
  mediaStatus?: string
  comments?: AdminCommunityCommentRecord[]
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityPostListQuery {
  status?: string
  type?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityPostListPayload {
  posts: AdminCommunityPostRecord[]
  pagination: PaginationPayload
}

export interface ReviewAdminCommunityPostParams {
  postId: string
  action: 'reject'
  remark?: string
}

export interface ReviewAdminCommunityPostResult {
  post: AdminCommunityPostRecord
  action: 'reject'
  remark?: string | null
}

export interface AdminCommunityCommentListQuery {
  status?: string
  type?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityCommentListPayload {
  comments: AdminCommunityModeratedCommentRecord[]
  pagination: PaginationPayload
}

export interface ReviewAdminCommunityCommentParams {
  commentId: string
  action: 'hide'
  reason?: string
}

export interface ReviewAdminCommunityCommentResult {
  comment: AdminCommunityModeratedCommentRecord
  action: 'hide'
  reason?: string | null
}

export interface AdminCommunityReportTargetSummary {
  post?: AdminCommunityCommentPostSummary | null
  comment?: {
    id: string
    content: string
    status: AdminCommunityCommentStatus
    checkStatus?: string
    checkVersion?: number
  } | null
}

export interface AdminCommunityReportRecord {
  id: string
  reporterId: string
  targetType: AdminCommunityReportTargetType
  targetId: string
  reason: string
  description: string
  status: AdminCommunityReportStatus
  handledAction: string
  handledRemark: string
  handledAt?: string | null
  reporter: AdminCommunityAuthor
  handler?: AdminCommunityAuthor | null
  target: AdminCommunityReportTargetSummary
  createdAt: string
}

export interface AdminCommunityReportListQuery {
  status?: string
  targetType?: string
  reason?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityReportListPayload {
  reports: AdminCommunityReportRecord[]
  pagination: PaginationPayload
}

export interface HandleAdminCommunityReportParams {
  reportId: string
  action: 'resolve' | 'reject' | 'hide_comment' | 'take_down_post'
  remark?: string
}

export interface HandleAdminCommunityReportResult {
  report: AdminCommunityReportRecord
  target: AdminCommunityReportTargetSummary
  action: 'resolve' | 'reject' | 'hide_comment' | 'take_down_post'
}

export interface AdminCommunityTopicRecord {
  id: string
  name: string
  description: string
  sort: number
  active: boolean
  postCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityTopicListQuery {
  status?: string
  keyword?: string
}

export interface AdminCommunityTopicListPayload {
  topics: AdminCommunityTopicRecord[]
}

export interface CreateAdminCommunityTopicParams {
  name: string
  description?: string
  sort?: number
  active?: boolean
}

export interface UpdateAdminCommunityTopicParams {
  name?: string
  description?: string
  sort?: number
  active?: boolean
}

export interface AdminCommunityRecommendationPostSummary {
  id: string
  title: string
  type: AdminCommunityPostType
  status: AdminCommunityPostStatus
  images: string[]
  tags: string[]
  isFeatured: boolean
}

export interface AdminCommunityRecommendationRecord {
  id: string
  slot: string
  postId: string
  title: string
  reason: string
  sort: number
  active: boolean
  startsAt?: string | null
  endsAt?: string | null
  post?: AdminCommunityRecommendationPostSummary | null
  createdAt: string
  updatedAt: string
}

export interface AdminCommunityRecommendationListQuery {
  status?: string
  slot?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface AdminCommunityRecommendationListPayload {
  recommendations: AdminCommunityRecommendationRecord[]
  pagination: PaginationPayload
}

export interface CreateAdminCommunityRecommendationParams {
  slot: string
  postId: string
  title?: string
  reason?: string
  sort?: number
  active?: boolean
  startsAt?: string | null
  endsAt?: string | null
}

export interface UpdateAdminCommunityRecommendationParams {
  slot?: string
  title?: string
  reason?: string
  sort?: number
  active?: boolean
  startsAt?: string | null
  endsAt?: string | null
}
