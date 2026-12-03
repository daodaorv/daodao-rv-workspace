<template>
  <view class="promotion-center-page">
    <!-- 页面内容 -->
    <view class="page-content">
      <!-- 推广数据卡片 -->
      <view class="stats-card">
        <view class="stats-header">
          <view class="header-left">
            <u-icon name="grid-fill" size="24" color="var(--dd-nav)"></u-icon>
            <text class="header-title">我的推广数据</text>
          </view>
          <u-icon name="reload" size="20" color="var(--dd-nav)" @click="handleRefresh"></u-icon>
        </view>

        <view class="stats-grid">
          <view class="stat-item">
            <text class="stat-value">{{ totalShares }}</text>
            <text class="stat-label">总分享次数</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ totalViews }}</text>
            <text class="stat-label">总访问次数</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ totalConversions }}</text>
            <text class="stat-label">总转化次数</text>
          </view>
          <view class="stat-item">
            <text class="stat-value">{{ conversionRate }}%</text>
            <text class="stat-label">转化率</text>
          </view>
        </view>
      </view>

      <!-- 邀请统计卡片 -->
      <view class="invite-stats-card">
        <view class="card-header">
          <view class="header-left">
            <u-icon name="account-fill" size="24" color="var(--dd-action-primary)"></u-icon>
            <text class="header-title">邀请统计</text>
          </view>
        </view>

        <view class="invite-grid">
          <view class="invite-item">
            <text class="invite-value">{{ inviteStats.totalInvites }}</text>
            <text class="invite-label">累计邀请</text>
          </view>
          <view class="invite-item">
            <text class="invite-value">{{ inviteStats.successfulRegistrations }}</text>
            <text class="invite-label">成功注册</text>
          </view>
          <view class="invite-item">
            <text class="invite-value">{{ inviteStats.completedFirstOrders }}</text>
            <text class="invite-label">完成首单</text>
          </view>
          <view class="invite-item">
            <text class="invite-value">¥{{ inviteStats.totalRewards }}</text>
            <text class="invite-label">累计奖励</text>
          </view>
        </view>
      </view>

      <view v-if="commissionEnabled" class="invite-stats-card commission-card">
        <view class="card-header"><text class="header-title">订单分润收益</text></view>
        <view class="invite-grid">
          <view class="invite-item"><text class="invite-value">¥{{ (commissionSummary.amountCents / 100).toFixed(2) }}</text><text class="invite-label">累计分润</text></view>
          <view class="invite-item"><text class="invite-value">¥{{ (commissionSummary.payableCents / 100).toFixed(2) }}</text><text class="invite-label">待结算分润</text></view>
        </view>
      </view>

      <!-- 快捷操作 -->
      <view class="quick-actions-card">
        <view class="card-header">
          <text class="header-title">快捷操作</text>
        </view>

        <view class="actions-grid">
          <view class="action-item" @click="handleInviteFriend">
            <view class="action-icon-box action-icon-box--primary">
              <u-icon name="share" size="28" color="var(--dd-nav)"></u-icon>
            </view>
            <text class="action-name">邀请好友</text>
          </view>

          <view v-if="posterEnabled" class="action-item" @click="handleGeneratePoster">
            <view class="action-icon-box">
              <u-icon name="photo" size="28" color="var(--dd-nav)"></u-icon>
            </view>
            <text class="action-name">生成海报</text>
          </view>

          <view class="action-item" @click="navigateTo('/pages/business/share/achievements')">
            <view class="action-icon-box">
              <u-icon name="star" size="28" color="var(--dd-nav)"></u-icon>
            </view>
            <text class="action-name">我的成就</text>
          </view>

          <view class="action-item" @click="handleCopyInviteCode">
            <view class="action-icon-box">
              <u-icon name="file-text" size="28" color="var(--dd-nav)"></u-icon>
            </view>
            <text class="action-name">复制邀请码</text>
          </view>
        </view>
      </view>

      <!-- 我的邀请码 -->
      <view class="invite-code-card">
        <view class="card-header">
          <text class="header-title">我的邀请码</text>
        </view>

        <view class="invite-code-box">
          <text class="invite-code-text">{{ inviteCode }}</text>
          <u-button
            plain
            color="var(--dd-nav)"
            size="small"
            @click="handleCopyInviteCode"
          >
            <u-icon name="copy" size="16" style="margin-right: 4rpx"></u-icon>
            复制
          </u-button>
        </view>

        <view class="invite-code-tip">
          <u-icon name="info-circle" size="14" color="var(--dd-text-muted)"></u-icon>
          <text>好友使用您的邀请码注册，双方都可获得奖励</text>
        </view>
      </view>

      <!-- 奖励规则 -->
      <view class="reward-rules-card">
        <view class="card-header">
          <view class="header-left">
            <u-icon name="gift-fill" size="24" color="var(--dd-action-primary)"></u-icon>
            <text class="header-title">奖励规则</text>
          </view>
        </view>

        <view class="rules-list">
          <view
            v-for="rule in rewardRules"
            :key="rule.id"
            class="rule-item"
          >
            <text class="rule-icon">{{ rule.icon }}</text>
            <view class="rule-content">
              <text class="rule-title">{{ rule.title }}</text>
              <text class="rule-desc">{{ rule.description }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 推广记录 -->
      <view class="promotion-records-card">
        <view class="card-header">
          <text class="header-title">最近推广记录</text>
          <view v-if="commissionEnabled" class="header-right" @click="openCommissionDetails">
            <text class="more-text">查看分润明细</text>
            <u-icon name="arrow-right" size="14" color="var(--dd-link)"></u-icon>
          </view>
        </view>

        <view class="records-list">
          <view
            v-for="record in recentRecords"
            :key="record.id"
            class="record-item"
          >
            <u-avatar
              :src="record.avatar"
              size="50"
            />
            <view class="record-info">
              <view class="record-name">{{ record.username }}</view>
              <view class="record-time">{{ formatTime(record.registerTime) }}</view>
            </view>
            <view class="record-status">
              <u-tag
                :text="getStatusText(record.status)"
                :color="record.status === 'registered' ? 'var(--dd-nav)' : 'var(--dd-success)'"
                :bg-color="record.status === 'registered' ? 'var(--dd-teal-100)' : 'var(--dd-success-soft)'"
                border-color="var(--dd-line)"
                size="mini"
              />
            </view>
          </view>

          <!-- 空状态 -->
          <u-empty
            v-if="recentRecords.length === 0"
            mode="list"
            text="暂无推广记录"
            :show="!loading"
          />
        </view>
      </view>
    </view>

    <!-- 邀请面板 -->
    <InviteSheet
      v-model:show="showInviteSheet"
      :invite-code="inviteCode"
      :stats="inviteStats"
      :generating="isGeneratingPoster"
      :poster="posterEnabled"
      @copy-code="handleCopyInviteCode"
      @generate-poster="handleGeneratePoster"
      @share-to-friend="handleShareToFriend"
      @view-records="showInviteRecords"
    />

    <!-- 海报预览 -->
    <PosterPreview
      v-model:show="showPosterPopup"
      :poster-image="posterImage"
      @save="handleSavePoster"
    />

    <!-- 加载状态 -->
    <view v-if="loading" class="loading-overlay">
      <u-loading-icon color="#055E6B" mode="circle" size="50"></u-loading-icon>
      <text class="loading-text">加载中...</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getPromotionPosterTemplate, type PosterTemplateItem } from '@/api/content'
import type { InviteRecord, InviteStats } from '@/types/share'
import { ShareScene } from '@/types/share'
import { useInvite } from '@/composables/useShare'
import { useShareAchievement } from '@/composables/useShareAchievement'
import { shareApi } from '@/api/share'
import { shareRewardRules } from '@/config/share-config'
import { savePosterToAlbum } from '@/utils/poster'
import { logger } from '@/utils/logger'
import { requireLogin, isLoggedIn, buildRedirectUrl } from '@/utils/auth'
import InviteSheet from '@/components/share/InviteSheet.vue'
import PosterPreview from '@/components/share/PosterPreview.vue'

/**
 * 推广中心页面
 * @description 整合所有分享推广功能的中心页面
 */

// 登录状态管理
const pageReady = ref(false)
const redirectUrl = ref('/pages/profile-sub/promotion-center')
let cachedRouteParams: Record<string, any> | null = null

// 状态
const loading = ref(false)
const recentRecords = ref<InviteRecord[]>([])
const showPosterPopup = ref(false)
const posterImage = ref('')
const isGeneratingPoster = ref(false)
const posterEnabled = ref(false)

const loadPosterCapability = async () => {
  try {
    const { data } = await shareApi.capabilities()
    posterEnabled.value = data.poster === true
    return posterEnabled.value
  } catch {
    posterEnabled.value = false
    return undefined
  }
}

const showPosterUnavailable = (enabled: boolean | undefined) => {
  uni.showToast({
    title: enabled === false ? '微信分享海报尚未启用' : '海报生成失败',
    icon: 'none'
  })
}

const fallbackPosterTemplate: PosterTemplateItem = {
  id: 'promotion-poster-fallback',
  title: '邀请好友，共享优惠',
  subtitle: '注册即送新人专享券',
  image: '/static/share/invite-bg.jpg'
}

const posterTemplate = ref<PosterTemplateItem>(fallbackPosterTemplate)

const resolveRemoteImageUrl = (value: string) => {
  const normalized = value.trim()
  if (normalized.startsWith('https://') || normalized.startsWith('http://')) {
    return normalized
  }
  return undefined
}

// 使用邀请功能
const {
  inviteCode,
  showInviteSheet,
  openInviteSheet,
  generateInviteCode
} = useInvite()

const createEmptyInviteStats = (): InviteStats => ({
  totalInvites: 0,
  successfulRegistrations: 0,
  completedFirstOrders: 0,
  totalRewards: 0
})

const getInviteCodeValue = async () => {
  if (!inviteCode.value) {
    await generateInviteCode()
  }

  return inviteCode.value
}

// 使用分享成就功能
const {
  totalShares,
  totalViews,
  totalConversions,
  conversionRate,
  refresh: refreshStats
} = useShareAchievement()

// 邀请统计
const inviteStats = ref<InviteStats>(createEmptyInviteStats())
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
function showInviteRecords() {
  showInviteSheet.value = false
  uni.pageScrollTo({ selector: '.promotion-records-card' })
}
function openCommissionDetails() {
  if (commissionEnabled) navigateTo('/pages/profile-sub/commission-earnings')
}
const commissionSummary = ref({ amountCents: 0, adjustmentCents: 0, payableCents: 0 })

// 奖励规则
const rewardRules = computed(() => shareRewardRules)

/**
 * 加载邀请统计
 */
const loadInviteStats = async () => {
  try {
    const res = await shareApi.getInviteStats()
    inviteStats.value = res.data
  } catch (error) {
    inviteStats.value = createEmptyInviteStats()
    logger.error('加载邀请统计失败', error)
  }
}

const loadCommissionSummary = async () => {
  if (!commissionEnabled) return
  try {
    const res = await shareApi.getMyCommissionEarnings({ rentalPromotion: 'true', page: 1, pageSize: 1 })
    commissionSummary.value = res.data.summary
  } catch (error) {
    commissionSummary.value = { amountCents: 0, adjustmentCents: 0, payableCents: 0 }
    logger.error('加载订单分润收益失败', error)
  }
}

/**
 * 加载最近推广记录
 */
const loadRecentRecords = async () => {
  try {
    loading.value = true
    const res = await shareApi.getInviteRecords({
      page: 1,
      pageSize: 5
    })
    recentRecords.value = Array.isArray(res.data) ? res.data : []
  } catch (error) {
    recentRecords.value = []
    logger.error('加载推广记录失败', error)
  } finally {
    loading.value = false
  }
}

/**
 * 刷新数据
 */
const handleRefresh = async () => {
  try {
    await Promise.all([
      loadPosterCapability(),
      loadPosterDecoration(),
      refreshStats(),
      loadInviteStats(),
      loadCommissionSummary(),
      loadRecentRecords()
    ])
    uni.showToast({
      title: '刷新成功',
      icon: 'success'
    })
  } catch (error) {
    logger.error('刷新失败', error)
  }
}

/**
 * 邀请好友
 */
const handleInviteFriend = async () => {
  await getInviteCodeValue()
  void loadPosterCapability()
  await openInviteSheet()
}

/**
 * 生成海报
 */
const handleGeneratePoster = async () => {
  if (isGeneratingPoster.value) return
  isGeneratingPoster.value = true

  try {
    const enabled = await loadPosterCapability()
    if (!enabled) {
      showPosterUnavailable(enabled)
      return
    }

    const currentInviteCode = await getInviteCodeValue()
    const response = await shareApi.generatePoster({
      scene: ShareScene.INVITE,
      businessId: currentInviteCode,
      page: '/pages/auth/register',
      title: posterTemplate.value.title || fallbackPosterTemplate.title,
      subtitle: posterTemplate.value.subtitle || fallbackPosterTemplate.subtitle,
      imageUrl: resolveRemoteImageUrl(posterTemplate.value.image || fallbackPosterTemplate.image),
      width: 750
    })

    const imagePath = response.data.url.trim()
    if (!imagePath) {
      throw new Error('后端未返回海报图片')
    }

    posterImage.value = imagePath
    showPosterPopup.value = true
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error && error.statusCode === 503) {
      showPosterUnavailable(await loadPosterCapability())
      return
    }
    logger.error('海报生成失败', error)
    showPosterUnavailable(undefined)
  } finally {
    isGeneratingPoster.value = false
  }
}

/**
 * 保存海报
 */
const handleSavePoster = async () => {
  try {
    await savePosterToAlbum(posterImage.value)
    showPosterPopup.value = false
  } catch (error) {
    logger.error('保存海报失败', error)
  }
}

/**
 * 分享给朋友
 */
const handleShareToFriend = () => {
  uni.showToast({
    title: '请点击右上角分享',
    icon: 'none',
    duration: 2000
  })
}

/**
 * 复制邀请码
 */
const handleCopyInviteCode = async () => {
  try {
    const currentInviteCode = await getInviteCodeValue()

    await uni.setClipboardData({
      data: currentInviteCode
    })

    uni.showToast({
      title: '邀请码已复制',
      icon: 'success'
    })

    logger.info('邀请码已复制', { code: currentInviteCode })
  } catch (error) {
    logger.error('复制邀请码失败', error)
    uni.showToast({
      title: '复制失败',
      icon: 'none'
    })
  }
}

/**
 * 导航到指定页面
 */
const navigateTo = (url: string) => {
  uni.navigateTo({ url })
}

/**
 * 格式化时间
 */
const formatTime = (time: string) => {
  const date = new Date(time)
  const now = new Date()
  const diff = now.getTime() - date.getTime()

  // 小于1分钟
  if (diff < 60000) {
    return '刚刚'
  }
  // 小于1小时
  if (diff < 3600000) {
    return `${Math.floor(diff / 60000)}分钟前`
  }
  // 小于1天
  if (diff < 86400000) {
    return `${Math.floor(diff / 3600000)}小时前`
  }
  // 小于7天
  if (diff < 604800000) {
    return `${Math.floor(diff / 86400000)}天前`
  }

  // 超过7天显示日期
  return `${date.getMonth() + 1}-${date.getDate()}`
}

/**
 * 获取状态文本
 */
const getStatusText = (status: string) => {
  return status === 'registered' ? '已注册' : '已完成首单'
}

/**
 * 初始化页面数据
 */
const initPageData = async () => {
  await getInviteCodeValue()
  await Promise.all([loadInviteStats(), loadRecentRecords()])
}

const loadPosterDecoration = async () => {
  try {
    const template = await getPromotionPosterTemplate()
    posterTemplate.value = template ?? fallbackPosterTemplate
  } catch (error) {
    logger.warn('加载推广海报模板失败，使用本地兜底', error)
    posterTemplate.value = fallbackPosterTemplate
  }
}

/**
 * 页面初始化设置
 */
let pageSetup: Promise<void> | undefined

const setupPromotionCenterPage = () => {
  pageSetup ??= (async () => {
    await Promise.all([loadPosterCapability(), loadPosterDecoration()])
    await initPageData()
    await loadCommissionSummary()
    pageReady.value = true
  })().finally(() => { pageSetup = undefined })
  return pageSetup
}

/**
 * 确保用户已登录
 */
const ensureAuth = (options: any) => {
  redirectUrl.value = buildRedirectUrl('/pages/profile-sub/promotion-center', options || {})
  if (isLoggedIn()) {
    return true
  }
  return requireLogin(redirectUrl.value)
}

/**
 * 页面加载时检查登录状态
 */
onLoad(async (options: any) => {
  cachedRouteParams = options || {}
  pageReady.value = false
  if (!ensureAuth(cachedRouteParams)) {
    return
  }
  await setupPromotionCenterPage()
})

/**
 * 页面显示时检查登录状态（从登录页返回时）
 */
onShow(async () => {
  if (!pageReady.value && cachedRouteParams && isLoggedIn()) {
    await setupPromotionCenterPage()
  } else if (pageReady.value && isLoggedIn()) {
    // 页面已初始化且已登录，刷新数据
    await handleRefresh()
  }
})

/**
 * 初始化（保留用于其他初始化逻辑）
 */
onMounted(() => {
  // 其他初始化逻辑可以放在这里
})
</script>

<style lang="scss" scoped>
.promotion-center-page {
  min-height: 100vh;
  background: var(--dd-bg);
}

.page-content {
  padding: 24rpx;
}

// 统计卡片
.stats-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;

  .stats-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24rpx;

    .header-left {
      display: flex;
      align-items: center;
      gap: 16rpx;

      .header-title {
        font-size: 36rpx;
        font-weight: bold;
        color: var(--dd-ink);
      }
    }
  }

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 24rpx;

    .stat-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      background: var(--dd-orange-100);
      border-radius: 16rpx;
      padding: 24rpx;

      .stat-value {
        font-size: 40rpx;
        font-weight: bold;
        color: var(--dd-action-primary);
        margin-bottom: 8rpx;
      }

      .stat-label {
        font-size: 24rpx;
        color: var(--dd-text-secondary);
      }
    }
  }
}

// 邀请统计卡片
.invite-stats-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 16rpx rgba(45, 45, 45, 0.04);

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24rpx;

    .header-left {
      display: flex;
      align-items: center;
      gap: 16rpx;
    }

    .header-title {
      font-size: 36rpx;
      font-weight: bold;
      color: var(--dd-ink);
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 4rpx;
      transition: all 0.2s ease;

      &:active {
        opacity: 0.7;
      }

      .more-text {
        font-size: 24rpx;
        color: var(--dd-link);
      }
    }
  }

  .invite-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 24rpx;

    .invite-item {
      display: flex;
      flex-direction: column;
      align-items: center;

      .invite-value {
        font-size: 40rpx;
        font-weight: bold;
        color: var(--dd-action-primary);
        margin-bottom: 8rpx;
      }

      .invite-label {
        font-size: 24rpx;
        color: var(--dd-text-muted);
      }
    }
  }
}

// 快捷操作卡片
.quick-actions-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 16rpx rgba(45, 45, 45, 0.04);

  .card-header {
    margin-bottom: 24rpx;

    .header-title {
      font-size: 36rpx;
      font-weight: bold;
      color: var(--dd-ink);
    }
  }

  .actions-grid {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 24rpx;

    .action-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16rpx;
      transition: all 0.2s ease;

      &:active {
        transform: scale(0.95);
      }

      .action-icon-box {
        width: 88rpx;
        height: 88rpx;
        background: var(--dd-teal-100);
        border-radius: 24rpx;
        display: flex;
        align-items: center;
        justify-content: center;

        &--primary {
          background: var(--dd-orange-100);
        }
      }

      .action-name {
        font-size: 24rpx;
        color: var(--dd-nav);
      }
    }
  }
}

// 邀请码卡片
.invite-code-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 16rpx rgba(45, 45, 45, 0.04);

  .card-header {
    margin-bottom: 24rpx;

    .header-title {
      font-size: 36rpx;
      font-weight: bold;
      color: var(--dd-ink);
    }
  }

  .invite-code-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24rpx 24rpx;
    background: var(--dd-orange-100);
    border-radius: 24rpx;
    margin-bottom: 24rpx;
    border: 1rpx solid var(--dd-line);

    .invite-code-text {
      font-size: 40rpx;
      font-weight: bold;
      color: var(--dd-action-primary);
      letter-spacing: 4rpx;
    }
  }

  .invite-code-tip {
    display: flex;
    align-items: center;
    gap: 8rpx;
    font-size: 24rpx;
    color: var(--dd-text-muted);
  }
}

// 奖励规则卡片
.reward-rules-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 16rpx rgba(45, 45, 45, 0.04);

  .card-header {
    margin-bottom: 24rpx;

    .header-left {
      display: flex;
      align-items: center;
      gap: 16rpx;

      .header-title {
        font-size: 36rpx;
        font-weight: bold;
        color: var(--dd-ink);
      }
    }
  }

  .rules-list {
    .rule-item {
      display: flex;
      align-items: flex-start;
      margin-bottom: 24rpx;

      &:last-child {
        margin-bottom: 0;
      }

      .rule-icon {
        font-size: 36rpx;
        margin-right: 24rpx;
        flex-shrink: 0;
      }

      .rule-content {
        flex: 1;
        display: flex;
        flex-direction: column;

        .rule-title {
          font-size: 28rpx;
          color: var(--dd-ink);
          margin-bottom: 4rpx;
        }

        .rule-desc {
          font-size: 24rpx;
          color: var(--dd-text-muted);
        }
      }
    }
  }
}

// 推广记录卡片
.promotion-records-card {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 16rpx rgba(45, 45, 45, 0.04);

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24rpx;

    .header-title {
      font-size: 36rpx;
      font-weight: bold;
      color: var(--dd-ink);
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 4rpx;
      transition: all 0.2s ease;

      &:active {
        opacity: 0.7;
      }

      .more-text {
        font-size: 24rpx;
        color: var(--dd-link);
      }
    }
  }

  .records-list {
    .record-item {
      display: flex;
      align-items: center;
      padding: 24rpx 0;
      border-bottom: 1rpx solid var(--dd-line-soft);
      transition: all 0.2s ease;

      &:last-child {
        border-bottom: none;
      }

      &:active {
        opacity: 0.7;
      }

      .record-info {
        flex: 1;
        margin-left: 24rpx;

        .record-name {
          font-size: 28rpx;
          color: var(--dd-ink);
          margin-bottom: 8rpx;
        }

        .record-time {
          font-size: 24rpx;
          color: var(--dd-text-muted);
        }
      }

      .record-status {
        flex-shrink: 0;
      }
    }
  }
}

.loading-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.9);
  z-index: 9999;

  .loading-text {
    margin-top: 24rpx;
    font-size: 28rpx;
    color: var(--dd-text-muted);
  }
}
</style>
