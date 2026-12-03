<template>
  <view class="income-detail-page">
    <view v-if="loadError" class="error-card">
      <text class="error-text">{{ loadError }}</text>
      <button class="retry-btn" @click="retryLoad">重试</button>
    </view>

    <!-- 项目信息 -->
    <view class="project-section">
      <image :src="project.model.thumbnail" class="project-img" mode="aspectFill"></image>
      <view class="project-info">
        <text class="project-title">{{ project.title }}</text>
        <view class="project-meta">
          <text class="meta-text">{{ project.model.brand }} {{ project.model.name }}</text>
        </view>
        <view class="project-status">
          <view class="status-badge" :class="'status-' + project.status">
            {{ project.statusText }}
          </view>
        </view>
      </view>
    </view>

    <!-- 收益统计 -->
    <view class="stats-section">
      <view class="stats-card">
        <view class="stat-item">
          <text class="stat-value">{{ project.myShares }}</text>
          <text class="stat-label">持有份额</text>
        </view>
        <view class="stat-divider"></view>
        <view class="stat-item">
          <text class="stat-value highlight">¥{{ totalIncome.toLocaleString() }}</text>
          <text class="stat-label">累计收益</text>
        </view>
        <view class="stat-divider"></view>
        <view class="stat-item">
          <text class="stat-value">¥{{ availableIncome.toLocaleString() }}</text>
          <text class="stat-label">可提现</text>
        </view>
      </view>

      <button v-if="availableIncome >= 100" class="withdraw-btn" @click="handleWithdraw">
        提现
      </button>
      <view v-else class="withdraw-tip">
        <u-icon name="info-circle" size="14" color="var(--dd-warning)"></u-icon>
        <text>满100元可提现</text>
      </view>
    </view>

    <!-- 收益明细 -->
    <view class="income-list-section">
      <view class="section-header">
        <text class="section-title">收益明细</text>
        <view class="filter-btn" @click="showFilterPopup = true">
          <text class="filter-text">{{ currentFilter === 'all' ? '全部' : currentFilter === 'income' ? '收入' : '提现' }}</text>
          <u-icon name="arrow-down" size="14"></u-icon>
        </view>
      </view>

      <view class="income-list">
        <view
          v-for="record in incomeRecords"
          :key="record.id"
          class="income-item"
        >
          <view class="income-info">
            <text class="income-title">{{ record.title }}</text>
            <text class="income-time">{{ formatTime(record.createdAt) }}</text>
          </view>
          <view class="income-amount" :class="isCrowdfundingIncomeRecordDeduction(record) ? 'withdraw-type' : 'income-type'">
            <text class="amount-text">{{ isCrowdfundingIncomeRecordDeduction(record) ? '-' : '+' }}¥{{ record.amount.toLocaleString() }}</text>
          </view>
        </view>
      </view>

      <!-- 加载状态 -->
      <view v-if="loading" class="loading-state">
        <u-loading-icon mode="circle"></u-loading-icon>
        <text class="loading-text">加载中...</text>
      </view>

      <!-- 空状态 -->
      <view v-if="!loading && incomeRecords.length === 0" class="empty-state">
        <image class="empty-icon" src="/static/images/empty-vehicle.png" mode="aspectFit"></image>
        <text class="empty-text">暂无收益记录</text>
      </view>
    </view>

    <!-- 筛选弹窗 -->
    <u-popup v-model:show="showFilterPopup" mode="bottom" :round="20">
      <view class="popup-content">
        <view class="popup-header">
          <text class="popup-title">筛选类型</text>
          <u-icon name="close" size="20" @click="showFilterPopup = false"></u-icon>
        </view>
        <view class="options-list">
          <view
            v-for="option in filterOptions"
            :key="option.value"
            class="option-item"
            :class="{ active: currentFilter === option.value }"
            @click="selectFilter(option.value)"
          >
            <text class="option-text">{{ option.label }}</text>
            <u-icon v-if="currentFilter === option.value" name="checkbox-mark" size="18" color="var(--dd-teal-700)"></u-icon>
          </view>
        </view>
      </view>
    </u-popup>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { onLoad, onReachBottom, onPullDownRefresh } from '@dcloudio/uni-app'
import { getCrowdfundingProjectDetail, getCrowdfundingIncome, withdrawCrowdfundingIncome } from '@/api/crowdfunding'
import type { CrowdfundingProject, CrowdfundingIncomeRecord } from '@/types/crowdfunding'
import {
  createEmptyCrowdfundingProject,
  getCrowdfundingErrorMessage,
  getCrowdfundingIncomeAvailableAmount,
  isCrowdfundingIncomeRecordDeduction,
  normalizeCrowdfundingIncomeRecord,
  normalizeCrowdfundingProject
} from '@/utils/crowdfunding'
import { logger } from '@/utils/logger'

// 数据定义
const projectId = ref('')
const project = ref<CrowdfundingProject>(createEmptyCrowdfundingProject())

const incomeRecords = ref<CrowdfundingIncomeRecord[]>([])
const loading = ref(false)
const currentPage = ref(1)
const hasMore = ref(true)
const loadError = ref('')
const showFilterPopup = ref(false)
const currentFilter = ref<'all' | 'income' | 'withdraw'>('all')

const filterOptions: Array<{ label: string; value: typeof currentFilter.value }> = [
  { label: '全部', value: 'all' },
  { label: '收入', value: 'income' },
  { label: '提现', value: 'withdraw' }
]

// 累计收益
const totalIncome = computed(() => {
  return incomeRecords.value.reduce((sum, record) => sum + record.amount, 0)
})

// 可提现金额
const availableIncome = computed(() => {
  return incomeRecords.value.reduce((sum, record) => sum + getCrowdfundingIncomeAvailableAmount(record), 0)
})

// 页面加载
onLoad((options: any) => {
  if (options.projectId) {
    projectId.value = options.projectId
    loadProjectDetail()
    loadIncomeRecords()
  }
})

// 下拉刷新
onPullDownRefresh(() => {
  currentPage.value = 1
  hasMore.value = true
  loadIncomeRecords(true)
})

// 上拉加载
onReachBottom(() => {
  if (hasMore.value && !loading.value) {
    currentPage.value++
    loadIncomeRecords()
  }
})

// 加载项目详情
const loadProjectDetail = async () => {
  try {
    const res = await getCrowdfundingProjectDetail(projectId.value)
    if (res.code === 0) {
      project.value = normalizeCrowdfundingProject(res.data)
    }
  } catch (error) {
    logger.error('加载项目详情失败', error)
  }
}

// 加载收益记录
const loadIncomeRecords = async (refresh = false) => {
  if (loading.value) return

  loading.value = true
  loadError.value = ''
  try {
    const res = await getCrowdfundingIncome({
      projectId: projectId.value,
      page: currentPage.value,
      pageSize: 20
    })

    if (res.code === 0 && res.data) {
      const list = Array.isArray(res.data.list) ? res.data.list : []
      if (refresh) {
        incomeRecords.value = list.map((item) =>
          normalizeCrowdfundingIncomeRecord(item)
        )
      } else {
        incomeRecords.value = [
          ...incomeRecords.value,
          ...list.map((item) => normalizeCrowdfundingIncomeRecord(item))
        ]
      }
      hasMore.value = res.data.hasMore ?? false
    }
  } catch (error) {
    logger.error('加载收益记录失败', error)
    loadError.value = getCrowdfundingErrorMessage(error, '加载收益记录失败，请重试')
    uni.showToast({
      title: loadError.value,
      icon: 'none'
    })
  } finally {
    loading.value = false
    uni.stopPullDownRefresh()
  }
}

const retryLoad = () => {
  currentPage.value = 1
  hasMore.value = true
  loadProjectDetail()
  loadIncomeRecords(true)
}

// 格式化时间
const formatTime = (time: string) => {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

// 选择筛选
const selectFilter = (value: 'all' | 'income' | 'withdraw') => {
  currentFilter.value = value
  showFilterPopup.value = false
  currentPage.value = 1
  hasMore.value = true
  loadIncomeRecords(true)
}

// 提现
const handleWithdraw = async () => {
  if (availableIncome.value < 100) {
    uni.showToast({
      title: '可提现金额不足100元',
      icon: 'none'
    })
    return
  }

  try {
    // 确认提现
    const confirmRes = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: '确认提现',
        content: `确认提现 ¥${availableIncome.value.toLocaleString()} 到您的账户？`,
        success: (res) => {
          resolve(res.confirm)
        }
      })
    })

    if (!confirmRes) {
      return
    }

    uni.showLoading({
      title: '处理中...'
    })

    // 调用提现API
    const clientRequestId = `crowdfunding-withdraw-${projectId.value || 'all'}-${Date.now()}`
    const res = await withdrawCrowdfundingIncome({
      amount: availableIncome.value,
      method: 'wechat',
      account: '默认微信账户',
      projectId: projectId.value || undefined,
      clientRequestId
    })

    uni.hideLoading()

    if (res.code === 0) {
      uni.showToast({
        title: '提现成功',
        icon: 'success'
      })
      // 刷新数据
      currentPage.value = 1
      hasMore.value = true
      loadIncomeRecords(true)
    }
  } catch (error) {
    uni.hideLoading()
    logger.error('提现失败', error)
    const message = getCrowdfundingErrorMessage(error, '提现失败，请重试')
    uni.showToast({
      title: message,
      icon: 'none'
    })
  }
}
</script>

<style scoped lang="scss">
.income-detail-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  padding-bottom: 40rpx;
}

.error-card {
  background: var(--dd-warning-soft);
  border: 1rpx solid var(--dd-line);
  padding: 24rpx;
  margin: 24rpx;
  border-radius: 16rpx;
}

.error-text {
  display: block;
  color: var(--dd-warning);
  font-size: 26rpx;
  line-height: 1.5;
  margin-bottom: 16rpx;
}

.retry-btn {
  height: 64rpx;
  line-height: 64rpx;
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-nav);
  color: var(--dd-nav);
  border-radius: 32rpx;
  font-size: 26rpx;
}

// 项目信息
.project-section {
  background: var(--dd-surface);
  padding: 24rpx;
  margin-bottom: 20rpx;
  display: flex;
  gap: 20rpx;

  .project-img {
    width: 160rpx;
    height: 120rpx;
    border-radius: 12rpx;
    background: var(--dd-line-soft);
  }

  .project-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;

    .project-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .project-meta {
      .meta-text {
        font-size: 24rpx;
        color: var(--dd-text-muted);
      }
    }

    .project-status {
      .status-badge {
        display: inline-block;
        padding: 4rpx 12rpx;
        border-radius: 8rpx;
        font-size: 20rpx;
        font-weight: 600;

        &.status-hosting {
          background: var(--dd-teal-100);
          color: var(--dd-teal-700);
        }
      }
    }
  }
}

// 收益统计
.stats-section {
  padding: 32rpx;
  margin-bottom: 20rpx;

  .stats-card {
    background: var(--dd-nav);
    border-radius: 16rpx;
    padding: 32rpx 24rpx;
    display: flex;
    align-items: center;
    box-shadow: var(--dd-shadow-card);
    margin-bottom: 24rpx;

    .stat-item {
      flex: 1;
      text-align: center;

      .stat-value {
        font-size: 32rpx;
        font-weight: 700;
        color: var(--dd-surface);
        display: block;
        margin-bottom: 8rpx;

        &.highlight {
          font-size: 40rpx;
        }
      }

      .stat-label {
        font-size: 22rpx;
        color: rgba(255, 255, 255, 0.8);
      }
    }

    .stat-divider {
      width: 1rpx;
      height: 60rpx;
      background: rgba(255, 255, 255, 0.3);
    }
  }

  .withdraw-btn {
    width: 100%;
    height: 88rpx;
    background: var(--dd-action-primary);
    color: var(--dd-surface);
    border-radius: var(--dd-radius);
    font-size: 30rpx;
    font-weight: 600;
    border: none;
    box-shadow: var(--dd-shadow-card);

    &::after {
      border: none;
    }
  }

  .withdraw-tip {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8rpx;
    padding: 20rpx;
    background: var(--dd-warning-soft);
    border-radius: 12rpx;

    text {
      font-size: 24rpx;
      color: var(--dd-warning);
    }
  }
}

// 收益明细
.income-list-section {
  background: var(--dd-surface);
  padding: 32rpx;

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24rpx;

    .section-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-ink);
    }

    .filter-btn {
      display: flex;
      align-items: center;
      gap: 8rpx;
      padding: 8rpx 16rpx;
      background: var(--dd-bg);
      border-radius: 32rpx;

      .filter-text {
        font-size: 24rpx;
        color: var(--dd-text-secondary);
      }
    }
  }

  .income-list {
    display: flex;
    flex-direction: column;
    gap: 0;

    .income-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 24rpx 0;
      border-bottom: 1rpx solid var(--dd-line-soft);

      &:last-child {
        border-bottom: none;
      }

      .income-info {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 8rpx;

        .income-title {
          font-size: 28rpx;
          color: var(--dd-ink);
          font-weight: 500;
        }

        .income-time {
          font-size: 22rpx;
          color: var(--dd-text-muted);
        }
      }

      .income-amount {
        .amount-text {
          font-size: 32rpx;
          font-weight: 700;
        }

        &.income-type .amount-text {
          color: var(--dd-success);
        }

        &.withdraw-type .amount-text {
          color: var(--dd-text-muted);
        }
      }
    }
  }
}

// 加载状态
.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 60rpx 0;
  gap: 20rpx;

  .loading-text {
    font-size: 24rpx;
    color: var(--dd-text-muted);
  }
}

// 空状态
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 120rpx 0;

  .empty-icon {
    width: 240rpx;
    height: 240rpx;
    margin-bottom: 32rpx;
  }

  .empty-text {
    font-size: 28rpx;
    color: var(--dd-text-muted);
  }
}

// 弹窗
.popup-content {
  background: var(--dd-surface);
  border-radius: 20rpx 20rpx 0 0;
  padding: 32rpx;

  .popup-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 32rpx;

    .popup-title {
      font-size: 32rpx;
      font-weight: 700;
      color: var(--dd-ink);
    }
  }

  .options-list {
    display: flex;
    flex-direction: column;
    gap: 0;

    .option-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 24rpx 0;
      border-bottom: 1rpx solid var(--dd-line-soft);

      &:last-child {
        border-bottom: none;
      }

      .option-text {
        font-size: 28rpx;
        color: var(--dd-ink);
      }

      &.active .option-text {
        color: var(--dd-teal-700);
        font-weight: 600;
      }
    }
  }
}
</style>
