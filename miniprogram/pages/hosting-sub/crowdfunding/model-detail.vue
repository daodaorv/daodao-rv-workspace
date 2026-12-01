<template>
  <view class="page">
    <swiper class="swiper" :indicator-dots="true" :autoplay="true" circular>
      <swiper-item v-for="image in model.images" :key="image">
        <image :src="image" class="swiper-image" mode="aspectFill"></image>
      </swiper-item>
    </swiper>

    <view class="section">
      <view class="headline">
        <view>
          <text class="title">{{ model.name }}</text>
          <text class="subtitle">{{ model.brand }}</text>
        </view>
        <text v-if="model.isRecommended" class="badge">推荐</text>
      </view>

      <view class="price-card">
        <view class="metric">
          <text class="metric-label">购置价</text>
          <text class="metric-value">{{ formatWan(model.purchasePrice) }}</text>
        </view>
        <view class="metric">
          <text class="metric-label">建议单份</text>
          <text class="metric-value">¥{{ formatAmount(model.suggestedPricePerShare) }}</text>
        </view>
        <view class="metric">
          <text class="metric-label">预估年化</text>
          <text class="metric-value highlight">{{ model.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>

    <view class="section">
      <text class="section-title">车型参数</text>
      <view class="spec-grid">
        <view v-for="item in specItems" :key="item.label" class="spec-item">
          <text class="spec-label">{{ item.label }}</text>
          <text class="spec-value">{{ item.value }}</text>
        </view>
      </view>
    </view>

    <view class="section">
      <text class="section-title">车型说明</text>
      <text class="description">{{ model.description || '暂无详细说明' }}</text>
    </view>

    <view class="bottom-bar">
      <button class="primary-button" @click="viewProjects">查看项目</button>
      <button class="ghost-button" @click="startCrowdfunding">发起项目申请</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getCrowdfundingModelDetail } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import { normalizeCrowdfundingModelSummary } from '@/utils/crowdfunding'
import type { CrowdfundingVehicleModel } from '@/types/crowdfunding'

const modelId = ref('')
const model = ref<CrowdfundingVehicleModel>({
  id: '',
  name: '',
  brand: '',
  thumbnail: '',
  images: [],
  purchasePrice: 0,
  suggestedShares: 0,
  suggestedPricePerShare: 0,
  estimatedMonthlyIncome: 0,
  estimatedAnnualReturn: 0,
  description: '',
  specifications: {},
  isRecommended: false,
  projectCount: 0
})

const specItems = computed(() => {
  const specs = model.value.specifications || {}
  return [
    { label: '座位', value: specs.seats ? `${specs.seats} 座` : '--' },
    { label: '长度', value: specs.length ? `${specs.length}` : '--' },
    { label: '宽度', value: specs.width ? `${specs.width}` : '--' },
    { label: '高度', value: specs.height ? `${specs.height}` : '--' },
    { label: '载客', value: specs.capacity ? `${specs.capacity} 人` : '--' },
    { label: '燃料', value: typeof specs.fuelType === 'string' && specs.fuelType ? specs.fuelType : '--' }
  ]
})

onLoad((options) => {
  if (options?.id) {
    modelId.value = String(options.id)
    void loadDetail()
  }
})

async function loadDetail() {
  try {
    const payload = await getCrowdfundingModelDetail(modelId.value)
    model.value = normalizeCrowdfundingModelSummary(payload.data)
  } catch (error) {
    logger.error('加载众筹车型详情失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  }
}

function formatAmount(value: number) {
  return Number(value || 0).toLocaleString()
}

function formatWan(value: number) {
  return `${(Number(value || 0) / 10000).toFixed(1)}万`
}

function viewProjects() {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/projects?modelId=${modelId.value}` })
}

function startCrowdfunding() {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/create?modelId=${modelId.value}` })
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

.headline {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
}

.title {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.subtitle {
  display: block;
  margin-top: 10rpx;
  color: var(--dd-text-secondary);
  font-size: 26rpx;
}

.badge {
  height: fit-content;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-size: 22rpx;
}

.price-card {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16rpx;
  margin-top: 28rpx;
}

.metric {
  padding: 22rpx 18rpx;
  border-radius: 20rpx;
  background: var(--dd-line-soft);
}

.metric-label {
  display: block;
  color: var(--dd-text-secondary);
  font-size: 22rpx;
}

.metric-value {
  display: block;
  margin-top: 12rpx;
  color: var(--dd-ink);
  font-size: 30rpx;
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

.spec-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 18rpx;
  margin-top: 24rpx;
}

.spec-item {
  padding: 20rpx;
  background: var(--dd-line-soft);
  border-radius: 18rpx;
}

.spec-label {
  display: block;
  color: var(--dd-text-secondary);
  font-size: 22rpx;
}

.spec-value {
  display: block;
  margin-top: 10rpx;
  color: var(--dd-ink);
  font-size: 26rpx;
  font-weight: 600;
}

.description {
  display: block;
  margin-top: 20rpx;
  font-size: 26rpx;
  color: var(--dd-ink);
  line-height: 1.7;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20rpx;
  padding: 20rpx 24rpx 36rpx;
  background: rgba(255, 255, 255, 0.96);
}

.ghost-button,
.primary-button {
  border-radius: 999rpx;
}

.ghost-button {
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  min-height: 88rpx;
}

.primary-button {
  background: var(--dd-action-primary);
  color: var(--dd-surface);
  border-radius: var(--dd-radius);
  min-height: 88rpx;
}
</style>
