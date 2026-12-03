<template>
  <view class="page">
    <view class="toolbar">
      <view class="status-tabs">
        <view
          v-for="item in statusOptions"
          :key="item.value"
          class="status-tab"
          :class="{ active: currentStatus === item.value }"
          @tap="changeStatus(item.value)"
        >
          {{ item.label }}
        </view>
      </view>
    </view>

    <view v-if="loading && tours.length === 0" class="state-card">加载中...</view>
    <view v-else-if="errorMessage" class="state-card error">{{ errorMessage }}</view>
    <view v-else-if="tours.length === 0" class="state-card">暂无旅游线路</view>

    <view v-else class="list">
      <view
        v-for="item in tours"
        :key="item.id"
        class="card"
        @tap="goToDetail(item.id)"
      >
        <image class="cover" :src="item.image" mode="aspectFill" />
        <view class="card-body">
          <view class="title-row">
            <text class="title">{{ item.title }}</text>
            <text v-if="item.isHot" class="hot-tag">热门</text>
          </view>
          <view class="tag-row">
            <text v-for="tag in item.tags" :key="tag" class="tag">{{ tag }}</text>
          </view>
          <view class="meta-row">
            <text>{{ item.days }}天{{ item.days - 1 }}晚</text>
            <text>{{ item.minPeople }}-{{ item.maxPeople }}人成团</text>
            <text>{{ getStatusText(item.status) }}</text>
          </view>
          <view class="footer-row">
            <view>
              <text class="price">¥{{ item.price }}</text>
              <text class="sub-price" v-if="item.childPrice > 0">儿童 ¥{{ item.childPrice }}</text>
            </view>
            <text class="available">{{ item.available }} 个余位</text>
          </view>
        </view>
      </view>

      <button
        v-if="hasMore"
        class="more-btn"
        :loading="loading"
        @tap="loadTours"
      >
        加载更多
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app'
import { getTourList, type Tour } from '@/api/tour'
import { logger } from '@/utils/logger'

const tours = ref<Tour[]>([])
const loading = ref(false)
const hasMore = ref(true)
const currentPage = ref(1)
const currentStatus = ref('')
const errorMessage = ref('')

const statusOptions = [
  { label: '全部', value: '' },
  { label: '招募中', value: 'recruiting' },
  { label: '已成团', value: 'confirmed' },
  { label: '已出发', value: 'departed' }
]

const getStatusText = (status: string) => {
  const map: Record<string, string> = {
    recruiting: '招募中',
    confirmed: '已成团',
    departed: '已出发',
    completed: '已完成'
  }
  return map[status] || status
}

const fetchPage = async (reset = false) => {
  if (loading.value) {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const response = await getTourList({
      page: reset ? 1 : currentPage.value,
      pageSize: 10,
      status: currentStatus.value || undefined
    })

    if (response.code !== 0 || !response.data) {
      throw new Error(response.message || '加载旅游线路失败')
    }

    const nextList = Array.isArray(response.data.list) ? response.data.list : []
    tours.value = reset ? nextList : [...tours.value, ...nextList]
    currentPage.value = response.data.page + 1
    hasMore.value = response.data.hasMore
  } catch (error) {
    logger.error('加载旅游线路失败', error)
    errorMessage.value = error instanceof Error ? error.message : '加载旅游线路失败'
  } finally {
    loading.value = false
    uni.stopPullDownRefresh()
  }
}

const loadTours = async () => {
  await fetchPage(false)
}

const changeStatus = async (status: string) => {
  if (currentStatus.value === status) {
    return
  }

  currentStatus.value = status
  currentPage.value = 1
  hasMore.value = true
  await fetchPage(true)
}

const goToDetail = (id: string) => {
  uni.navigateTo({
    url: `/pages/business/tour/detail?id=${id}`
  })
}

onLoad(() => {
  void fetchPage(true)
})

onPullDownRefresh(() => {
  currentPage.value = 1
  hasMore.value = true
  void fetchPage(true)
})

onReachBottom(() => {
  if (hasMore.value) {
    void loadTours()
  }
})
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  background: $uni-bg-color;
  padding: 24rpx;
}

.toolbar {
  margin-bottom: 24rpx;
}

.status-tabs {
  display: flex;
  gap: 16rpx;
  overflow-x: auto;
}

.status-tab {
  padding: 14rpx 28rpx;
  border-radius: 999rpx;
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  color: $uni-color-secondary;
  font-size: 26rpx;
  white-space: nowrap;
}

.status-tab.active {
  border-color: $uni-color-primary;
  background: $dd-orange-100;
  color: $uni-text-color;
}

.state-card {
  margin-top: 80rpx;
  padding: 32rpx;
  text-align: center;
  color: $uni-text-color-secondary;
}

.state-card.error {
  color: $uni-color-error;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.card {
  overflow: hidden;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-lg;
  background: $uni-bg-color-card;
  box-shadow: $uni-shadow-card;
}

.cover {
  width: 100%;
  height: 340rpx;
}

.card-body {
  padding: 24rpx;
}

.title-row,
.footer-row,
.meta-row,
.tag-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.title-row {
  align-items: flex-start;
}

.tag-row {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-top: 16rpx;
}

.meta-row {
  margin-top: 18rpx;
  flex-wrap: wrap;
  justify-content: flex-start;
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.footer-row {
  margin-top: 20rpx;
}

.title {
  flex: 1;
  font-size: 32rpx;
  font-weight: 600;
  color: $uni-text-color;
}

.hot-tag,
.tag {
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
}

.hot-tag {
  background: #fff1e8;
  color: #ff7d00;
}

.tag {
  background: #fff7e8;
  color: #ad6800;
}

.price {
  font-size: 34rpx;
  font-weight: 700;
  color: #ff7d00;
}

.sub-price,
.available {
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.sub-price {
  margin-left: 12rpx;
}

.more-btn {
  margin-top: 8rpx;
  border-radius: 999rpx;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
}
</style>
