<template>
  <view class="hosting-page">
    <view v-if="noticeItems.length > 0" class="notice-bar">
      <swiper class="notice-swiper" vertical :autoplay="true" :interval="3000" :circular="true">
        <swiper-item v-for="notice in noticeItems" :key="notice.id">
          <view class="notice-item" @tap="handleNoticeClick(notice)">
            <text class="notice-tag">{{ copy.noticeTag }}</text>
            <text class="notice-text">{{ notice.content }}</text>
          </view>
        </swiper-item>
      </swiper>
    </view>

    <view class="hero-card">
      <view v-if="!isLogin" class="hero-empty">
        <text class="hero-title">{{ copy.guestTitle }}</text>
        <text class="hero-subtitle">{{ copy.guestSubtitle }}</text>
        <button class="light-btn" @tap="scrollToFeatures">{{ copy.startNow }}</button>
      </view>

      <view v-else-if="pageLoading" class="hero-loading">
        <u-loading-icon mode="circle" size="28" color="#ffffff"></u-loading-icon>
        <text class="loading-text">{{ copy.loading }}</text>
      </view>

      <view v-else-if="hasHostingVehicles" class="hero-content">
        <view class="hero-header">
          <view>
            <text class="hero-label">{{ copy.incomeTitle }}</text>
            <text class="hero-tip">{{ copy.liveTip }}</text>
          </view>
          <view class="hero-actions">
            <text class="detail-link" @tap="goToIncomeDetail()">{{ copy.detailLink }}</text>
            <button class="withdraw-btn" :disabled="withdrawDisabled" @tap="handleWithdraw">{{ withdrawButtonText }}</button>
          </view>
        </view>

        <view class="hero-amount" @tap="goToIncomeDetail()">
          <text class="amount-prefix">¥</text>
          <text class="amount-value">{{ formatAmount(incomeData.totalIncome) }}</text>
        </view>
        <text class="amount-label">{{ copy.totalIncomeLabel }}</text>

        <view class="stat-grid">
          <view class="stat-item">
            <text class="stat-label">{{ copy.todayPendingLabel }}</text>
            <text class="stat-value">¥{{ formatAmount(incomeData.todayPending) }}</text>
          </view>
          <view class="stat-item">
            <text class="stat-label">{{ copy.monthEstimateLabel }}</text>
            <text class="stat-value">¥{{ formatAmount(incomeData.monthEstimate) }}</text>
          </view>
          <view class="stat-item">
            <text class="stat-label">{{ copy.availableBalanceLabel }}</text>
            <text class="stat-value">¥{{ formatAmount(incomeData.availableBalance) }}</text>
          </view>
          <view class="stat-item">
            <text class="stat-label">{{ copy.frozenBalanceLabel }}</text>
            <text class="stat-value">¥{{ formatAmount(incomeData.frozenBalance) }}</text>
          </view>
        </view>
      </view>

      <view v-else class="hero-empty">
        <view class="empty-badge"><image class="empty-image" :src="emptyState.image && emptyState.image !== '/static/images/empty-vehicle.png' ? emptyState.image : fallbackEmptyState.image" mode="aspectFit" /></view>
        <text class="hero-title">{{ emptyState.title }}</text>
        <text class="hero-subtitle">{{ emptyState.subtitle }}</text>
        <button class="light-btn" @tap="handleEmptyAction">{{ emptyState.buttonText || copy.goHosting }}</button>
      </view>
    </view>

    <view v-if="isLogin && hasHostingVehicles" class="section">
      <view class="section-header">
        <text class="section-title">{{ copy.vehicleSectionTitle }}</text>
        <text class="section-link" @tap="viewAllVehicles">{{ copy.viewAll }}</text>
      </view>

      <view class="vehicle-list">
        <view
          v-for="vehicle in displayVehicles"
          :key="vehicle.id"
          class="vehicle-card"
          @tap="goToVehicleDetail(vehicle.id)"
        >
          <image class="vehicle-image" :src="vehicle.thumbnail || '/static/logo.png'" mode="aspectFill"></image>
          <view class="vehicle-body">
            <view class="vehicle-header">
              <view class="vehicle-copy">
                <text class="vehicle-title">{{ vehicle.plateNumber || vehicle.name }}</text>
                <text class="vehicle-subtitle">{{ vehicle.location || copy.noLocation }}</text>
              </view>
              <text class="status-pill" :class="`status-${vehicle.status}`">{{ vehicle.statusText }}</text>
            </view>

            <view class="vehicle-stats">
              <view class="vehicle-stat">
                <text class="vehicle-stat-label">{{ copy.todayIncomeLabel }}</text>
                <text class="vehicle-stat-value">¥{{ formatAmount(vehicle.todayIncome) }}</text>
              </view>
              <view class="vehicle-stat">
                <text class="vehicle-stat-label">{{ copy.monthIncomeLabel }}</text>
                <text class="vehicle-stat-value">¥{{ formatAmount(vehicle.monthIncome) }}</text>
              </view>
              <view class="vehicle-stat">
                <text class="vehicle-stat-label">{{ copy.totalIncomeShortLabel }}</text>
                <text class="vehicle-stat-value">¥{{ formatAmount(vehicle.totalIncome) }}</text>
              </view>
            </view>

            <view class="vehicle-actions">
              <button class="ghost-small-btn" @tap.stop="goToVehicleDetail(vehicle.id)">{{ copy.viewDetail }}</button>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view id="features" class="section">
      <view class="section-header">
        <text class="section-title">{{ copy.serviceSectionTitle }}</text>
      </view>

      <view class="feature-grid">
        <view v-for="feature in featureItems" :key="feature.key" class="feature-card" @tap="feature.action">
          <text class="feature-title">{{ feature.title }}</text>
          <text class="feature-subtitle">{{ feature.subtitle }}</text>
          <text class="feature-badge">{{ feature.badge }}</text>
        </view>
      </view>
    </view>

    <view class="section">
      <view class="feature-grid aux-grid">
        <view class="feature-card aux-card" @tap="handleShare">
          <text class="feature-title">{{ copy.shareTitle }}</text>
          <text class="feature-subtitle">{{ copy.shareSubtitle }}</text>
        </view>
        <view class="feature-card aux-card" @tap="goToApplicationProgress">我的托管申请进度</view>
        <view class="feature-card aux-card" @tap="goToAgreement">
          <text class="feature-title">{{ copy.guideTitle }}</text>
          <text class="feature-subtitle">{{ copy.guideSubtitle }}</text>
        </view>
      </view>
    </view>

    <ShareSheet :poster="available.poster" :link="available.link" v-model:show="showShareSheet" @select="handleShareSelect"></ShareSheet>
    <PosterPreview v-model:show="showPosterPopup" :poster-image="posterImage" @save="savePoster"></PosterPreview>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onPullDownRefresh, onShareAppMessage, onShow } from '@dcloudio/uni-app'
import { getHostingDecoration, type EmptyStateItem, type NoticeItem } from '@/api/content'
import ShareSheet from '@/components/share/ShareSheet.vue'
import PosterPreview from '@/components/share/PosterPreview.vue'
import { getHostingIncome, getHostingVehicles } from '@/api/hosting'
import { BUSINESS } from '@/constants/business'
import { resolveShareLanding } from '@/utils/share'
import { useShare } from '@/composables/useShare'
import { isLoggedIn } from '@/utils/auth'
import { logger } from '@/utils/logger'
import { ShareScene } from '@/types/share'
import type { HostingIncomeSummary, HostingVehicleSummary } from '@/types/hosting'

const copy = {
  noticeTag: '公告',
  guestTitle: '开启托管新生活',
  guestSubtitle: '让闲置房车也能持续创造收益',
  startNow: '立即开启',
  loading: '正在同步托管收益与车辆数据...',
  incomeTitle: '我的托管收益',
  liveTip: '实时更新',
  detailLink: '收益明细',
  totalIncomeLabel: '累计总收益',
  todayPendingLabel: '今日待结算',
  monthEstimateLabel: '本月预计收益',
  availableBalanceLabel: '可提现余额',
  frozenBalanceLabel: '冻结中',
  emptyTitle: '您还没有托管车辆',
  emptySubtitle: '完成自有车托管审核后，这里会展示真实托管车辆',
  goHosting: '立即托管',
  vehicleSectionTitle: '托管车辆',
  viewAll: '全部车辆',
  noLocation: '待补充门店位置',
  todayIncomeLabel: '今日收益',
  monthIncomeLabel: '本月收益',
  totalIncomeShortLabel: '累计收益',
  viewDetail: '查看详情',
  serviceSectionTitle: '托管服务',
  shareTitle: '分享服务',
  shareSubtitle: '邀请朋友一起了解房车托管',
  guideTitle: '服务指南',
  guideSubtitle: '查看托管协议与帮助说明'
}

const fallbackNoticeItems: NoticeItem[] = [
  { id: 'hosting-notice-1', content: '托管车辆享受平台统保方案，降低运营期保险成本。' },
  { id: 'hosting-notice-2', content: '淡季补贴与收益活动会在这里第一时间同步。' },
  { id: 'hosting-notice-3', content: '收益、提现进度与冻结金额都已接入真实数据。' }
]

const fallbackEmptyState: EmptyStateItem = {
  id: 'hosting-empty-fallback',
  title: copy.emptyTitle,
  subtitle: copy.emptySubtitle,
  image: '/static/icons/home/service-hosting.png',
  buttonText: copy.goHosting,
  link: '/pages/hosting-sub/old-car/index'
}

const noticeItems = ref<NoticeItem[]>(fallbackNoticeItems)
const emptyState = ref<EmptyStateItem>(fallbackEmptyState)

const isLogin = ref(false)
const pageLoading = ref(false)
const incomeData = ref<HostingIncomeSummary>({
  totalIncome: 0,
  todayPending: 0,
  monthEstimate: 0,
  availableBalance: 0,
  frozenBalance: 0
})
const vehicles = ref<HostingVehicleSummary[]>([])

const hasHostingVehicles = computed(() => vehicles.value.length > 0)
const displayVehicles = computed(() => vehicles.value.slice(0, 3))
const withdrawDisabled = computed(() => incomeData.value.availableBalance < BUSINESS.MIN_WITHDRAW_AMOUNT)
const withdrawButtonText = computed(() =>
  withdrawDisabled.value ? `满` + BUSINESS.MIN_WITHDRAW_AMOUNT + `元提现` : '立即提现'
)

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
  title: '【叨叨房车】车辆托管服务',
  desc: '真实收益、真实车辆、真实提现链路，托管车辆也能稳定创造价值。',
  imageUrl: '/static/logo.png',
  path: '/pages/hosting/index',
  scene: ShareScene.HOSTING,
  businessId: 'hosting_center',
  query: {}
}))

const featureItems = [
  {
    key: 'new-car',
    title: '购车托管',
    subtitle: '委托平台运营房车并按约定分成',
    badge: '按实际订单分成',
    action: goToNewCarHosting
  },
  {
    key: 'old-car',
    title: '自有车托管',
    subtitle: '闲置房车快速接入平台运营',
    badge: '按实际订单与签约方案分成',
    action: goToOldCarHosting
  },
  {
    key: 'static-parking',
    title: '静态停放托管',
    subtitle: '只停放维护，不参与运营出租',
    badge: '查看在售套餐及价格',
    action: goToStaticParkingHosting
  }
]

async function loadHostingDecoration() {
  try {
    const decoration = await getHostingDecoration()
    noticeItems.value = decoration.notices.length > 0 ? decoration.notices : fallbackNoticeItems
    emptyState.value = decoration.emptyState ?? fallbackEmptyState
  } catch (error) {
    logger.warn('加载托管中心装修失败，使用本地兜底', error)
    noticeItems.value = fallbackNoticeItems
    emptyState.value = fallbackEmptyState
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toFixed(2)
}

function resetState() {
  incomeData.value = {
    totalIncome: 0,
    todayPending: 0,
    monthEstimate: 0,
    availableBalance: 0,
    frozenBalance: 0
  }
  vehicles.value = []
}

function showToast(title: string) {
  uni.showToast({
    title,
    icon: 'none'
  })
}

function ensureLogin() {
  isLogin.value = isLoggedIn()
  if (!isLogin.value) {
    resetState()
  }
  return isLogin.value
}

async function loadHostingData() {
  if (!ensureLogin()) {
    uni.stopPullDownRefresh()
    return
  }

  pageLoading.value = true

  try {
    const [income, vehicleList] = await Promise.all([getHostingIncome(), getHostingVehicles()])
    incomeData.value = income
    vehicles.value = Array.isArray(vehicleList) ? vehicleList : []
  } catch (error) {
    logger.error('加载托管中心数据失败', error)
    resetState()
    showToast(error instanceof Error ? error.message : '托管中心数据加载失败')
  } finally {
    pageLoading.value = false
    uni.stopPullDownRefresh()
  }
}

function goToLogin() {
  uni.navigateTo({
    url: '/pages/auth/login?redirect=/pages/hosting/index'
  })
}

function scrollToFeatures() {
  if (!ensureLogin()) {
    goToLogin()
    return
  }

  uni.pageScrollTo({
    selector: '#features',
    duration: 300
  })
}

function handleEmptyAction() {
  const route = emptyState.value.link?.trim()
  if (route) {
    if (!ensureLogin()) {
      goToLogin()
      return
    }

    uni.navigateTo({ url: route })
    return
  }

  scrollToFeatures()
}

function goToIncomeDetail(action = '') {
  if (!ensureLogin()) {
    goToLogin()
    return
  }

  uni.navigateTo({
    url: `/pages/hosting-sub/income/index${action ? `?action=${action}` : ''}`
  })
}

function handleWithdraw() {
  if (withdrawDisabled.value) {
    showToast(`可提现余额满${BUSINESS.MIN_WITHDRAW_AMOUNT}元后可申请提现`)
    return
  }

  goToIncomeDetail('withdraw')
}

function viewAllVehicles() {
  uni.navigateTo({
    url: '/pages/hosting-sub/vehicle-list/index'
  })
}

function goToVehicleDetail(vehicleId: string) {
  uni.navigateTo({
    url: `/pages/hosting-sub/vehicle-detail/index?id=${vehicleId}`
  })
}

function goToApplicationProgress() {
  const path = '/pages/hosting-sub/application-progress/index'
  uni.navigateTo({ url: ensureLogin() ? path : `/pages/auth/login?redirect=${path}` })
}

function goToAgreement() {
  uni.navigateTo({
    url: '/pages/hosting-sub/agreement/index'
  })
}

function goToOldCarHosting() {
  if (!ensureLogin()) {
    uni.navigateTo({
      url: '/pages/auth/login?redirect=/pages/hosting-sub/old-car/index'
    })
    return
  }

  uni.navigateTo({
    url: '/pages/hosting-sub/old-car/index'
  })
}

function goToNewCarHosting() {
  if (!ensureLogin()) {
    uni.navigateTo({
      url: '/pages/auth/login?redirect=/pages/hosting-sub/new-car/index'
    })
    return
  }

  uni.navigateTo({
    url: '/pages/hosting-sub/new-car/index'
  })
}

function goToStaticParkingHosting() {
  if (!ensureLogin()) {
    uni.navigateTo({ url: '/pages/auth/login?redirect=/pages/hosting-sub/static-parking/index' })
    return
  }
  uni.navigateTo({ url: '/pages/hosting-sub/static-parking/index' })
}

function handleShare() {
  openShareSheet()
}

function handleNoticeClick(notice: NoticeItem) {
  logger.info('点击托管公告', notice)
  if (notice.link) {
    uni.navigateTo({ url: notice.link })
  }
}

onLoad(async (options) => {
  const landing = await resolveShareLanding(options, '/pages/hosting/index')
  if (!landing) return
  options = landing
  if (options?.share_from) {
    logger.info('托管中心来自分享', {
      scene: options.share_scene,
      from: options.share_from,
      businessId: options.share_id
    })
  }
})

onShow(() => {
  void loadHostingDecoration()
  if (!ensureLogin()) {
    return
  }

  void loadHostingData()
})

onPullDownRefresh(() => {
  void loadHostingDecoration()
  void loadHostingData()
})

onShareAppMessage(() => getShareContent())
</script>

<style scoped lang="scss">
.hosting-page {
  min-height: 100vh;
  background: var(--dd-bg);
  padding: 20rpx 24rpx 60rpx;
}

.notice-bar {
  height: 80rpx;
  margin-bottom: 24rpx;
  overflow: hidden;
  border-radius: 40rpx;
  background: var(--dd-teal-100);
}

.notice-swiper {
  height: 100%;
}

.notice-item {
  display: flex;
  align-items: center;
  height: 100%;
  padding: 0 24rpx;
}

.notice-tag {
  margin-right: 16rpx;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
  font-size: 20rpx;
}

.notice-text {
  flex: 1;
  overflow: hidden;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-card {
  margin-bottom: 28rpx;
  padding: 36rpx 32rpx;
  border-radius: 28rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.hero-empty,
.hero-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.hero-title {
  font-size: 36rpx;
  font-weight: 700;
}

.hero-subtitle,
.loading-text,
.hero-tip,
.amount-label {
  margin-top: 12rpx;
  font-size: 24rpx;
  opacity: 0.9;
}

.hero-header,
.section-header,
.vehicle-header,
.vehicle-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}

.hero-label,
.section-title {
  font-size: 32rpx;
  font-weight: 700;
}

.hero-actions {
  align-items: center;
}

.detail-link {
  font-size: 24rpx;
}

.hero-amount {
  display: flex;
  align-items: baseline;
  justify-content: center;
  margin-top: 28rpx;
}

.amount-prefix {
  font-size: 40rpx;
  font-weight: 600;
}

.amount-value {
  margin-left: 8rpx;
  font-size: 84rpx;
  font-weight: 700;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
  margin-top: 28rpx;
}

.stat-item,
.vehicle-stat,
.feature-card {
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.14);
}

.stat-label,
.vehicle-stat-label,
.feature-subtitle,
.vehicle-subtitle,
.section-link {
  color: rgba(255, 255, 255, 0.88);
  font-size: 24rpx;
}

.stat-value {
  display: block;
  margin-top: 8rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.withdraw-btn,
.light-btn,
.ghost-small-btn {
  border-radius: var(--dd-radius);
  font-size: var(--dd-mini-body);
}

.withdraw-btn {
  min-height: 88rpx;
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
}
.withdraw-btn:not([disabled]):hover,
.withdraw-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.withdraw-btn[disabled] {
  background: var(--dd-teal-100);
  color: var(--dd-text-secondary);
}

.light-btn {
  margin-top: 28rpx;
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1rpx solid var(--dd-nav);
}

.empty-badge {
  display: grid;
  place-items: center;
  width: 116rpx;
  height: 116rpx;
  border-radius: 50%;
  margin-bottom: 16rpx;
  background: var(--dd-teal-100);
}
.empty-image { width: 72rpx; height: 72rpx; }

.section {
  margin-bottom: 28rpx;
}

.section-title,
.section-link,
.vehicle-title,
.feature-title {
  color: var(--dd-ink);
}

.section-link {
  color: var(--dd-link);
}

.vehicle-list,
.feature-grid {
  display: grid;
  gap: 20rpx;
}

.vehicle-card {
  overflow: hidden;
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
  border: 1rpx solid var(--dd-line);
}

.vehicle-image {
  width: 100%;
  height: 280rpx;
  background: var(--dd-line-soft);
}

.vehicle-body {
  padding: 24rpx;
}

.vehicle-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.vehicle-title {
  font-size: 32rpx;
  font-weight: 600;
}

.vehicle-subtitle {
  color: var(--dd-text-muted);
}

.status-pill {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  font-size: 22rpx;

  &.status-renting {
    background: var(--dd-success-soft);
    color: var(--dd-success);
  }

  &.status-idle {
    background: var(--dd-teal-100);
    color: var(--dd-teal-700);
  }

  &.status-maintenance {
    background: var(--dd-warning-soft);
    color: var(--dd-warning);
  }
}

.vehicle-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12rpx;
  margin: 20rpx 0;
}

.vehicle-stat {
  background: var(--dd-bg);
}

.vehicle-stat-label {
  color: var(--dd-text-muted);
}

.vehicle-stat-value {
  display: block;
  margin-top: 8rpx;
  color: var(--dd-orange-600);
  font-size: 28rpx;
  font-weight: 600;
}

.ghost-small-btn {
  flex: 1;
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1rpx solid var(--dd-nav);
}

.feature-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.feature-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
}

.feature-title {
  font-size: 30rpx;
  font-weight: 700;
}

.feature-subtitle {
  display: block;
  margin-top: 10rpx;
  color: var(--dd-text-muted);
}

.feature-badge {
  display: inline-block;
  margin-top: 18rpx;
  color: var(--dd-nav);
  font-size: 22rpx;
  font-weight: 600;
}

.aux-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.aux-card {
  min-height: 180rpx;
}
</style>
