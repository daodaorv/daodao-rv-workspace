<template>
  <view class="vehicle-page">
    <view class="summary-card">
      <text class="summary-title">{{ copy.summaryTitle }}</text>
      <view class="summary-grid">
        <view class="summary-item">
          <text class="summary-label">{{ copy.totalVehiclesLabel }}</text>
          <text class="summary-value">{{ vehicles.length }}</text>
        </view>
        <view class="summary-item">
          <text class="summary-label">{{ copy.totalMonthIncomeLabel }}</text>
          <text class="summary-value">¥{{ formatAmount(totalMonthIncome) }}</text>
        </view>
        <view class="summary-item">
          <text class="summary-label">{{ copy.operatingCountLabel }}</text>
          <text class="summary-value">{{ operatingCount }}</text>
        </view>
      </view>
    </view>

    <view v-if="pageLoading" class="state-card">
      <u-loading-icon mode="circle" size="24"></u-loading-icon>
      <text class="state-text">{{ copy.loading }}</text>
    </view>

    <view v-else-if="vehicles.length === 0" class="state-card">
      <u-icon name="car" size="72" color="var(--dd-text-muted)"></u-icon>
      <text class="empty-title">{{ copy.emptyTitle }}</text>
      <text class="state-text">{{ copy.emptySubtitle }}</text>
      <button class="ghost-btn" @tap="goToHostingCenter">{{ copy.backToCenter }}</button>
    </view>

    <view v-else class="list">
      <view v-for="vehicle in vehicles" :key="vehicle.id" class="vehicle-card" @tap="goToVehicleDetail(vehicle.id)">
        <image class="vehicle-image" :src="vehicle.thumbnail || '/static/logo.png'" mode="aspectFill"></image>
        <view class="vehicle-body">
          <view class="vehicle-header">
            <view class="vehicle-copy">
              <text class="vehicle-title">{{ vehicle.plateNumber || vehicle.name }}</text>
              <text class="vehicle-subtitle">{{ vehicle.location || copy.noLocation }}</text>
            </view>
            <text class="status-pill" :class="`status-${vehicle.status}`">{{ vehicle.statusText }}</text>
          </view>

          <view class="stat-row">
            <view class="stat-card">
              <text class="stat-label">{{ copy.todayIncomeLabel }}</text>
              <text class="stat-value">¥{{ formatAmount(vehicle.todayIncome) }}</text>
            </view>
            <view class="stat-card">
              <text class="stat-label">{{ copy.monthIncomeLabel }}</text>
              <text class="stat-value">¥{{ formatAmount(vehicle.monthIncome) }}</text>
            </view>
            <view class="stat-card">
              <text class="stat-label">{{ copy.totalIncomeLabel }}</text>
              <text class="stat-value">¥{{ formatAmount(vehicle.totalIncome) }}</text>
            </view>
          </view>

          <view class="action-row">
            <button class="ghost-btn" @tap.stop="goToVehicleDetail(vehicle.id)">{{ vehiclesWithPendingCosts.has(vehicle.id) ? '确认待支付成本单' : copy.viewDetail }}</button>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { getHostingVehicles } from '@/api/hosting'
import { get } from '@/utils/request'
import type { HostingVehicleSummary } from '@/types/hosting'

const copy = {
  summaryTitle: '我的托管车辆',
  totalVehiclesLabel: '车辆数',
  totalMonthIncomeLabel: '本月收益',
  operatingCountLabel: '运营中',
  loading: '正在同步托管车辆列表...',
  emptyTitle: '暂时没有托管车辆',
  emptySubtitle: '完成自有车托管审核后，这里会展示已绑定的真实车辆。',
  backToCenter: '返回托管中心',
  noLocation: '待补充门店位置',
  todayIncomeLabel: '今日收益',
  monthIncomeLabel: '本月收益',
  totalIncomeLabel: '累计收益',
  viewDetail: '查看详情'
}

const pageLoading = ref(false)
const vehicles = ref<HostingVehicleSummary[]>([])
const vehiclesWithPendingCosts = ref(new Set<string>())
let loadVersion = 0

const totalMonthIncome = computed(() =>
  vehicles.value.reduce((sum, item) => sum + Number(item.monthIncome || 0), 0)
)
const operatingCount = computed(() => vehicles.value.filter((item) => item.status === 'renting').length)

function formatAmount(value: number) {
  return Number(value || 0).toFixed(2)
}

function showToast(title: string) {
  uni.showToast({
    title,
    icon: 'none'
  })
}

async function loadVehicles() {
  const version = ++loadVersion
  pageLoading.value = true
  vehiclesWithPendingCosts.value = new Set()
  const [vehicleResult, costsResult] = await Promise.allSettled([
    getHostingVehicles(),
    get<{ items: Array<{ vehicleId: string }> }>('/v1/hosting/cost-charges', { status: 'pending' })
  ])
  if (version !== loadVersion) return
  if (vehicleResult.status === 'fulfilled') {
    vehicles.value = Array.isArray(vehicleResult.value) ? vehicleResult.value : []
  } else {
    const error = vehicleResult.reason
    showToast(error instanceof Error ? error.message : '托管车辆加载失败')
  }
  if (costsResult.status === 'fulfilled') {
    vehiclesWithPendingCosts.value = new Set(costsResult.value.data.items.map(charge => charge.vehicleId))
  }
  pageLoading.value = false
  uni.stopPullDownRefresh()
}

function goToHostingCenter() {
  uni.navigateBack({
    delta: 1
  })
}

function goToVehicleDetail(vehicleId: string) {
  uni.navigateTo({
    url: `/pages/hosting-sub/vehicle-detail/index?id=${vehicleId}`
  })
}

onShow(() => {
  void loadVehicles()
})

onPullDownRefresh(() => {
  void loadVehicles()
})
</script>

<style scoped lang="scss">
.vehicle-page {
  min-height: 100vh;
  background: var(--dd-bg);
  padding: 20rpx 24rpx 48rpx;
}

.summary-card {
  margin-bottom: 24rpx;
  padding: 32rpx;
  border-radius: 28rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.summary-title,
.empty-title {
  font-size: 32rpx;
  font-weight: 700;
}

.summary-grid,
.stat-row,
.action-row,
.vehicle-header {
  display: grid;
  gap: 16rpx;
}

.summary-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 20rpx;
}

.summary-item,
.stat-card {
  padding: 18rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.14);
}

.summary-label,
.state-text,
.vehicle-subtitle,
.stat-label {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.9);
}

.summary-value {
  display: block;
  margin-top: 8rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 320rpx;
  gap: 16rpx;
  border-radius: 24rpx;
  background: var(--dd-surface);
}

.state-text {
  color: var(--dd-text-muted);
}

.list {
  display: grid;
  gap: 16rpx;
}

.vehicle-card {
  overflow: hidden;
  border-radius: 24rpx;
  background: var(--dd-surface);
  box-shadow: 0 8rpx 20rpx rgba(15, 23, 42, 0.06);
}

.vehicle-image {
  width: 100%;
  height: 280rpx;
  background: var(--dd-line-soft);
}

.vehicle-body {
  padding: 24rpx;
}

.vehicle-header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.vehicle-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.vehicle-title,
.stat-value {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.vehicle-subtitle,
.stat-label {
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

.stat-row {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 18rpx;
}

.stat-card {
  background: var(--dd-bg);
}

.stat-value {
  display: block;
  margin-top: 8rpx;
  color: var(--dd-orange-600);
}

.action-row {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 20rpx;
}

.ghost-btn {
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  font-size: var(--dd-mini-body);
}

.ghost-btn::after {
  border: none;
}
</style>
