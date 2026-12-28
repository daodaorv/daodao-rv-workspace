<template>
  <u-popup
    :show="show"
    mode="bottom"
    :round="16"
    :closeable="true"
    @close="handleClose"
  >
    <view class="invite-sheet">
      <!-- 标题 -->
      <view class="invite-header">
        <text class="invite-title">邀请好友</text>
        <text class="invite-subtitle">邀请好友注册，双方都得优惠券</text>
      </view>

      <!-- 邀请码展示 -->
      <view class="invite-code-section">
        <view class="invite-code-label">我的邀请码</view>
        <view class="invite-code-box">
          <text class="invite-code-text">{{ inviteCode }}</text>
          <u-button
            plain
            color="#055E6B"
            size="small"
            @click="handleCopyCode"
          >
            <u-icon name="copy" size="16" style="margin-right: 4rpx"></u-icon>
            复制
          </u-button>
        </view>
      </view>

      <!-- 奖励规则 -->
      <view class="reward-rules">
        <view class="rules-title">
          <u-icon name="gift" size="18" color="#FF8A1F"></u-icon>
          <text>奖励规则</text>
        </view>
        <view class="rules-list">
          <view
            v-for="rule in rewardRules"
            :key="rule.id"
            class="rule-item"
          >
            <text class="rule-icon">{{ rule.icon }}</text>
            <view class="rule-content">
              <text class="rule-title">{{ rule.title }}</text>
              <text class="rule-desc">{{ rule.description }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 操作按钮 -->
      <view class="invite-actions">
        <button
          v-if="poster"
          class="invite-action invite-action--primary"
          hover-class="invite-action--pressed"
          :loading="generating"
          :disabled="generating"
          @click="handleGeneratePoster"
        >
          <u-icon name="photo" size="18" color="#FFFFFF" :custom-style="{ filter: 'brightness(0) invert(1)' }"></u-icon>
          生成邀请海报
        </button>
        <button
          class="invite-action invite-action--secondary"
          hover-class="invite-action--pressed"
          @click="handleShareToFriend"
        >
          <u-icon name="share" size="18" color="#055E6B"></u-icon>
          分享给朋友
        </button>
      </view>

      <!-- 统计信息 -->
      <view class="invite-stats">
        <view class="stat-item">
          <text class="stat-value">{{ stats.totalInvites }}</text>
          <text class="stat-label">累计邀请</text>
        </view>
        <view class="stat-divider"></view>
        <view class="stat-item">
          <text class="stat-value">{{ stats.successfulRegistrations }}</text>
          <text class="stat-label">成功注册</text>
        </view>
        <view class="stat-divider"></view>
        <view class="stat-item">
          <text class="stat-value">¥{{ stats.totalRewards }}</text>
          <text class="stat-label">累计奖励</text>
        </view>
      </view>

      <!-- 查看邀请记录 -->
      <view class="invite-records-link" @click="handleViewRecords">
        <text>查看邀请记录</text>
        <u-icon name="arrow-right" size="14" color="#0A7483"></u-icon>
      </view>
    </view>
  </u-popup>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { InviteStats } from '@/types/share'
import { shareRewardRules } from '@/config/share-config'
import { logger } from '@/utils/logger'

/**
 * 邀请面板组件
 * @description 基于 uView Plus 的 u-popup 封装的邀请功能面板
 */

interface Props {
  /** 是否显示 */
  show: boolean
  /** 邀请码 */
  inviteCode: string
  /** 邀请统计 */
  stats: InviteStats
  /** 是否正在生成海报 */
  generating?: boolean
  /** 微信分享海报是否启用 */
  poster?: boolean
}

interface Emits {
  (e: 'update:show', value: boolean): void
  (e: 'copy-code'): void
  (e: 'generate-poster'): void
  (e: 'share-to-friend'): void
  (e: 'view-records'): void
  (e: 'close'): void
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  inviteCode: '',
  generating: false,
  poster: false,
  stats: () => ({
    totalInvites: 0,
    successfulRegistrations: 0,
    completedFirstOrders: 0,
    totalRewards: 0
  })
})

const emit = defineEmits<Emits>()

/**
 * 奖励规则列表
 */
const rewardRules = computed(() => shareRewardRules)

/**
 * 复制邀请码
 */
const handleCopyCode = async () => {
  try {
    await uni.setClipboardData({
      data: props.inviteCode
    })

    uni.showToast({
      title: '邀请码已复制',
      icon: 'success'
    })

    emit('copy-code')
    logger.info('邀请码已复制', { code: props.inviteCode })
  } catch (error) {
    logger.error('复制邀请码失败', error)
    uni.showToast({
      title: '复制失败',
      icon: 'none'
    })
  }
}

/**
 * 生成邀请海报
 */
const handleGeneratePoster = () => {
  emit('generate-poster')
}

/**
 * 分享给朋友
 */
const handleShareToFriend = () => {
  emit('share-to-friend')
  uni.showToast({
    title: '请点击右上角分享',
    icon: 'none',
    duration: 2000
  })
}

/**
 * 查看邀请记录
 */
const handleViewRecords = () => {
  emit('view-records')
  handleClose()
}

/**
 * 关闭面板
 */
const handleClose = () => {
  emit('close')
  emit('update:show', false)
}
</script>

<style lang="scss" scoped>
.invite-sheet {
  padding: 32rpx;
  background: #FFF8F0;
  border-radius: 32rpx 32rpx 0 0;
}

.invite-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 32rpx;

  .invite-title {
    font-size: 36rpx;
    font-weight: bold;
    color: #2D2D2D;
    margin-bottom: 8rpx;
  }

  .invite-subtitle {
    font-size: 24rpx;
    color: #8A8A8A;
  }
}

.invite-code-section {
  margin-bottom: 32rpx;

  .invite-code-label {
    font-size: 28rpx;
    color: #5C5C5C;
    margin-bottom: 16rpx;
  }

  .invite-code-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 24rpx;
    background: #FFF3E6;
    border-radius: 16rpx;

    .invite-code-text {
      font-size: 40rpx;
      font-weight: bold;
      color: #FF8A1F;
      letter-spacing: 4rpx;
    }
  }
}

.reward-rules {
  margin-bottom: 32rpx;
  padding: 24rpx;
  background: #FFFFFF;
  border: 1rpx solid #EDE4D8;
  border-radius: 24rpx;

  .rules-title {
    display: flex;
    align-items: center;
    margin-bottom: 16rpx;
    font-size: 36rpx;
    font-weight: bold;
    color: #2D2D2D;

    text {
      margin-left: 8rpx;
    }
  }

  .rules-list {
    .rule-item {
      display: flex;
      align-items: flex-start;
      margin-bottom: 16rpx;

      &:last-child {
        margin-bottom: 0;
      }

      .rule-icon {
        font-size: 32rpx;
        margin-right: 16rpx;
        flex-shrink: 0;
      }

      .rule-content {
        flex: 1;
        display: flex;
        flex-direction: column;

        .rule-title {
          font-size: 28rpx;
          color: #2D2D2D;
          margin-bottom: 4rpx;
        }

        .rule-desc {
          font-size: 24rpx;
          color: #8A8A8A;
        }
      }
    }
  }
}

.invite-actions {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-bottom: 24rpx;
}

.invite-action {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  width: 100%;
  min-height: 88rpx;
  margin: 0;
  border-radius: 16rpx;
  font-size: 32rpx;

  &::after {
    border: 0;
  }
}

.invite-action--primary {
  background: #FF8A1F;
  color: var(--dd-action-primary-text);

  &.invite-action--pressed {
    background: #E07010;
  }
}
.invite-action--primary:not([disabled]):hover,
.invite-action--primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.invite-action--secondary {
  background: #FFFFFF;
  border: 1rpx solid #055E6B;
  color: #055E6B;

  &.invite-action--pressed {
    opacity: 0.8;
  }
}

.invite-stats {
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 24rpx 0;
  margin-bottom: 16rpx;
  background: #FFFFFF;
  border: 1rpx solid #EDE4D8;
  border-radius: 24rpx;

  .stat-item {
    display: flex;
    flex-direction: column;
    align-items: center;

    .stat-value {
      font-size: 40rpx;
      font-weight: bold;
      color: #FF8A1F;
      margin-bottom: 8rpx;
    }

    .stat-label {
      font-size: 24rpx;
      color: #8A8A8A;
    }
  }

  .stat-divider {
    width: 1rpx;
    height: 60rpx;
    background: #F6F0E8;
  }
}

.invite-records-link {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20rpx 0;
  font-size: 28rpx;
  color: #0A7483;

  text {
    margin-right: 8rpx;
  }
}
</style>
