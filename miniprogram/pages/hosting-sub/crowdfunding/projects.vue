<template>
  <view class="page">
    <view class="toolbar">
      <view
        v-for="option in statusOptions"
        :key="option.value"
        class="toolbar-chip"
        :class="{ active: currentStatus === option.value }"
        @click="selectStatus(option.value)"
      >
        {{ option.label }}
      </view>
    </view>

    <view v-if="projects.length === 0 && !loading" class="empty-card">暂无符合条件的众筹项目</view>

    <view v-for="project in projects" :key="project.id" class="card" @click="goToDetail(project.id)">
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
          <text>参与 {{ project.participantCount }} 人</text>
        </view>
        <view class="meta-row">
          <text>单份 ¥{{ formatAmount(project.pricePerShare) }}</text>
          <text class="highlight">{{ project.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app'
import { getCrowdfundingProjects } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import { normalizeCrowdfundingProject } from '@/utils/crowdfunding'
import type { CrowdfundingProject, CrowdfundingStatus } from '@/types/crowdfunding'

const projects = ref<CrowdfundingProject[]>([])
const currentPage = ref(1)
const hasMore = ref(true)
const loading = ref(false)
const currentStatus = ref<CrowdfundingStatus | ''>('')
const modelId = ref('')

const statusOptions = [
  { label: '全部', value: '' },
  { label: '募集中', value: 'funding' },
  { label: '已完成', value: 'success' }
] as const

onLoad((options) => {
  if (options?.modelId) {
    modelId.value = String(options.modelId)
  }
  void loadProjects(true)
})

onPullDownRefresh(() => {
  currentPage.value = 1
  hasMore.value = true
  void loadProjects(true)
})

onReachBottom(() => {
  if (!loading.value && hasMore.value) {
    currentPage.value += 1
    void loadProjects()
  }
})

async function loadProjects(refresh = false) {
  if (loading.value) {
    return
  }

  loading.value = true
  try {
    const payload = await getCrowdfundingProjects({
      modelId: modelId.value || undefined,
      status: currentStatus.value || undefined,
      page: currentPage.value,
      pageSize: 10
    })
    const list = Array.isArray(payload.data?.list)
      ? payload.data.list.map((item) => normalizeCrowdfundingProject(item as Record<string, unknown>))
      : []
    projects.value = refresh ? list : [...projects.value, ...list]
    hasMore.value = Boolean(payload.data?.hasMore)
  } catch (error) {
    logger.error('加载众筹项目失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  } finally {
    loading.value = false
    uni.stopPullDownRefresh()
  }
}

function selectStatus(status: CrowdfundingStatus | '') {
  currentStatus.value = status
  currentPage.value = 1
  hasMore.value = true
  void loadProjects(true)
}

function goToDetail(id: string) {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/project-detail?id=${id}` })
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding: 24rpx;
  background: #f6f8fb;
}

.toolbar {
  display: flex;
  gap: 16rpx;
  flex-wrap: wrap;
  margin-bottom: 20rpx;
}

.toolbar-chip,
.card,
.empty-card {
  background: #ffffff;
  border-radius: 24rpx;
}

.toolbar-chip {
  padding: 14rpx 24rpx;
  font-size: 24rpx;
  color: #5f6472;
}

.toolbar-chip.active {
  background: #edf4ff;
  color: #1f6fff;
  font-weight: 600;
}

.card {
  overflow: hidden;
  margin-bottom: 20rpx;
}

.card-image {
  width: 100%;
  height: 280rpx;
  background: #e9edf2;
}

.card-body {
  padding: 24rpx;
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
  color: #1d2129;
}

.card-subtitle,
.meta-row {
  font-size: 24rpx;
  color: #5f6472;
}

.status-chip {
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: #edf4ff;
  color: #1f6fff;
  font-size: 22rpx;
}

.progress-track {
  height: 12rpx;
  border-radius: 999rpx;
  background: #edf1f5;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #1f6fff 0%, #00b578 100%);
}

.highlight {
  color: #00b578;
  font-weight: 700;
}

.empty-card {
  padding: 40rpx 28rpx;
  text-align: center;
  color: #5f6472;
  font-size: 26rpx;
}
</style>
