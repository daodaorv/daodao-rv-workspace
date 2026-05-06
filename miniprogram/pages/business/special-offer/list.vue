<template>
  <view class="special-offer-page">
    <!-- 顶部筛选栏 -->
    <view class="filter-bar">
      <view class="filter-item" @tap="showRouteFilter">
        <text class="filter-text">{{ currentRoute || '全部路线' }}</text>
        <u-icon name="arrow-down" size="12" color="#666"></u-icon>
      </view>
      <view class="filter-item" @tap="showPriceFilter">
        <text class="filter-text">{{ currentPrice || '价格' }}</text>
        <u-icon name="arrow-down" size="12" color="#666"></u-icon>
      </view>
      <view class="filter-item" @tap="showSortFilter">
        <text class="filter-text">{{ currentSort || '综合排序' }}</text>
        <u-icon name="arrow-down" size="12" color="#666"></u-icon>
      </view>
    </view>

    <!-- 套餐列表 -->
    <scroll-view
      class="offer-list"
      scroll-y
      refresher-enabled
      :refresher-triggered="refreshing"
      @refresherrefresh="onRefresh"
      @scrolltolower="loadMore"
    >
      <!-- 空状态 -->
      <view v-if="offers.length === 0 && !loading" class="empty-state">
        <u-icon name="gift" size="80" color="#DDD"></u-icon>
        <text class="empty-text">暂无特惠套餐</text>
        <text class="empty-tip">敬请期待更多优惠活动</text>
      </view>

      <!-- 套餐卡片列表 -->
      <view v-else class="offer-cards">
        <view
          v-for="offer in offers"
          :key="offer.id"
          class="offer-card"
          @tap="goToDetail(offer.id)"
        >
          <!-- 套餐图片 -->
          <view class="card-image-wrapper">
            <image
              class="card-image"
              :src="offer.vehicle.image || offer.vehicle.images?.[0] || '/static/logo.png'"
              mode="aspectFill"
            ></image>
            <!-- 限量标签 -->
            <view v-if="offer.remainingQuota <= 5 && offer.remainingQuota > 0" class="quota-badge hot">
              仅剩{{ offer.remainingQuota }}个名额
            </view>
            <view v-else-if="offer.remainingQuota <= 10 && offer.remainingQuota > 0" class="quota-badge">
              剩余{{ offer.remainingQuota }}个名额
            </view>
            <!-- 特惠标签 -->
            <view class="special-tag">
              <text class="tag-text">特惠</text>
            </view>
          </view>

          <!-- 套餐信息 -->
          <view class="card-content">
            <!-- 路线标题 -->
            <view class="route-info">
              <text class="route-text">{{ offer.route.from || '待确认出发地' }} → {{ offer.route.to || '待确认目的地' }}</text>
              <view class="route-badge">
                <text class="badge-text">{{ offer.rentalDays }}天{{ Math.max(offer.rentalDays - 1, 0) }}晚</text>
              </view>
            </view>

            <!-- 车辆名称 -->
            <text class="vehicle-name">{{ offer.vehicle.name || '待确认车型' }}</text>

            <!-- 车辆特点 -->
            <view class="vehicle-features" v-if="offer.vehicle.features && Array.isArray(offer.vehicle.features) && offer.vehicle.features.length">
              <text class="feature-item" v-for="(feature, index) in offer.vehicle.features.slice(0, 3)" :key="`${offer.id}-feature-${index}`">
                {{ feature }}
              </text>
            </view>

            <!-- 时间段信息 -->
            <view class="time-info">
              <u-icon name="calendar" size="14" color="#999"></u-icon>
              <text class="time-text">{{ formatDateRange(offer.availableTimeRange) }}</text>
            </view>

            <!-- 价格和操作 -->
            <view class="card-footer">
              <view class="price-box">
                <view class="price-main">
                  <text class="price-symbol">¥</text>
                  <text class="price-amount">{{ offer.packagePrice }}</text>
                  <text class="price-unit">/套餐</text>
                </view>
                <text class="price-original" v-if="offer.originalPrice > 0">
                  原价¥{{ offer.originalPrice }}
                </text>
              </view>
              <view class="action-btn">
                <text class="btn-text">立即预订</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- 加载状态 -->
      <view class="load-more" v-if="loading">
        <text class="load-text">加载中...</text>
      </view>

      <!-- 没有更多 -->
      <view class="no-more" v-if="!loading && !hasMore && offers.length > 0">
        <text class="no-more-text">没有更多套餐了</text>
      </view>
    </scroll-view>

    <!-- 筛选弹窗 -->
    <uni-popup ref="filterPopup" type="bottom">
      <view class="filter-popup">
        <view class="popup-header">
          <text class="popup-title">{{ filterTitle }}</text>
          <u-icon name="close" size="20" color="#666" @tap="closeFilter"></u-icon>
        </view>
        <view class="popup-content">
          <view
            v-for="item in filterOptions"
            :key="item.value"
            class="filter-option"
            :class="{ active: item.value === currentFilterValue }"
            @tap="selectFilter(item)"
          >
            <text class="option-text">{{ item.label }}</text>
            <u-icon v-if="item.value === currentFilterValue" name="checkbox-mark" size="18" color="#FF9F29"></u-icon>
          </view>
        </view>
      </view>
    </uni-popup>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { logger } from '@/utils/logger'
import { getSpecialOfferList } from '@/api/special-offer'
import type { SpecialOfferListItem } from '@/utils/special-offer'

const DEFAULT_LIMIT = 20

// 状态管理
const offers = ref<SpecialOfferListItem[]>([])
const loading = ref(false)
const refreshing = ref(false)
const hasMore = ref(true)
const page = ref(1)

// 筛选状态
const currentRoute = ref('')
const currentPrice = ref('')
const currentSort = ref('')
const currentRouteValue = ref('')
const currentPriceValue = ref('')
const currentSortValue = ref('')
const filterPopup = ref<any>(null)
const filterTitle = ref('')
const filterOptions = ref<any[]>([])
const currentFilterValue = ref('')
const currentFilterType = ref('')

const buildQueryParams = (targetPage: number) => ({
  route: currentRouteValue.value || undefined,
  priceRange: currentPriceValue.value || undefined,
  sortBy: currentSortValue.value || undefined,
  page: targetPage,
  limit: DEFAULT_LIMIT
})

// 页面加载
onLoad(() => {
  loadOffers(true)
})

// 加载套餐列表
const loadOffers = async (isRefresh = false) => {
  if (loading.value && !isRefresh) return

  const targetPage = isRefresh ? 1 : page.value

  try {
    loading.value = true

    const response = await getSpecialOfferList(buildQueryParams(targetPage))
    const offerData = Array.isArray(response.list) ? response.list : []
    const pagination = response.pagination

    if (isRefresh) {
      offers.value = offerData
      page.value = 1
    } else {
      offers.value = [...offers.value, ...offerData]
    }

    const totalPages = pagination?.totalPages ?? 1
    hasMore.value = targetPage < totalPages && offerData.length > 0
    page.value = targetPage
  } catch (error) {
    logger.error('加载套餐列表失败:', error)
    if (!isRefresh && targetPage > 1) {
      page.value = Math.max(1, targetPage - 1)
    }
    uni.showToast({
      title: '加载失败，请重试',
      icon: 'none'
    })
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

// 下拉刷新
const onRefresh = () => {
  refreshing.value = true
  loadOffers(true)
}

// 加载更多
const loadMore = () => {
  if (hasMore.value && !loading.value) {
    page.value += 1
    loadOffers()
  }
}

// 格式化日期范围
const formatDateRange = (range: { start?: string; end?: string }) => {
  if (!range?.start || !range?.end) {
    return '时间待确认'
  }

  const start = new Date(range.start)
  const end = new Date(range.end)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return '时间待确认'
  }

  return `${start.getMonth() + 1}月${start.getDate()}日 - ${end.getMonth() + 1}月${end.getDate()}日`
}

// 显示路线筛选
const showRouteFilter = () => {
  filterTitle.value = '选择路线'
  currentFilterType.value = 'route'
  currentFilterValue.value = currentRouteValue.value
  filterOptions.value = [
    { label: '全部路线', value: '' },
    { label: '杭州出发', value: 'hangzhou' },
    { label: '上海出发', value: 'shanghai' },
    { label: '南京出发', value: 'nanjing' },
    { label: '苏州出发', value: 'suzhou' }
  ]
  filterPopup.value?.open()
}

// 显示价格筛选
const showPriceFilter = () => {
  filterTitle.value = '价格区间'
  currentFilterType.value = 'price'
  currentFilterValue.value = currentPriceValue.value
  filterOptions.value = [
    { label: '全部价格', value: '' },
    { label: '1000元以下', value: '0-1000' },
    { label: '1000-1500元', value: '1000-1500' },
    { label: '1500-2000元', value: '1500-2000' },
    { label: '2000元以上', value: '2000-' }
  ]
  filterPopup.value?.open()
}

// 显示排序筛选
const showSortFilter = () => {
  filterTitle.value = '排序方式'
  currentFilterType.value = 'sort'
  currentFilterValue.value = currentSortValue.value
  filterOptions.value = [
    { label: '综合排序', value: '' },
    { label: '价格从低到高', value: 'price-asc' },
    { label: '价格从高到低', value: 'price-desc' },
    { label: '剩余名额', value: 'quota' }
  ]
  filterPopup.value?.open()
}

// 选择筛选项
const selectFilter = (item: { label: string; value: string }) => {
  currentFilterValue.value = item.value

  if (currentFilterType.value === 'route') {
    currentRouteValue.value = item.value
    currentRoute.value = item.value ? item.label : ''
  } else if (currentFilterType.value === 'price') {
    currentPriceValue.value = item.value
    currentPrice.value = item.value ? item.label : ''
  } else if (currentFilterType.value === 'sort') {
    currentSortValue.value = item.value
    currentSort.value = item.value ? item.label : ''
  }

  closeFilter()
  refreshing.value = true
  loadOffers(true)
}

// 关闭筛选弹窗
const closeFilter = () => {
  filterPopup.value?.close()
}

// 跳转到详情页
const goToDetail = (offerId: string) => {
  const normalizedOfferId = typeof offerId === 'string' ? offerId.trim() : ''
  if (!normalizedOfferId) {
    uni.showToast({
      title: '套餐信息异常',
      icon: 'none'
    })
    return
  }

  uni.navigateTo({
    url: `/pages/business/special-offer/detail?id=${normalizedOfferId}`
  })
}
</script>

<style scoped lang="scss">
.special-offer-page {
  min-height: 100vh;
  background-color: $uni-bg-color;
  display: flex;
  flex-direction: column;
}

// 筛选栏
.filter-bar {
  background-color: $uni-bg-color-card;
  display: flex;
  padding: $uni-spacing-xl $uni-spacing-xl;
  gap: 48rpx;
  box-shadow: $uni-shadow-sm;
  position: sticky;
  top: 0;
  z-index: 10;
}

.filter-item {
  display: flex;
  align-items: center;
  gap: $uni-spacing-md;
  transition: all 0.2s ease;

  &:active {
    opacity: 0.7;
  }

  .filter-text {
    font-size: $uni-font-size-base;
    color: $uni-text-color;
  }
}

// 套餐列表
.offer-list {
  flex: 1;
  padding: $uni-spacing-xl;
  box-sizing: border-box;
}

// 空状态
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 120rpx 0;

  .empty-image {
    width: 200rpx;
    height: 200rpx;
    margin-bottom: $uni-spacing-xl;
    opacity: 0.6;
  }

  .empty-text {
    font-size: $uni-font-size-base;
    color: $uni-text-color-secondary;
    margin-bottom: $uni-spacing-xl;
  }

  .empty-tip {
    font-size: $uni-font-size-sm;
    color: $uni-text-color-placeholder;
  }
}

// 套餐卡片
.offer-cards {
  width: 100%;
  box-sizing: border-box;

  .offer-card {
    width: 100%;
    background-color: $uni-bg-color-card;
    border-radius: $uni-radius-lg;
    overflow: hidden;
    margin-bottom: $uni-spacing-xl;
    box-shadow: $uni-shadow-card;
    transition: all 0.2s ease;
    box-sizing: border-box;

    &:active {
      transform: scale(0.99);
    }

    .card-image-wrapper {
      position: relative;
      width: 100%;
      height: 350rpx;

      .card-image {
        width: 100%;
        height: 100%;
      }

      // 限量标签
      .quota-badge {
        position: absolute;
        top: $uni-spacing-xl;
        right: $uni-spacing-xl;
        background-color: rgba($uni-color-primary, 0.9);
        color: $uni-text-color-inverse;
        font-size: 22rpx;
        padding: $uni-spacing-md $uni-spacing-xl;
        border-radius: $uni-radius-btn;

        &.hot {
          background-color: rgba($uni-color-error, 0.9);
          animation: pulse 1.5s ease-in-out infinite;
        }
      }

      // 特惠标签
      .special-tag {
        position: absolute;
        top: $uni-spacing-xl;
        left: 0;
        background: $uni-color-primary-gradient;
        color: $uni-text-color-inverse;
        padding: $uni-spacing-md $uni-spacing-xl $uni-spacing-md $uni-spacing-xl;
        border-radius: 0 $uni-radius-btn $uni-radius-btn 0;

        .tag-text {
          font-size: $uni-font-size-sm;
          font-weight: 600;
        }
      }
    }

    .card-content {
      padding: $uni-spacing-xl;

      // 路线信息
      .route-info {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: $uni-spacing-xl;

        .route-text {
          font-size: $uni-font-size-lg;
          font-weight: 600;
          color: $uni-text-color;
        }

        .route-badge {
          background-color: rgba(75, 145, 255, 0.1);
          color: #4B91FF;
          font-size: 22rpx;
          padding: 6rpx $uni-spacing-lg;
          border-radius: $uni-radius-sm;

          .badge-text {
            font-weight: 500;
          }
        }
      }

      // 车辆名称
      .vehicle-name {
        display: block;
        font-size: $uni-font-size-base;
        color: $uni-text-color-secondary;
        margin-bottom: $uni-spacing-xl;
      }

      // 车辆特点
      .vehicle-features {
        display: flex;
        gap: $uni-spacing-lg;
        margin-bottom: $uni-spacing-xl;
        flex-wrap: wrap;

        .feature-item {
          font-size: $uni-font-size-xs;
          color: $uni-text-color-placeholder;
          background-color: $uni-bg-color-grey;
          padding: 6rpx $uni-spacing-lg;
          border-radius: $uni-radius-sm;
        }
      }

      // 时间信息
      .time-info {
        display: flex;
        align-items: center;
        gap: $uni-spacing-md;
        margin-bottom: $uni-spacing-xl;

        .time-text {
          font-size: $uni-font-size-sm;
          color: $uni-text-color-placeholder;
        }
      }

      // 底部价格和操作
      .card-footer {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;

        .price-box {
          .price-main {
            display: flex;
            align-items: baseline;
            margin-bottom: $uni-spacing-md;

            .price-symbol {
              font-size: $uni-font-size-base;
              color: $uni-color-error;
              font-weight: 600;
            }

            .price-amount {
              font-size: 48rpx;
              color: $uni-color-error;
              font-weight: 700;
              margin: 0 4rpx;
            }

            .price-unit {
              font-size: $uni-font-size-sm;
              color: $uni-text-color-placeholder;
            }
          }

          .price-original {
            font-size: $uni-font-size-xs;
            color: $uni-text-color-placeholder;
            text-decoration: line-through;
          }
        }

        .action-btn {
          background: $uni-color-primary-gradient;
          color: $uni-text-color-inverse;
          padding: $uni-spacing-xl 48rpx;
          border-radius: $uni-radius-btn;
          box-shadow: $uni-shadow-glow;
          transition: all 0.2s ease;

          &:active {
            transform: scale(0.98);
            opacity: 0.9;
          }

          .btn-text {
            font-size: $uni-font-size-base;
            font-weight: 500;
          }
        }
      }
    }
  }
}

// 加载状态
.load-more {
  text-align: center;
  padding: $uni-spacing-xl 0;

  .load-text {
    font-size: $uni-font-size-sm;
    color: $uni-text-color-secondary;
  }
}

// 没有更多
.no-more {
  text-align: center;
  padding: $uni-spacing-xl 0;

  .no-more-text {
    font-size: $uni-font-size-sm;
    color: $uni-text-color-placeholder;
  }
}

// 筛选弹窗
.filter-popup {
  background-color: $uni-bg-color-card;
  border-radius: $uni-radius-lg $uni-radius-lg 0 0;

  .popup-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: $uni-spacing-xl;
    border-bottom: 2rpx solid $uni-border-color-light;

    .popup-title {
      font-size: $uni-font-size-lg;
      font-weight: 600;
      color: $uni-text-color;
    }
  }

  .popup-content {
    max-height: 600rpx;
    overflow-y: auto;

    .filter-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: $uni-spacing-xl;
      border-bottom: 2rpx solid $uni-bg-color-grey;
      transition: all 0.2s ease;

      &:last-child {
        border-bottom: none;
      }

      &:active {
        background-color: $uni-bg-color-grey;
      }

      .option-text {
        font-size: $uni-font-size-base;
        color: $uni-text-color;
      }

      &.active {
        .option-text {
          color: $uni-color-primary;
          font-weight: 500;
        }
      }
    }
  }
}

// 脉冲动画
@keyframes pulse {
  0%, 100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.05);
  }
}
</style>
