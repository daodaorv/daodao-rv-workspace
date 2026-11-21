<template>
  <view class="index-page">
    <view class="navbar-fixed" :style="{ paddingTop: `${statusBarHeight}px`, background: navbarBackground }">
      <view class="navbar-content">
        <text class="navbar-title" :style="{ color: navbarColor }">叨叨房车</text>
        <view class="navbar-actions">
          <u-icon name="bell" size="24" :color="navbarColor"></u-icon>
        </view>
      </view>
    </view>

    <view class="hero-section">
      <u-swiper
        :list="banners"
        keyName="image"
        :autoplay="true"
        :circular="true"
        height="480"
        :radius="0"
        bgColor="#F8F9FC"
        indicator
        indicatorMode="dot"
        indicatorActiveColor="#FF9F29"
        indicatorInactiveColor="rgba(255,255,255,0.5)"
        @click="handleBannerClick"
      />
      <view class="hero-mask"></view>
    </view>

    <view class="content-container">
      <view class="floating-form-wrapper">
          <BookingForm
          ref="bookingFormRef"
          :initial-location="null"
          @search="handleSearch"
          @open-date-picker="handleOpenDatePicker"
          />
          <view class="rental-rules-entry" @tap="navigateTo('/pages/business/rental-rules/index')"><text>租车须知</text><u-icon name="arrow-right" size="14" color="#999" /></view>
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
            <u-icon name="gift-fill" size="28" color="#FF9F29"></u-icon>
          </view>
        </view>
        <view class="promo-card" @tap="navigateTo('/pages/business/membership/index')">
          <view class="promo-content">
            <text class="promo-title">PLUS 会员</text>
            <text class="promo-desc">房车出行专属权益</text>
          </view>
          <view class="promo-icon-box">
            <u-icon name="level" size="28" color="#FFD700"></u-icon>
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
          :key="item.id"
          class="content-item"
          @tap="navigateTo(`/pages/community-sub/detail?id=${item.id}`)"
        >
          <image class="content-image" :src="item.image" mode="aspectFill"></image>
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
import { onPageScroll, onShow } from '@dcloudio/uni-app'
import NoticeBanner from '@/components/base/NoticeBanner.vue'
import BookingForm from '@/components/business/BookingForm.vue'
import ServiceGrid from '@/components/business/ServiceGrid.vue'
import RentDatePicker from '@/components/business/RentDatePicker.vue'
import { getBanners, getNotices, type BannerItem, type NoticeItem } from '@/api/content'
import { getPosts } from '@/api/community'
import { logger } from '@/utils/logger'
import { richContentPlainText } from '@/utils/rich-content'

interface CommunityItem {
  id: string
  title: string
  description: string
  author: string
  likes: string
  image: string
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
const navbarBackground = ref('rgba(255, 255, 255, 0)')
const navbarColor = ref('#FFFFFF')

const banners = ref<BannerItem[]>(fallbackBanners)
const notices = ref<NoticeItem[]>(fallbackNotices)
const communityList = ref<CommunityItem[]>([])
const communityLoading = ref(false)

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
  communityLoading.value = true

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

  const featuredResult = await Promise.allSettled([getPosts({ featured: true, page: 1, pageSize: 4 })]).then(
    (results) => results[0]
  )

  if (featuredResult.status === 'fulfilled') {
    const list = Array.isArray(featuredResult.value.list) ? featuredResult.value.list : []
    communityList.value = list.map((item) => ({
      id: item.id,
      title: item.title,
      description: richContentPlainText(item.richContent),
      author: item.userName || '匿名用户',
      likes: String(item.likeCount ?? 0),
      image: resolveCommunityImage(item.images)
    }))
  } else {
    logger.error('首页社区精选加载失败', featuredResult.reason)
    communityList.value = []
  }

  communityLoading.value = false
  homeContentLoading = false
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

onMounted(() => {
  const systemInfo = uni.getSystemInfoSync()
  statusBarHeight.value = systemInfo.statusBarHeight || 0
})

onShow(() => {
  loadHomeContent()
})

onPageScroll(({ scrollTop }) => {
  const threshold = 100
  if (scrollTop > threshold) {
    navbarBackground.value = 'rgba(255, 255, 255, 0.98)'
    navbarColor.value = '#1A1A1A'
    return
  }

  const opacity = scrollTop / threshold
  navbarBackground.value = `rgba(255, 255, 255, ${opacity})`
  navbarColor.value = opacity > 0.5 ? '#1A1A1A' : '#FFFFFF'
})
</script>

<style scoped lang="scss">
.rental-rules-entry{display:flex;align-items:center;justify-content:space-between;margin:18rpx 24rpx 0;padding:20rpx 24rpx;background:#fff;border-radius:16rpx;color:#4e5969;font-size:28rpx}
.index-page {
  min-height: 100vh;
  background-color: $uni-bg-color;
  padding-bottom: 40rpx;
}

.navbar-fixed {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 100;
  transition: background 0.3s ease;
  backdrop-filter: blur(5px);
}

.navbar-content {
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 32rpx;
}

.navbar-title {
  font-size: 36rpx;
  font-weight: 800;
  letter-spacing: 1px;
  transition: color 0.3s;
}

.hero-section {
  position: relative;
  width: 100%;
  z-index: 0;
}

.hero-mask {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 160rpx;
  background: linear-gradient(to bottom, rgba(248, 249, 252, 0) 0%, rgba(248, 249, 252, 1) 100%);
  z-index: 1;
}

.content-container {
  position: relative;
  z-index: 1;
  padding: 0 32rpx;
  margin-top: -120rpx;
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
  background: #ffffff;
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
  background-color: rgba(255, 159, 41, 0.08);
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
  font-size: 36rpx;
  font-weight: 800;
  color: $uni-text-color;
}

.section-more {
  display: flex;
  align-items: center;
  gap: 4rpx;
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.content-list {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.content-item {
  background: #ffffff;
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
  font-size: 24rpx;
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
  font-size: 28rpx;
}
</style>
