<template>
  <view class="detail-page">
    <view v-if="loading" class="page-state">
      <u-loading-icon size="32" text="加载中..." />
    </view>

    <template v-else-if="post">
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
            v-if="canInteract && post.userId && !isSelfPost"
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
          indicator-active-color="#FF8A1F"
          :autoplay="false"
          :circular="true"
        >
          <swiper-item v-for="(image, index) in post.images" :key="image" @click="previewImage(index)">
            <image v-if="!failedImages.includes(image)" :src="image" class="swiper-image" mode="aspectFill" @error="markImageFailed(image)" />
            <view v-else class="page-state">图片暂不可用</view>
          </swiper-item>
        </swiper>
      </view>

      <view class="content-container">
        <view class="title-section">
          <text class="title">{{ post.title }}</text>
          <text v-if="post.status !== 'PUBLISHED'" class="stat-text">{{ getVisibilityLabel(post.status) }}</text>
        </view>

        <view class="article-content">
          <rich-text :nodes="formattedContent" class="rich-text"></rich-text>
        </view>

        <view v-if="post.tags.length > 0" class="tags-row">
          <view v-for="tag in post.tags" :key="tag" class="tag-chip"># {{ tag }}</view>
        </view>

        <view class="stats-row">
          <text class="stat-text">阅读 {{ post.viewCount }}</text>
          <text class="stat-text">点赞 {{ post.likeCount }}</text>
          <text class="stat-text">收藏 {{ post.favoriteCount }}</text>
        </view>
      </view>

      <view v-if="canInteract" class="comments-section">
        <view class="section-header">
          <text class="section-title">全部评论 ({{ post.commentCount }})</text>
        </view>

        <view v-if="comments.length > 0" class="comment-list">
          <view v-for="comment in comments" :key="comment.id" class="comment-item">
            <image :src="comment.userAvatar || defaultAvatar" class="comment-avatar" mode="aspectFill" />
            <view class="comment-body">
              <view class="comment-user-row">
                <text class="username">{{ comment.userName }}</text>
                <view class="like-action" :class="{ liked: comment.isLiked }" @click.stop="handleCommentLike(comment)">
                  <u-icon
                    :name="comment.isLiked ? 'heart-fill' : 'heart'"
                    size="14"
                    :color="comment.isLiked ? '#E07010' : '#8A8A8A'"
                  />
                  <text class="count">{{ comment.likeCount }}</text>
                </view>
              </view>
              <text class="comment-content">{{ comment.content }}</text>
              <view class="comment-footer">
                <text class="time">{{ formatTime(comment.createdAt) }}</text>
                <text class="reply-btn" @click="replyComment(comment)">回复</text>
              </view>

              <view v-if="comment.replies?.length" class="sub-comments">
                <view v-for="reply in comment.replies" :key="reply.id" class="sub-comment-item">
                  <text class="sub-text">
                    <text class="sub-user">{{ reply.userName }}</text>
                    <text v-if="reply.replyToUserName" class="reply-arrow"> 回复 </text>
                    <text v-if="reply.replyToUserName" class="sub-user">{{ reply.replyToUserName }}</text>
                    : {{ reply.content }}
                  </text>
                  <view class="like-action" :class="{ liked: reply.isLiked }" @click.stop="handleCommentLike(reply)">
                    <u-icon
                      :name="reply.isLiked ? 'heart-fill' : 'heart'"
                      size="14"
                      :color="reply.isLiked ? '#E07010' : '#8A8A8A'"
                    />
                    <text class="count">{{ reply.likeCount }}</text>
                  </view>
                </view>
              </view>
            </view>
          </view>
        </view>
        <view v-else class="empty-state">
          <text>暂无评论，来发表第一条评论吧</text>
        </view>
      </view>
    </template>
    <view v-else class="page-state">帖子暂不可见</view>

    <view v-if="canInteract && post" class="bottom-action-bar">
      <view class="input-box" @click="focusInput">
        <u-icon name="edit-pen" size="16" color="#666" />
        <text class="placeholder">说点什么...</text>
      </view>
      <view class="actions">
        <view class="action-btn" @click="handleShare">
          <u-icon name="share-fill" size="24" color="#055E6B" />
          <text class="count">分享</text>
        </view>
        <view class="action-btn" @click="handleLike">
          <u-icon :name="post.isLiked ? 'heart-fill' : 'heart'" size="24" :color="post.isLiked ? '#FF4D4F' : '#333'" />
          <text class="count">{{ post.likeCount || '点赞' }}</text>
        </view>
        <view class="action-btn" @click="handleFavorite">
          <u-icon :name="post.isFavorited ? 'star-fill' : 'star'" size="24" :color="post.isFavorited ? '#FF8A1F' : '#333'" />
          <text class="count">{{ post.favoriteCount || '收藏' }}</text>
        </view>
        <view class="action-btn" @click="focusInput">
          <u-icon name="chat" size="24" color="#055E6B" />
          <text class="count">{{ post.commentCount || '评论' }}</text>
        </view>
      </view>
    </view>

    <view v-if="showInput && canInteract" class="input-overlay" @click="closeInput">
      <view class="input-panel" @click.stop>
        <textarea
          v-model="commentInput"
          class="comment-textarea"
          :placeholder="replyTarget ? `回复 @${replyTarget.userName}` : '写评论...'"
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
import { onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
import {
  bindCommunityWechat,
  commentPost,
  isCommunityBindingRequired,
  favoritePost,
  followUser,
  getComments,
  getPostDetail,
  getUserProfile,
  likeComment,
  likePost,
  unfavoritePost,
  unfollowUser,
  unlikeComment,
  unlikePost,
  type Comment,
  type CommunityPost
} from '@/api/community'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { createCommentLikeState, readCommunityViewerKey } from '@/utils/community-comment-likes'
import { logger } from '@/utils/logger'
import { renderRichContent } from '@/utils/rich-content'

const defaultAvatar = '/static/default-avatar.png'

function createEmptyPost(): CommunityPost | null {
  return null
}

const postId = ref('')
const loading = ref(true)
const showInput = ref(false)
const submittingComment = ref(false)
const commentInput = ref('')
const isFollowing = ref(false)
const post = ref(createEmptyPost())
const comments = ref<Comment[]>([])
const failedImages = ref<string[]>([])
const canInteract = computed(() => post.value?.status === 'PUBLISHED' && !loading.value)
let refreshRevision = 0
const replyTarget = ref<Comment | null>(null)
const likes = createCommentLikeState({
  viewer: readCommunityViewerKey,
  postId: () => postId.value,
  comments: () => comments.value,
  like: likeComment,
  unlike: unlikeComment
})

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

const isSelfPost = computed(() => currentUserId.value !== '' && currentUserId.value === post.value?.userId)

const formattedContent = computed(() => renderRichContent(post.value?.richContent ?? null)
  .replace(/<img\b[^>]*>|<video\b[^>]*>[\s\S]*?<\/video>/gi, ''))

function getVisibilityLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: '内容审核中，通过后自动公开',
    REJECTED: '内容未通过审核',
    HIDDEN: '内容已下架'
  }
  return labels[status] || '内容未公开'
}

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

async function loadPost(revision: number) {
  const current = likes.capture()
  const detail = await getPostDetail(postId.value)
  if (!current() || revision !== refreshRevision) {
    releaseImages(detail.images.filter((image) => !post.value?.images.includes(image)))
    return
  }
  releaseImages((post.value?.images || []).filter((image) => !detail.images.includes(image)))
  failedImages.value = []
  post.value = detail
  if (detail.status !== 'PUBLISHED') {
    comments.value = []
    closeInput()
    commentInput.value = ''
    isFollowing.value = false
    return
  }

  if (detail.userId) {
    try {
      const profile = await getUserProfile(detail.userId)
      if (!current() || revision !== refreshRevision) return
      isFollowing.value = profile.isFollowing
    } catch (error) {
      if (!current() || revision !== refreshRevision) return
      logger.error('加载作者资料失败', error)
      isFollowing.value = false
    }
  }
}

async function loadComments() {
  const current = likes.capture()
  const revision = refreshRevision
  const accept = likes.beginLoad()
  try {
    const response = await getComments(postId.value, { page: 1, pageSize: 20 })
    if (current() && revision === refreshRevision && post.value?.status === 'PUBLISHED' && accept(response.list)) {
      comments.value = response.list
    }
  } catch (error) {
    if (!current() || revision !== refreshRevision) return
    logger.error('加载社区评论失败', error)
    uni.showToast({ title: '评论列表暂无法刷新', icon: 'none' })
  }
}

async function refreshPage() {
  if (!postId.value) {
    return
  }

  const current = likes.capture()
  const revision = ++refreshRevision
  loading.value = true
  setShareMenu(false)
  try {
    await loadPost(revision)
    if (current() && revision === refreshRevision && post.value?.status === 'PUBLISHED') {
      await loadComments()
    }
  } catch (error) {
    if (!current() || revision !== refreshRevision) return
    clearPost()
    logger.error('加载社区详情失败', error)
    uni.showModal({
      title: '加载失败',
      content: '帖子详情加载失败，请稍后重试',
      showCancel: true,
      confirmText: '重试',
      cancelText: '返回',
      success: (res) => {
        if (!current() || revision !== refreshRevision) return
        if (res.confirm) {
          refreshPage()
        } else {
          uni.navigateBack()
        }
      }
    })
  } finally {
    if (current() && revision === refreshRevision) {
      loading.value = false
      setShareMenu(canInteract.value)
    }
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
    return '刚刚'
  }

  if (diff < hour) {
    return `${Math.max(1, Math.floor(diff / minute))} 分钟前`
  }

  if (diff < day) {
    return `${Math.floor(diff / hour)} 小时前`
  }

  if (diff < 7 * day) {
    return `${Math.floor(diff / day)} 天前`
  }

  return `${date.getMonth() + 1}-${date.getDate()}`
}

function releaseImages(images: string[]) {
  for (const image of new Set(images)) {
    if (image.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL?.(image)
  }
}

function markImageFailed(image: string) {
  if (post.value?.images.includes(image) && !failedImages.value.includes(image)) failedImages.value.push(image)
}

function previewImage(index: number) {
  if (loading.value || !post.value) return
  const current = post.value.images[index]
  const urls = post.value.images.filter((image) => !failedImages.value.includes(image))
  if (!current || !urls.includes(current)) return
  uni.previewImage({ urls, current, fail: () => uni.showToast({ title: '图片暂不可用', icon: 'none' }) })
}

function viewUserProfile() {
  if (!canInteract.value || !post.value?.userId) {
    return
  }

  uni.navigateTo({
    url: `/pages/community-sub/user?id=${post.value.userId}`
  })
}

async function handleFollow() {
  const userId = post.value?.userId
  if (!canInteract.value || !userId || isSelfPost.value || !ensureLogin()) {
    return
  }

  const current = likes.capture()
  try {
    const result = isFollowing.value ? await unfollowUser(userId) : await followUser(userId)
    if (!current()) return
    isFollowing.value = result.isFollowing
    uni.showToast({
      title: result.isFollowing ? '已关注' : '已取消关注',
      icon: 'success'
    })
  } catch (error) {
    if (!current()) return
    logger.error('关注操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

async function handleLike() {
  if (!canInteract.value || !post.value || !postId.value || !ensureLogin()) {
    return
  }

  const current = likes.capture()
  try {
    const result = post.value.isLiked ? await unlikePost(postId.value) : await likePost(postId.value)
    if (!current() || post.value?.status !== 'PUBLISHED') return
    post.value.isLiked = result.isLiked
    post.value.likeCount = result.likeCount
  } catch (error) {
    if (!current()) return
    logger.error('点赞操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

async function handleFavorite() {
  if (!canInteract.value || !post.value || !postId.value || !ensureLogin()) {
    return
  }

  const current = likes.capture()
  try {
    const result = post.value.isFavorited ? await unfavoritePost(postId.value) : await favoritePost(postId.value)
    if (!current() || post.value?.status !== 'PUBLISHED') return
    post.value.isFavorited = result.isFavorited
    post.value.favoriteCount = result.favoriteCount
  } catch (error) {
    if (!current()) return
    logger.error('收藏操作失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

function focusInput() {
  if (!canInteract.value || !ensureLogin()) {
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
  if (!canInteract.value || !comments.value.includes(comment) || !ensureLogin()) {
    return
  }

  replyTarget.value = comment
  showInput.value = true
}

async function handleCommentLike(item: Comment) {
  if (!canInteract.value || !ensureLogin()) {
    return
  }

  const current = likes.capture()
  try {
    await likes.toggle(item)
  } catch {
    if (!current()) return
    uni.showToast({
      title: '评论点赞操作失败，请重试',
      icon: 'none'
    })
  }
}

async function sendComment() {
  const content = commentInput.value.trim()
  if (!canInteract.value || submittingComment.value || !content || !post.value || !postId.value || !ensureLogin()) {
    return
  }

  const current = likes.capture()
  submittingComment.value = true
  try {
    const result = await commentPost(postId.value, {
      content,
      replyToId: replyTarget.value?.id,
      replyToUserId: replyTarget.value?.userId
    })
    if (!current() || post.value?.status !== 'PUBLISHED') return

    if (result.status !== 'PUBLISHED') {
      if (result.status === 'PENDING') {
        commentInput.value = ''
        closeInput()
      }
      uni.showToast({
        title: result.status === 'PENDING' ? '评论审核中，通过后自动公开' : '评论未通过审核',
        icon: 'none'
      })
      return
    }

    commentInput.value = ''
    showInput.value = false
    replyTarget.value = null
    post.value.commentCount += 1
    uni.showToast({
      title: '评论已公开',
      icon: 'success'
    })
    await loadComments()
  } catch (error) {
    if (!current()) return
    if (isCommunityBindingRequired(error)) {
      const confirmed = await new Promise<boolean>((resolve) => {
        uni.showModal({
          title: '绑定微信账号',
          content: '请先绑定当前小程序微信账号',
          success: ({ confirm }) => resolve(confirm),
          fail: () => resolve(false)
        })
      })
      if (!confirmed || !current() || !canInteract.value) return
      try {
        await bindCommunityWechat()
        if (current() && canInteract.value) uni.showToast({ title: '绑定成功，请重新提交', icon: 'none' })
      } catch {
        if (current() && canInteract.value) uni.showToast({ title: '绑定失败，请重试', icon: 'none' })
      }
      return
    }
    logger.error('发表评论失败', error)
    uni.showToast({
      title: '评论失败',
      icon: 'none'
    })
  } finally {
    if (current()) submittingComment.value = false
  }
}

function setShareMenu(visible: boolean) {
  if (visible) uni.showShareMenu?.({ menus: ['shareAppMessage'] })
  else {
    const menus = ['shareAppMessage', 'shareTimeline']
    const options = { menus, hideShareItems: menus }
    uni.hideShareMenu?.(options)
  }
}

function handleShare() {
  if (!canInteract.value) return
  uni.showToast({
    title: '请使用右上角分享',
    icon: 'none'
  })
}

onShareAppMessage(() => {
  if (!canInteract.value || !post.value) return { title: '叨叨房车社区', path: '/pages/community/index' }
  return {
    title: post.value.title,
    path: `/pages/community-sub/detail?id=${encodeURIComponent(postId.value)}`
  }
})

let unloaded = false

function clearPost() {
  releaseImages(post.value?.images || [])
  failedImages.value = []
  comments.value = []
  closeInput()
  commentInput.value = ''
  submittingComment.value = false
  post.value = createEmptyPost()
  isFollowing.value = false
  setShareMenu(false)
}

function handleSessionCleared() {
  if (unloaded || !likes.syncViewer()) return
  clearPost()
  if (postId.value) void refreshPage()
}

uni.$on(AUTH_SESSION_CLEARED_EVENT, handleSessionCleared)
onShow(() => {
  if (likes.syncViewer()) clearPost()
  if (postId.value) void refreshPage()
})
onUnload(() => {
  unloaded = true
  uni.$off(AUTH_SESSION_CLEARED_EVENT, handleSessionCleared)
  likes.dispose()
  clearPost()
})

onLoad((options) => {
  setShareMenu(false)
  postId.value = typeof options?.id === 'string' ? options.id : ''

  if (!postId.value) {
    uni.showToast({
      title: '缺少帖子 ID',
      icon: 'none'
    })
    const current = likes.capture()
    setTimeout(() => {
      if (current()) uni.navigateBack()
    }, 800)
    return
  }

})
</script>

<style lang="scss" scoped>
.detail-page {
  background-color: $uni-bg-color;
  min-height: 100vh;
  padding-bottom: 120rpx;
}

.page-state {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.header-section,
.content-container,
.comments-section {
  background-color: $uni-bg-color-card;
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
  color: var(--dd-action-primary-text);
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
.follow-btn:not([disabled]):hover,
.follow-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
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
  color: $uni-color-secondary;
  background-color: $dd-teal-100;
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
  margin-top: $uni-spacing-sm;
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
  color: $uni-text-color-placeholder;

  &.liked {
    color: $dd-orange-700;
  }
}

.like-action .count {
  font-size: $uni-font-size-xs;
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
  color: $uni-color-secondary;
  font-weight: 500;
}

.sub-comments {
  background-color: $uni-bg-color-grey;
  padding: $uni-spacing-md;
  border-radius: $uni-radius-xs;
}

.sub-comment-item {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $uni-spacing-sm;
  font-size: $uni-font-size-sm;
  line-height: 1.6;
  margin-bottom: $uni-spacing-xs;

  &:last-child {
    margin-bottom: 0;
  }
}

.sub-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.sub-comment-item .like-action {
  flex-shrink: 0;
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
  color: var(--dd-action-primary-text);
  font-size: $uni-font-size-base;
  padding: 0 40rpx;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: $uni-radius-btn;
  margin: 0;

  &[disabled] {
    opacity: 0.6;
  }

  &::after {
    border: none;
  }
}
.send-btn:not([disabled]):hover,
.send-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
