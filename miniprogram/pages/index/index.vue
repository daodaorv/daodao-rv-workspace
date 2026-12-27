<template>
  <view class="index-page">
    <view class="navbar" :style="{ paddingTop: `${statusBarHeight}px` }">
      <view class="navbar-content">
        <view class="navbar-brand">
          <image class="navbar-logo" src="/static/brand/ddrv-1c-horizontal-color.png" mode="aspectFit" aria-label="叨叨房车标识" />
          <image class="navbar-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
        </view>
        <view class="navbar-actions" :style="{ marginRight: `${menuSpace}px` }">
          <view class="navbar-bell-btn" aria-label="站内通知" @tap="openNotifications">
            <image class="navbar-bell-icon" src="/static/icons/bell.png" mode="aspectFit" />
            <view v-if="unreadCount > 0" class="navbar-bell-dot"></view>
          </view>
        </view>
      </view>
    </view>

    <view class="hero-section">
      <u-swiper
        :list="banners"
        keyName="image"
        :autoplay="true"
        :circular="true"
        height="380rpx"
        :radius="0"
        bgColor="var(--dd-bg)"
        indicator
        indicatorMode="dot"
        indicatorActiveColor="var(--dd-action-primary)"
        indicatorInactiveColor="rgba(255,255,255,0.5)"
        @click="handleBannerClick"
      />
    </view>

    <view class="content-container">
      <view class="floating-form-wrapper">
        <BookingForm
          ref="bookingFormRef"
          :initial-location="null"
          @search="handleSearch"
          @open-date-picker="handleOpenDatePicker"
        />
        <view class="rental-rules-entry" @tap="navigateTo('/pages/business/rental-rules/index')">
          <view class="rental-rules-label">
            <image class="rental-rules-icon" src="/static/icons/help.png" mode="aspectFit" />
            <text>租车须知</text>
          </view>
          <u-icon name="arrow-right" size="14" color="var(--dd-link)" />
        </view>
      </view>

      <view class="notice-wrapper">
        <NoticeBanner :notices="notices" @click="handleNoticeClick" />
      </view>

      <ServiceGrid />

      <view class="promo-cards">
        <view class="promo-card" @tap="navigateTo('/pages/business/coupon-mall/index')">
          <view class="promo-content">
            <text class="promo-title">特惠商城</text>
            <text class="promo-desc">限时套餐和优惠券</text>
          </view>
          <view class="promo-icon-box">
            <u-icon name="gift-fill" size="28" color="var(--dd-nav)"></u-icon>
          </view>
        </view>
        <view class="promo-card" @tap="navigateTo('/pages/business/membership/index')">
          <view class="promo-content">
            <text class="promo-title">PLUS 会员</text>
            <text class="promo-desc">房车出行专属权益</text>
          </view>
          <view class="promo-icon-box">
            <u-icon name="level" size="28" color="var(--dd-nav)"></u-icon>
          </view>
        </view>
      </view>

      <view class="section-header">
        <text class="section-title">社区精选</text>
        <view class="section-more" @tap="openPage('/pages/community/index')">
          <text>更多</text>
          <u-icon name="arrow-right" size="12" color="#999"></u-icon>
        </view>
      </view>

      <view v-if="communityLoading" class="content-loading">
        <u-loading-icon size="32" text="加载中..." />
      </view>
      <view v-else-if="communityList.length === 0" class="content-empty">
        <text>暂无精选内容</text>
      </view>
      <view v-else class="content-list">
        <view
          v-for="item in communityList"
          :key="`${item.id}:${item.revision}`"
          class="content-item"
          @tap="navigateTo(`/pages/community-sub/detail?id=${item.id}`)"
        >
          <image v-if="item.image" class="content-image" :src="item.image" mode="aspectFill" @error="removeCommunityImage(item)"></image>
          <view class="content-info">
            <text class="content-title">{{ item.title }}</text>
            <text v-if="item.description" class="content-desc">{{ item.description }}</text>
            <view class="content-footer">
              <view class="author-box">
                <u-icon name="account-fill" size="14" color="#999"></u-icon>
                <text class="author-name">{{ item.author }}</text>
              </view>
              <view class="likes-box">
                <u-icon name="heart" size="14" color="#999"></u-icon>
                <text class="likes-count">{{ item.likes }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <RentDatePicker ref="rentDatePickerRef" @confirm="handleDateConfirm" />
  </view>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import NoticeBanner from '@/components/base/NoticeBanner.vue'
import BookingForm from '@/components/business/BookingForm.vue'
import ServiceGrid from '@/components/business/ServiceGrid.vue'
import RentDatePicker from '@/components/business/RentDatePicker.vue'
import { getBanners, getNotices, type BannerItem, type NoticeItem } from '@/api/content'
import { getPosts } from '@/api/community'
import { getUnreadNotifications } from '@/api/notification'
import { getCurrentUser, getToken, NOTIFICATIONS_URL, requireLogin } from '@/utils/auth'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { logger } from '@/utils/logger'
import { richContentPlainText } from '@/utils/rich-content'

interface CommunityItem {
  id: string
  title: string
  description: string
  author: string
  likes: string
  image: string
  revision: number
}

interface DatePickerData {
  pickupDate: string
  returnDate: string
  time?: string
}

interface DateConfirmData {
  pickupDate: string
  returnDate: string
  pickupTime?: string
  returnTime?: string
}

const fallbackBanners: BannerItem[] = [
  {
    id: 'banner-fallback-1',
    image: '/static/vehicles/vehicle-01.jpg',
    link: '/pages/business/special-offer/list'
  },
  {
    id: 'banner-fallback-2',
    image: '/static/vehicles/vehicle-02.jpg',
    link: '/pages/business/membership/index'
  }
]

const fallbackNotices: NoticeItem[] = [
  {
    id: 'notice-fallback-1',
    content: '新用户完成实名和驾照认证后，可领取首单优惠券。',
    link: '/pages/business/coupon-mall/index'
  }
]

const statusBarHeight = ref(0)
const menuSpace = ref(0)
const unreadCount = ref(0)
let unreadRequestId = 0
let unreadToken: string | null = null
let unreadUserId: string | undefined

const banners = ref<BannerItem[]>(fallbackBanners)
const notices = ref<NoticeItem[]>(fallbackNotices)
const communityList = ref<CommunityItem[]>([])
const communityLoading = ref(false)
let communityRevision = 0
let communityUnloaded = false

const bookingFormRef = ref<InstanceType<typeof BookingForm> | null>(null)
const rentDatePickerRef = ref<InstanceType<typeof RentDatePicker> | null>(null)
let homeContentLoading = false

function normalizeRoute(url?: string) {
  return typeof url === 'string' ? url.trim() : ''
}

function resolveCommunityImage(images?: string[]) {
  const image = images?.find((item) => typeof item === 'string' && item.trim())
  if (!image || image.includes('example.com/')) {
    return '/static/场景推荐2.jpg'
  }
  return image
}

function resolveBannerImage(banner: BannerItem) {
  if (!banner.image || banner.image.includes('example.com/')) {
    return {
      ...banner,
      image: '/static/场景推荐2.jpg'
    }
  }
  return banner
}

function openPage(url: string) {
  if (!url) {
    return
  }

  if (url === '/pages/community/index' || url === '/pages/index/index') {
    uni.switchTab({ url })
    return
  }

  uni.navigateTo({ url })
}

async function loadHomeContent() {
  if (homeContentLoading) {
    return
  }

  homeContentLoading = true

  const bannerResult = await Promise.allSettled([getBanners()]).then((results) => results[0])

  if (bannerResult.status === 'fulfilled' && bannerResult.value.length > 0) {
    banners.value = bannerResult.value.map(resolveBannerImage)
  } else {
    banners.value = fallbackBanners
    if (bannerResult.status === 'rejected') {
      logger.error('首页轮播加载失败', bannerResult.reason)
    }
  }

  const noticeResult = await Promise.allSettled([getNotices()]).then((results) => results[0])

  if (noticeResult.status === 'fulfilled' && noticeResult.value.length > 0) {
    notices.value = noticeResult.value
  } else {
    notices.value = fallbackNotices
    if (noticeResult.status === 'rejected') {
      logger.error('首页公告加载失败', noticeResult.reason)
    }
  }

  homeContentLoading = false
}

async function loadCommunityContent() {
  if (communityUnloaded) return
  const revision = ++communityRevision
  const current = () => !communityUnloaded && revision === communityRevision
  communityLoading.value = true
  try {
    const response = await getPosts({ featured: true, page: 1, pageSize: 4 })
    if (!current()) return
    const list = Array.isArray(response.list) ? response.list : []
    communityList.value = list.map((item) => ({
      id: item.id,
      title: item.title,
      description: richContentPlainText(item.richContent),
      author: item.userName || '匿名用户',
      likes: String(item.likeCount ?? 0),
      image: resolveCommunityImage(item.images),
      revision
    }))
  } catch (error) {
    if (!current()) return
    logger.error('首页社区精选加载失败', error)
    communityList.value = []
  } finally {
    if (current()) communityLoading.value = false
  }
}

function removeCommunityImage(item: CommunityItem) {
  if (communityUnloaded || item.revision !== communityRevision || !item.image) return
  const current = communityList.value.find((entry) => entry.id === item.id && entry.revision === item.revision)
  if (current?.image === item.image) current.image = ''
}

function handleBannerClick(index: number) {
  const link = normalizeRoute(banners.value[index]?.link)
  if (link) {
    openPage(link)
  }
}

function handleNoticeClick(notice: NoticeItem) {
  const link = normalizeRoute(notice.link)
  if (link) {
    openPage(link)
  }
}

function handleSearch(params: Record<string, unknown> | null | undefined) {
  const safeParams =
    params && typeof params === 'object' && !Array.isArray(params)
      ? params
      : {}

  const queryString = Object.entries(safeParams)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value ?? ''))}`)
    .join('&')

  uni.navigateTo({
    url: `/pages/vehicle/list?${queryString}`
  })
}

function handleOpenDatePicker(data: DatePickerData) {
  rentDatePickerRef.value?.open(data.pickupDate, data.returnDate, data.time)
}

function handleDateConfirm(data: DateConfirmData) {
  bookingFormRef.value?.onDateConfirm(data)
}

function navigateTo(url: string) {
  uni.navigateTo({ url })
}

function openNotifications() {
  if (requireLogin(NOTIFICATIONS_URL)) navigateTo(NOTIFICATIONS_URL)
}

function clearUnreadCount() {
  unreadRequestId++
  unreadToken = null
  unreadUserId = undefined
  unreadCount.value = 0
}

async function refreshUnreadCount() {
  const requestId = ++unreadRequestId
  const token = getToken()
  const userId = getCurrentUser()?.id
  if (!token || !userId || token !== unreadToken || userId !== unreadUserId) {
    unreadCount.value = 0
  }
  unreadToken = token
  unreadUserId = userId
  if (!token || !userId) return

  const count = await getUnreadNotifications().catch(() => 0)
  if (requestId !== unreadRequestId) return
  unreadCount.value = token === getToken() && userId === getCurrentUser()?.id ? count : 0
}

onMounted(() => {
  const systemInfo = uni.getSystemInfoSync()
  statusBarHeight.value = systemInfo.statusBarHeight || 0
  // #ifdef MP-WEIXIN
  const menu = uni.getMenuButtonBoundingClientRect()
  if (menu.width && menu.right) {
    menuSpace.value = menu.width + Math.max(0, systemInfo.windowWidth - menu.right)
  }
  // #endif
})

uni.$on(AUTH_SESSION_CLEARED_EVENT, clearUnreadCount)
onHide(() => { communityRevision++ })
onUnload(() => {
  communityUnloaded = true
  communityRevision++
  uni.$off(AUTH_SESSION_CLEARED_EVENT, clearUnreadCount)
  clearUnreadCount()
})

onShow(() => {
  void refreshUnreadCount()
  loadHomeContent()
  void loadCommunityContent()
})
</script>

<style scoped lang="scss">
.rental-rules-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16rpx 0 0;
  padding: 12rpx 0;
  color: var(--dd-link);
  font-size: var(--dd-mini-body);
}

.rental-rules-label {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.rental-rules-icon {
  width: 32rpx;
  height: 32rpx;
  flex-shrink: 0;
}
.index-page {
  min-height: 100vh;
  background-color: $uni-bg-color;
  padding-bottom: 40rpx;
}

.navbar {
  position: sticky;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 100;
  background-color: var(--dd-bg);
}

.navbar-content {
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 32rpx;
}

.navbar-brand {
  display: flex;
  align-items: flex-end;
  gap: 16rpx;
  flex-shrink: 0;
}

.navbar-logo {
  width: 165rpx;
  height: 56rpx;
  display: block;
  flex-shrink: 0;
}

.navbar-wordmark {
  width: 156rpx;
  height: 40rpx;
  display: block;
  flex-shrink: 0;
}

.navbar-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.navbar-bell-btn {
  position: relative;
  width: 68rpx;
  height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;

  &:active {
    background-color: var(--dd-teal-50);
  }
}

.navbar-bell-icon {
  width: 44rpx;
  height: 44rpx;
  display: block;
}

.navbar-bell-dot {
  position: absolute;
  top: 10rpx;
  right: 10rpx;
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  background-color: var(--dd-danger, #C93535);
  border: 2rpx solid var(--dd-bg);
}

.hero-section {
  position: relative;
  width: 100%;
  z-index: 0;
}

.content-container {
  position: relative;
  z-index: 1;
  padding: 0 24rpx;
  margin-top: -56rpx;
}

.floating-form-wrapper,
.notice-wrapper {
  margin-bottom: 32rpx;
}

.promo-cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24rpx;
  margin-top: 32rpx;
}

.promo-card {
  background: var(--dd-surface);
  border: 1px solid var(--dd-line);
  border-radius: $uni-radius-lg;
  padding: 24rpx;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  min-height: 132rpx;
  box-shadow: $uni-shadow-card;

  &:active {
    transform: scale(0.98);
  }
}

.promo-title {
  display: block;
  font-size: 30rpx;
  font-weight: bold;
  color: $uni-text-color;
  margin-bottom: 8rpx;
}

.promo-desc {
  font-size: 22rpx;
  color: $uni-text-color-secondary;
}

.promo-icon-box {
  width: 64rpx;
  height: 64rpx;
  background-color: var(--dd-teal-100);
  border-radius: $uni-radius-lg;
  display: flex;
  align-items: center;
  justify-content: center;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 48rpx 0 24rpx;
}

.section-title {
  font-size: var(--dd-mini-title);
  line-height: var(--dd-leading-title);
  font-weight: 800;
  color: $uni-text-color;
}

.section-more {
  display: flex;
  align-items: center;
  gap: 4rpx;
  font-size: var(--dd-mini-support);
  color: $uni-text-color-secondary;
}

.content-list {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.content-item {
  background: var(--dd-surface);
  border: 1px solid var(--dd-line);
  border-radius: $uni-radius-lg;
  overflow: hidden;
  box-shadow: $uni-shadow-card;
  display: flex;
  flex-direction: row;
  padding: 20rpx;
  gap: 24rpx;
}

.content-image {
  width: 220rpx;
  height: 160rpx;
  border-radius: $uni-radius-lg;
  background-color: #f0f0f0;
  flex-shrink: 0;
}

.content-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12rpx;
}

.content-title {
  font-size: 30rpx;
  font-weight: 600;
  color: $uni-text-color;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.content-desc {
  font-size: var(--dd-mini-support);
  color: $uni-text-color-secondary;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.content-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.author-box,
.likes-box {
  display: flex;
  align-items: center;
  gap: 8rpx;
  font-size: 22rpx;
  color: $uni-text-color-secondary;
}

.likes-count {
  font-family: 'DIN Alternate', sans-serif;
}

.content-loading,
.content-empty {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 80rpx 0;
  color: $uni-text-color-secondary;
  font-size: var(--dd-mini-body);
}
</style>
