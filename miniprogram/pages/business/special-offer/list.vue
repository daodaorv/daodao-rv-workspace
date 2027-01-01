<template>
  <view class="special-offer-page">
    <!-- 顶部筛选栏 -->
    <view class="filter-bar">
      <view class="filter-item" @tap="showCityFilter">
        <text class="filter-text">{{ currentCity || '全部出发地' }}</text>
        <u-icon name="arrow-down" size="12" color="var(--dd-text-secondary)"></u-icon>
      </view>
      <view class="filter-item" @tap="showPriceFilter">
        <text class="filter-text">{{ currentPrice || '价格' }}</text>
        <u-icon name="arrow-down" size="12" color="var(--dd-text-secondary)"></u-icon>
      </view>
      <view class="filter-item" @tap="showSortFilter">
        <text class="filter-text">{{ currentSort || '综合排序' }}</text>
        <u-icon name="arrow-down" size="12" color="var(--dd-text-secondary)"></u-icon>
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
        <u-icon name="gift" size="80" color="var(--dd-line)"></u-icon>
        <text class="empty-text">{{ loadFailed ? '套餐加载失败' : '暂无符合条件的特惠套餐' }}</text>
        <button v-if="loadFailed" size="mini" @tap="onRefresh">重新加载</button>
        <text v-else class="empty-tip">可调整出发地或价格后再试</text>
      </view>

      <!-- 套餐卡片列表 -->
      <view v-else class="offer-cards">
        <view
          v-for="(offer, index) in offers"
          :key="offer.id"
          class="offer-card"
          @tap="goToDetail(offer.id)"
        >
          <!-- 套餐图片 -->
          <view class="card-image-wrapper">
            <image
              class="card-image"
              :src="offer.vehicle.image || offer.vehicle.images?.[0] || '/static/default-vehicle.png'"
              mode="aspectFill"
            ></image>
            <!-- 限量标签 -->
            <view v-if="offer.remainingQuota === 0" class="quota-badge">已售罄</view>
            <view v-else-if="offer.remainingQuota <= 5" class="quota-badge hot">
              仅剩{{ offer.remainingQuota }}个名额
            </view>
            <view v-else-if="offer.remainingQuota <= 10" class="quota-badge">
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
              <u-icon name="calendar" size="14" color="var(--dd-text-muted)"></u-icon>
              <text class="time-text">可取车日期：{{ formatDateRange(offer.availableTimeRange) }}</text>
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
                  套餐原价 ¥{{ offer.originalPrice }}
                </text>
                <text class="price-original" v-if="specialOfferSavings(offer) > 0">优惠 ¥{{ specialOfferSavings(offer) }}</text>
              </view>
              <view class="action-btn" :class="{ 'action-primary': index === 0 && offer.remainingQuota > 0, 'sold-out': !offer.remainingQuota }">
                <text class="btn-text">{{ offer.remainingQuota ? '查看套餐' : '已售罄' }}</text>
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
          <u-icon name="close" size="20" color="var(--dd-text-secondary)" @tap="closeFilter"></u-icon>
        </view>
        <scroll-view scroll-y class="popup-content">
          <view
            v-for="item in filterOptions"
            :key="item.value"
            class="filter-option"
            :class="{ active: item.value === currentFilterValue }"
            @tap="selectFilter(item)"
          >
            <text class="option-text">{{ item.label }}</text>
            <u-icon v-if="item.value === currentFilterValue" name="checkbox-mark" size="18" color="var(--dd-nav)"></u-icon>
          </view>
        </scroll-view>
      </view>
    </uni-popup>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { logger } from '@/utils/logger'
import { getSpecialOfferList, type SpecialOfferCity } from '@/api/special-offer'
import { specialOfferSavings, type SpecialOfferListItem } from '@/utils/special-offer'

const DEFAULT_LIMIT = 20

// 状态管理
const offers = ref<SpecialOfferListItem[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const cities = ref<SpecialOfferCity[]>([])
let requestVersion = 0
const refreshing = ref(false)
const hasMore = ref(true)
const page = ref(1)

// 筛选状态
const currentCity = ref('')
const currentPrice = ref('')
const currentSort = ref('')
const currentCityValue = ref('')
const currentPriceValue = ref('')
const currentSortValue = ref('')
const filterPopup = ref<any>(null)
const filterTitle = ref('')
const filterOptions = ref<any[]>([])
const currentFilterValue = ref('')
const currentFilterType = ref('')

const buildQueryParams = (targetPage: number) => ({
  cityId: currentCityValue.value || undefined,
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
  const requestId = ++requestVersion
  loadFailed.value = false

  try {
    loading.value = true

    const response = await getSpecialOfferList(buildQueryParams(targetPage))
    if (requestId !== requestVersion) return
    cities.value = response.cities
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
    if (requestId !== requestVersion) return
    if (isRefresh) {
      loadFailed.value = true
      offers.value = []
      hasMore.value = false
    }
    logger.error('加载套餐列表失败:', error)
    if (!isRefresh && targetPage > 1) {
      page.value = Math.max(1, targetPage - 1)
    }
    uni.showToast({
      title: '加载失败，请重试',
      icon: 'none'
    })
  } finally {
    if (requestId === requestVersion) {
      loading.value = false
      refreshing.value = false
    }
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

// 显示出发地筛选
const showCityFilter = () => {
  filterTitle.value = '选择出发城市'
  currentFilterType.value = 'city'
  currentFilterValue.value = currentCityValue.value
  filterOptions.value = [
    { label: '全部出发地', value: '' },
    ...cities.value.map(city => ({ label: city.name + '出发', value: city.id }))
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

  if (currentFilterType.value === 'city') {
    currentCityValue.value = item.value
    currentCity.value = item.value ? item.label : ''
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
    url: `/pages/business/special-offer/detail?id=${encodeURIComponent(normalizedOfferId)}`
  })
}
</script>

<style scoped lang="scss">
.special-offer-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  display: flex;
  flex-direction: column;
}

// 筛选栏
.filter-bar {
  background-color: var(--dd-surface);
  display: flex;
  padding: $uni-spacing-xl $uni-spacing-xl;
  gap: 48rpx;
  box-shadow: var(--dd-shadow-card);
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
    color: var(--dd-ink);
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
    color: var(--dd-text-secondary);
    margin-bottom: $uni-spacing-xl;
  }

  .empty-tip {
    font-size: $uni-font-size-sm;
    color: var(--dd-text-muted);
  }
}

// 套餐卡片
.offer-cards {
  width: 100%;
  box-sizing: border-box;

  .offer-card {
    width: 100%;
    background-color: var(--dd-surface);
    border-radius: $uni-radius-lg;
    overflow: hidden;
    margin-bottom: $uni-spacing-xl;
    border: 1px solid var(--dd-line);
    box-shadow: var(--dd-shadow-card);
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
        background-color: var(--dd-nav);
        color: var(--dd-surface);
        font-size: 22rpx;
        padding: $uni-spacing-md $uni-spacing-xl;
        border-radius: $uni-radius-btn;

        &.hot {
          background-color: var(--dd-danger);
          animation: pulse 1.5s ease-in-out infinite;
        }
      }

      // 特惠标签
      .special-tag {
        position: absolute;
        top: $uni-spacing-xl;
        left: 0;
        background: var(--dd-action-primary);
        color: var(--dd-surface);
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
          color: var(--dd-ink);
        }

        .route-badge {
          background-color: var(--dd-teal-100);
          color: var(--dd-nav);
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
        color: var(--dd-text-secondary);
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
          color: var(--dd-text-muted);
          background-color: var(--dd-line-soft);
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
          color: var(--dd-text-muted);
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
              color: var(--dd-orange-600);
              font-weight: 600;
            }

            .price-amount {
              font-size: 48rpx;
              color: var(--dd-orange-600);
              font-weight: 700;
              margin: 0 4rpx;
            }

            .price-unit {
              font-size: $uni-font-size-sm;
              color: var(--dd-text-muted);
            }
          }

          .price-original {
            font-size: $uni-font-size-xs;
            color: var(--dd-text-muted);
            text-decoration: line-through;
          }
        }

        .action-btn {
          &.sold-out { opacity: .6; }
          min-height: 88rpx;
          box-sizing: border-box;
          border: 1px solid var(--dd-nav);
          background: var(--dd-surface);
          color: var(--dd-nav);
          display: flex;
          align-items: center;
          padding: 12rpx 24rpx;
          border-radius: $uni-radius-btn;
          transition: all 0.2s ease;

          &.action-primary {
            border-color: var(--dd-action-primary);
            background: var(--dd-action-primary);
            color: var(--dd-action-primary-text);
		&:not([disabled]):hover,
		&:not([disabled]):active {
			color: var(--dd-action-primary-interactive-text);
			background: var(--dd-orange-700);
		}
	}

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
    color: var(--dd-text-secondary);
  }
}

// 没有更多
.no-more {
  text-align: center;
  padding: $uni-spacing-xl 0;

  .no-more-text {
    font-size: $uni-font-size-sm;
    color: var(--dd-text-muted);
  }
}

// 筛选弹窗
.filter-popup {
  background-color: var(--dd-surface);
  border-radius: $uni-radius-lg $uni-radius-lg 0 0;

  .popup-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: $uni-spacing-xl;
    border-bottom: 2rpx solid var(--dd-line);

    .popup-title {
      font-size: $uni-font-size-lg;
      font-weight: 600;
      color: var(--dd-ink);
    }
  }

  .popup-content {
    max-height: 62vh;
    overflow-y: auto;

    .filter-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: $uni-spacing-xl;
      border-bottom: 2rpx solid var(--dd-line-soft);
      transition: all 0.2s ease;

      &:last-child {
        border-bottom: none;
      }

      &:active {
        background-color: var(--dd-line-soft);
      }

      .option-text {
        font-size: $uni-font-size-base;
        color: var(--dd-ink);
      }

      &.active {
        .option-text {
          color: var(--dd-nav);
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
