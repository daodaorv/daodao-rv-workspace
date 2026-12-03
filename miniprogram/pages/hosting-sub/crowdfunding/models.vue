<template>
  <view class="page">
    <view class="toolbar">
      <view
        v-for="option in sortOptions"
        :key="option.value"
        class="toolbar-chip"
        :class="{ active: currentSort === option.value }"
        @click="selectSort(option.value)"
      >
        {{ option.label }}
      </view>
    </view>

    <view v-if="models.length === 0 && !loading" class="empty-card">暂无可展示的众筹车型</view>

    <view v-for="model in sortedModels" :key="model.id" class="card" @click="goToDetail(model.id)">
      <image :src="model.thumbnail" class="card-image" mode="aspectFill"></image>
      <view class="card-body">
        <view class="card-top">
          <text class="card-title">{{ model.name }}</text>
          <text v-if="model.isRecommended" class="badge">推荐</text>
        </view>
        <text class="card-subtitle">{{ model.brand }}</text>
        <view class="meta-row">
          <text>购置价 {{ formatWan(model.purchasePrice) }}</text>
          <text>{{ model.projectCount }} 个项目</text>
        </view>
        <view class="meta-row">
          <text>建议 {{ model.suggestedShares }} 份</text>
          <text class="highlight">{{ model.estimatedAnnualReturn }}%</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app'
import { getCrowdfundingModels } from '@/api/crowdfunding'
import { logger } from '@/utils/logger'
import { normalizeCrowdfundingModelSummary } from '@/utils/crowdfunding'
import type { CrowdfundingVehicleModel } from '@/types/crowdfunding'

const models = ref<CrowdfundingVehicleModel[]>([])
const loading = ref(false)
const currentPage = ref(1)
const hasMore = ref(true)
const currentSort = ref<'recommended' | 'price' | 'return'>('recommended')

const sortOptions = [
  { label: '推荐优先', value: 'recommended' },
  { label: '价格最低', value: 'price' },
  { label: '收益优先', value: 'return' }
] as const

const sortedModels = computed(() => {
  const list = [...models.value]

  if (currentSort.value === 'price') {
    return list.sort((left, right) => left.purchasePrice - right.purchasePrice)
  }

  if (currentSort.value === 'return') {
    return list.sort((left, right) => right.estimatedAnnualReturn - left.estimatedAnnualReturn)
  }

  return list.sort((left, right) => {
    if (left.isRecommended !== right.isRecommended) {
      return left.isRecommended ? -1 : 1
    }

    return right.projectCount - left.projectCount
  })
})

onLoad(() => {
  void loadModels(true)
})

onPullDownRefresh(() => {
  currentPage.value = 1
  hasMore.value = true
  void loadModels(true)
})

onReachBottom(() => {
  if (!loading.value && hasMore.value) {
    currentPage.value += 1
    void loadModels()
  }
})

async function loadModels(refresh = false) {
  if (loading.value) {
    return
  }

  loading.value = true
  try {
    const payload = await getCrowdfundingModels({
      page: currentPage.value,
      pageSize: 10
    })
    const list = Array.isArray(payload.data?.list)
      ? payload.data.list.map((item) => normalizeCrowdfundingModelSummary(item))
      : []

    models.value = refresh ? list : [...models.value, ...list]
    hasMore.value = Boolean(payload.data?.hasMore)
  } catch (error) {
    logger.error('加载众筹车型列表失败', error)
    uni.showToast({
      title: '加载失败',
      icon: 'none'
    })
  } finally {
    loading.value = false
    uni.stopPullDownRefresh()
  }
}

function selectSort(sort: 'recommended' | 'price' | 'return') {
  currentSort.value = sort
}

function goToDetail(id: string) {
  uni.navigateTo({ url: `/pages/hosting-sub/crowdfunding/model-detail?id=${id}` })
}

function formatWan(value: number) {
  return `${(Number(value || 0) / 10000).toFixed(1)}万`
}
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding: 24rpx;
  background: var(--dd-bg);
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
  background: var(--dd-surface);
  border-radius: 24rpx;
}

.toolbar-chip {
  padding: 14rpx 24rpx;
  font-size: 24rpx;
  color: var(--dd-text-secondary);
}

.toolbar-chip.active {
  background: var(--dd-teal-100);
  color: var(--dd-teal-700);
  font-weight: 600;
}

.card {
  overflow: hidden;
  margin-bottom: 20rpx;
}

.card-image {
  width: 100%;
  height: 260rpx;
  background: var(--dd-line);
}

.card-body {
  padding: 24rpx;
  display: grid;
  gap: 12rpx;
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
  color: var(--dd-text-secondary);
  font-size: 24rpx;
}

.badge {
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
