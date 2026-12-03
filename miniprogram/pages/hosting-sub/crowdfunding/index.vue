<template>
  <view class="crowdfunding-page">
    <view class="hero-banner">
      <text class="hero-title">众筹中心</text>
      <text class="hero-subtitle">从车型挑选到项目认购，先把真实募集主链路跑通。</text>
    </view>

    <view class="notice-card">
      <text>风险提示：众筹项目需经平台审核后进入募集，收益预估不代表固定承诺。</text>
    </view>

    <view class="tab-bar">
      <view
        v-for="tab in tabs"
        :key="tab.key"
        class="tab-item"
        :class="{ active: currentTab === tab.key }"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
      </view>
    </view>

    <view v-if="currentTab === 'models'" class="section">
      <view class="section-header">
        <text class="section-title">推荐车型</text>
        <text class="section-link" @click="goToModelList">全部车型</text>
      </view>

      <view v-if="hotModels.length === 0" class="empty-card">暂无推荐车型</view>

      <view v-for="model in hotModels" :key="model.id" class="card" @click="goToModelDetail(model.id)">
        <image :src="model.thumbnail" class="card-image" mode="aspectFill"></image>
        <view class="card-body">
          <view class="card-top">
            <text class="card-title">{{ model.name }}</text>
            <text v-if="model.isRecommended" class="badge">推荐</text>
          </view>
          <text class="card-subtitle">{{ model.brand }}</text>
          <view class="meta-row">
            <text>购置价 {{ formatWan(model.purchasePrice) }}</text>
            <text>建议 {{ model.suggestedShares }} 份</text>
          </view>
          <view class="meta-row">
            <text>预估月收益 ¥{{ formatAmount(model.estimatedMonthlyIncome) }}</text>
            <text class="highlight">{{ model.estimatedAnnualReturn }}%</text>
          </view>
        </view>
      </view>
    </view>

    <view v-else-if="currentTab === 'projects'" class="section">
      <view class="section-header">
        <text class="section-title">募集中的项目</text>
        <text class="section-link" @click="goToProjects">更多项目</text>
      </view>

      <view v-if="projects.length === 0" class="empty-card">暂无进行中的众筹项目</view>

      <view v-for="project in projects" :key="project.id" class="card" @click="goToProjectDetail(project.id)">
        <image :src="project.model.thumbnail" class="card-image" mode="aspectFill"></image>
        <view class="card-body">
          <view class="card-top">
            <text class="card-title">{{ project.title }}</text>
            <text class="status-chip">{{ project.statusText }}</text>
          </view>
          <text class="card-subtitle">{{ project.model.brand }} {{ project.model.name }}</text>
          <view class="progress-track">
            <view class="progress-fill" :style="{ width: `${project.progress}%` }"></view>
          </view>
          <view class="meta-row">
            <text>已募 {{ project.soldShares }}/{{ project.totalShares }} 份</text>
            <text>剩余 {{ project.remainingShares }} 份</text>
          </view>
          <view class="meta-row">
            <text>单份 ¥{{ formatAmount(project.pricePerShare) }}</text>
            <text class="highlight">{{ project.estimatedAnnualReturn }}%</text>
          </view>
        </view>
      </view>
    </view>

    <view v-else class="section">
      <view v-if="!isLogin" class="empty-card">
        <text class="empty-text">登录后可查看我的认购、持有份额和统计汇总。</text>
        <button class="primary-button" @click="goToLogin">立即登录</button>
      </view>

      <view v-else>
        <view class="stats-card">
          <view class="stats-item">
            <text class="stats-value">{{ stats.projectCount }}</text>
            <text class="stats-label">参与项目</text>
          </view>
          <view class="stats-item">
            <text class="stats-value">{{ stats.totalShares }}</text>
            <text class="stats-label">持有份额</text>
          </view>
          <view class="stats-item">
            <text class="stats-value">¥{{ formatAmount(stats.totalInvestment) }}</text>
            <text class="stats-label">累计投入</text>
          </view>
        </view>

        <view class="section-header compact">
          <text class="section-title">我的份额</text>
          <text class="section-link" @click="goToMyCrowdfunding">查看全部</text>
        </view>

        <view v-if="myShares.length === 0" class="empty-card">暂无持有份额，去看看合适的项目吧。</view>

        <view v-for="share in myShares.slice(0, 3)" :key="share.id" class="card" @click="goToProjectDetail(share.projectId)">
          <view class="card-body">
            <view class="card-top">
              <text class="card-title">{{ share.project.title }}</text>
              <text class="status-chip">{{ share.project.statusText }}</text>
            </view>
            <text class="card-subtitle">{{ share.project.model.brand }} {{ share.project.model.name }}</text>
            <view class="meta-row">
              <text>持有 {{ share.shares }} 份</text>
              <text>投入 ¥{{ formatAmount(share.amount) }}</text>
            </view>
            <view class="meta-row">
              <text>持有天数 {{ share.holdingDays }}</text>
              <text class="highlight">{{ share.project.estimatedAnnualReturn }}%</text>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import {
  getCrowdfundingModels,
  getCrowdfundingProjects,
  getCrowdfundingStats,
  getMyCrowdfundingShares
} from '@/api/crowdfunding'
import { isLoggedIn } from '@/utils/auth'
import { logger } from '@/utils/logger'
import {
  normalizeCrowdfundingModelSummary,
  normalizeCrowdfundingProject,
  normalizeCrowdfundingShare
} from '@/utils/crowdfunding'
import type { CrowdfundingProject, CrowdfundingShare, CrowdfundingStats, CrowdfundingVehicleModel } from '@/types/crowdfunding'

const tabs = [
  { key: 'models', label: '推荐车型' },
  { key: 'projects', label: '众筹项目' },
  { key: 'mine', label: '我的参与' }
] as const

const currentTab = ref<(typeof tabs)[number]['key']>('models')
const isLogin = ref(false)
const hotModels = ref<CrowdfundingVehicleModel[]>([])
const projects = ref<CrowdfundingProject[]>([])
const myShares = ref<CrowdfundingShare[]>([])
const stats = ref<CrowdfundingStats>({
  projectCount: 0,
  totalShares: 0,
  totalInvestment: 0,
  totalIncome: 0,
  averageReturn: 0,
  monthIncome: 0
})

onLoad(() => {
  refreshLoginState()
  void loadData()
})

onShow(() => {
  refreshLoginState()
  if (currentTab.value === 'mine' && isLogin.value) {
    void loadMine()
  }
})

function refreshLoginState() {
  isLogin.value = isLoggedIn()
}

async function loadData() {
  try {
    const [modelPayload, projectPayload] = await Promise.all([
      getCrowdfundingModels({ page: 1, pageSize: 4 }),
      getCrowdfundingProjects({ page: 1, pageSize: 5 })
    ])

    hotModels.value = Array.isArray(modelPayload.data?.list)
      ? modelPayload.data.list.map((item) => normalizeCrowdfundingModelSummary(item))
      : []

    projects.value = Array.isArray(projectPayload.data?.list)
      ? projectPayload.data.list.map((item) => normalizeCrowdfundingProject(item))
      : []

    if (isLogin.value) {
      await loadMine()
    }
  } catch (error) {
    logger.error('加载众筹首页失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  }
}

async function loadMine() {
  try {
    const [sharePayload, statsPayload] = await Promise.all([getMyCrowdfundingShares(), getCrowdfundingStats()])
    myShares.value = Array.isArray(sharePayload.data)
      ? sharePayload.data.map((item) => normalizeCrowdfundingShare(item))
      : []
    stats.value = statsPayload.data || stats.value
  } catch (error) {
    logger.error('加载我的众筹数据失败', error)
    myShares.value = []
  }
}

function switchTab(tab: (typeof tabs)[number]['key']) {
  currentTab.value = tab
  if (tab === 'mine' && isLogin.value) {
    void loadMine()
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

function formatWan(value: number) {
  return `${(Number(value || 0) / 10000).toFixed(1)}万`
}

function goToModelList() {
  uni.navigateTo({ url: '/pages/hosting-sub/crowdfunding/models' })
}

function goToModelDetail(id: string) {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/model-detail?id=${id}` })
}

function goToProjects() {
  uni.navigateTo({ url: '/pages/hosting-sub/crowdfunding/projects' })
}

function goToProjectDetail(id: string) {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/project-detail?id=${id}` })
}

function goToMyCrowdfunding() {
  uni.navigateTo({ url: '/pages/hosting-sub/crowdfunding/my-crowdfunding' })
}

function goToLogin() {
  uni.navigateTo({ url: '/pages/auth/login' })
}
</script>

<style scoped lang="scss">
.crowdfunding-page {
  min-height: 100vh;
  padding: 24rpx 24rpx 48rpx;
  background: var(--dd-bg);
}

.hero-banner,
.notice-card,
.card,
.empty-card,
.stats-card,
.tab-bar {
  background: var(--dd-surface);
  border-radius: 24rpx;
}

.hero-banner {
  padding: 36rpx 32rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
}

.hero-title {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
}

.hero-subtitle {
  display: block;
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.5;
  opacity: 0.92;
}

.notice-card {
  margin-top: 20rpx;
  padding: 24rpx;
  color: var(--dd-warning);
  font-size: 24rpx;
  line-height: 1.5;
}

.tab-bar {
  display: flex;
  margin-top: 20rpx;
  padding: 10rpx;
  gap: 10rpx;
}

.tab-item {
  flex: 1;
  text-align: center;
  padding: 18rpx 0;
  border-radius: 18rpx;
  color: var(--dd-text-secondary);
  font-size: 26rpx;
}

.tab-item.active {
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-weight: 600;
}

.section {
  margin-top: 24rpx;
  display: grid;
  gap: 20rpx;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 6rpx;
}

.section-header.compact {
  margin-top: 8rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.section-link {
  color: var(--dd-teal-700);
  font-size: 24rpx;
}

.card {
  overflow: hidden;
}

.card-image {
  width: 100%;
  height: 280rpx;
  background: var(--dd-line);
}

.card-body {
  padding: 24rpx;
  display: grid;
  gap: 14rpx;
}

.card-top,
.meta-row,
.stats-card {
  display: flex;
  justify-content: space-between;
  gap: 12rpx;
}

.card-title {
  flex: 1;
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.card-subtitle {
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.badge,
.status-chip {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-size: 22rpx;
}

.meta-row {
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.highlight {
  color: var(--dd-orange-600);
  font-weight: 700;
}

.progress-track {
  height: 12rpx;
  background: var(--dd-line-soft);
  border-radius: 999rpx;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--dd-orange-600);
}

.stats-card {
  padding: 28rpx 24rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
}

.stats-item {
  flex: 1;
  text-align: center;
}

.stats-value {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
}

.stats-label {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
  opacity: 0.9;
}

.empty-card {
  padding: 40rpx 28rpx;
  text-align: center;
  color: var(--dd-text-secondary);
  font-size: 26rpx;
  line-height: 1.6;
}

.empty-text {
  display: block;
  margin-bottom: 20rpx;
}

.primary-button {
  margin-top: 12rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-action-primary);
  color: var(--dd-surface);
  min-height: 88rpx;
}
</style>
