<template>
  <view class="share-button-wrapper">
    <!-- 分享按钮 -->
    <view class="share-button" @click="handleShare">
      <view class="button-content">
        <u-icon name="share-fill" size="20" color="#FFFFFF" />
        <text class="button-text">分享赚佣金</text>
      </view>

      <!-- 佣金预览标签 -->
      <view v-if="commissionPreview && commissionPreview.totalEstimate > 0" class="commission-badge">
        <text class="commission-text">预计赚¥{{ commissionPreview.totalEstimate }}</text>
      </view>
    </view>

    <!-- 加载状态 -->
    <u-loading-icon v-if="loading" mode="circle" size="20" />

    <!-- 分享面板 -->
    <ShareSheet
      v-model:show="showShareSheet"
      :description="shareDescription"
      @select="handleShareSelect"
    />

    <PosterPreview
      v-model:show="showPosterPopup"
      :poster-image="posterImage"
      @save="handleSavePoster"
    />
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import ShareSheet from './ShareSheet.vue'
import PosterPreview from './PosterPreview.vue'
import { logger } from '../../utils/logger.ts'
import { shareApi } from '../../api/share.ts'
import { savePosterToAlbum } from '../../utils/poster.ts'

/**
 * 一键分享按钮组件
 * @description 带佣金预览的分享按钮，支持生成海报和复制链接
 */

interface Props {
  /** 产品类型 */
  productType: 'vehicle' | 'tour' | 'campsite' | 'plus_member'
  /** 产品ID */
  productId: string | number
  /** 预估价格 */
  estimatedPrice: number
  /** 按钮样式类型 */
  buttonType?: 'primary' | 'success' | 'warning'
  /** 按钮大小 */
  size?: 'small' | 'medium' | 'large'
}

interface CommissionPreview {
  isPlusReward?: boolean
  plusRewardAmount?: number
  totalEstimate: number
}

const props = withDefaults(defineProps<Props>(), {
  buttonType: 'warning',
  size: 'medium'
})

const loading = ref(false)
const showShareSheet = ref(false)
const showPosterPopup = ref(false)
const posterImage = ref('')
const commissionPreview = ref<CommissionPreview | null>(null)
const commissionPreviewAvailable = ref(true)

const shareDescription = computed(() => {
  if (!commissionPreviewAvailable.value) {
    return '选择分享方式'
  }

  if (!commissionPreview.value) {
    return '分享后可查看奖励规则'
  }

  const { isPlusReward, plusRewardAmount, totalEstimate } = commissionPreview.value

  if (isPlusReward && plusRewardAmount) {
    return `PLUS会员固定奖励 ¥${plusRewardAmount}`
  }

  if (totalEstimate > 0) {
    return `预计佣金 ¥${totalEstimate}`
  }

  return '选择分享方式'
})

const loadCommissionPreview = async () => {
  loading.value = true

  try {
    const response = await shareApi.previewCommission({
      productType: props.productType,
      productId: props.productId,
      estimatedPrice: props.estimatedPrice
    })

    commissionPreview.value = response
    commissionPreviewAvailable.value = response !== null
  } catch (error) {
    commissionPreviewAvailable.value = false
    commissionPreview.value = null
    logger.warn('加载佣金预览失败，已降级为普通分享', {
      productType: props.productType,
      productId: props.productId,
      error
    })
  } finally {
    loading.value = false
  }
}

const handleShare = () => {
  showShareSheet.value = true
}

const handleShareSelect = (index: number) => {
  if (index === 0) {
    handleGeneratePoster()
    return
  }

  if (index === 1) {
    handleCopyLink()
  }
}

const getSharePage = () => {
  const pageMap: Record<Props['productType'], string> = {
    vehicle: '/pages/vehicle/detail',
    tour: '/pages/business/tour/detail',
    campsite: '/pages/business/campsite/detail',
    plus_member: '/pages/business/membership/index'
  }
  return pageMap[props.productType]
}

const handleGeneratePoster = async () => {
  loading.value = true

  try {
    const response = await shareApi.generatePoster({
      scene: props.productType === 'plus_member' ? 'special_offer' : props.productType,
      businessId: String(props.productId),
      page: getSharePage(),
      title: shareDescription.value,
      subtitle: '叨叨房车精选推荐',
      price: props.estimatedPrice > 0 ? `¥${props.estimatedPrice}` : undefined,
      width: 750
    })
    const url = response.data.url.trim()
    if (!url) {
      throw new Error('后端未返回海报图片')
    }
    posterImage.value = url
    showPosterPopup.value = true
  } catch (error) {
    logger.error('生成分享海报失败', error)
    uni.showToast({
      title: '海报生成失败',
      icon: 'none'
    })
  } finally {
    loading.value = false
  }
}

const handleSavePoster = async () => {
  try {
    await savePosterToAlbum(posterImage.value)
    showPosterPopup.value = false
  } catch (error) {
    logger.error('保存分享海报失败', error)
  }
}

const handleCopyLink = () => {
  const shareUrl = `/pages/${props.productType}/detail?id=${props.productId}&inviter=${uni.getStorageSync('userId')}`

  uni.setClipboardData({
    data: shareUrl,
    success: () => {
      uni.showToast({
        title: '链接已复制',
        icon: 'success'
      })
    }
  })
}

onMounted(() => {
  loadCommissionPreview()
})
</script>

<style lang="scss" scoped>
.share-button-wrapper {
  position: relative;
  display: inline-block;
}

.share-button {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20rpx 32rpx;
  background: linear-gradient(135deg, #FFB84D 0%, #FF9F29 100%);
  border-radius: 48rpx;
  box-shadow: 0 4rpx 12rpx rgba(255, 159, 41, 0.3);

  .button-content {
    display: flex;
    align-items: center;
    gap: 8rpx;
  }

  .button-text {
    font-size: 28rpx;
    font-weight: 500;
    color: #FFFFFF;
  }

  .commission-badge {
    position: absolute;
    top: -12rpx;
    right: -12rpx;
    padding: 4rpx 12rpx;
    background: #FF4D4F;
    border-radius: 24rpx;
    border: 2rpx solid #FFFFFF;

    .commission-text {
      font-size: 20rpx;
      font-weight: 600;
      color: #FFFFFF;
      white-space: nowrap;
    }
  }
}

// 尺寸变体
.share-button.small {
  padding: 12rpx 24rpx;

  .button-text {
    font-size: 24rpx;
  }
}

.share-button.large {
  padding: 28rpx 48rpx;

  .button-text {
    font-size: 32rpx;
  }
}
</style>
