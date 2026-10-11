import { API_BASE_URL } from '@/config/api'
import { request } from '@/utils/request'
import {
  normalizeCommunityComment,
  normalizeCommunityPaginatedList,
  normalizeCommunityPostPayload,
  normalizeCommunityUserProfile
} from '@/utils/community-normalize'

export enum PostType {
  GUIDE = 'GUIDE',
  EXPERIENCE = 'EXPERIENCE',
  ACTIVITY = 'ACTIVITY',
  QA = 'QA'
}

export enum PostStatus {
  PENDING = 'PENDING',
  PUBLISHED = 'PUBLISHED',
  REJECTED = 'REJECTED'
}

export interface CommunityPost {
  id: string
  userId: string
  userName: string
  userAvatar: string
  type: PostType
  title: string
  richContent: unknown
  images: string[]
  tags: string[]
  location?: string
  viewCount: number
  likeCount: number
  commentCount: number
  favoriteCount: number
  isLiked: boolean
  isFavorited: boolean
  status: PostStatus
  createdAt: string
}

export interface RelatedProduct {
  id: string
  type: 'campsite' | 'travel' | 'rental'
  name: string
}

export interface CreatePostParams extends Record<string, unknown> {
  type: PostType
  title: string
  richContent: unknown
  images: string[]
  imageAssetIds: string[]
  uploadSessionId?: string
  tags: string[]
  location?: string
  relatedProduct?: RelatedProduct
}

export interface Comment {
  id: string
  postId: string
  userId: string
  userName: string
  userAvatar: string
  richContent: unknown
  replyToId?: string
  replyToUserId?: string
  replyToUserName?: string
  likeCount: number
  replyCount?: number
  isLiked?: boolean
  createdAt: string
  replies?: Comment[]
}

export interface CommentParams extends Record<string, unknown> {
  richContent: unknown
  replyToId?: string
  replyToUserId?: string
}

export interface UserProfile {
  id: string
  userName: string
  avatar: string
  bio: string
  postCount: number
  followerCount: number
  followingCount: number
  likeCount: number
  isFollowing: boolean
  posts: CommunityPost[]
}

export interface PaginatedResult<T> {
  list: T[]
  total: number
  hasMore: boolean
}

export interface UploadImageResult {
  assetId: string
  url: string
  thumbnail: string
}

export interface CommunityUploadSession {
  sessionId: string
  expiresAt: string
  status: string
}

export interface GetPostsParams {
  type?: PostType
  featured?: boolean
  page?: number
  pageSize?: number
}

export interface ReportCommunityTargetParams extends Record<string, unknown> {
  targetType: 'post' | 'comment'
  targetId: string
  reason: 'spam' | 'abuse' | 'illegal' | 'other' | (string & {})
  description?: string
}

export interface ReportCommunityTargetResult {
  id: string
  reporterId: string
  targetType: 'post' | 'comment'
  targetId: string
  reason: string
  description: string
  status: string
  duplicate?: boolean
  createdAt: string
}

const COMMUNITY_DEFAULTS = {
  type: PostType.GUIDE,
  status: PostStatus.PUBLISHED
}

export async function createPost(params: CreatePostParams): Promise<CommunityPost> {
  const response = await request<CommunityPost>({
    url: '/v1/community/posts',
    method: 'POST',
    data: params
  })
  return normalizeCommunityPostPayload(response.data, COMMUNITY_DEFAULTS) as CommunityPost
}

export async function getPostDetail(id: string): Promise<CommunityPost> {
  const response = await request<CommunityPost>({
    url: `/v1/community/posts/${id}`,
    method: 'GET'
  })
  return normalizeCommunityPostPayload(response.data, COMMUNITY_DEFAULTS) as CommunityPost
}

export async function likePost(id: string): Promise<{ isLiked: boolean; likeCount: number }> {
  const response = await request<{ isLiked: boolean; likeCount: number }>({
    url: `/v1/community/posts/${id}/like`,
    method: 'POST'
  })
  return response.data
}

export async function unlikePost(id: string): Promise<{ isLiked: boolean; likeCount: number }> {
  const response = await request<{ isLiked: boolean; likeCount: number }>({
    url: `/v1/community/posts/${id}/unlike`,
    method: 'POST'
  })
  return response.data
}

export async function favoritePost(id: string): Promise<{ isFavorited: boolean; favoriteCount: number }> {
  const response = await request<{ isFavorited: boolean; favoriteCount: number }>({
    url: `/v1/community/posts/${id}/favorite`,
    method: 'POST'
  })
  return response.data
}

export async function unfavoritePost(id: string): Promise<{ isFavorited: boolean; favoriteCount: number }> {
  const response = await request<{ isFavorited: boolean; favoriteCount: number }>({
    url: `/v1/community/posts/${id}/unfavorite`,
    method: 'POST'
  })
  return response.data
}

export async function commentPost(id: string, params: CommentParams): Promise<Comment> {
  const response = await request<Comment>({
    url: `/v1/community/posts/${id}/comments`,
    method: 'POST',
    data: params
  })
  return normalizeCommunityComment(response.data) as Comment
}

export async function getComments(
  id: string,
  params: { page?: number; pageSize?: number } = {}
): Promise<PaginatedResult<Comment>> {
  const response = await request<PaginatedResult<Comment>>({
    url: `/v1/community/posts/${id}/comments`,
    method: 'GET',
    data: params
  })
  return normalizeCommunityPaginatedList(response.data, (item) => normalizeCommunityComment(item)) as PaginatedResult<Comment>
}

export async function getUserProfile(id: string): Promise<UserProfile> {
  const response = await request<UserProfile>({
    url: `/v1/community/users/${id}/profile`,
    method: 'GET'
  })
  return normalizeCommunityUserProfile(response.data, COMMUNITY_DEFAULTS) as UserProfile
}

export async function followUser(id: string): Promise<{ isFollowing: boolean; followerCount: number }> {
  const response = await request<{ isFollowing: boolean; followerCount: number }>({
    url: `/v1/community/users/${id}/follow`,
    method: 'POST'
  })
  return response.data
}

export async function unfollowUser(id: string): Promise<{ isFollowing: boolean; followerCount: number }> {
  const response = await request<{ isFollowing: boolean; followerCount: number }>({
    url: `/v1/community/users/${id}/unfollow`,
    method: 'POST'
  })
  return response.data
}

export async function createCommunityUploadSession(): Promise<CommunityUploadSession> {
  const response = await request<CommunityUploadSession>({
    url: '/v1/media-upload-sessions',
    method: 'POST',
    data: { domain: 'community', purpose: 'gallery', visibility: 'public' }
  })
  return response.data
}

export async function uploadImage(filePath: string, sessionId?: string): Promise<UploadImageResult> {
  if (!filePath) {
    throw new Error('请选择图片')
  }

  return new Promise((resolve, reject) => {
    const token = uni.getStorageSync('token')
    const header: Record<string, string> = {}

    if (typeof token === 'string' && token) {
      header.Authorization = `Bearer ${token}`
    }

    uni.uploadFile({
      url: sessionId
        ? `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`
        : `${API_BASE_URL}/v1/community/upload/image`,
      filePath,
      name: 'file',
      header,
      success: (res) => {
        try {
          const payload = JSON.parse(res.data || '{}') as {
            code?: number
            message?: string
            data?: UploadImageResult
          }

          if (payload.code === 0 && payload.data?.url && payload.data?.assetId) {
            resolve(payload.data)
            return
          }

          reject(new Error(payload.message || '上传失败'))
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      fail: (error) => {
        reject(new Error(error?.errMsg || '上传失败'))
      }
    })
  })
}

export async function reportCommunityTarget(params: ReportCommunityTargetParams): Promise<ReportCommunityTargetResult> {
  const response = await request<ReportCommunityTargetResult>({
    url: '/v1/community/reports',
    method: 'POST',
    data: params
  })
  return response.data
}

export async function getPosts(params: GetPostsParams = {}): Promise<PaginatedResult<CommunityPost>> {
  const response = await request<PaginatedResult<CommunityPost>>({
    url: '/v1/community/posts',
    method: 'GET',
    data: params
  })
  return normalizeCommunityPaginatedList(response.data, (item) => normalizeCommunityPostPayload(item, COMMUNITY_DEFAULTS)) as PaginatedResult<CommunityPost>
}
