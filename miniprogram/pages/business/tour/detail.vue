<template>
  <scroll-view scroll-y class="page">
    <swiper v-if="detail.images.length > 0" class="gallery" indicator-dots autoplay>
      <swiper-item v-for="image in detail.images" :key="image">
        <image class="gallery-image" :src="image" mode="aspectFill" />
      </swiper-item>
    </swiper>

    <view class="panel">
      <view class="title-row">
        <text class="title">{{ detail.title }}</text>
        <text v-if="detail.isHot" class="hot-tag">热门</text>
      </view>
      <view class="tag-row">
        <text v-for="tag in detail.tags" :key="tag" class="tag">{{ tag }}</text>
      </view>
      <view class="meta-list">
        <text>{{ detail.duration }}天{{ detail.duration - 1 }}晚</text>
        <text>{{ detail.destination }}</text>
        <text>{{ detail.minPeople }}-{{ detail.maxPeople }}人成团</text>
      </view>
      <view class="price-row">
        <text class="price">¥{{ detail.pricePerPerson }}</text>
        <text class="sub-price">儿童 ¥{{ detail.childPrice }}</text>
      </view>
      <view v-if="detail.announcement" class="announcement">{{ detail.announcement }}</view>
    </view>

    <view class="panel">
      <view class="section-title">可报名团期</view>
      <view class="batch-list">
        <view
          v-for="batch in detail.batches"
          :key="batch.id"
          class="batch-card"
          :class="{ active: selectedBatchId === batch.id, disabled: batch.status !== 'recruiting' }"
          @tap="selectBatch(batch.id)"
        >
          <view class="batch-date-row">
            <text class="batch-date">{{ batch.departureDate }}</text>
            <text v-if="holidayDayLabel(holidayDays[batch.departureDate.slice(0, 10)])" class="batch-holiday">{{ holidayDayLabel(holidayDays[batch.departureDate.slice(0, 10)]) }}</text>
          </view>
          <text class="batch-meta">{{ getBatchStatusText(batch.status) }} · {{ batch.currentPeople }}/{{ batch.maxPeople }} 人</text>
        </view>
      </view>
    </view>

    <view class="panel" v-if="detail.itinerary.length > 0">
      <view class="section-title">行程安排</view>
      <view v-for="(item, index) in detail.itinerary" :key="`${item.title}-${index}`" class="section-item">
        <text class="item-title">D{{ index + 1 }} {{ item.title }}</text>
        <text class="item-content">{{ item.content }}</text>
        <text v-if="item.highlights?.length" class="item-extra">亮点：{{ item.highlights.join('、') }}</text>
      </view>
    </view>

    <view class="panel" v-if="detail.priceIncludes.length > 0">
      <view class="section-title">费用包含</view>
      <view v-for="item in detail.priceIncludes" :key="item" class="bullet-item">• {{ item }}</view>
    </view>

    <view class="panel" v-if="detail.priceExcludes.length > 0">
      <view class="section-title">费用不含</view>
      <view v-for="item in detail.priceExcludes" :key="item" class="bullet-item warning">• {{ item }}</view>
    </view>

    <view class="panel" v-if="detail.bookingNotices.length > 0">
      <view class="section-title">预订须知</view>
      <view v-for="(item, index) in detail.bookingNotices" :key="`${index}-${item}`" class="bullet-item">
        {{ index + 1 }}. {{ item }}
      </view>
    </view>

    <view class="panel" v-if="detail.cancellationPolicy.length > 0">
      <view class="section-title">取消政策</view>
      <view
        v-for="item in detail.cancellationPolicy"
        :key="`${item.condition}-${item.result}`"
        class="section-item"
      >
        <text class="item-title">{{ item.condition }}</text>
        <text class="item-content">{{ item.result }}</text>
      </view>
    </view>

    <view class="bottom-space" />
    <view class="bottom-bar">
      <view>
        <text class="price">¥{{ detail.pricePerPerson }}</text>
        <text class="sub-price">起/人</text>
      </view>
      <button class="book-btn" :disabled="!selectedBatchId" @tap="goToBooking">立即报名</button>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getTourDetail, type TourDetail } from '@/api/tour'
import { getHolidayCalendar } from '@/api/holiday'
import { logger } from '@/utils/logger'
import { holidayDayLabel, holidayDayMap, holidayYearRanges, type HolidayDay } from '@/utils/holiday'

const tourId = ref('')
const selectedBatchId = ref('')
const holidayDays = ref<Record<string, HolidayDay>>({})
const detail = ref<TourDetail>({
  id: '',
  title: '',
  images: [],
  tags: [],
  duration: 0,
  minPeople: 0,
  maxPeople: 0,
  destination: '',
  pricePerPerson: 0,
  childPrice: 0,
  isHot: false,
  announcement: '',
  batches: [],
  itinerary: [],
  priceIncludes: [],
  priceExcludes: [],
  bookingNotices: [],
  cancellationPolicy: [],
  fees: []
})

const getBatchStatusText = (status: string) => {
  const map: Record<string, string> = {
    recruiting: '招募中',
    confirmed: '已成团',
    departed: '已出发',
    completed: '已完成'
  }
  return map[status] || status
}

const loadBatchHolidays = async (dates: string[]) => {
  const ranges = holidayYearRanges(dates)
  if (!ranges.length) return
  const results = await Promise.allSettled(ranges.map((range) => getHolidayCalendar(range.startDate, range.endDate)))
  holidayDays.value = holidayDayMap(results.flatMap((result) => result.status === 'fulfilled' ? result.value.days : []))
  const failed = results.some((result) => result.status === 'rejected')
  if (failed) logger.error('加载团期节假日信息失败', results.find((result) => result.status === 'rejected'))
}

const loadDetail = async () => {
  uni.showLoading({ title: '加载中...' })
  try {
    const response = await getTourDetail(tourId.value)
    if (response.code !== 0 || !response.data) {
      throw new Error(response.message || '加载线路详情失败')
    }

    detail.value = response.data
    void loadBatchHolidays(response.data.batches.map((item) => item.departureDate))
    if (!selectedBatchId.value) {
      const firstAvailable = response.data.batches.find((item) => item.status === 'recruiting')
      selectedBatchId.value = firstAvailable?.id || response.data.batches[0]?.id || ''
    }
  } catch (error) {
    logger.error('加载旅游详情失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '加载线路详情失败',
      icon: 'none'
    })
  } finally {
    uni.hideLoading()
  }
}

const selectBatch = (batchId: string) => {
  const target = detail.value.batches.find((item) => item.id === batchId)
  if (!target) {
    return
  }

  if (target.status !== 'recruiting') {
    uni.showToast({
      title: '该团期当前不可报名',
      icon: 'none'
    })
    return
  }

  selectedBatchId.value = batchId
}

const goToBooking = () => {
  if (!selectedBatchId.value) {
    uni.showToast({
      title: '请先选择团期',
      icon: 'none'
    })
    return
  }

  uni.navigateTo({
    url: `/pages/business/tour/booking?tourId=${tourId.value}&batchId=${selectedBatchId.value}`
  })
}

onLoad((options = {}) => {
  tourId.value = options.id || ''
  if (!tourId.value) {
    uni.showToast({
      title: '缺少线路编号',
      icon: 'none'
    })
    return
  }

  void loadDetail()
})
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  background: $uni-bg-color;
}

.gallery {
  width: 100%;
  height: 420rpx;
}

.gallery-image {
  width: 100%;
  height: 100%;
}

.panel {
  margin: 24rpx;
  padding: 28rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-lg;
  background: $uni-bg-color-card;
  box-shadow: $uni-shadow-card;
}

.title-row,
.price-row,
.tag-row,
.meta-list {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.title {
  flex: 1;
  font-size: 36rpx;
  font-weight: 700;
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

.tag-row,
.meta-list,
.price-row {
  margin-top: 16rpx;
}

.meta-list {
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.price {
  font-size: 36rpx;
  font-weight: 700;
  color: #ff7d00;
}

.sub-price,
.announcement,
.item-content,
.item-extra,
.bullet-item,
.batch-meta {
  color: $uni-text-color-secondary;
  font-size: 24rpx;
}

.announcement {
  margin-top: 18rpx;
  line-height: 1.6;
}

.section-title {
  margin-bottom: 18rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: $uni-text-color;
}

.batch-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.batch-card {
  padding: 20rpx;
  border: 2rpx solid $uni-border-color;
  border-radius: 18rpx;
}

.batch-date-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.batch-holiday {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #fff3e5;
  color: #ad5700;
  font-size: 22rpx;
}

.holiday-notice {
  display: block;
  margin-bottom: 16rpx;
  color: #ad6800;
  font-size: 22rpx;
}

.batch-card.active {
  border-color: $uni-color-primary;
  background: #fff7e8;
}

.batch-card.disabled {
  opacity: 0.6;
}

.batch-date,
.item-title {
  font-size: 28rpx;
  font-weight: 600;
  color: $uni-text-color;
}

.section-item + .section-item,
.bullet-item + .bullet-item {
  margin-top: 16rpx;
}

.warning {
  color: $uni-color-error;
}

.bottom-space {
  height: calc(136rpx + env(safe-area-inset-bottom));
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  background: $uni-bg-color-card;
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.08);
}

.book-btn {
  min-width: 220rpx;
  min-height: 88rpx;
  line-height: 88rpx;
  margin: 0;
  border-radius: $uni-radius-btn;
  background: $uni-color-primary;
  color: var(--dd-action-primary-text);

  &::after {
    border: none;
  }
}
.book-btn:not([disabled]):hover,
.book-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
.book-btn[disabled] {
  background: $uni-bg-color-grey;
  color: $uni-text-color-placeholder;
}
</style>
