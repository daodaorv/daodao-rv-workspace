<template>
  <view class="detail-page">
    <view v-if="loading" class="page-state">
      <u-loading-icon size="32" text="加载中..." />
    </view>

    <template v-else>
      <view class="header-section">
        <view class="author-row" @click="viewUserProfile">
          <image :src="post.userAvatar || defaultAvatar" class="avatar" mode="aspectFill" />
          <view class="author-info">
              <text class="author-name">{{ post.userName || '匿名用户' }}</text>
            <view class="meta-row">
              <text class="publish-time">{{ formatTime(post.createdAt) }}</text>
              <text v-if="post.location" class="separator">·</text>
              <text v-if="post.location" class="map">{{ post.location }}</text>
            </view>
          </view>
          <button
            v-if="post.userId && !isSelfPost"
            class="follow-btn"
            :class="{ following: isFollowing }"
            @click.stop="handleFollow"
          >
            {{ isFollowing ? '已关注' : '关注' }}
          </button>
        </view>
      </view>

      <view v-if="post.images.length > 0" class="media-section">
        <swiper
          class="image-swiper"
          :indicator-dots="post.images.length > 1"
          indicator-active-color="#FF9F29"
          :autoplay="false"
          :circular="true"
        >
          <swiper-item v-for="(image, index) in post.images" :key="image" @click="previewImage(index)">
            <image :src="image" class="swiper-image" mode="aspectFill" />
          </swiper-item>
        </swiper>
      </view>

      <view class="content-container">
        <view class="title-section">
          <text class="title">{{ post.title }}</text>
        </view>

        <view class="article-content">
          <rich-text :nodes="formattedContent" class="rich-text"></rich-text>
        </view>

        <view v-if="post.tags.length > 0" class="tags-row">
          <view v-for="tag in post.tags" :key="tag" class="tag-chip"># {{ tag }}</view>
        </view>

        <view class="stats-row">
          <text class="stat-text">闃呰 {{ post.viewCount }}</text>
          <text class="stat-text">鐐硅禐 {{ post.likeCount }}</text>
          <text class="stat-text">鏀惰棌 {{ post.favoriteCount }}</text>
        </view>
      </view>

      <view class="comments-section">
        <view class="section-header">
          <text class="section-title">鍏ㄩ儴璇勮 ({{ post.commentCount }})</text>
        </view>

        <view v-if="comments.length > 0" class="comment-list">
          <view v-for="comment in comments" :key="comment.id" class="comment-item">
            <image :src="comment.userAvatar || defaultAvatar" class="comment-avatar" mode="aspectFill" />
            <view class="comment-body">
              <view class="comment-user-row">
                <text class="username">{{ comment.userName }}</text>
                <view class="like-action comment-like-unavailable" @click="showCommentLikeUnavailable">
                  <u-icon
                    name="heart"
                    size="14"
                    color="#bbb"
                  />
                  <text class="count" v-if="comment.likeCount > 0">{{ comment.likeCount }}</text>
                </view>
              </view>
              <text class="comment-content">{{ comment.content }}</text>
              <view class="comment-footer">
                <text class="time">{{ formatTime(comment.createdAt) }}</text>
                <text class="reply-btn" @click="replyComment(comment)">鍥炲</text>
              </view>

              <view v-if="comment.replies?.length" class="sub-comments">
                <view v-for="reply in comment.replies" :key="reply.id" class="sub-comment-item">
                  <text class="sub-text">
                    <text class="sub-user">{{ reply.userName }}</text>
                    <text v-if="reply.replyToUserName" class="reply-arrow"> 鍥炲 </text>
                    <text v-if="reply.replyToUserName" class="sub-user">{{ reply.replyToUserName }}</text>
                    : {{ reply.content }}
                  </text>
                </view>
              </view>
            </view>
          </view>
        </view>
        <view v-else class="empty-state">
          <text>鏆傛棤璇勮锛屾潵鍙戣〃绗竴鏉¤瘎璁哄惂</text>
        </view>
      </view>
    </template>

    <view class="bottom-action-bar">
      <view class="input-box" @click="focusInput">
        <u-icon name="edit-pen" size="16" color="#666" />
        <text class="placeholder">璇寸偣浠€涔?..</text>
      </view>
      <view class="actions">
        <view class="action-btn" @click="handleShare">
          <u-icon name="share-fill" size="24" color="#333" />
          <text class="count">鍒嗕韩</text>
        </view>
        <view class="action-btn" @click="handleLike">
          <u-icon :name="post.isLiked ? 'heart-fill' : 'heart'" size="24" :color="post.isLiked ? '#FF4D4F' : '#333'" />
          <text class="count">{{ post.likeCount || '鐐硅禐' }}</text>
        </view>
        <view class="action-btn" @click="handleFavorite">
          <u-icon :name="post.isFavorited ? 'star-fill' : 'star'" size="24" :color="post.isFavorited ? '#FF9F29' : '#333'" />
          <text class="count">{{ post.favoriteCount || '鏀惰棌' }}</text>
        </view>
        <view class="action-btn" @click="focusInput">
          <u-icon name="chat" size="24" color="#333" />
          <text class="count">{{ post.commentCount || '璇勮' }}</text>
        </view>
      </view>
    </view>

    <view v-if="showInput" class="input-overlay" @click="closeInput">
      <view class="input-panel" @click.stop>
        <textarea
          v-model="commentInput"
          class="comment-textarea"
          :placeholder="replyTarget ? `鍥炲 @${replyTarget.userName}` : '鍐欒瘎璁?..'"
          :focus="showInput"
          cursor-spacing="20"
        />
        <view class="panel-footer">
          <button class="send-btn" :disabled="submittingComment" @click="sendComment">
            {{ submittingComment ? '发送中...' : '发送' }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'
import {
  commentPost,
  favoritePost,
  followUser,
  getComments,
  getPostDetail,
  getUserProfile,
  likePost,
  unfavoritePost,
  unfollowUser,
  unlikePost,
  type Comment,
  type CommunityPost,
  PostStatus,
  PostType
} from '@/api/community'
import { logger } from '@/utils/logger'

const defaultAvatar = '/static/default-avatar.png'

function createEmptyPost(): CommunityPost {
  return {
    id: '',
    userId: '',
    userName: '',
    userAvatar: '',
    type: PostType.GUIDE,
    title: '',
    content: '',
    images: [],
    tags: [],
    location: '',
    viewCount: 0,
    likeCount: 0,
    commentCount: 0,
    favoriteCount: 0,
    isLiked: false,
    isFavorited: false,
    status: PostStatus.PUBLISHED,
    createdAt: ''
  }
}

const postId = ref('')
const loading = ref(true)
const showInput = ref(false)
const submittingComment = ref(false)
const commentInput = ref('')
const isFollowing = ref(false)
const post = ref<CommunityPost>(createEmptyPost())
const comments = ref<Comment[]>([])
const replyTarget = ref<Comment | null>(null)

const currentUserId = computed(() => {
  const raw = uni.getStorageSync('userInfo')
  if (!raw) {
    return ''
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as { id?: string; userId?: string }
      return parsed.id || parsed.userId || ''
    } catch {
      return ''
    }
  }

  const parsed = raw as { id?: string; userId?: string }
  return parsed.id || parsed.userId || ''
})

const isSelfPost = computed(() => currentUserId.value !== '' && currentUserId.value === post.value.userId)

const formattedContent = computed(() => {
  const escaped = (post.value.content || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>')

  return `<div style="font-size: 16px; line-height: 1.8; color: #333;">${escaped}</div>`
})

function getDetailRedirectUrl() {
  return `/pages/community-sub/detail?id=${postId.value}`
}

function ensureLogin() {
  const token = uni.getStorageSync('token')
  if (typeof token === 'string' && token) {
    return true
  }

  uni.navigateTo({
    url: `/pages/auth/login?redirect=${encodeURIComponent(getDetailRedirectUrl())}`
  })
  return false
}

async function loadPost() {
  post.value = await getPostDetail(postId.value)

  if (post.value.userId) {
    try {
      const profile = await getUserProfile(post.value.userId)
      isFollowing.value = profile.isFollowing
    } catch (error) {
      logger.error('加载作者资料失败', error)
      isFollowing.value = false
    }
  }
}

async function loadComments() {
  const response = await getComments(postId.value, { page: 1, pageSize: 20 })
  comments.value = Array.isArray(response.list) ? response.list : []
}

async function refreshPage() {
  if (!postId.value) {
    return
  }

  loading.value = true
  try {
    await Promise.all([loadPost(), loadComments()])
  } catch (error) {
    logger.error('加载社区详情失败', error)
    uni.showModal({
      title: '加载失败',
      content: '帖子详情加载失败，请稍后重试',
      showCancel: true,
      confirmText: '重试',
      cancelText: '返回',
      success: (res) => {
        if (res.confirm) {
          refreshPage()
        } else {
          uni.navigateBack()
        }
      }
    })
  } finally {
    loading.value = false
  }
}

function formatTime(time: string) {
  if (!time) {
    return ''
  }

  const date = new Date(time)
  const now = Date.now()
  const diff = now - date.getTime()
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour

  if (diff < minute) {
    return '鍒氬垰'
  }

  if (diff < hour) {
    return `${Math.max(1, Math.floor(diff / minute))} 分钟前`
  }

  if (diff < day) {
    return `${Math.floor(diff / hour)} 小时前`
  }

  if (diff < 7 * day) {
    return `${Math.floor(diff / day)} 澶╁墠`
  }

  return `${date.getMonth() + 1}-${date.getDate()}`
}

function previewImage(index: number) {
  uni.previewImage({
    urls: post.value.images,
    current: index
  })
}

function viewUserProfile() {
  if (!post.value.userId) {
    return
  }

  uni.navigateTo({
    url: `/pages/community-sub/user?id=${post.value.userId}`
  })
}

async function handleFollow() {
  if (!post.value.userId || isSelfPost.value || !ensureLogin()) {
    return
  }

  try {
    const result = isFollowing.value ? await unfollowUser(post.value.userId) : await followUser(post.value.userId)
    isFollowing.value = result.isFollowing
    uni.showToast({
      title: result.isFollowing ? '已关注' : '已取消关注',
      icon: 'success'
    })
  } catch (error) {
    logger.error('关注操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

async function handleLike() {
  if (!postId.value || !ensureLogin()) {
    return
  }

  try {
    const result = post.value.isLiked ? await unlikePost(postId.value) : await likePost(postId.value)
    post.value.isLiked = result.isLiked
    post.value.likeCount = result.likeCount
  } catch (error) {
    logger.error('点赞操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

async function handleFavorite() {
  if (!postId.value || !ensureLogin()) {
    return
  }

  try {
    const result = post.value.isFavorited ? await unfavoritePost(postId.value) : await favoritePost(postId.value)
    post.value.isFavorited = result.isFavorited
    post.value.favoriteCount = result.favoriteCount
  } catch (error) {
    logger.error('收藏操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

function focusInput() {
  if (!ensureLogin()) {
    return
  }

  replyTarget.value = null
  showInput.value = true
}

function closeInput() {
  showInput.value = false
  replyTarget.value = null
}

function replyComment(comment: Comment) {
  if (!ensureLogin()) {
    return
  }

  replyTarget.value = comment
  showInput.value = true
}

function showCommentLikeUnavailable() {
  uni.showModal({
    title: '功能暂不可用',
    content: '后端暂未提供评论点赞接口，小程序不会伪造本地点赞成功态。',
    showCancel: false,
    confirmText: '知道了'
  })
}

async function sendComment() {
  const content = commentInput.value.trim()
  if (!content || !postId.value || !ensureLogin()) {
    return
  }

  submittingComment.value = true
  try {
    await commentPost(postId.value, {
      content,
      replyToId: replyTarget.value?.id,
      replyToUserId: replyTarget.value?.userId
    })

    commentInput.value = ''
    showInput.value = false
    replyTarget.value = null
    post.value.commentCount += 1
    await loadComments()

    uni.showToast({
      title: '评论成功',
      icon: 'success'
    })
  } catch (error) {
    logger.error('发表评论失败', error)
    uni.showToast({
      title: '评论失败',
      icon: 'none'
    })
  } finally {
    submittingComment.value = false
  }
}

function handleShare() {
  uni.showToast({
    title: '请使用右上角分享',
    icon: 'none'
  })
}

onShareAppMessage(() => ({
  title: post.value.title || '社区详情',
  path: `/pages/community-sub/detail?id=${postId.value}`,
  imageUrl: post.value.images[0] || undefined
}))

onLoad((options) => {
  postId.value = typeof options?.id === 'string' ? options.id : ''

  if (!postId.value) {
    uni.showToast({
      title: '缂哄皯甯栧瓙 ID',
      icon: 'none'
    })
    setTimeout(() => uni.navigateBack(), 800)
    return
  }

  refreshPage()
})
</script>

<style lang="scss" scoped>
.detail-page {
  background-color: $uni-bg-color-card;
  min-height: 100vh;
  padding-bottom: 120rpx;
}

.page-state {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.header-section {
  padding: $uni-spacing-md $uni-spacing-lg;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.author-row {
  display: flex;
  align-items: center;
  width: 100%;
}

.avatar {
  width: 80rpx;
  height: 80rpx;
  border-radius: $uni-radius-circle;
  margin-right: $uni-spacing-md;
  border: 1rpx solid $uni-border-color-light;
}

.author-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.author-name {
  font-size: $uni-font-size-md;
  font-weight: 600;
  color: $uni-text-color;
  margin-bottom: 4rpx;
}

.meta-row {
  display: flex;
  align-items: center;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.separator {
  margin: 0 $uni-spacing-xs;
}

.follow-btn {
  padding: $uni-spacing-xs $uni-spacing-lg;
  border-radius: $uni-radius-btn;
  font-size: $uni-font-size-sm;
  font-weight: 500;
  background-color: $uni-color-primary;
  color: $uni-text-color-inverse;
  line-height: 1.2;

  &.following {
    background-color: $uni-bg-color-grey;
    color: $uni-text-color-placeholder;
    border: 1rpx solid $uni-border-color-light;
  }

  &::after {
    border: none;
  }
}

.media-section {
  width: 100%;
  height: 500rpx;
  background-color: $uni-bg-color-grey;
}

.image-swiper,
.swiper-image {
  width: 100%;
  height: 100%;
}

.content-container {
  padding: $uni-spacing-lg;
}

.title-section {
  margin-bottom: $uni-spacing-md;
}

.title {
  font-size: 40rpx;
  font-weight: bold;
  color: $uni-text-color;
  line-height: 1.4;
}

.article-content {
  margin-bottom: $uni-spacing-lg;
}

.tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: $uni-spacing-md;
  margin-bottom: $uni-spacing-md;
}

.tag-chip {
  font-size: $uni-font-size-sm;
  color: #576b95;
  background-color: rgba(87, 107, 149, 0.1);
  padding: $uni-spacing-xs $uni-spacing-md;
  border-radius: $uni-radius-xs;
}

.stats-row {
  display: flex;
  gap: $uni-spacing-lg;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
  margin-top: $uni-spacing-lg;
  padding-bottom: $uni-spacing-lg;
  border-bottom: 1rpx solid $uni-border-color-light;
}

.comments-section {
  padding: 0 $uni-spacing-lg;
}

.section-header {
  padding: $uni-spacing-lg 0;
}

.section-title {
  font-size: $uni-font-size-md;
  font-weight: 600;
  color: $uni-text-color;
}

.comment-item {
  display: flex;
  margin-bottom: 40rpx;
}

.comment-avatar {
  width: 64rpx;
  height: 64rpx;
  border-radius: $uni-radius-circle;
  margin-right: $uni-spacing-md;
  flex-shrink: 0;
}

.comment-body {
  flex: 1;
}

.comment-user-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: $uni-spacing-xs;
}

.username {
  font-size: $uni-font-size-sm;
  color: $uni-text-color-secondary;
  font-weight: 500;
}

.like-action {
  display: flex;
  align-items: center;
  gap: 4rpx;
}

.comment-like-unavailable {
  opacity: 0.6;
}

.like-action .count {
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.comment-content {
  font-size: $uni-font-size-base;
  color: $uni-text-color;
  line-height: 1.6;
  display: block;
  margin-bottom: $uni-spacing-sm;
}

.comment-footer {
  display: flex;
  align-items: center;
  gap: $uni-spacing-md;
  margin-bottom: $uni-spacing-md;
}

.time {
  font-size: $uni-font-size-xs;
  color: $uni-border-color;
}

.reply-btn {
  font-size: $uni-font-size-xs;
  color: #576b95;
  font-weight: 500;
}

.sub-comments {
  background-color: $uni-bg-color-grey;
  padding: $uni-spacing-md;
  border-radius: $uni-radius-xs;
}

.sub-comment-item {
  font-size: $uni-font-size-sm;
  line-height: 1.6;
  margin-bottom: $uni-spacing-xs;

  &:last-child {
    margin-bottom: 0;
  }
}

.sub-user {
  color: $uni-text-color-secondary;
  font-weight: 500;
}

.reply-arrow {
  color: $uni-text-color-placeholder;
  margin: 0 4rpx;
}

.empty-state {
  padding: 60rpx 0;
  text-align: center;
  color: $uni-text-color-placeholder;
  font-size: $uni-font-size-sm;
}

.bottom-action-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: 100rpx;
  background-color: $uni-bg-color-card;
  border-top: 1rpx solid $uni-border-color-light;
  display: flex;
  align-items: center;
  padding: 0 $uni-spacing-lg;
  z-index: 100;
  padding-bottom: env(safe-area-inset-bottom);
}

.input-box {
  flex: 1;
  height: 72rpx;
  background-color: $uni-bg-color-grey;
  border-radius: $uni-radius-btn;
  display: flex;
  align-items: center;
  padding: 0 $uni-spacing-md;
  margin-right: $uni-spacing-lg;
}

.placeholder {
  font-size: $uni-font-size-base;
  color: $uni-text-color-placeholder;
  margin-left: $uni-spacing-sm;
}

.actions {
  display: flex;
  align-items: center;
  gap: 40rpx;
}

.action-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
}

.action-btn .count {
  position: absolute;
  top: -8rpx;
  right: -10rpx;
  font-size: $uni-font-size-xs;
  color: $uni-text-color-secondary;
  background-color: $uni-bg-color-card;
  padding: 0 4rpx;
}

.input-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.5);
  z-index: 999;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.input-panel {
  background-color: $uni-bg-color-card;
  padding: $uni-spacing-lg;
  padding-bottom: calc(#{$uni-spacing-lg} + env(safe-area-inset-bottom));
  border-radius: $uni-radius-lg $uni-radius-lg 0 0;
}

.comment-textarea {
  width: 100%;
  height: 200rpx;
  background-color: $uni-bg-color-grey;
  border-radius: $uni-radius-sm;
  padding: $uni-spacing-md;
  font-size: $uni-font-size-base;
  margin-bottom: $uni-spacing-md;
  box-sizing: border-box;
}

.panel-footer {
  display: flex;
  justify-content: flex-end;
}

.send-btn {
  background-color: $uni-color-primary;
  color: $uni-text-color-inverse;
  font-size: $uni-font-size-base;
  padding: 0 40rpx;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: $uni-radius-btn;
  margin: 0;

  &[disabled] {
    opacity: 0.6;
  }

  &::after {
    border: none;
  }
}
</style>
