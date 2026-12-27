import { bindWechatIdentity } from './auth'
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
  checkStatus?: string
  mediaStatus?: string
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
  imageAssetIds: string[]
  uploadSessionId?: string
  tags: string[]
  location?: string
  relatedProduct?: RelatedProduct
}

export interface Comment {
  status: 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'HIDDEN'
  id: string
  postId: string
  userId: string
  userName: string
  userAvatar: string
  content: string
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
  content: string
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

const COMMUNITY_DEFAULTS = {
  type: PostType.GUIDE,
  status: PostStatus.PENDING
}

export async function createPost(params: CreatePostParams): Promise<CommunityPost> {
  const response = await request<CommunityPost>({
    url: '/v1/community/posts',
    method: 'POST',
    data: params
  })
  return displayPost(normalizeCommunityPostPayload(response.data, COMMUNITY_DEFAULTS) as CommunityPost)
}

export async function getPostDetail(id: string): Promise<CommunityPost> {
  const response = await request<CommunityPost>({
    url: `/v1/community/posts/${id}`,
    method: 'GET'
  })
  return displayPost(normalizeCommunityPostPayload(response.data, COMMUNITY_DEFAULTS) as CommunityPost)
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

type CommentLikeResult = { isLiked: boolean; likeCount: number }

export async function likeComment(postId: string, commentId: string): Promise<CommentLikeResult> {
  const response = await request<CommentLikeResult>({
    url: `/v1/community/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/like`,
    method: 'POST'
  })
  return response.data
}

export async function unlikeComment(postId: string, commentId: string): Promise<CommentLikeResult> {
  const response = await request<CommentLikeResult>({
    url: `/v1/community/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/unlike`,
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
  return normalizeCommunityPaginatedList(response.data, (item) =>
    normalizeCommunityComment(item)
  ) as PaginatedResult<Comment>
}

export async function getUserProfile(id: string): Promise<UserProfile> {
  const response = await request<UserProfile>({
    url: `/v1/community/users/${id}/profile`,
    method: 'GET'
  })
  const profile = normalizeCommunityUserProfile(response.data, COMMUNITY_DEFAULTS) as UserProfile
  profile.posts = await Promise.all(profile.posts.map(displayPost))
  return profile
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
    data: { domain: 'community', purpose: 'gallery', visibility: 'private' }
  })
  return response.data
}

export async function uploadImage(filePath: string, sessionId: string): Promise<UploadImageResult> {
  if (!sessionId) throw new Error('请先创建上传会话')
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
      url: `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`,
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

          if (payload.code === 0 && payload.data?.assetId) {
            resolve({ assetId: payload.data.assetId, url: filePath, thumbnail: filePath })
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

export async function getPosts(params: GetPostsParams = {}): Promise<PaginatedResult<CommunityPost>> {
  const response = await request<PaginatedResult<CommunityPost>>({
    url: '/v1/community/posts',
    method: 'GET',
    data: params
  })
  const page = normalizeCommunityPaginatedList(response.data, (item) =>
    normalizeCommunityPostPayload(item, COMMUNITY_DEFAULTS)
  ) as PaginatedResult<CommunityPost>
  page.list = await Promise.all(
    page.list.filter((post) => post.status === PostStatus.PUBLISHED).map(displayPost)
  )
  return page
}

export function isCommunityBindingRequired(error: unknown) {
  return (
    !!error &&
    typeof error === 'object' &&
    'message' in error &&
    error.message === '请先绑定当前小程序微信账号'
  )
}
export async function bindCommunityWechat(): Promise<void> {
  const code = await new Promise<string>((resolve, reject) =>
    uni.login({
      provider: 'weixin',
      success: (result) => (result.code ? resolve(result.code) : reject(new Error('未取得微信授权'))),
      fail: () => reject(new Error('微信授权失败'))
    })
  )
  if (!(await bindWechatIdentity(code)).bound) throw new Error('微信绑定失败')
}
async function displayPost(post: CommunityPost) {
  const paths = post.images.filter((path) => /^\/v1\/community\/images\/[\w-]+\/\d+\/[\w-]+$/.test(path))
  const token = uni.getStorageSync('token')
  post.images = (
    await Promise.all(
      paths.map((path) => {
        const url = API_BASE_URL + path
        if (post.status === PostStatus.PUBLISHED) return url
        if (!token) return ''
        return new Promise<string>((resolve) =>
          uni.downloadFile({
            url,
            header: { Authorization: 'Bearer ' + token },
            success: (r) =>
              resolve(r.statusCode === 200 && token === uni.getStorageSync('token') ? r.tempFilePath : ''),
            fail: () => resolve('')
          })
        )
      })
    )
  ).filter(Boolean)
  return post
}
