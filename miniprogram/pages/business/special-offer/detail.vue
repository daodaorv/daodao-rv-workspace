<template>
  <view class="special-offer-detail">
    <!-- 图片轮播 -->
    <swiper class="image-swiper" :indicator-dots="true" :autoplay="true" :interval="3000" :duration="500">
      <swiper-item v-for="(image, index) in (offerDetail.vehicle.images.length ? offerDetail.vehicle.images : [offerDetail.vehicle.image || '/static/logo.png'])" :key="index">
        <image class="swiper-image" :src="image" mode="aspectFill"></image>
      </swiper-item>
    </swiper>

    <!-- 套餐基本信息 -->
    <view class="offer-info-section">
      <view class="route-header">
        <view class="route-main">
          <text class="route-text">{{ offerDetail.route.from || '待确认出发地' }} → {{ offerDetail.route.to || '待确认目的地' }}</text>
          <view class="special-badge">
            <text class="badge-text">特惠套餐</text>
          </view>
        </view>
        <view class="rental-days">
          <text class="days-text">{{ offerDetail.rentalDays }}天{{ Math.max(offerDetail.rentalDays - 1, 0) }}晚</text>
        </view>
      </view>

      <!-- 价格信息 -->
      <view class="price-section">
        <view class="price-main">
          <text class="price-symbol">¥</text>
          <text class="price-amount">{{ offerDetail.packagePrice }}</text>
          <text class="price-unit">/套餐</text>
        </view>
        <view class="price-detail">
          <text class="original-price" v-if="offerDetail.originalPrice > 0">原价¥{{ offerDetail.originalPrice }}</text>
          <text class="save-amount" v-if="computedSaveAmount > 0">已省¥{{ computedSaveAmount }}</text>
        </view>
      </view>

      <!-- 名额提示 -->
      <view class="quota-tip" :class="{ warning: offerDetail.remainingQuota <= 5 }">
        <u-icon name="info" size="16" :color="offerDetail.remainingQuota <= 5 ? '#F44336' : '#FF9F29'"></u-icon>
        <text class="tip-text">
          {{ offerDetail.remainingQuota <= 5 && offerDetail.remainingQuota > 0 ? '名额紧张！' : '' }}
          {{ offerDetail.remainingQuota > 0 ? `仅剩${offerDetail.remainingQuota}个名额，先订先得` : '当前名额暂不可预订' }}
        </text>
      </view>
    </view>

    <!-- 公告栏 -->
    <AnnouncementBar :content="offerDetail.announcement" />

    <!-- 车辆信息 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">车辆信息</text>
      </view>
      <view class="vehicle-info">
        <text class="vehicle-name">{{ offerDetail.vehicle.name || '待确认车型' }}</text>
        <view class="vehicle-specs" v-if="offerDetail.vehicle.specifications.length">
          <view class="spec-item" v-for="(spec, index) in offerDetail.vehicle.specifications" :key="`spec-${index}`">
            <text class="spec-label">{{ spec.label }}</text>
            <text class="spec-value">{{ spec.value }}</text>
          </view>
        </view>
        <view class="vehicle-features" v-if="offerDetail.vehicle.features.length">
          <text class="feature-tag" v-for="(feature, index) in offerDetail.vehicle.features" :key="`feature-${index}`">
            {{ feature }}
          </text>
        </view>
      </view>
    </view>

    <!-- 行程信息 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">行程安排</text>
        <text class="title-tip">（固定路线，不可更改）</text>
      </view>
      <view class="route-detail">
        <!-- 取车信息 -->
        <view class="route-item">
          <view class="route-icon pickup">
            <u-icon name="map-fill" size="20" color="#FFFFFF"></u-icon>
          </view>
          <view class="route-content">
            <text class="route-label">取车门店</text>
            <text class="route-value">{{ offerDetail.pickupStore.name }}</text>
            <text class="route-address">{{ offerDetail.pickupStore.address }}</text>
          </view>
        </view>

        <!-- 连接线 -->
        <view class="route-line"></view>

        <!-- 还车信息 -->
        <view class="route-item">
          <view class="route-icon return">
            <u-icon name="pushpin-fill" size="20" color="#FFFFFF"></u-icon>
          </view>
          <view class="route-content">
            <text class="route-label">还车门店</text>
            <text class="route-value">{{ offerDetail.returnStore.name }}</text>
            <text class="route-address">{{ offerDetail.returnStore.address }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 可选时间段 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">可选取车时间</text>
      </view>
      <view class="time-range">
        <view class="time-item">
          <u-icon name="calendar" size="18" color="#FF9F29"></u-icon>
          <text class="time-text">{{ formatDate(offerDetail.availableTimeRange.start) }} 至 {{ formatDate(offerDetail.availableTimeRange.end) }}</text>
        </view>
        <text class="time-tip">预订时可在此时间段内选择取车日期</text>
      </view>
    </view>

    <!-- 套餐包含 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">套餐包含</text>
      </view>
      <view class="package-includes">
        <view class="include-item" v-for="item in offerDetail.packageIncludes" :key="item.name">
          <u-icon name="checkbox-mark" size="18" color="#67C23A"></u-icon>
          <text class="include-text">{{ item.name }}</text>
          <text class="include-desc" v-if="item.description">{{ item.description }}</text>
        </view>
      </view>
    </view>

    <!-- 预订须知 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">预订须知</text>
      </view>
      <view class="notice-list">
        <view class="notice-item" v-for="(notice, index) in offerDetail.bookingNotices" :key="index">
          <text class="notice-number">{{ Number(index) + 1 }}.</text>
          <text class="notice-text">{{ notice }}</text>
        </view>
      </view>
    </view>

    <!-- 取消政策 -->
    <view class="section-card">
      <view class="section-title">
        <text class="title-text">取消政策</text>
      </view>
      <view class="policy-list">
        <view class="policy-item" v-for="policy in offerDetail.cancellationPolicy" :key="policy.condition">
          <view class="policy-condition">
            <u-icon name="info-circle-fill" size="16" color="#FF9F29"></u-icon>
            <text class="condition-text">{{ policy.condition }}</text>
          </view>
          <text class="policy-result">{{ policy.result }}</text>
        </view>
      </view>
    </view>

    <!-- 底部操作栏 -->
    <view class="bottom-bar">
      <view class="bar-left">
        <view class="bar-price">
          <text class="bar-symbol">¥</text>
          <text class="bar-amount">{{ offerDetail.packagePrice }}</text>
        </view>
        <text class="bar-tip">套餐价</text>
      </view>
      <view class="bar-actions">
        <button class="icon-btn" @tap="handleShare">
          <u-icon name="share-fill" size="18" color="#FF9F29"></u-icon>
        </button>
        <button class="contact-btn" @tap="contactService">
          <u-icon name="chat" size="18" color="#FF9F29"></u-icon>
          <text>咨询</text>
        </button>
        <button class="book-btn" @tap="bookOffer">
          立即预订
        </button>
      </view>
    </view>

    <!-- 分享面板 -->
    <ShareSheet
      :poster="available.poster" :link="available.link" v-model:show="showShareSheet"
      @select="handleShareSelect"
    />

    <!-- 海报预览 -->
    <PosterPreview
      v-model:show="showPosterPopup"
      :poster-image="posterImage"
      @save="savePoster"
    />
  </view>
</template>

<script setup lang="ts">
import { callService } from '@/api/reception'
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'
import { logger } from '@/utils/logger'
import { resolveShareLanding } from '@/utils/share'
import { useShare } from '@/composables/useShare'
import { ShareScene } from '@/types/share'
import ShareSheet from '@/components/share/ShareSheet.vue'
import PosterPreview from '@/components/share/PosterPreview.vue'
import AnnouncementBar from '@/components/common/AnnouncementBar.vue'
import { getSpecialOfferDetail } from '@/api/special-offer'
import { createEmptySpecialOfferDetail } from '@/utils/special-offer'

// 获取路由参数
const offerId = ref('')
const loading = ref(false)

// 套餐详情数据
const offerDetail = ref(createEmptySpecialOfferDetail())

const shareTitle = computed(() => {
  const from = offerDetail.value.route.from || '精选'
  const to = offerDetail.value.route.to || '路线'
  return `【叨叨房车】${from}→${to} 特惠套餐`
})

const shareDesc = computed(() => `¥${offerDetail.value.packagePrice}/${offerDetail.value.rentalDays}天，仅剩${offerDetail.value.remainingQuota}个名额`)
const shareImage = computed(() => offerDetail.value.vehicle.images[0] || offerDetail.value.vehicle.image || '/static/logo.png')

// 分享功能
const {
  available,
  showShareSheet,
  showPosterPopup,
  posterImage,
  openShareSheet,
  handleShareSelect,
  savePoster,
  getShareContent
} = useShare(() => ({
  title: shareTitle.value,
  desc: shareDesc.value,
  imageUrl: shareImage.value,
  path: '/pages/business/special-offer/detail',
  scene: ShareScene.SPECIAL_OFFER,
  businessId: offerId.value,
  query: {
    id: offerId.value || ''
  }
}))

onLoad(async (options) => {
  const landing = await resolveShareLanding(options, '/pages/business/special-offer/detail')
  if (!landing) return
  options = landing
  offerId.value = typeof options?.id === 'string' ? options.id.trim() : ''
  if (!offerId.value) {
    uni.showToast({
      title: '套餐信息缺失',
      icon: 'none'
    })
    setTimeout(() => {
      uni.navigateBack()
    }, 1200)
    return
  }

  loadOfferDetail()

  // 处理分享来源
  if (options.share_from) {
    logger.info('来自分享', {
      scene: options.share_scene,
      from: options.share_from,
      businessId: options.share_id
    })
  }
})

// 配置微信分享
onShareAppMessage(() => getShareContent())

// 打开分享面板
const handleShare = () => {
  openShareSheet()
}

// 加载套餐详情
const loadOfferDetail = async () => {
  if (!offerId.value || loading.value) {
    return
  }

  loading.value = true
  uni.showLoading({ title: '加载中...' })

  try {
    const detail = await getSpecialOfferDetail(offerId.value)
    offerDetail.value = detail
  } catch (error) {
    logger.error('加载套餐详情失败:', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  } finally {
    loading.value = false
    uni.hideLoading()
  }
}

const computedSaveAmount = computed(() => Math.max(offerDetail.value.originalPrice - offerDetail.value.packagePrice, 0))

// 格式化日期
const formatDate = (dateStr: string) => {
  if (!dateStr) {
    return '待确认'
  }

  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) {
    return '待确认'
  }

  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

// 联系客服
const contactService = callService

// 预订套餐
const bookOffer = () => {
  if (!offerDetail.value.id) {
    uni.showToast({
      title: '套餐信息异常',
      icon: 'none'
    })
    return
  }

  if (offerDetail.value.remainingQuota <= 0) {
    uni.showToast({
      title: '名额已满',
      icon: 'none'
    })
    return
  }

  // 跳转到预订页面（复用订单确认页面，传入特惠套餐标识）
  uni.navigateTo({
    url: `/pages/order/confirm?type=special-offer&offerId=${offerDetail.value.id}`
  })
}
</script>

<style scoped lang="scss">
.special-offer-detail {
  min-height: 100vh;
  background-color: $uni-bg-color;
  padding-bottom: 120rpx;
}

// 图片轮播
.image-swiper {
  width: 100%;
  height: 500rpx;

  .swiper-image {
    width: 100%;
    height: 100%;
  }
}

// 套餐基本信息
.offer-info-section {
  background-color: $uni-bg-color-card;
  padding: $uni-spacing-xl;
  margin-bottom: $uni-spacing-xl;

  .route-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: $uni-spacing-xl;

    .route-main {
      display: flex;
      align-items: center;
      gap: $uni-spacing-xl;

      .route-text {
        font-size: 36rpx;
        font-weight: 700;
        color: $uni-text-color;
      }

      .special-badge {
        background: $uni-color-primary-gradient;
        color: $uni-text-color-inverse;
        font-size: 22rpx;
        padding: 6rpx $uni-spacing-xl;
        border-radius: $uni-radius-btn;

        .badge-text {
          font-weight: 600;
        }
      }
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: $uni-spacing-xl;

      .rental-days {
        background-color: rgba(75, 145, 255, 0.1);
        color: #4B91FF;
        padding: $uni-spacing-md $uni-spacing-xl;
        border-radius: $uni-radius-sm;

        .days-text {
          font-size: $uni-font-size-sm;
          font-weight: 500;
        }
      }

      .share-btn {
        width: 56rpx;
        height: 56rpx;
        border-radius: $uni-radius-circle;
        background-color: $uni-bg-color-grey;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.3s;

        &:active {
          background-color: $uni-border-color;
          transform: scale(0.95);
        }
      }
    }
  }

  .price-section {
    margin-bottom: $uni-spacing-xl;

    .price-main {
      display: flex;
      align-items: baseline;
      margin-bottom: $uni-spacing-lg;

      .price-symbol {
        font-size: $uni-font-size-lg;
        color: $uni-color-error;
        font-weight: 600;
      }

      .price-amount {
        font-size: 56rpx;
        color: $uni-color-error;
        font-weight: 700;
        margin: 0 $uni-spacing-md;
      }

      .price-unit {
        font-size: $uni-font-size-base;
        color: $uni-text-color-placeholder;
      }
    }

    .price-detail {
      display: flex;
      align-items: center;
      gap: $uni-spacing-xl;

      .original-price {
        font-size: $uni-font-size-sm;
        color: $uni-text-color-placeholder;
        text-decoration: line-through;
      }

      .save-amount {
        font-size: $uni-font-size-sm;
        color: $uni-color-error;
        background-color: rgba($uni-color-error, 0.1);
        padding: 4rpx $uni-spacing-lg;
        border-radius: $uni-radius-sm;
      }
    }
  }

  .quota-tip {
    display: flex;
    align-items: center;
    gap: $uni-spacing-md;
    background-color: rgba($uni-color-primary, 0.1);
    padding: $uni-spacing-xl;
    border-radius: $uni-radius-lg;

    &.warning {
      background-color: rgba($uni-color-error, 0.1);

      .tip-text {
        color: $uni-color-error;
      }
    }

    .tip-text {
      font-size: $uni-font-size-sm;
      color: $uni-color-primary;
      font-weight: 500;
    }
  }
}

// 通用卡片样式
.section-card {
  background-color: $uni-bg-color-card;
  padding: $uni-spacing-xl;
  margin-bottom: $uni-spacing-xl;

  .section-title {
    display: flex;
    align-items: baseline;
    margin-bottom: $uni-spacing-xl;

    .title-text {
      font-size: $uni-font-size-lg;
      font-weight: 600;
      color: $uni-text-color;
    }

    .title-tip {
      font-size: $uni-font-size-sm;
      color: $uni-text-color-placeholder;
      margin-left: $uni-spacing-lg;
    }
  }
}

// 车辆信息
.vehicle-info {
  .vehicle-name {
    display: block;
    font-size: 30rpx;
    font-weight: 500;
    color: $uni-text-color;
    margin-bottom: $uni-spacing-xl;
  }

  .vehicle-specs {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: $uni-spacing-xl;
    margin-bottom: $uni-spacing-xl;

    .spec-item {
      display: flex;
      justify-content: space-between;
      padding: $uni-spacing-xl;
      background-color: $uni-bg-color-grey;
      border-radius: $uni-radius-sm;

      .spec-label {
        font-size: $uni-font-size-sm;
        color: $uni-text-color-placeholder;
      }

      .spec-value {
        font-size: $uni-font-size-sm;
        color: $uni-text-color;
        font-weight: 500;
      }
    }
  }

  .vehicle-features {
    display: flex;
    flex-wrap: wrap;
    gap: $uni-spacing-lg;

    .feature-tag {
      font-size: $uni-font-size-sm;
      color: $uni-color-primary;
      background-color: rgba($uni-color-primary, 0.1);
      padding: $uni-spacing-md $uni-spacing-xl;
      border-radius: $uni-radius-sm;
    }
  }
}

// 行程信息
.route-detail {
  .route-item {
    display: flex;
    gap: $uni-spacing-xl;

    .route-icon {
      width: 48rpx;
      height: 48rpx;
      border-radius: $uni-radius-circle;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      &.pickup {
        background: linear-gradient(135deg, $uni-color-success 0%, #66BB6A 100%);
      }

      &.return {
        background: linear-gradient(135deg, #2196F3 0%, #42A5F5 100%);
      }
    }

    .route-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: $uni-spacing-md;

      .route-label {
        font-size: $uni-font-size-sm;
        color: $uni-text-color-placeholder;
      }

      .route-value {
        font-size: 30rpx;
        font-weight: 500;
        color: $uni-text-color;
      }

      .route-address {
        font-size: $uni-font-size-sm;
        color: $uni-text-color-secondary;
      }
    }
  }

  .route-line {
    width: 2rpx;
    height: 40rpx;
    background-color: $uni-border-color;
    margin-left: 23rpx;
    margin: $uni-spacing-xl 0 $uni-spacing-xl 23rpx;
  }
}

// 时间范围
.time-range {
  .time-item {
    display: flex;
    align-items: center;
    gap: $uni-spacing-lg;
    margin-bottom: $uni-spacing-xl;

    .time-text {
      font-size: $uni-font-size-base;
      color: $uni-text-color;
      font-weight: 500;
    }
  }

  .time-tip {
    font-size: $uni-font-size-sm;
    color: $uni-text-color-placeholder;
  }
}

// 套餐包含
.package-includes {
  .include-item {
    display: flex;
    align-items: flex-start;
    gap: $uni-spacing-lg;
    margin-bottom: $uni-spacing-xl;

    &:last-child {
      margin-bottom: 0;
    }

    .include-text {
      font-size: $uni-font-size-base;
      color: $uni-text-color;
      font-weight: 500;
    }

    .include-desc {
      font-size: $uni-font-size-sm;
      color: $uni-text-color-placeholder;
      margin-left: auto;
    }
  }
}

// 预订须知
.notice-list {
  .notice-item {
    display: flex;
    gap: $uni-spacing-lg;
    margin-bottom: $uni-spacing-xl;
    line-height: 1.6;

    &:last-child {
      margin-bottom: 0;
    }

    .notice-number {
      font-size: $uni-font-size-sm;
      color: $uni-color-primary;
      font-weight: 600;
      flex-shrink: 0;
    }

    .notice-text {
      flex: 1;
      font-size: $uni-font-size-sm;
      color: $uni-text-color-secondary;
    }
  }
}

// 取消政策
.policy-list {
  .policy-item {
    padding: $uni-spacing-xl;
    background-color: $uni-bg-color-grey;
    border-radius: $uni-radius-lg;
    margin-bottom: $uni-spacing-xl;

    &:last-child {
      margin-bottom: 0;
    }

    .policy-condition {
      display: flex;
      align-items: center;
      gap: $uni-spacing-md;
      margin-bottom: $uni-spacing-lg;

      .condition-text {
        font-size: $uni-font-size-base;
        color: $uni-text-color;
        font-weight: 500;
      }
    }

    .policy-result {
      font-size: $uni-font-size-sm;
      color: $uni-text-color-secondary;
      padding-left: 26rpx;
    }
  }
}

// 底部操作栏
.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background-color: $uni-bg-color-card;
  padding: $uni-spacing-xl $uni-spacing-xl;
  padding-bottom: calc(#{$uni-spacing-xl} + env(safe-area-inset-bottom));
  box-shadow: $uni-shadow-card;
  display: flex;
  align-items: center;
  justify-content: space-between;
  z-index: 100;

  .bar-left {
    .bar-price {
      display: flex;
      align-items: baseline;
      margin-bottom: 4rpx;

      .bar-symbol {
        font-size: $uni-font-size-sm;
        color: $uni-color-error;
        font-weight: 600;
      }

      .bar-amount {
        font-size: 40rpx;
        color: $uni-color-error;
        font-weight: 700;
        margin-left: 4rpx;
      }
    }

    .bar-tip {
      font-size: $uni-font-size-xs;
      color: $uni-text-color-placeholder;
    }
  }

  .bar-actions {
    display: flex;
    gap: $uni-spacing-xl;

    .icon-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 60rpx;
      height: 60rpx;
      background: none;
      border: none;
      padding: 0;
      transition: all 0.2s ease;

      &::after {
        border: none;
      }

      &:active {
        opacity: 0.7;
        transform: scale(0.95);
      }
    }

    .contact-btn {
      display: flex;
      align-items: center;
      gap: $uni-spacing-md;
      padding: $uni-spacing-xl $uni-spacing-xl;
      background-color: $uni-bg-color-card;
      border: 2rpx solid $uni-color-primary;
      color: $uni-color-primary;
      border-radius: $uni-radius-btn;
      font-size: $uni-font-size-base;
      transition: all 0.2s ease;

      &::after {
        border: none;
      }

      &:active {
        opacity: 0.8;
      }
    }

    .book-btn {
      padding: $uni-spacing-xl 48rpx;
      background: $uni-color-primary-gradient;
      color: $uni-text-color-inverse;
      border-radius: $uni-radius-btn;
      font-size: $uni-font-size-base;
      font-weight: 600;
      border: none;
      box-shadow: $uni-shadow-glow;
      transition: all 0.2s ease;

      &::after {
        border: none;
      }

      &:active {
        transform: scale(0.98);
        opacity: 0.9;
      }
    }
  }
}
</style>
