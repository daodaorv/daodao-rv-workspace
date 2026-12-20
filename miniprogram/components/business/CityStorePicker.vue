<template>
  <u-popup
    :show="show"
    mode="bottom"
    :closeable="false"
    :z-index="10075"
    :safe-area-inset-bottom="true"
    @close="close"
  >
    <view class="picker-popup">
      <view class="popup-header">
        <text class="popup-title">{{ title }}</text>
        <view class="close-btn" @tap="close">
          <u-icon name="close" size="22" color="#86909C"></u-icon>
        </view>
      </view>

      <view v-if="type === 'city'" class="search-bar">
        <view class="search-input-box">
          <u-icon name="search" size="18" color="#86909C"></u-icon>
          <input
            v-model="searchText"
            class="search-input"
            type="text"
            placeholder="搜索城市"
            placeholder-class="placeholder"
          />
          <u-icon v-if="searchText" name="close" size="18" color="#C9CDD4" @tap="searchText = ''"></u-icon>
        </view>
      </view>

      <scroll-view scroll-y class="popup-content">
        <block v-if="type === 'city'">
          <view v-if="!searchText && hotCities.length > 0" class="section">
            <text class="section-title">热门城市</text>
            <view class="hot-cities">
              <view v-for="city in hotCities" :key="city.id" class="hot-city-tag" @tap="selectItem(city)">
                {{ city.name }}
              </view>
            </view>
          </view>

          <view class="section">
            <text v-if="!searchText" class="section-title">全部城市</text>
            <view class="list-panel">
              <view
                v-for="city in filteredCities"
                :key="city.id"
                class="list-item"
                @tap="selectItem(city)"
              >
                <text class="item-name">{{ city.name }}</text>
                <u-icon v-if="selectedId === city.id" name="checkbox-mark" size="20" color="#FF9F29"></u-icon>
              </view>

              <view v-if="filteredCities.length === 0" class="empty-tip">未找到相关城市</view>
            </view>
          </view>
        </block>

        <view v-else class="section section--store">
          <view class="list-panel">
            <view
              v-for="store in safeData"
              :key="store.id"
              class="list-item"
              @tap="selectItem(store)"
            >
              <view class="store-info">
                <text class="item-name">{{ store.name }}</text>
                <text v-if="store.address" class="item-desc">{{ store.address }}</text>
              </view>
              <view class="store-item-actions">
                <view
                  class="store-detail-btn"
                  hover-class="store-detail-btn--hover"
                  @tap.stop="goToStoreDetail(store)"
                >
                  <text class="store-detail-btn__text">详情</text>
                </view>
                <u-icon v-if="selectedId === store.id" name="checkbox-mark" size="20" color="var(--dd-orange-600)"></u-icon>
              </view>
            </view>

            <view v-if="safeData.length === 0" class="empty-tip">当前城市暂无可选门店</view>
          </view>
        </view>
      </scroll-view>

      <view class="popup-footer">
        <view class="all-stores-entry" hover-class="all-stores-entry--hover" @tap.stop="goToAllStores">
          <text class="all-stores-entry__text">查看全部门店</text>
          <u-icon name="arrow-right" size="14" color="var(--dd-nav)" />
        </view>
      </view>
    </view>
  </u-popup>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

interface LocationPoint {
  lat: number
  lng: number
}

interface Item {
  id: string
  name: string
  address?: string
  cityId?: string
  [key: string]: unknown
}

const props = defineProps<{
  type: 'city' | 'store'
  title: string
  data?: Item[] | null
  selectedId?: string
  cityId?: string
  userLocation?: LocationPoint | null
}>()

const emit = defineEmits<{
  (event: 'confirm', data: Item): void
}>()

const HOT_CITY_NAMES = ['北京', '上海', '成都', '深圳', '广州', '杭州', '三亚', '西安', '重庆']

const show = ref(false)
const searchText = ref('')

const safeData = computed<Item[]>(() => {
  if (!Array.isArray(props.data)) {
    return []
  }

  return props.data
    .filter((item): item is Item => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'))
    .map((item) => ({
      ...item,
      id: item.id.trim(),
      name: item.name.trim(),
      address: typeof item.address === 'string' ? item.address.trim() : undefined
    }))
    .filter((item) => item.id.length > 0 && item.name.length > 0)
})

const hotCities = computed(() => safeData.value.filter((city) => HOT_CITY_NAMES.includes(city.name)))

const filteredCities = computed(() => {
  const keyword = searchText.value.trim()
  if (!keyword) {
    return safeData.value
  }

  return safeData.value.filter((city) => city.name.includes(keyword))
})

function selectItem(item: Item) {
  emit('confirm', item)
  close()
}

function resolveActiveCityId() {
  const propCityId = typeof props.cityId === 'string' ? props.cityId.trim() : ''
  if (propCityId) {
    return propCityId
  }
  if (props.type === 'city') {
    return typeof props.selectedId === 'string' ? props.selectedId.trim() : ''
  }
  const firstStoreCityId = safeData.value[0]?.cityId
  return typeof firstStoreCityId === 'string' ? firstStoreCityId.trim() : ''
}

function goToStoreDetail(store: Item) {
  const id = store.id.trim()
  if (!id) {
    return
  }
  close()
  uni.navigateTo({
    url: `/pages/business/store/detail?id=${encodeURIComponent(id)}`
  })
}

function goToAllStores() {
  const activeCityId = resolveActiveCityId()
  close()
  const url = activeCityId
    ? `/pages/business/store/list?cityId=${encodeURIComponent(activeCityId)}`
    : '/pages/business/store/list'
  uni.navigateTo({ url })
}

function open() {
  searchText.value = ''
  show.value = true
}

function close() {
  show.value = false
}

defineExpose({
  open,
  close
})
</script>

<style scoped lang="scss">
.picker-popup {
  display: flex;
  height: 72vh;
  flex-direction: column;
  background: #ffffff;
  border-radius: 32rpx 32rpx 0 0;
  padding-bottom: env(safe-area-inset-bottom);
}

.popup-header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28rpx 32rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.popup-title {
  font-size: 32rpx;
  font-weight: 700;
  color: #1d2129;
}

.close-btn {
  position: absolute;
  right: 32rpx;
  top: 50%;
  padding: 12rpx;
  transform: translateY(-50%);
}

.search-bar {
  padding: 20rpx 32rpx;
  background: #ffffff;
}

.search-input-box {
  display: flex;
  align-items: center;
  gap: 16rpx;
  height: 72rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  background: #f2f3f5;
}

.search-input {
  flex: 1;
  font-size: 28rpx;
  color: #1d2129;
}

.placeholder {
  color: #c9cdd4;
}

.popup-content {
  flex: 1;
  height: 0;
}

.section {
  padding: 28rpx 32rpx;
}

.section--store {
  padding-top: 20rpx;
}

.section-title {
  display: block;
  margin-bottom: 20rpx;
  font-size: 24rpx;
  color: #86909c;
}

.hot-cities {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}

.hot-city-tag {
  min-width: 160rpx;
  height: 64rpx;
  padding: 0 24rpx;
  border-radius: 16rpx;
  background: #f7f8fa;
  color: #1d2129;
  font-size: 26rpx;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.list-panel {
  border-radius: 20rpx;
  background: #ffffff;
  overflow: hidden;
}

.list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  min-height: 96rpx;
  padding: 22rpx 0;
  border-bottom: 1rpx solid #f2f3f5;
}

.list-item:last-child {
  border-bottom: none;
}

.store-info {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 8rpx;
}

.store-item-actions {
  display: inline-flex;
  align-items: center;
  gap: 16rpx;
  flex-shrink: 0;
}

.store-detail-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8rpx 20rpx;
  border: 1rpx solid var(--dd-teal-100);
  border-radius: 999rpx;
  background: var(--dd-teal-50);
}

.store-detail-btn--hover {
  background: var(--dd-teal-100);
}

.store-detail-btn__text {
  font-size: 24rpx;
  font-weight: 500;
  color: var(--dd-nav);
}

.popup-footer {
  padding: 20rpx 32rpx;
  border-top: 1rpx solid var(--dd-line-soft);
  background: var(--dd-surface);
}

.all-stores-entry {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  height: 76rpx;
  border: 1rpx solid var(--dd-teal-100);
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
}

.all-stores-entry--hover {
  background: var(--dd-teal-100);
}

.all-stores-entry__text {
  font-size: 28rpx;
  font-weight: 500;
  color: var(--dd-nav);
}

.item-name {
  font-size: 30rpx;
  color: #1d2129;
}

.item-desc {
  font-size: 24rpx;
  color: #86909c;
}

.empty-tip {
  padding: 72rpx 0;
  text-align: center;
  font-size: 28rpx;
  color: #86909c;
}
</style>
