<template>
  <view class="transfer-page">
    <view v-if="!transferReady" class="section-card">
      <text>{{ checking ? '正在核实转账资格…' : '暂时无法确认本订单可转账，请勿转账。' }}</text>
      <button v-if="!checking" @tap="loadOrderSummary">重新加载订单</button>
    </view>
    <template v-else>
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
          <text class="review-summary-desc">{{ reviewSummary.description.replace('已支付待确认', '已支付，待确认') }}</text>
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
        <u-icon name="warning" size="16" color="var(--dd-warning)"></u-icon>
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
              <u-icon name="camera-fill" size="34" color="var(--dd-text-muted)"></u-icon>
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
            <u-icon name="plus" size="34" color="var(--dd-text-muted)"></u-icon>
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
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getOrderDetail } from '@/api/order'
import { getTransferRecipient, uploadTransferProof, type TransferRecipient } from '@/api/payment'
import { uploadAssetResult } from '@/api/upload'
import { logger } from '@/utils/logger'
import { API_BASE_URL } from '@/config/api'
import { getTransferProofReviewSummary, type TransferProofReviewSummary } from './payment-review'

const orderNo = ref('')
const orderAmount = ref(0)
const remark = ref('')
const submitting = ref(false)
const reviewSummary = ref<TransferProofReviewSummary | null>(null)
const recipient = ref<TransferRecipient | null>(null)

const checking = ref(false)
let loadVersion = 0
let verifiedId = ''
let deadline = Infinity
let expiryTimer: ReturnType<typeof setTimeout> | undefined
const closeTransfer = () => {
  clearTimeout(expiryTimer)
  recipient.value = null
  orderAmount.value = 0
}
const withinDeadline = () => {
  if (Date.now() < deadline) return true
  closeTransfer()
  return false
}
const scheduleExpiry = () => {
  if (Number.isFinite(deadline) && withinDeadline()) {
    expiryTimer = setTimeout(scheduleExpiry, Math.min(2147483647, Math.max(0, deadline - Date.now())))
  }
}
onUnmounted(() => {
  loadVersion++
  closeTransfer()
})
const transferReady = computed(() => !checking.value && !!recipient.value?.enabled && orderAmount.value > 0)
const maxUploadCount = 3
const uploadList = ref<Array<{ url: string; assetId: string; uploading: boolean }>>([
  { url: '', assetId: '', uploading: false }
])

const orderTypeText = '车辆租赁'

const uploadedCount = computed(() => uploadList.value.filter((item) => item.assetId).length)

const hasApprovedReview = computed(() => reviewSummary.value?.kind === 'approved')
const canSubmit = computed(() => transferReady.value && uploadedCount.value > 0 && !uploadList.value.some((item) => item.uploading) && !submitting.value && !hasApprovedReview.value)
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
  if (!withinDeadline() || !transferReady.value || !text) {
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

const loadOrderSummary = async () => {
  const version = ++loadVersion
  checking.value = true
  closeTransfer()
  reviewSummary.value = null
  try {
    if (!orderNo.value) return
    const order = await getOrderDetail(orderNo.value)
    if (version !== loadVersion) return
    const status = typeof order.status === 'string' ? order.status : order.status?.code
    const amount = Number(order.actualAmount)
    deadline = order.paymentDeadline == null ? Infinity : Date.parse(order.paymentDeadline)
    if (order.cancellationRequestStatus === 'pending' || !withinDeadline()) return
    if (!order.id?.trim() || (verifiedId && order.id !== verifiedId) || order.orderNo !== orderNo.value ||
        status !== 'pending' || order.bankTransferAllowed !== true || order.pendingSplitPayment !== null ||
        !Number.isFinite(amount) || amount <= 0) return
    verifiedId = order.id
    const account = await getTransferRecipient()
    if (version !== loadVersion || !withinDeadline() || !account.enabled) return
    reviewSummary.value = getTransferProofReviewSummary(order)
    if (hasApprovedReview.value) return
    orderAmount.value = amount
    recipient.value = account
    scheduleExpiry()
  } catch (error) {
    logger.error('加载转账订单摘要失败', error)
  } finally {
    if (version === loadVersion) checking.value = false
  }
}

const chooseImage = (index: number) => {
  if (!withinDeadline() || !transferReady.value || uploadList.value[index]?.uploading) {
    return
  }

  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['camera', 'album'],
    success: async (result) => {
      const tempPath = result.tempFilePaths[0]
      if (tempPath && withinDeadline() && transferReady.value) {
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
  if (!withinDeadline() || !canSubmit.value) {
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

onLoad((options = {}) => {
  orderNo.value = options.orderNo || ''
  verifiedId = options.orderId || ''
})
onShow(() => { void loadOrderSummary() })
</script>

<style scoped lang="scss">
.transfer-page {
  min-height: 100vh;
  padding: 24rpx 24rpx 180rpx;
  background: $dd-bg;
}

.section-card {
  margin-bottom: 24rpx;
  padding: 32rpx;
  border: 1rpx solid $dd-line;
  border-radius: $dd-radius-lg;
  background: $dd-surface;
  box-shadow: $dd-shadow-card;
}

.section-title {
  margin-bottom: 24rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: $dd-ink;
}

.required-mark {
  margin-left: 8rpx;
  color: $dd-danger;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid $dd-line;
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
  color: $dd-text-secondary;
}

.value,
.amount {
  font-size: 28rpx;
  color: $dd-ink;
}

.amount {
  font-weight: 700;
  color: $dd-orange-600;
}

.value-box {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.link {
  color: $dd-teal-700;
  font-size: 24rpx;
}

.link.danger {
  color: $dd-danger;
}

.bank-card {
  display: flex;
  flex-direction: column;
}

.notice-box {
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: 18rpx;
  background: $dd-teal-50;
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
    background: $dd-teal-50;
    border-color: $dd-teal-100;
  }

  &.tone-success {
    background: $dd-success-soft;
    border-color: $dd-success-soft;
  }

  &.tone-warning {
    background: $dd-warning-soft;
    border-color: $dd-warning-soft;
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
  color: $dd-ink;
}

.review-summary-desc {
  font-size: 24rpx;
  line-height: 1.6;
  color: $dd-text-secondary;
}

.review-summary-pill {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: $dd-teal-700;
  background: $dd-teal-100;
  white-space: nowrap;
}

.review-summary-card.tone-success .review-summary-pill {
  color: $dd-success;
  background: $dd-success-soft;
}

.review-summary-card.tone-warning .review-summary-pill {
  color: $dd-warning;
  background: $dd-warning-soft;
}

.review-summary-remark {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 18rpx 20rpx;
  border-radius: 18rpx;
  background: $dd-line-soft;
}

.review-summary-label {
  font-size: 22rpx;
  font-weight: 600;
  color: $dd-text-secondary;
}

.review-summary-value {
  font-size: 26rpx;
  line-height: 1.6;
  color: $dd-ink;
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
  border: 2rpx dashed $dd-line;
  background: $dd-teal-50;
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
  color: $dd-text-muted;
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
  color: $dd-surface;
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
  background: $dd-surface;
  border-top: 1rpx solid $dd-line;
  backdrop-filter: blur(16rpx);
}

.ghost-btn,
.submit-btn {
  height: 88rpx;
  border-radius: $dd-radius;
  font-size: $dd-mini-button;
  font-weight: 600;
  border: none;
  flex: 1;
}

.ghost-btn {
  border: 1rpx solid $dd-line;
  background: $dd-surface;
  color: $dd-teal-700;
}

.submit-btn {
  background: $dd-orange-600;
  color: var(--dd-action-primary-text);
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.submit-btn[disabled] {
  opacity: 0.6;
}
</style>
