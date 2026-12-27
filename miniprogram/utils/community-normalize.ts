import { resolveAvatarUrl, resolveImageUrl } from './image-url.ts'

type LooseRecord = Record<string, unknown>

function asRecord(input: unknown): LooseRecord {
  return input && typeof input === 'object' ? (input as LooseRecord) : {}
}

export function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : []
}

export function normalizeCommunityComment(input: unknown) {
  const record = asRecord(input)
  return {
    id: typeof record.id === 'string' ? record.id : '',
    status: typeof record.status==='string'?record.status:'PENDING',
    postId: typeof record.postId === 'string' ? record.postId : '',
    userId: typeof record.userId === 'string' ? record.userId : '',
    userName: typeof record.userName === 'string' ? record.userName : '',
    userAvatar: resolveAvatarUrl(typeof record.userAvatar === 'string' ? record.userAvatar : ''),
    content: typeof record.content === 'string' ? record.content : '',
    replyToId: typeof record.replyToId === 'string' ? record.replyToId : undefined,
    replyToUserId: typeof record.replyToUserId === 'string' ? record.replyToUserId : undefined,
    replyToUserName: typeof record.replyToUserName === 'string' ? record.replyToUserName : undefined,
    likeCount: typeof record.likeCount === 'number' ? record.likeCount : 0,
    replyCount: typeof record.replyCount === 'number' ? record.replyCount : undefined,
    isLiked: typeof record.isLiked === 'boolean' ? record.isLiked : false,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
    replies: Array.isArray(record.replies) ? record.replies.map((item) => normalizeCommunityComment(item)) : []
  }
}

export function normalizeCommunityPostPayload(input: unknown, defaults: { type: string; status: string }) {
  const record = asRecord(input)
  return {
    id: typeof record.id === 'string' ? record.id : '',
    userId: typeof record.userId === 'string' ? record.userId : '',
    userName: typeof record.userName === 'string' ? record.userName : '',
    userAvatar: resolveAvatarUrl(typeof record.userAvatar === 'string' ? record.userAvatar : ''),
    type: typeof record.type === 'string' && record.type ? record.type : defaults.type,
    title: typeof record.title === 'string' ? record.title : '',
    richContent: record.richContent ?? null,
    images: normalizeStringArray(record.images).map((image) => resolveImageUrl(image, '/static/场景推荐2.jpg')),
    tags: normalizeStringArray(record.tags),
    location: typeof record.location === 'string' ? record.location : '',
    viewCount: typeof record.viewCount === 'number' ? record.viewCount : 0,
    likeCount: typeof record.likeCount === 'number' ? record.likeCount : 0,
    commentCount: typeof record.commentCount === 'number' ? record.commentCount : 0,
    favoriteCount: typeof record.favoriteCount === 'number' ? record.favoriteCount : 0,
    isLiked: typeof record.isLiked === 'boolean' ? record.isLiked : false,
    isFavorited: typeof record.isFavorited === 'boolean' ? record.isFavorited : false,
    checkStatus: record.checkStatus, mediaStatus:record.mediaStatus,
    status: typeof record.status === 'string' && record.status ? record.status : defaults.status,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : ''
  }
}

export function normalizeCommunityUserProfile(input: unknown, defaults: { type: string; status: string }) {
  const record = asRecord(input)
  return {
    id: typeof record.id === 'string' ? record.id : '',
    userName: typeof record.userName === 'string' ? record.userName : '',
    avatar: resolveAvatarUrl(typeof record.avatar === 'string' ? record.avatar : ''),
    bio: typeof record.bio === 'string' ? record.bio : '',
    postCount: typeof record.postCount === 'number' ? record.postCount : 0,
    followerCount: typeof record.followerCount === 'number' ? record.followerCount : 0,
    followingCount: typeof record.followingCount === 'number' ? record.followingCount : 0,
    likeCount: typeof record.likeCount === 'number' ? record.likeCount : 0,
    isFollowing: typeof record.isFollowing === 'boolean' ? record.isFollowing : false,
    posts: Array.isArray(record.posts)
      ? record.posts.map((item) => normalizeCommunityPostPayload(item, defaults))
      : []
  }
}

export function normalizeCommunityPaginatedList(input: unknown, mapItem: (item: unknown) => unknown) {
  const record = asRecord(input)
  return {
    total: typeof record.total === 'number' ? record.total : 0,
    hasMore: typeof record.hasMore === 'boolean' ? record.hasMore : false,
    list: Array.isArray(record.list) ? record.list.map((item) => mapItem(item)) : []
  }
}

