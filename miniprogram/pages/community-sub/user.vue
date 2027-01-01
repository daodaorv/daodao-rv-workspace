<template>
  <view class="user-page">
    <view v-if="loading" class="page-state">
      <u-loading-icon size="32" text="加载中..." />
    </view>

    <template v-else-if="userProfile.id">
      <view class="user-card">
        <image :src="userProfile.avatar || defaultAvatar" class="avatar" mode="aspectFill" />
        <text class="username">{{ userProfile.userName || '匿名用户' }}</text>
        <text v-if="userProfile.bio" class="bio">{{ userProfile.bio }}</text>

        <view class="stats">
          <view class="stat-item">
            <text class="stat-value">{{ userProfile.postCount }}</text>
            <text class="stat-label">内容</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ userProfile.followerCount }}</text>
            <text class="stat-label">粉丝</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ userProfile.followingCount }}</text>
            <text class="stat-label">关注</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ userProfile.likeCount }}</text>
            <text class="stat-label">获赞</text>
          </view>
        </view>

        <button
          v-if="!isSelfProfile"
          class="follow-btn"
          :class="{ following: userProfile.isFollowing }"
          @click="handleFollow"
        >
          {{ userProfile.isFollowing ? '已关注' : '关注' }}
        </button>
      </view>

      <view class="content-section">
        <view v-if="userProfile.posts.length > 0" class="post-list">
          <view v-for="post in userProfile.posts" :key="post.id" class="post-item" @click="viewPost(post.id)">
            <image
              v-if="post.images.length && !failedCovers.includes(post.images[0])"
              :src="post.images[0]"
              class="post-cover"
              mode="aspectFill"
              @error="markCoverFailed(post.images[0])"
            />
            <view v-else-if="post.images.length" class="post-cover cover-placeholder">图片暂不可用</view>
            <view class="post-info">
              <view class="post-header">
                <view class="type-tag">{{ getTypeLabel(post.type) }}</view>
                <view v-if="post.status !== 'PUBLISHED'" class="type-tag">{{ statusLabel(post.status) }}</view>
              </view>
              <text class="post-title">{{ post.title }}</text>
              <view class="post-meta">
                <view class="meta-item">
                  <u-icon name="thumb-up" size="14" color="#999999" />
                  <text class="meta-text">{{ post.likeCount }}</text>
                </view>
                <view class="meta-item">
                  <u-icon name="chat" size="14" color="#999999" />
                  <text class="meta-text">{{ post.commentCount }}</text>
                </view>
                <text class="meta-time">{{ formatTime(post.createdAt) }}</text>
              </view>
            </view>
          </view>
        </view>

        <view v-else class="empty-state">
          <u-icon name="edit-pen" size="64" color="#CCCCCC" />
          <text class="empty-text">暂无发布内容</text>
        </view>
      </view>
    </template>
    <view v-else class="page-state">用户主页暂不可用</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { followUser, getUserProfile, unfollowUser, type UserProfile } from '@/api/community'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { readCommunityViewerKey } from '@/utils/community-comment-likes'
import { logger } from '@/utils/logger'

const defaultAvatar = '/static/default-avatar.png'

const userId = ref('')
const loading = ref(true)

const emptyProfile = (): UserProfile => ({
  id: '',
  userName: '',
  avatar: '',
  bio: '',
  postCount: 0,
  followerCount: 0,
  followingCount: 0,
  likeCount: 0,
  isFollowing: false,
  posts: []
})

const userProfile = ref(emptyProfile())
const failedCovers = ref<string[]>([])
const viewer = ref(readCommunityViewerKey())
let revision = 0
let unloaded = false
const currentUserId = computed(() => viewer.value ? (JSON.parse(viewer.value) as [string, string])[1] : '')
const isSelfProfile = computed(() => userProfile.value.id !== '' && userProfile.value.id === currentUserId.value)

function clearProfile() {
  userProfile.value = emptyProfile()
  failedCovers.value = []
}

function syncViewer() {
  const next = readCommunityViewerKey()
  if (viewer.value === next) return
  viewer.value = next
  revision++
  clearProfile()
}

function capture() {
  const generation = revision
  const actor = viewer.value
  return () => !unloaded && generation === revision && actor === readCommunityViewerKey()
}

function statusLabel(status: string) {
  const labels: Record<string, string> = { PENDING: '审核中', REJECTED: '未通过', HIDDEN: '已下架' }
  return labels[status] || '未公开'
}

function markCoverFailed(url: string) {
  if (!failedCovers.value.includes(url)) failedCovers.value.push(url)
}

function ensureLogin() {
  const token = uni.getStorageSync('token')
  if (typeof token === 'string' && token) {
    return true
  }

  uni.navigateTo({
    url: `/pages/auth/login?redirect=${encodeURIComponent(`/pages/community-sub/user?id=${userId.value}`)}`
  })
  return false
}

function getTypeLabel(type: string) {
  const typeMap: Record<string, string> = {
    GUIDE: '攻略',
    EXPERIENCE: '体验',
    ACTIVITY: '活动',
    QA: '问答'
  }

  return typeMap[type] || '内容'
}

function formatTime(time: string) {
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

async function loadUserProfile() {
  if (!userId.value || unloaded) return
  syncViewer()
  revision++
  const current = capture()
  loading.value = true
  try {
    const profile = await getUserProfile(userId.value)
    if (!current()) return
    failedCovers.value = []
    userProfile.value = {
      ...profile,
      posts: profile.posts.filter((post) => post.status === 'PUBLISHED' || profile.id === currentUserId.value)
    }
  } catch (error) {
    if (!current()) return
    clearProfile()
    logger.error('加载用户主页失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  } finally {
    if (current()) loading.value = false
  }
}

async function handleFollow() {
  if (viewer.value !== readCommunityViewerKey() || !userProfile.value.id || isSelfProfile.value || !ensureLogin()) {
    return
  }

  const current = capture()
  try {
    const result = userProfile.value.isFollowing
      ? await unfollowUser(userProfile.value.id)
      : await followUser(userProfile.value.id)

    if (!current()) return
    userProfile.value.isFollowing = result.isFollowing
    userProfile.value.followerCount = result.followerCount
  } catch (error) {
    if (!current()) return
    logger.error('关注用户失败', error)
    uni.showToast({
      title: '操作失败',
      icon: 'none'
    })
  }
}

function viewPost(postId: string) {
  if (viewer.value !== readCommunityViewerKey() || !userProfile.value.posts.some(({ id }) => id === postId)) return
  uni.navigateTo({
    url: `/pages/community-sub/detail?id=${postId}`
  })
}

onLoad((options) => {
  userId.value = typeof options?.id === 'string' ? options.id : ''

  if (!userId.value) {
    uni.showToast({
      title: '缺少用户 ID',
      icon: 'none'
    })
    const current = capture()
    setTimeout(() => { if (current()) uni.navigateBack() }, 800)
    return
  }

})

uni.$on(AUTH_SESSION_CLEARED_EVENT, loadUserProfile)
onShow(loadUserProfile)
onUnload(() => {
  unloaded = true
  uni.$off(AUTH_SESSION_CLEARED_EVENT, loadUserProfile)
  clearProfile()
})
</script>

<style lang="scss" scoped>
.user-page {
  min-height: 100vh;
  background: $uni-bg-color;
}

.page-state {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.user-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: $uni-spacing-xl $uni-spacing-lg;
  background: $uni-bg-color-card;
  margin: $uni-spacing-md;
  border: 1rpx solid $uni-border-color;
  border-radius: $uni-radius-lg;
  box-shadow: $uni-shadow-card;
}

.avatar {
  width: 160rpx;
  height: 160rpx;
  border-radius: $uni-radius-circle;
  margin-bottom: $uni-spacing-lg;
  border: 4rpx solid $uni-bg-color-card;
  box-shadow: $uni-shadow-float;
}

.username {
  font-size: $uni-font-size-xxl;
  font-weight: 800;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-sm;
}

.bio {
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
  text-align: center;
  margin-bottom: $uni-spacing-xl;
  max-width: 80%;
  line-height: 1.5;
}

.stats {
  display: flex;
  gap: 64rpx;
  margin-bottom: $uni-spacing-xl;
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $uni-spacing-xs;
}

.stat-value {
  font-size: $uni-font-size-lg;
  font-weight: bold;
  color: $uni-text-color;
  font-family: 'DIN Alternate', sans-serif;
}

.stat-label {
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.follow-btn {
  width: 400rpx;
  height: 88rpx;
  line-height: 88rpx;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);
  font-size: $uni-font-size-base;
  font-weight: 600;
  border-radius: $uni-radius-btn;
  border: none;

  &::after {
    border: none;
  }
}
.follow-btn:not([disabled]):hover,
.follow-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.follow-btn.following {
  background: $uni-bg-color-grey;
  color: $uni-text-color-placeholder;
  box-shadow: none;
}

.content-section {
  background: $uni-bg-color-card;
  margin: $uni-spacing-md;
  border: 1rpx solid $uni-border-color;
  border-radius: $uni-radius-lg;
  min-height: 400rpx;
}

.post-list {
  padding: $uni-spacing-lg;
}

.post-item {
  display: flex;
  gap: $uni-spacing-md;
  padding-bottom: $uni-spacing-lg;
  margin-bottom: $uni-spacing-lg;
  border-bottom: 1rpx solid $uni-border-color-light;
}

.post-item:last-child {
  border-bottom: none;
  margin-bottom: 0;
}

.cover-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.post-cover {
  width: 200rpx;
  height: 150rpx;
  border-radius: $uni-radius-md;
  flex-shrink: 0;
  background-color: $uni-bg-color-grey;
}

.post-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $uni-spacing-sm;
}

.type-tag {
  display: inline-block;
  padding: 4rpx $uni-spacing-sm;
  background: $dd-teal-100;
  color: $uni-color-secondary;
  font-size: $uni-font-size-xs;
  border-radius: $uni-radius-xs;
  font-weight: 500;
}

.post-title {
  font-size: $uni-font-size-base;
  font-weight: 500;
  color: $uni-text-color;
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.post-meta {
  display: flex;
  align-items: center;
  gap: $uni-spacing-lg;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4rpx;
}

.meta-text,
.meta-time {
  font-size: $uni-font-size-xs;
  color: $uni-text-color-placeholder;
}

.meta-time {
  margin-left: auto;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 120rpx 0;
  gap: $uni-spacing-md;
}

.empty-text {
  font-size: $uni-font-size-sm;
  color: $uni-text-color-placeholder;
}
</style>
