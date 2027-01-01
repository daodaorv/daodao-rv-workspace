<template>
  <view class="page">
    <view v-if="!enabled" class="notice">租赁推广分润尚未开放</view>
    <template v-else>
      <view class="notice">订单完成并满足结算条件后入账。退款时按参与分润的金额冲减。</view>
      <view v-for="item in items" :key="item.id" class="row">
        <view>
          <text class="order">{{ item.orderNo || item.orderId }}</text>
          <text class="meta">分享推广 · {{ statusLabel(item) }}</text>
          <text v-if="item.distributableBasisCents != null && item.shareBasisPoints != null" class="meta">可分配金额 ¥{{ (item.distributableBasisCents / 100).toFixed(2) }} · 推广比例 {{ item.shareBasisPoints / 100 }}%</text>
          <text v-if="item.adjustmentCents" class="meta">已冲减 ¥{{ (item.adjustmentCents / 100).toFixed(2) }}</text>
        </view>
        <text class="amount">¥{{ (item.payableCents / 100).toFixed(2) }}</text>
      </view>
      <view v-if="error" class="notice error">{{ error }}</view>
      <view v-else-if="!loading && !items.length" class="notice">暂无租赁推广分润</view>
      <button v-if="!finished" :loading="loading" @tap="loadMore">{{ error ? '重试' : '加载更多' }}</button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { shareApi } from '../../api/share'

type Earnings = Awaited<ReturnType<typeof shareApi.getMyCommissionEarnings>>['data']['items'][number]
const enabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const items = ref<Earnings[]>([])
const page = ref(1)
const loading = ref(false)
const finished = ref(false)
const error = ref('')

function statusLabel(item: Earnings) {
  if (!item.postedAt) return '未入账'
  if (item.status === 'settled') return '已结算'
  if (item.adjustmentCents) return '已入账，含退款冲减'
  return '已入账'
}

async function loadMore() {
  if (!enabled || loading.value || finished.value) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await shareApi.getMyCommissionEarnings({ rentalPromotion: 'true', page: page.value, pageSize: 20 })
    items.value.push(...data.items)
    page.value++
    finished.value = items.value.length >= data.total || data.items.length === 0
  } catch {
    error.value = '分润明细加载失败，请重试'
  } finally {
    loading.value = false
  }
}

onMounted(loadMore)
</script>

<style scoped>
.page { min-height: 100vh; padding: 24rpx; background: var(--dd-bg); color: var(--dd-ink); }
.notice { margin-bottom: 24rpx; color: var(--dd-nav); padding: 20rpx; background: var(--dd-surface); border-radius: 16rpx; }
.error { color: var(--dd-danger); }
.row { display: flex; justify-content: space-between; align-items: center; gap: 12rpx; background: var(--dd-surface); padding: 24rpx; border-bottom: 1rpx solid var(--dd-line-soft); }
.order, .meta { display: block; }
.meta { margin-top: 8rpx; color: var(--dd-nav); font-size: 24rpx; }
.amount { color: var(--dd-ink); font-weight: 700; }
button { margin-top: 24rpx; background: var(--dd-action-primary); color: var(--dd-action-primary-text); }
button:not([disabled]):hover,
button:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
