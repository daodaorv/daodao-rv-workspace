<template>
  <view class="transfer-page">
    <view class="section-card">
      <view class="section-title">订单信息</view>
      <view class="info-row">
        <text class="label">订单号</text>
        <view class="value-box">
          <text class="value">{{ orderNo || '--' }}</text>
          <text class="link" @tap="copyText(orderNo)">复制</text>
        </view>
      </view>
      <view class="info-row">
        <text class="label">订单类型</text>
        <text class="value">{{ orderTypeText }}</text>
      </view>
      <view class="info-row highlight">
        <text class="label">应付金额</text>
        <text class="amount">¥{{ orderAmount.toFixed(2) }}</text>
      </view>
    </view>

    <view
      v-if="reviewSummary"
      class="section-card review-summary-card"
      :class="`tone-${reviewSummary.tone}`"
    >
      <view class="review-summary-header">
        <view class="review-summary-copy">
          <text class="review-summary-title">{{ reviewSummary.title }}</text>
          <text class="review-summary-desc">{{ reviewSummary.description }}</text>
        </view>
        <text class="review-summary-pill">{{ reviewStatusText }}</text>
      </view>
      <view v-if="reviewSummary.remark" class="review-summary-remark">
        <text class="review-summary-label">审核意见</text>
        <text class="review-summary-value">{{ reviewSummary.remark }}</text>
      </view>
    </view>

    <view class="section-card">
      <view class="section-title">收款信息</view>
      <view class="bank-card">
        <view class="info-row">
          <text class="label">收款户名</text>
          <view class="value-box">
            <text class="value">{{ recipient?.bankAccountName || '暂未配置' }}</text>
            <text v-if="recipient?.enabled" class="link" @tap="copyText(recipient.bankAccountName)">复制</text>
          </view>
        </view>
        <view class="info-row">
          <text class="label">收款账号</text>
          <view class="value-box">
            <text class="value">{{ recipient?.bankAccountNo || '暂未配置' }}</text>
            <text v-if="recipient?.enabled" class="link" @tap="copyText(recipient.bankAccountNo)">复制</text>
          </view>
        </view>
        <view class="info-row">
          <text class="label">开户银行</text>
          <view class="value-box">
            <text class="value">{{ recipient?.bankName || '暂未配置' }}</text>
            <text v-if="recipient?.enabled" class="link" @tap="copyText(recipient.bankName)">复制</text>
          </view>
        </view>
      </view>
      <view class="notice-box">
        <u-icon name="warning" size="16" color="#FF9F29"></u-icon>
        <text>{{ recipient?.enabled ? `请按订单金额转账，并在备注中填写订单号 ${orderNo}` : '平台暂未配置转账收款账户，请选择其他支付方式' }}</text>
      </view>
    </view>

    <view class="section-card">
      <view class="section-title">
        <text>转账凭证</text>
        <text class="required-mark">*</text>
      </view>
      <view class="upload-grid">
        <view
          v-for="(item, index) in uploadList"
          :key="index"
          class="upload-item"
        >
          <view class="upload-card" @tap="item.url ? previewImage(index) : chooseImage(index)">
            <image v-if="item.url" :src="item.url" class="upload-image" mode="aspectFill" />
            <view v-else class="upload-placeholder">
              <u-icon name="camera-fill" size="34" color="#94A3B8"></u-icon>
              <text>点击上传</text>
            </view>
            <view v-if="item.uploading" class="upload-mask">
              <u-loading-icon mode="circle" size="28" color="#FFFFFF"></u-loading-icon>
              <text>上传中...</text>
            </view>
          </view>
          <view v-if="item.url" class="upload-actions">
            <text class="link" @tap.stop="previewImage(index)">预览</text>
            <text class="link" @tap.stop="chooseImage(index)">重传</text>
            <text class="link danger" @tap.stop="removeImage(index)">删除</text>
          </view>
        </view>

        <view
          v-if="uploadList.length < maxUploadCount"
          class="upload-item"
          @tap="addUploadSlot"
        >
          <view class="upload-card add-card">
            <u-icon name="plus" size="34" color="#CBD5E1"></u-icon>
            <text>添加图片</text>
          </view>
        </view>
      </view>

      <view class="upload-count">已上传 {{ uploadedCount }}/{{ maxUploadCount }} 张</view>

      <u-textarea
        v-model="remark"
        placeholder="可补充备注说明，例如转账时间、付款人姓名"
        :maxlength="200"
        count
        height="120"
      ></u-textarea>
    </view>

    <view class="section-card tips-card">
      <view class="section-title">提交流程</view>
      <text class="tip-item">1. 先上传最新凭证图片，再提交审核。</text>
      <text class="tip-item">2. 提交后可在订单详情页查看审核状态与审核意见。</text>
      <text class="tip-item">3. 资金审核与库存确认完成后，订单进入待取车。</text>
    </view>

    <view class="bottom-bar">
      <button class="ghost-btn" @tap="handleSaveOrder">稍后再传</button>
      <button
        class="submit-btn"
        :disabled="!canSubmit"
        :loading="submitting"
        @tap="handleSubmit"
      >
        {{ submitButtonText }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getOrderDetail } from '@/api/order'
import { getTransferRecipient, uploadTransferProof, type TransferRecipient } from '@/api/payment'
import { uploadAssetResult } from '@/api/upload'
import { logger } from '@/utils/logger'
import { API_BASE_URL } from '@/config/api'
import { getTransferProofReviewSummary, type TransferProofReviewSummary } from './payment-review'

type OrderType = 'rental' | 'crowdfunding'

const orderNo = ref('')
const orderAmount = ref(0)
const orderType = ref<OrderType>('rental')
const projectId = ref('')
const remark = ref('')
const submitting = ref(false)
const reviewSummary = ref<TransferProofReviewSummary | null>(null)
const recipient = ref<TransferRecipient | null>(null)

const maxUploadCount = 3
const uploadList = ref<Array<{ url: string; assetId: string; uploading: boolean }>>([
  { url: '', assetId: '', uploading: false }
])

const orderTypeText = computed(() => {
  return orderType.value === 'crowdfunding' ? '众筹托管' : '车辆租赁'
})

const uploadedCount = computed(() => uploadList.value.filter((item) => item.assetId).length)

const hasApprovedReview = computed(() => reviewSummary.value?.kind === 'approved')
const canSubmit = computed(() => Boolean(recipient.value?.enabled) && uploadedCount.value > 0 && !uploadList.value.some((item) => item.uploading) && !submitting.value && !hasApprovedReview.value)
const submitButtonText = computed(() => {
  if (hasApprovedReview.value) {
    return '已审核通过'
  }

  return reviewSummary.value?.kind === 'rejected' ? '重新提交凭证' : '提交凭证'
})
const reviewStatusText = computed(() => {
  switch (reviewSummary.value?.kind) {
    case 'rejected':
      return '需重传'
    case 'approved':
      return '已通过'
    case 'pending':
      return '待审核'
    default:
      return ''
  }
})

const copyText = (text: string) => {
  if (!text) {
    return
  }

  uni.setClipboardData({
    data: text,
    success: () => {
      uni.showToast({
        title: '已复制',
        icon: 'success'
      })
    }
  })
}

const loadOrderSummary = async (currentOrderNo: string) => {
  try {
    const order = await getOrderDetail(currentOrderNo)
    reviewSummary.value = getTransferProofReviewSummary(order)
    if (!orderAmount.value) {
      orderAmount.value = Number(order.actualAmount ?? order.totalAmount ?? 0)
    }
  } catch (error) {
    logger.error('加载转账订单摘要失败', error)
  }
}

const chooseImage = (index: number) => {
  if (uploadList.value[index]?.uploading) {
    return
  }

  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['camera', 'album'],
    success: async (result) => {
      const tempPath = result.tempFilePaths[0]
      if (tempPath) {
        uploadList.value[index].url = tempPath
        await uploadImage(index, tempPath)
      }
    }
  })
}

const uploadImage = async (index: number, localPath: string) => {
  uploadList.value[index].assetId = ''
  uploadList.value[index].uploading = true
  uni.showLoading({ title: '上传中...' })

  try {
    const uploadUrl = `${API_BASE_URL}/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(orderNo.value)}`
    const uploaded = await uploadAssetResult(localPath, uploadUrl)

    uploadList.value[index].url = uploaded.url || localPath
    uploadList.value[index].assetId = uploaded.assetId
    uni.showToast({
      title: '上传成功',
      icon: 'success'
    })
  } catch (error) {
    logger.error('上传转账凭证失败', error)
    uploadList.value[index].url = ''
    uploadList.value[index].assetId = ''
    uni.showToast({
      title: '上传失败，请重试',
      icon: 'none'
    })
  } finally {
    uploadList.value[index].uploading = false
    uni.hideLoading()
  }
}

const previewImage = (index: number) => {
  const urls = uploadList.value.filter((item) => item.url).map((item) => item.url)
  const current = uploadList.value[index]?.url

  if (!current) {
    return
  }

  uni.previewImage({
    urls,
    current
  })
}

const removeImage = (index: number) => {
  uni.showModal({
    title: '提示',
    content: '确认删除这张凭证吗？',
    success: (result) => {
      if (result.confirm) {
        uploadList.value[index].url = ''
        uploadList.value[index].assetId = ''
      }
    }
  })
}

const addUploadSlot = () => {
  if (uploadList.value.length < maxUploadCount) {
    uploadList.value.push({ url: '', assetId: '', uploading: false })
  }
}

const goBackToOrder = () => {
  if (orderType.value === 'crowdfunding' && projectId.value) {
    uni.redirectTo({
      url: `/pages/hosting-sub/crowdfunding/project-detail?id=${projectId.value}`
    })
    return
  }

  uni.redirectTo({
    url: `/pages/order/detail?orderNo=${orderNo.value}`
  })
}

const handleSaveOrder = async () => {
  uni.showToast({
    title: '可稍后回到订单详情继续上传',
    icon: 'none'
  })

  setTimeout(() => {
    goBackToOrder()
  }, 1500)
}

const handleSubmit = async () => {
  if (!canSubmit.value) {
    if (hasApprovedReview.value) {
      uni.showToast({
        title: '当前凭证已审核通过，无需重复提交',
        icon: 'none'
      })
    }
    return
  }

  const proofAssetIds = uploadList.value
    .filter((item) => item.assetId)
    .map((item) => item.assetId)

  if (proofAssetIds.length === 0) {
    uni.showToast({
      title: '请至少上传一张凭证',
      icon: 'none'
    })
    return
  }

  submitting.value = true

  try {
    uni.showLoading({ title: '提交中...' })
    await uploadTransferProof({
      orderNo: orderNo.value,
      assetIds: proofAssetIds,
      remark: remark.value
    })
    uni.hideLoading()

    uni.showToast({
      title: '提交成功',
      icon: 'success',
      duration: 2000
    })

    setTimeout(() => {
      goBackToOrder()
    }, 1800)
  } catch (error: any) {
    uni.hideLoading()
    logger.error('提交转账凭证失败', error)
    uni.showToast({
      title: error?.message || '提交失败，请重试',
      icon: 'none'
    })
  } finally {
    submitting.value = false
  }
}

onLoad((options: Record<string, any>) => {
  void getTransferRecipient().then(value => { recipient.value = value }).catch(error => { logger.error('加载转账收款账户失败', error) })
  orderNo.value = options.orderNo || ''
  orderAmount.value = Number(options.amount || 0)
  orderType.value = options.orderType === 'crowdfunding' ? 'crowdfunding' : 'rental'
  projectId.value = options.projectId || ''

  if (orderNo.value) {
    void loadOrderSummary(orderNo.value)
  }
})
</script>

<style scoped lang="scss">
.transfer-page {
  min-height: 100vh;
  padding: 24rpx 24rpx 180rpx;
  background: #f6f7fb;
}

.section-card {
  margin-bottom: 24rpx;
  padding: 32rpx;
  border-radius: 24rpx;
  background: #ffffff;
  box-shadow: 0 12rpx 40rpx rgba(15, 23, 42, 0.06);
}

.section-title {
  margin-bottom: 24rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2937;
}

.required-mark {
  margin-left: 8rpx;
  color: #ef4444;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid #eef1f6;
}

.info-row:last-child {
  border-bottom: none;
}

.info-row.highlight {
  align-items: flex-start;
}

.label,
.upload-count,
.tip-item,
.notice-box {
  font-size: 24rpx;
  color: #6b7280;
}

.value,
.amount {
  font-size: 28rpx;
  color: #1f2937;
}

.amount {
  font-weight: 700;
  color: #fb923c;
}

.value-box {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.link {
  color: #2563eb;
  font-size: 24rpx;
}

.link.danger {
  color: #ef4444;
}

.bank-card {
  display: flex;
  flex-direction: column;
}

.notice-box {
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: 18rpx;
  background: #fff8ef;
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
  line-height: 1.6;
}

.review-summary-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  border: 2rpx solid transparent;

  &.tone-info {
    background: #f6fbff;
    border-color: #d9ecff;
  }

  &.tone-success {
    background: #f4fff6;
    border-color: #d7f2dd;
  }

  &.tone-warning {
    background: #fff7f7;
    border-color: #ffd7d7;
  }
}

.review-summary-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.review-summary-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.review-summary-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #1f2937;
}

.review-summary-desc {
  font-size: 24rpx;
  line-height: 1.6;
  color: #6b7280;
}

.review-summary-pill {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: #2563eb;
  background: rgba(37, 99, 235, 0.12);
  white-space: nowrap;
}

.review-summary-card.tone-success .review-summary-pill {
  color: #15803d;
  background: rgba(21, 128, 61, 0.12);
}

.review-summary-card.tone-warning .review-summary-pill {
  color: #dc2626;
  background: rgba(220, 38, 38, 0.12);
}

.review-summary-remark {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background: rgba(15, 23, 42, 0.04);
}

.review-summary-label {
  font-size: 22rpx;
  font-weight: 600;
  color: #6b7280;
}

.review-summary-value {
  font-size: 26rpx;
  line-height: 1.6;
  color: #1f2937;
}

.upload-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20rpx;
  margin-bottom: 20rpx;
}

.upload-item {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.upload-card {
  position: relative;
  height: 220rpx;
  border-radius: 20rpx;
  overflow: hidden;
  border: 2rpx dashed #d7deea;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
}

.upload-card.add-card,
.upload-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  color: #94a3b8;
  font-size: 24rpx;
}

.upload-image {
  width: 100%;
  height: 100%;
}

.upload-mask {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  color: #ffffff;
  font-size: 24rpx;
}

.upload-actions {
  display: flex;
  gap: 16rpx;
}

.tips-card {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 24rpx;
  background: rgba(255, 255, 255, 0.96);
  border-top: 1rpx solid #eef1f6;
  backdrop-filter: blur(16rpx);
}

.ghost-btn,
.submit-btn {
  height: 88rpx;
  border-radius: 999rpx;
  font-size: 30rpx;
  font-weight: 600;
  border: none;
  flex: 1;
}

.ghost-btn {
  background: #eef2ff;
  color: #4338ca;
}

.submit-btn {
  background: linear-gradient(135deg, #ffb74d, #fb8c00);
  color: #ffffff;
}

.submit-btn[disabled] {
  opacity: 0.6;
}
</style>
