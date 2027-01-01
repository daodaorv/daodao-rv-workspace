<template>
  <view class="favorites-page">
    <view v-if="favorites.length" class="vehicle-list">
      <view v-for="record in favorites" :key="record.vehicleId" class="fav-card" @tap="openVehicle(record)">
        <view class="card-image-wrapper">
          <image v-if="record.vehicle?.image" :src="resolveVehicleImageUrl(record.vehicle.image)" mode="aspectFill" class="vehicle-image" />
          <view class="fav-action-btn" aria-label="取消收藏" @tap.stop="removeFavorite(record.vehicleId)">
            <u-icon name="heart-fill" color="var(--dd-danger)" size="20" />
          </view>
          <text v-if="!record.vehicle" class="status-tag">已不可预订</text>
        </view>
        <view class="card-content">
          <view class="header-row">
            <text class="title u-line-1">{{ record.vehicle?.name || '已下架车辆' }}</text>
            <view v-if="record.vehicle && record.vehicle.price != null" class="price-box">
              <text class="currency">¥</text><text class="price">{{ record.vehicle.price }}</text><text class="unit">/日</text>
            </view>
          </view>
          <template v-if="record.vehicle">
            <view class="tags-row"><text v-for="tag in record.vehicle.tags.slice(0, 3)" :key="tag" class="tag">{{ tag }}</text></view>
            <view class="specs-row">
              <text v-if="record.vehicle.type" class="spec-text">{{ record.vehicle.type }}</text>
              <text v-if="record.vehicle.seats" class="spec-text">{{ record.vehicle.seats }}座</text>
              <text v-if="record.vehicle.transmission" class="spec-text">{{ record.vehicle.transmission }}</text>
            </view>
          </template>
        </view>
      </view>
      <uni-load-more v-if="!loadError" :status="loading ? 'loading' : hasMore ? 'more' : 'noMore'" />
    </view>
    <view v-if="loadError" class="empty-state">
      <text class="empty-text">收藏列表加载失败</text>
      <button class="browse-btn" @tap="loadFavorites(!favorites.length)">重试</button>
    </view>
    <view v-else-if="!favorites.length && loading" class="empty-state">正在加载收藏…</view>
    <view v-else-if="!favorites.length" class="empty-state">
      <text class="empty-text">暂无收藏的房车</text>
      <button class="browse-btn" @tap="goHome">去逛逛</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app'
import { getFavoriteVehicles, setVehicleFavorite, type FavoriteRecord } from '@/api/vehicle'
import { requireLogin, getToken } from '@/utils/auth'
import { resolveVehicleImageUrl } from '@/utils/image-url'

const favorites = ref<FavoriteRecord[]>([])
const loading = ref(false)
const hasMore = ref(false)
const loadError = ref(false)
let page = 1
let revision = 0
let removing = false

async function loadFavorites(refresh = false) {
  if (!refresh && (loading.value || !hasMore.value)) return
  const current = ++revision
  if (refresh) {
    favorites.value = []
    page = 1
    hasMore.value = true
  }
  const token = getToken()
  if (!requireLogin('/pages/profile-sub/favorites')) {
    loading.value = false
    loadError.value = false
    uni.stopPullDownRefresh()
    return
  }
  loading.value = true
  loadError.value = false
  try {
    const result = await getFavoriteVehicles({ page, pageSize: 10 })
    if (revision !== current || getToken() !== token) return
    favorites.value = refresh ? result.list : [...favorites.value, ...result.list]
    hasMore.value = favorites.value.length < result.total && result.list.length > 0
    page++
  } catch {
    if (revision === current) loadError.value = true
  } finally {
    if (revision === current) {
      loading.value = false
      uni.stopPullDownRefresh()
    }
  }
}

async function removeFavorite(vehicleId: string) {
  if (removing) return
  removing = true
  const token = getToken()
  try {
    const result = await uni.showModal({ title: '取消收藏', content: '确定取消收藏这辆房车吗？' })
    if (!result.confirm || getToken() !== token) return
    await setVehicleFavorite(vehicleId, false)
    if (getToken() !== token) return
    favorites.value = favorites.value.filter(item => item.vehicleId !== vehicleId)
    uni.showToast({ title: '已取消收藏', icon: 'none' })
    await loadFavorites(true)
  } catch {
    uni.showToast({ title: '取消收藏失败，请重试', icon: 'none' })
  } finally {
    removing = false
  }
}

function openVehicle(record: FavoriteRecord) {
  if (record.vehicle) uni.navigateTo({ url: `/pages/vehicle/detail?id=${encodeURIComponent(record.vehicleId)}` })
}
const goHome = () => uni.switchTab({ url: '/pages/index/index' })
onShow(() => void loadFavorites(true))
onPullDownRefresh(() => void loadFavorites(true))
onReachBottom(() => void loadFavorites())
</script>

<style scoped lang="scss">
// Tokens
$card-radius: 24rpx;
$text-main: var(--dd-ink);
$text-sub: var(--dd-text-muted);

.favorites-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  padding: 24rpx;
  box-sizing: border-box;
}

.vehicle-list {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.fav-card {
  background: var(--dd-surface);
  border-radius: $card-radius;
  overflow: hidden;
  box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.04);
  transition: transform 0.1s;

  &:active {
    transform: scale(0.99);
  }
}

// 1. Image Area
.card-image-wrapper {
  position: relative;
  width: 100%;
  height: 360rpx; // Tall image height
  background: var(--dd-line-soft);
}

.vehicle-image {
  width: 100%;
  height: 100%;
}

.fav-action-btn {
  position: absolute;
  top: 24rpx;
  right: 24rpx;
  width: 64rpx;
  height: 64rpx;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(4px);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4rpx 12rpx rgba(0,0,0,0.08);
  z-index: 2;
  
  &:active {
    transform: scale(0.9);
  }
}

.status-tag {
  position: absolute;
  left: 24rpx;
  top: 24rpx;
  background: rgba(0,0,0,0.6);
  color: var(--dd-surface);
  font-size: 20rpx;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
}

// 2. Content Area
.card-content {
  padding: 24rpx;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16rpx;
}

.title {
  flex: 1;
  font-size: 32rpx;
  font-weight: 600;
  color: $text-main;
  margin-right: 16rpx;
}

.price-box {
  flex-shrink: 0;
  display: flex;
  align-items: baseline;
  color: var(--dd-orange-700);
}

.currency {
  font-size: 24rpx;
  font-weight: 600;
  margin-right: 4rpx;
}

.price {
  font-size: 40rpx;
  font-family: 'DIN Alternate', sans-serif;
  font-weight: 600;
  line-height: 1;
}

.unit {
  font-size: 22rpx;
  color: $text-sub;
  margin-left: 4rpx;
}

// Tags
.tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 20rpx;
}

.tag {
  font-size: 20rpx;
  color: var(--dd-text-secondary);
  background: var(--dd-bg);
  padding: 4rpx 12rpx;
  border-radius: 6rpx;
}

// Specs
.specs-row {
  display: flex;
  align-items: center;
  padding-top: 20rpx;
  border-top: 1rpx solid var(--dd-line-soft);
}

.spec-item {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.spec-text {
  font-size: 22rpx;
  color: $text-sub;
}

.spec-divider {
  width: 1rpx;
  height: 20rpx;
  background: var(--dd-line);
  margin: 0 16rpx;
}

// Empty State
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-top: 200rpx;

  .empty-image {
    width: 320rpx;
    height: 320rpx;
    margin-bottom: 40rpx;
  }

  .empty-text {
    font-size: 28rpx;
    color: $text-sub;
    margin-bottom: 48rpx;
  }

  .browse-btn {
    width: 240rpx;
    height: 80rpx;
    line-height: 80rpx;
    background: var(--dd-action-primary);
    color: var(--dd-action-primary-text);
    font-size: 28rpx;
    border-radius: 40rpx;
    font-weight: 600;
    
    &:active {
      opacity: 0.9;
      transform: scale(0.98);
    }
  }
  .browse-btn:not([disabled]):hover,
  .browse-btn:not([disabled]):active {
    color: var(--dd-action-primary-interactive-text);
    background: var(--dd-orange-700);
  }
}
</style>
