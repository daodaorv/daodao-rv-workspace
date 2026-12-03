<template>
  <view class="page">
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

    <view class="tab-bar">
      <view class="tab-item" :class="{ active: currentTab === 'projects' }" @click="currentTab = 'projects'">
        我的项目
      </view>
      <view class="tab-item" :class="{ active: currentTab === 'shares' }" @click="currentTab = 'shares'">
        我的份额
      </view>
    </view>

    <view v-if="currentTab === 'projects'">
      <view v-if="projects.length === 0" class="empty-card">暂未参与或发起项目</view>
      <view v-for="project in projects" :key="project.id" class="card" @click="goToProjectDetail(project.id)">
        <view class="card-top">
          <text class="card-title">{{ project.title }}</text>
          <text class="status-chip">{{ project.statusText }}</text>
        </view>
        <text class="card-subtitle">{{ project.model.brand }} {{ project.model.name }}</text>
        <view class="meta-row">
          <text>我的份额 {{ project.myShares }}</text>
          <text>已募 {{ project.soldShares }}/{{ project.totalShares }}</text>
        </view>
        <view class="meta-row">
          <text>我的投入 ¥{{ formatAmount(project.myInvestment) }}</text>
          <text class="highlight">{{ project.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>

    <view v-else>
      <view v-if="shares.length === 0" class="empty-card">暂未持有众筹份额</view>
      <view v-for="share in shares" :key="share.id" class="card" @click="goToProjectDetail(share.projectId)">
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
          <text>持有 {{ share.holdingDays }} 天</text>
          <text class="highlight">{{ share.project.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { getCrowdfundingStats, getMyCrowdfundingProjects, getMyCrowdfundingShares } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import { normalizeCrowdfundingProject, normalizeCrowdfundingShare } from '@/utils/crowdfunding'
import type { CrowdfundingProject, CrowdfundingShare, CrowdfundingStats } from '@/types/crowdfunding'

const currentTab = ref<'projects' | 'shares'>('projects')
const projects = ref<CrowdfundingProject[]>([])
const shares = ref<CrowdfundingShare[]>([])
const stats = ref<CrowdfundingStats>({
  projectCount: 0,
  totalShares: 0,
  totalInvestment: 0,
  totalIncome: 0,
  averageReturn: 0,
  monthIncome: 0
})

onLoad(() => {
  void loadData()
})

onShow(() => {
  void loadData()
})

onPullDownRefresh(() => {
  void loadData()
})

async function loadData() {
  try {
    const [statsPayload, projectPayload, sharePayload] = await Promise.all([
      getCrowdfundingStats(),
      getMyCrowdfundingProjects(),
      getMyCrowdfundingShares()
    ])

    stats.value = statsPayload.data || stats.value
    projects.value = Array.isArray(projectPayload.data)
      ? projectPayload.data.map((item) => normalizeCrowdfundingProject(item))
      : []
    shares.value = Array.isArray(sharePayload.data)
      ? sharePayload.data.map((item) => normalizeCrowdfundingShare(item))
      : []
  } catch (error) {
    logger.error('加载我的众筹失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  } finally {
    uni.stopPullDownRefresh()
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

function goToProjectDetail(id: string) {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/project-detail?id=${id}` })
}
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding: 24rpx;
  background: var(--dd-bg);
}

.stats-card,
.tab-bar,
.card,
.empty-card {
  background: var(--dd-surface);
  border-radius: 24rpx;
}

.stats-card {
  display: flex;
  gap: 12rpx;
  padding: 28rpx 20rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
}

.stats-item {
  flex: 1;
  text-align: center;
}

.stats-value {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
}

.stats-label {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
}

.tab-bar {
  display: flex;
  gap: 10rpx;
  margin: 20rpx 0;
  padding: 10rpx;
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

.card {
  padding: 24rpx;
  margin-bottom: 20rpx;
  display: grid;
  gap: 14rpx;
}

.card-top,
.meta-row {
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

.card-subtitle,
.meta-row {
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.status-chip {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-size: 22rpx;
}

.highlight {
  color: var(--dd-orange-600);
  font-weight: 700;
}

.empty-card {
  padding: 40rpx 28rpx;
  text-align: center;
  color: var(--dd-text-secondary);
  font-size: 26rpx;
}
</style>
