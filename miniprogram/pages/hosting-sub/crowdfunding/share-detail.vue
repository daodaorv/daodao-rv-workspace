<template>
  <view class="share-detail-page">
    <view v-if="loadError" class="error-card">
      <text class="error-text">{{ loadError }}</text>
      <button class="retry-btn" @click="loadShareDetail">重试</button>
    </view>

    <!-- 项目信息 -->
    <view class="project-section">
      <image :src="share.project.model.thumbnail" class="project-img" mode="aspectFill"></image>
      <view class="project-info">
        <text class="project-title">{{ share.project.title }}</text>
        <view class="project-meta">
          <text class="meta-text">{{ share.project.model.brand }} {{ share.project.model.name }}</text>
        </view>
        <view class="project-status">
          <view class="status-badge" :class="'status-' + share.project.status">
            {{ share.project.statusText }}
          </view>
          <text class="progress-text">众筹进度 {{ share.project.progress }}%</text>
        </view>
      </view>
    </view>

    <!-- 价格信息 -->
    <view class="price-section">
      <view class="price-header">
        <text class="section-title">价格信息</text>
        <view v-if="share.priceChange !== 0" class="price-change" :class="share.priceChange > 0 ? 'up' : 'down'">
          <u-icon :name="share.priceChange > 0 ? 'arrow-up' : 'arrow-down'" size="14"></u-icon>
          <text>{{ share.priceChange > 0 ? '高于' : '低于' }}参考价 {{ Math.abs(share.priceChange) }}%</text>
        </view>
      </view>

      <view class="price-card">
        <view class="price-row main">
          <text class="price-label">单份价格</text>
          <view class="price-value">
            <text class="currency">¥</text>
            <text class="amount">{{ share.pricePerShare.toLocaleString() }}</text>
          </view>
        </view>
        <view class="price-row">
          <text class="price-label">参考价格</text>
          <text class="price-value-text">¥{{ share.referencePrice.toLocaleString() }}</text>
        </view>
        <view class="price-row">
          <text class="price-label">出售份额</text>
          <text class="price-value-text">{{ share.shares }}份</text>
        </view>
        <view class="price-row total">
          <text class="price-label">总价</text>
          <view class="price-value">
            <text class="currency">¥</text>
            <text class="amount">{{ (share.shares * share.pricePerShare).toLocaleString() }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 份额详情 -->
    <view class="share-info-section">
      <view class="section-title">份额详情</view>
      <view class="info-grid">
        <view class="info-item">
          <text class="info-label">持有时长</text>
          <text class="info-value">{{ share.holdingDays }}天</text>
        </view>
        <view class="info-item">
          <text class="info-label">累计收益</text>
          <text class="info-value highlight">¥{{ share.totalIncome.toLocaleString() }}</text>
        </view>
        <view class="info-item">
          <text class="info-label">预估年化</text>
          <text class="info-value">{{ share.project.estimatedAnnualReturn }}%</text>
        </view>
        <view class="info-item">
          <text class="info-label">份额比例</text>
          <text class="info-value">{{ shareRatioPercent }}%</text>
        </view>
      </view>
    </view>

    <!-- 收益预估 -->
    <view class="income-section">
      <view class="section-title">购买后收益预估</view>
      <view class="income-grid">
        <view class="income-item">
          <text class="income-label">预估月收益</text>
          <text class="income-value">¥{{ estimatedMonthlyIncome.toLocaleString() }}</text>
        </view>
        <view class="income-item">
          <text class="income-label">预估年收益</text>
          <text class="income-value highlight">¥{{ estimatedAnnualIncome.toLocaleString() }}</text>
        </view>
      </view>
      <view class="income-tip">
        <u-icon name="info-circle" size="14" color="var(--dd-teal-700)"></u-icon>
        <text>以上为基于当前收益率的预估，实际收益可能存在差异</text>
      </view>
    </view>

    <!-- 卖家信息 -->
    <view class="seller-section">
      <view class="section-title">卖家信息</view>
      <view class="seller-card">
        <image :src="share.seller.avatar" class="seller-avatar" mode="aspectFill"></image>
        <view class="seller-info">
          <text class="seller-name">{{ share.seller.name }}</text>
          <view class="seller-meta">
            <view class="meta-item">
              <u-icon name="clock" size="14" color="var(--dd-text-muted)"></u-icon>
              <text>{{ formatTime(share.listedAt) }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 交易说明 -->
    <view class="notice-section">
      <view class="notice-header">
        <u-icon name="info-circle" size="18" color="var(--dd-teal-700)"></u-icon>
        <text class="notice-title">交易说明</text>
      </view>
      <view class="notice-content">
        <text class="notice-item">• 购买后份额权益和收益将立即转移</text>
        <text class="notice-item">• 交易资金由平台监管，确保安全</text>
        <text class="notice-item">• 份额转移后，您将成为该项目的参与者</text>
        <text class="notice-item">• 后续收益将按您的份额比例自动分配</text>
      </view>
    </view>

    <!-- 风险提示 -->
    <view class="risk-section">
      <view class="risk-header">
        <u-icon name="warning" size="18" color="var(--dd-warning)"></u-icon>
        <text class="risk-title">风险提示</text>
      </view>
      <view class="risk-content">
        <text class="risk-item">• 份额价格由卖家自主定价，可能高于或低于参考价</text>
        <text class="risk-item">• 实际收益受市场环境影响，可能与预估存在差异</text>
        <text class="risk-item">• 投资有风险，购买需谨慎</text>
      </view>
    </view>

    <!-- 底部操作栏 -->
    <view class="bottom-bar">
      <view class="contact-btn" @click="contactSeller">
        <u-icon name="chat" size="24" color="var(--dd-teal-700)"></u-icon>
        <text>联系卖家</text>
      </view>
      <button class="buy-btn" @click="handleBuy">
        立即购买
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getShareDetail, buyShare } from '@/api/crowdfunding'
import { getCrowdfundingErrorMessage, normalizeCrowdfundingShare, normalizeShareTransaction, type NormalizedShareTransaction } from '@/utils/crowdfunding'
import { logger } from '@/utils/logger'


// 数据定义
const shareId = ref('')
const loadError = ref('')
const share = ref<NormalizedShareTransaction>({
  id: '',
  projectId: '',
  project: {
    id: '',
    title: '',
    model: {
      id: '',
      name: '',
      brand: '',
      thumbnail: ''
    },
    totalShares: 0,
    progress: 0,
    status: 'funding' as any,
    statusText: '',
    estimatedAnnualReturn: 0
  },
  seller: {
    id: '',
    name: '',
    avatar: ''
  },
  shares: 0,
  pricePerShare: 0,
  referencePrice: 0,
  priceChange: 0,
  holdingDays: 0,
  totalIncome: 0,
  status: 'listed' as any,
  listedAt: '',
  createdAt: '',
  updatedAt: ''
})

const shareQuantity = computed(() => share.value.shares || share.value.quantity || 0)

const shareRatioPercent = computed(() => {
  const totalShares = share.value.project.totalShares || 0
  if (totalShares <= 0) return '0.00'
  return ((shareQuantity.value / totalShares) * 100).toFixed(2)
})

// 计算预估月收益
const estimatedMonthlyIncome = computed(() => {
  const monthlyIncome = (share.value.pricePerShare * shareQuantity.value * (share.value.project.estimatedAnnualReturn || 0) / 100) / 12
  return Math.round(monthlyIncome)
})

// 计算预估年收益
const estimatedAnnualIncome = computed(() => {
  return estimatedMonthlyIncome.value * 12
})

// 页面加载
onLoad((options: any) => {
  if (options.id) {
    shareId.value = options.id
    loadShareDetail()
  }
})

// 加载份额详情
const loadShareDetail = async () => {
  try {
    loadError.value = ''
    const res = await getShareDetail(shareId.value)
    if (res.code === 0) {
      const normalizedShare = normalizeCrowdfundingShare(res.data)
      share.value = normalizeShareTransaction({
        id: normalizedShare.id,
        shareId: normalizedShare.id,
        projectId: normalizedShare.projectId,
        shares: normalizedShare.shares,
        pricePerShare: normalizedShare.amount && normalizedShare.shares ? normalizedShare.amount / normalizedShare.shares : 0,
        referencePrice: normalizedShare.amount && normalizedShare.shares ? normalizedShare.amount / normalizedShare.shares : 0,
        holdingDays: normalizedShare.holdingDays,
        totalIncome: normalizedShare.totalIncome,
        project: normalizedShare.project,
        seller: {
          name: normalizedShare.project.contactName || '项目联系人',
          avatar: ''
        }
      })
    }
  } catch (error) {
    logger.error('加载份额详情失败', error)
    loadError.value = getCrowdfundingErrorMessage(error, '加载份额详情失败，请重试')
    uni.showToast({
      title: loadError.value,
      icon: 'none'
    })
  }
}

// 格式化时间
const formatTime = (time: string) => {
  const date = new Date(time)
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) {
    const hours = Math.floor(diff / (1000 * 60 * 60))
    if (hours === 0) {
      const minutes = Math.floor(diff / (1000 * 60))
      return `${minutes}分钟前`
    }
    return `${hours}小时前`
  } else if (days < 7) {
    return `${days}天前`
  } else {
    return date.toLocaleDateString()
  }
}

// 联系卖家
const contactSeller = () => {
  const phone = share.value.project.contactPhone || ''
  const name = share.value.project.contactName || share.value.seller.name || '卖家'

  if (/^1[3-9]\d{9}$/.test(phone)) {
    uni.showModal({
      title: '联系卖家',
      content: `将拨打 ${name}：${phone}`,
      success: (res) => {
        if (res.confirm) {
          uni.makePhoneCall({ phoneNumber: phone })
        }
      }
    })
    return
  }

  uni.showToast({
    title: '卖家暂未提供联系电话',
    icon: 'none'
  })
}

// 购买份额
const handleBuy = async () => {
  try {
    // 确认购买
    const confirmRes = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: '确认购买',
        content: `确认使用钱包余额 ¥${(share.value.shares * share.value.pricePerShare).toLocaleString()} 购买 ${share.value.shares} 份额？`,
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

    // 调用购买API，当前 backend 仅支持钱包余额支付
    const res = await buyShare(shareId.value, 'wallet')

    uni.hideLoading()

    if (res.code === 0) {
      share.value = normalizeShareTransaction(res.data)
      uni.showToast({
        title: '购买成功',
        icon: 'success'
      })
      setTimeout(() => {
        uni.navigateBack()
      }, 1500)
    }
  } catch (error) {
    uni.hideLoading()
    logger.error('购买份额失败', error)
    const message = getCrowdfundingErrorMessage(error, '购买份额失败，请重试')
    uni.showToast({
      title: message,
      icon: 'none'
    })
  }
}
</script>

<style scoped lang="scss">
.share-detail-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  padding-bottom: 120rpx;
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
      display: flex;
      align-items: center;
      gap: 16rpx;

      .status-badge {
        padding: 4rpx 12rpx;
        border-radius: 8rpx;
        font-size: 20rpx;
        font-weight: 600;

        &.status-funding {
          background: var(--dd-teal-100);
          color: var(--dd-teal-700);
        }

        &.status-hosting {
          background: var(--dd-teal-100);
          color: var(--dd-teal-700);
        }

        &.status-success {
          background: var(--dd-success-soft);
          color: var(--dd-success);
        }
      }

      .progress-text {
        font-size: 22rpx;
        color: var(--dd-text-muted);
      }
    }
  }
}

// 价格信息
.price-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .price-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 24rpx;

    .section-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-ink);
    }

    .price-change {
      display: flex;
      align-items: center;
      gap: 6rpx;
      padding: 6rpx 12rpx;
      border-radius: 8rpx;
      font-size: 22rpx;
      font-weight: 600;

      &.up {
        background: var(--dd-danger-soft);
        color: var(--dd-danger);
      }

      &.down {
        background: var(--dd-success-soft);
        color: var(--dd-success);
      }
    }
  }

  .price-card {
    background: var(--dd-orange-100);
    border-radius: 16rpx;
    padding: 24rpx;

    .price-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12rpx 0;
      border-bottom: 1rpx solid rgba(0, 0, 0, 0.05);

      &:last-child {
        border-bottom: none;
      }

      .price-label {
        font-size: 26rpx;
        color: var(--dd-text-muted);
      }

      .price-value {
        display: flex;
        align-items: baseline;
        gap: 4rpx;

        .currency {
          font-size: 24rpx;
          color: var(--dd-orange-600);
        }

        .amount {
          font-size: 32rpx;
          font-weight: 700;
          color: var(--dd-orange-600);
        }
      }

      .price-value-text {
        font-size: 28rpx;
        font-weight: 600;
        color: var(--dd-ink);
      }

      &.main {
        padding: 20rpx 0;
        margin-bottom: 8rpx;

        .price-value .amount {
          font-size: 48rpx;
        }
      }

      &.total {
        padding-top: 20rpx;
        margin-top: 8rpx;
        border-top: 1rpx solid rgba(0, 0, 0, 0.1);
        border-bottom: none;

        .price-label {
          font-size: 28rpx;
          color: var(--dd-ink);
          font-weight: 600;
        }

        .price-value .amount {
          font-size: 40rpx;
        }
      }
    }
  }
}

// 份额详情
.share-info-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .section-title {
    font-size: 28rpx;
    font-weight: 600;
    color: var(--dd-ink);
    margin-bottom: 24rpx;
  }

  .info-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 24rpx;

    .info-item {
      background: var(--dd-bg);
      border-radius: 12rpx;
      padding: 24rpx;
      text-align: center;

      .info-label {
        font-size: 24rpx;
        color: var(--dd-text-muted);
        display: block;
        margin-bottom: 12rpx;
      }

      .info-value {
        font-size: 32rpx;
        font-weight: 700;
        color: var(--dd-ink);

        &.highlight {
          color: var(--dd-orange-600);
        }
      }
    }
  }
}

// 收益预估
.income-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .section-title {
    font-size: 28rpx;
    font-weight: 600;
    color: var(--dd-ink);
    margin-bottom: 24rpx;
  }

  .income-grid {
    display: flex;
    gap: 24rpx;
    margin-bottom: 16rpx;

    .income-item {
      flex: 1;
      background: var(--dd-bg);
      border-radius: 12rpx;
      padding: 24rpx;
      text-align: center;

      .income-label {
        font-size: 24rpx;
        color: var(--dd-text-muted);
        display: block;
        margin-bottom: 12rpx;
      }

      .income-value {
        font-size: 32rpx;
        font-weight: 700;
        color: var(--dd-ink);

        &.highlight {
          color: var(--dd-orange-600);
          font-size: 40rpx;
        }
      }
    }
  }

  .income-tip {
    display: flex;
    align-items: center;
    gap: 8rpx;
    padding: 16rpx;
    background: var(--dd-teal-100);
    border-radius: 12rpx;

    text {
      flex: 1;
      font-size: 22rpx;
      color: var(--dd-teal-700);
      line-height: 1.6;
    }
  }
}

// 卖家信息
.seller-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .section-title {
    font-size: 28rpx;
    font-weight: 600;
    color: var(--dd-ink);
    margin-bottom: 24rpx;
  }

  .seller-card {
    display: flex;
    align-items: center;
    gap: 20rpx;
    padding: 24rpx;
    background: var(--dd-bg);
    border-radius: 12rpx;

    .seller-avatar {
      width: 80rpx;
      height: 80rpx;
      border-radius: 50%;
      background: var(--dd-line);
    }

    .seller-info {
      flex: 1;

      .seller-name {
        font-size: 28rpx;
        font-weight: 600;
        color: var(--dd-ink);
        display: block;
        margin-bottom: 8rpx;
      }

      .seller-meta {
        .meta-item {
          display: flex;
          align-items: center;
          gap: 6rpx;
          font-size: 24rpx;
          color: var(--dd-text-muted);
        }
      }
    }
  }
}

// 交易说明
.notice-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .notice-header {
    display: flex;
    align-items: center;
    gap: 12rpx;
    margin-bottom: 20rpx;

    .notice-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-teal-700);
    }
  }

  .notice-content {
    display: flex;
    flex-direction: column;
    gap: 12rpx;

    .notice-item {
      font-size: 24rpx;
      color: var(--dd-text-muted);
      line-height: 1.6;
    }
  }
}

// 风险提示
.risk-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .risk-header {
    display: flex;
    align-items: center;
    gap: 12rpx;
    margin-bottom: 20rpx;

    .risk-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-warning);
    }
  }

  .risk-content {
    display: flex;
    flex-direction: column;
    gap: 12rpx;

    .risk-item {
      font-size: 24rpx;
      color: var(--dd-text-muted);
      line-height: 1.6;
    }
  }
}

// 底部操作栏
.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: var(--dd-surface);
  padding: 20rpx 32rpx;
  padding-bottom: calc(20rpx + env(safe-area-inset-bottom));
  box-shadow: 0 -4rpx 12rpx rgba(0, 0, 0, 0.04);
  display: flex;
  gap: 20rpx;
  z-index: 100;

  .contact-btn {
    border: 1rpx solid var(--dd-nav);
    min-width: 120rpx;
    min-height: 88rpx;
    padding: 0 16rpx;
    background: var(--dd-surface);
    border-radius: var(--dd-radius);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4rpx;

    text {
      font-size: 20rpx;
      color: var(--dd-teal-700);
    }
  }

  .buy-btn {
    flex: 1;
    height: 88rpx;
    background: var(--dd-action-primary);
    color: var(--dd-surface);
    border-radius: var(--dd-radius);
    font-size: 30rpx;
    font-weight: 600;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;

    &::after {
      border: none;
    }
  }
}
</style>
