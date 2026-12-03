<template>
  <view class="sell-share-page">
    <view v-if="loadError" class="error-card">
      <text class="error-text">{{ loadError }}</text>
      <button class="retry-btn" @click="loadProjectDetail">重试</button>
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

    <!-- 持有信息 -->
    <view class="holding-section">
      <view class="section-title">我的持有</view>
      <view class="holding-grid">
        <view class="holding-item">
          <text class="holding-label">持有份额</text>
          <text class="holding-value">{{ project.myShares }}份</text>
        </view>
        <view class="holding-item">
          <text class="holding-label">持有时长</text>
          <text class="holding-value">{{ holdingDays }}天</text>
        </view>
        <view class="holding-item">
          <text class="holding-label">累计收益</text>
          <text class="holding-value highlight">¥{{ project.myIncome.toLocaleString() }}</text>
        </view>
        <view class="holding-item">
          <text class="holding-label">份额比例</text>
          <text class="holding-value">{{ holdingSharePercent }}%</text>
        </view>
      </view>
    </view>

    <!-- 出售设置 -->
    <view class="sell-section">
      <view class="section-title">出售设置</view>

      <view class="form-item">
        <text class="form-label">出售份额数</text>
        <u-number-box
          v-model="sellShares"
          :min="1"
          :max="project.myShares"
          @change="calculateTotal"
        ></u-number-box>
      </view>

      <view class="form-item">
        <view class="form-label-row">
          <text class="form-label">单份价格（元）</text>
          <text class="reference-text">参考价：¥{{ referencePrice.toLocaleString() }}</text>
        </view>
        <u-input
          v-model="pricePerShare"
          type="number"
          placeholder="请输入单份价格"
          @input="calculateTotal"
        ></u-input>
      </view>

      <view class="price-comparison">
        <view class="comparison-item">
          <text class="comparison-label">参考价格</text>
          <text class="comparison-value">¥{{ referencePrice.toLocaleString() }}</text>
        </view>
        <view class="comparison-item">
          <text class="comparison-label">您的定价</text>
          <text class="comparison-value" :class="priceChangeClass">
            ¥{{ Number(pricePerShare || 0).toLocaleString() }}
            <text v-if="priceChange !== 0" class="change-text">
              ({{ priceChange > 0 ? '+' : '' }}{{ priceChange }}%)
            </text>
          </text>
        </view>
      </view>

      <view class="total-card">
        <view class="total-row">
          <text class="total-label">预计收入</text>
          <view class="total-value">
            <text class="currency">¥</text>
            <text class="amount">{{ totalAmount.toLocaleString() }}</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 定价建议 -->
    <view class="suggestion-section">
      <view class="suggestion-header">
        <u-icon name="lightbulb" size="18" color="var(--dd-teal-700)"></u-icon>
        <text class="suggestion-title">定价建议</text>
      </view>
      <view class="suggestion-content">
        <text class="suggestion-item">• 参考价格基于当前收益率和市场行情计算</text>
        <text class="suggestion-item">• 定价过高可能导致长时间无人购买</text>
        <text class="suggestion-item">• 定价过低可能造成您的损失</text>
        <text class="suggestion-item">• 建议在参考价±10%范围内定价</text>
      </view>
    </view>

    <!-- 交易说明 -->
    <view class="notice-section">
      <view class="notice-header">
        <u-icon name="info-circle" size="18" color="var(--dd-teal-700)"></u-icon>
        <text class="notice-title">交易说明</text>
      </view>
      <view class="notice-content">
        <text class="notice-item">• 份额挂出后将进入交易市场</text>
        <text class="notice-item">• 挂单期间份额将被锁定，无法再次出售</text>
        <text class="notice-item">• 成交后资金将自动转入您的账户</text>
        <text class="notice-item">• 您可以随时取消挂单</text>
      </view>
    </view>

    <!-- 风险提示 -->
    <view class="risk-section">
      <view class="risk-header">
        <u-icon name="warning" size="18" color="var(--dd-warning)"></u-icon>
        <text class="risk-title">{{ exitRuleDisclosure.title || '众筹份额转让规则' }}</text>
        <text v-if="exitRuleDisclosure.version" class="exit-version">{{ exitRuleDisclosure.version }}</text>
      </view>
      <view v-if="exitRuleDisclosure.version" class="risk-content">
        <text class="risk-summary">{{ exitRuleDisclosure.summary }}</text>
        <text v-for="item in exitRuleDisclosure.items" :key="item" class="risk-item">• {{ item }}</text>
        <view class="agreement-row" @click="exitConfirmed = !exitConfirmed">
          <checkbox :checked="exitConfirmed" />
          <text>{{ exitRuleDisclosure.requiredConfirmText || '我已阅读并理解众筹份额转让规则' }}</text>
        </view>
      </view>
      <view v-else class="risk-content">
        <text class="risk-item">• 转让规则材料暂未加载，请刷新份额后再挂牌。</text>
      </view>
    </view>

    <!-- 底部操作栏 -->
    <view class="bottom-bar">
      <view class="total-info">
        <text class="total-label">预计收入</text>
        <view class="total-amount">
          <text class="currency">¥</text>
          <text class="amount">{{ totalAmount.toLocaleString() }}</text>
        </view>
      </view>
      <button
        class="submit-btn"
        :class="{ disabled: !canSubmit }"
        :disabled="!canSubmit"
        @click="handleSubmit"
      >
        确认出售
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getCrowdfundingProjectDetail, getShareDetail, listShareForSale } from '@/api/crowdfunding'
import type { CrowdfundingExitRuleDisclosure, CrowdfundingProject } from '@/types/crowdfunding'
import { createEmptyCrowdfundingProject, getCrowdfundingErrorMessage, normalizeCrowdfundingProject } from '@/utils/crowdfunding'
import { logger } from '@/utils/logger'

// 数据定义
const projectId = ref('')
const shareId = ref('')
const project = ref<CrowdfundingProject>(createEmptyCrowdfundingProject())
const loadError = ref('')

const sellShares = ref(1)
const pricePerShare = ref('')
const holdingDays = ref(0)
const exitConfirmed = ref(false)
const exitRuleDisclosure = ref<CrowdfundingExitRuleDisclosure>({
  version: '',
  title: '',
  summary: '',
  projectSnapshot: {
    projectId: '',
    projectNo: '',
    title: '',
    totalShares: 0,
    pricePerShare: 0,
    estimatedAnnualReturn: 0,
    status: ''
  },
  items: [],
  requiredConfirmText: ''
})

// 参考价格（基于当前收益率计算）
const referencePrice = computed(() => {
  // 简化计算：原价 + 累计收益 / 份额
  const basePrice = project.value.pricePerShare
  const incomePerShare = project.value.myShares > 0 ? project.value.myIncome / project.value.myShares : 0
  return Math.round(basePrice + incomePerShare)
})

// 价格变化百分比
const priceChange = computed(() => {
  const price = Number(pricePerShare.value)
  if (!price || !referencePrice.value) return 0
  return Math.round(((price - referencePrice.value) / referencePrice.value) * 100)
})

// 价格变化样式类
const priceChangeClass = computed(() => {
  if (priceChange.value > 0) return 'price-up'
  if (priceChange.value < 0) return 'price-down'
  return ''
})

// 总金额
const totalAmount = computed(() => {
  return sellShares.value * Number(pricePerShare.value || 0)
})

const holdingSharePercent = computed(() => {
  if (project.value.totalShares <= 0) return '0.00'
  return ((project.value.myShares / project.value.totalShares) * 100).toFixed(2)
})

// 是否可以提交
const canSubmit = computed(() => {
  return (
    sellShares.value > 0 &&
    sellShares.value <= project.value.myShares &&
    Number(pricePerShare.value) > 0 &&
    Boolean(shareId.value) &&
    Boolean(exitRuleDisclosure.value.version) &&
    exitConfirmed.value
  )
})

// 页面加载
onLoad((options: any) => {
  if (options.projectId) {
    projectId.value = options.projectId
  }
  if (options.shareId) {
    shareId.value = options.shareId
  }
  if (projectId.value) {
    loadProjectDetail()
  } else {
    loadError.value = '缺少众筹项目参数，请返回后重试'
  }
})

// 加载项目详情
const loadProjectDetail = async () => {
  try {
    loadError.value = ''
    const res = await getCrowdfundingProjectDetail(projectId.value)
    if (res.code === 0) {
      project.value = normalizeCrowdfundingProject(res.data)
      // 设置默认出售份额为1
      sellShares.value = 1
      // 设置默认价格为参考价
      pricePerShare.value = referencePrice.value.toString()
      await loadShareDetail()
    }
  } catch (error) {
    logger.error('加载项目详情失败', error)
    loadError.value = getCrowdfundingErrorMessage(error, '加载项目详情失败，请重试')
    uni.showToast({
      title: loadError.value,
      icon: 'none'
    })
  }
}

const loadShareDetail = async () => {
  if (!shareId.value) {
    loadError.value = '缺少众筹份额参数，请返回后重试'
    return
  }

  const res = await getShareDetail(shareId.value)
  if (res.code !== 0) {
    throw new Error(res.message || '加载份额详情失败')
  }

  const share = res.data
  if (share.projectId && share.projectId !== projectId.value) {
    throw new Error('份额与当前项目不匹配，请返回后重试')
  }

  if (share.shares > 0) {
    project.value.myShares = share.shares
    sellShares.value = Math.min(sellShares.value, share.shares)
  }
  holdingDays.value = share.holdingDays
  project.value.myIncome = share.totalIncome
  exitRuleDisclosure.value = share.exitRuleDisclosure
  exitConfirmed.value = false
}

// 计算总额
const calculateTotal = () => {
  // 触发计算
}

// 提交出售
const handleSubmit = async () => {
  if (!canSubmit.value) {
    return
  }

  // 价格偏离警告
  if (Math.abs(priceChange.value) > 20) {
    const confirmRes = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: '价格提示',
        content: `您的定价${priceChange.value > 0 ? '高于' : '低于'}参考价${Math.abs(priceChange.value)}%，确认继续？`,
        success: (res) => {
          resolve(res.confirm)
        }
      })
    })

    if (!confirmRes) {
      return
    }
  }

  try {
    uni.showLoading({
      title: '提交中...'
    })

    // 调用挂单API
    const res = await listShareForSale({
      shareId: shareId.value || undefined,
      projectId: projectId.value,
      quantity: sellShares.value,
      pricePerShare: Number(pricePerShare.value),
      exitRuleVersion: exitRuleDisclosure.value.version,
      exitConfirmed: true,
      exitConfirmText: exitRuleDisclosure.value.requiredConfirmText
    })

    uni.hideLoading()

    if (res.code === 0) {
      uni.showToast({
        title: '挂单成功',
        icon: 'success'
      })
      setTimeout(() => {
        uni.navigateBack()
      }, 1500)
    }
  } catch (error) {
    uni.hideLoading()
    logger.error('挂单失败', error)
    const message = getCrowdfundingErrorMessage(error, '挂单失败，请重试')
    uni.showToast({
      title: message,
      icon: 'none'
    })
  }
}
</script>

<style scoped lang="scss">
.sell-share-page {
  min-height: 100vh;
  background-color: var(--dd-bg);
  padding-bottom: 160rpx;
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

// 持有信息
.holding-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .section-title {
    font-size: 28rpx;
    font-weight: 600;
    color: var(--dd-ink);
    margin-bottom: 24rpx;
  }

  .holding-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 24rpx;

    .holding-item {
      background: var(--dd-bg);
      border-radius: 12rpx;
      padding: 24rpx;
      text-align: center;

      .holding-label {
        font-size: 24rpx;
        color: var(--dd-text-muted);
        display: block;
        margin-bottom: 12rpx;
      }

      .holding-value {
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

// 出售设置
.sell-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .section-title {
    font-size: 28rpx;
    font-weight: 600;
    color: var(--dd-ink);
    margin-bottom: 24rpx;
  }

  .form-item {
    margin-bottom: 24rpx;

    .form-label {
      font-size: 26rpx;
      color: var(--dd-text-secondary);
      display: block;
      margin-bottom: 16rpx;
    }

    .form-label-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16rpx;

      .form-label {
        margin-bottom: 0;
      }

      .reference-text {
        font-size: 24rpx;
        color: var(--dd-teal-700);
      }
    }
  }

  .price-comparison {
    background: var(--dd-bg);
    border-radius: 12rpx;
    padding: 24rpx;
    margin-bottom: 24rpx;

    .comparison-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16rpx;

      &:last-child {
        margin-bottom: 0;
      }

      .comparison-label {
        font-size: 26rpx;
        color: var(--dd-text-muted);
      }

      .comparison-value {
        font-size: 28rpx;
        font-weight: 600;
        color: var(--dd-ink);

        &.price-up {
          color: var(--dd-danger);
        }

        &.price-down {
          color: var(--dd-success);
        }

        .change-text {
          font-size: 22rpx;
          margin-left: 8rpx;
        }
      }
    }
  }

  .total-card {
    background: var(--dd-orange-100);
    border-radius: 12rpx;
    padding: 24rpx;

    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: center;

      .total-label {
        font-size: 28rpx;
        color: var(--dd-text-muted);
      }

      .total-value {
        display: flex;
        align-items: baseline;
        gap: 4rpx;

        .currency {
          font-size: 28rpx;
          color: var(--dd-orange-600);
        }

        .amount {
          font-size: 40rpx;
          font-weight: 700;
          color: var(--dd-orange-600);
        }
      }
    }
  }
}

// 定价建议
.suggestion-section {
  background: var(--dd-surface);
  padding: 32rpx;
  margin-bottom: 20rpx;

  .suggestion-header {
    display: flex;
    align-items: center;
    gap: 12rpx;
    margin-bottom: 20rpx;

    .suggestion-title {
      font-size: 28rpx;
      font-weight: 600;
      color: var(--dd-teal-700);
    }
  }

  .suggestion-content {
    display: flex;
    flex-direction: column;
    gap: 12rpx;

    .suggestion-item {
      font-size: 24rpx;
      color: var(--dd-text-muted);
      line-height: 1.6;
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

    .exit-version {
      font-size: 22rpx;
      color: var(--dd-warning);
      background: var(--dd-warning-soft);
      border-radius: 8rpx;
      padding: 4rpx 10rpx;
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

    .risk-summary {
      font-size: 24rpx;
      color: var(--dd-text-secondary);
      line-height: 1.6;
    }

    .agreement-row {
      display: flex;
      align-items: flex-start;
      gap: 12rpx;
      background: var(--dd-warning-soft);
      border-radius: 12rpx;
      padding: 20rpx;
      margin-top: 8rpx;
      font-size: 24rpx;
      color: var(--dd-text-secondary);
      line-height: 1.5;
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
  align-items: center;
  gap: 24rpx;
  z-index: 100;

  .total-info {
    flex: 1;

    .total-label {
      font-size: 24rpx;
      color: var(--dd-text-muted);
      display: block;
      margin-bottom: 4rpx;
    }

    .total-amount {
      display: flex;
      align-items: baseline;
      gap: 4rpx;

      .currency {
        font-size: 24rpx;
        color: var(--dd-orange-600);
      }

      .amount {
        font-size: 36rpx;
        font-weight: 700;
        color: var(--dd-orange-600);
      }
    }
  }

  .submit-btn {
    width: 240rpx;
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

    &.disabled {
      opacity: 0.5;
    }
  }
}
</style>
