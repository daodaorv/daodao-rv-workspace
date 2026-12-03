<template>
  <view class="page">
    <swiper class="swiper" :indicator-dots="true" :autoplay="true" circular>
      <swiper-item v-for="image in project.images" :key="image">
        <image :src="image" class="swiper-image" mode="aspectFill"></image>
      </swiper-item>
    </swiper>

    <view class="section">
      <view class="headline">
        <view>
          <text class="title">{{ project.title }}</text>
          <text class="subtitle">{{ project.model.brand }} {{ project.model.name }}</text>
        </view>
        <text class="status-chip">{{ project.statusText }}</text>
      </view>

      <view class="meta-grid">
        <view class="meta-card">
          <text class="meta-label">单份价格</text>
          <text class="meta-value">¥{{ formatAmount(project.pricePerShare) }}</text>
        </view>
        <view class="meta-card">
          <text class="meta-label">目标金额</text>
          <text class="meta-value">¥{{ formatAmount(project.targetAmount) }}</text>
        </view>
        <view class="meta-card">
          <text class="meta-label">预估年化</text>
          <text class="meta-value highlight">{{ project.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>

    <view class="section">
      <view class="section-row">
        <text class="section-title">募集进度</text>
        <text class="section-aside">{{ project.progress }}%</text>
      </view>
      <view class="progress-track">
        <view class="progress-fill" :style="{ width: `${project.progress}%` }"></view>
      </view>
      <view class="detail-row">
        <text>已募 {{ project.soldShares }}/{{ project.totalShares }} 份</text>
        <text>剩余 {{ project.remainingShares }} 份</text>
      </view>
      <view class="detail-row">
        <text>参与人数 {{ project.participantCount }}</text>
        <text>募集天数 {{ project.durationDays }}</text>
      </view>
    </view>

    <view class="section">
      <text class="section-title">项目说明</text>
      <text class="description">{{ project.description || '暂无项目说明' }}</text>
      <view v-if="project.reviewRemark" class="review-note">
        <text>审核备注：{{ project.reviewRemark }}</text>
      </view>
    </view>

    <view class="section">
      <text class="section-title">发起人信息</text>
      <view class="initiator-row">
        <image :src="project.initiator.avatar" class="avatar" mode="aspectFill"></image>
        <view class="initiator-meta">
          <text class="initiator-name">{{ project.initiator.name || '平台用户' }}</text>
          <text class="initiator-subtitle">联系人 {{ project.contactName || '--' }} / {{ project.contactPhone || '--' }}</text>
        </view>
      </view>
    </view>

    <view class="bottom-bar">
      <button
        v-if="project.status === 'funding' && project.remainingShares > 0"
        class="primary-button"
        @click="goParticipate"
      >
        立即认购
      </button>
      <button v-else class="ghost-button" disabled>
        {{ project.status === 'pending' ? '审核中' : project.status === 'rejected' ? '已驳回' : '暂不可认购' }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getCrowdfundingProjectDetail } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import { createEmptyCrowdfundingProject, normalizeCrowdfundingProject } from '@/utils/crowdfunding'
import type { CrowdfundingProject } from '@/types/crowdfunding'

const projectId = ref('')
const project = ref<CrowdfundingProject>(createEmptyCrowdfundingProject())

onLoad((options) => {
  if (options?.id) {
    projectId.value = String(options.id)
    void loadProject()
  }
})

async function loadProject() {
  try {
    const payload = await getCrowdfundingProjectDetail(projectId.value)
    project.value = normalizeCrowdfundingProject(payload.data)
  } catch (error) {
    logger.error('加载众筹项目详情失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

function goParticipate() {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/participate?projectId=${projectId.value}` })
}
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding-bottom: 160rpx;
  background: var(--dd-bg);
}

.swiper {
  width: 100%;
  height: 520rpx;
}

.swiper-image {
  width: 100%;
  height: 100%;
  background: var(--dd-line);
}

.section {
  margin: 20rpx 24rpx 0;
  padding: 28rpx;
  background: var(--dd-surface);
  border-radius: 24rpx;
}

.headline,
.section-row,
.detail-row,
.initiator-row {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
}

.title {
  display: block;
  font-size: 38rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.subtitle {
  display: block;
  margin-top: 10rpx;
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.status-chip {
  height: fit-content;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-size: 22rpx;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16rpx;
  margin-top: 24rpx;
}

.meta-card {
  padding: 20rpx 18rpx;
  border-radius: 18rpx;
  background: var(--dd-line-soft);
}

.meta-label {
  display: block;
  color: var(--dd-text-secondary);
  font-size: 22rpx;
}

.meta-value {
  display: block;
  margin-top: 10rpx;
  color: var(--dd-ink);
  font-size: 28rpx;
  font-weight: 700;
}

.highlight {
  color: var(--dd-orange-600);
}

.section-title {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.section-aside,
.detail-row {
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.progress-track {
  margin: 22rpx 0 18rpx;
  height: 12rpx;
  background: var(--dd-line-soft);
  border-radius: 999rpx;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--dd-orange-600);
}

.description {
  display: block;
  margin-top: 18rpx;
  color: var(--dd-ink);
  font-size: 26rpx;
  line-height: 1.7;
}

.review-note {
  margin-top: 18rpx;
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background: var(--dd-warning-soft);
  color: var(--dd-warning);
  font-size: 24rpx;
}

.initiator-row {
  align-items: center;
  margin-top: 20rpx;
}

.avatar {
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  background: var(--dd-line);
}

.initiator-meta {
  flex: 1;
}

.initiator-name {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.initiator-subtitle {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 20rpx 24rpx 36rpx;
  background: rgba(255, 255, 255, 0.96);
}

.primary-button,
.ghost-button {
  border-radius: 999rpx;
}

.primary-button {
  background: var(--dd-action-primary);
  color: var(--dd-surface);
  border-radius: var(--dd-radius);
  min-height: 88rpx;
}

.ghost-button {
  background: var(--dd-line-soft);
  color: var(--dd-text-muted);
}
</style>
