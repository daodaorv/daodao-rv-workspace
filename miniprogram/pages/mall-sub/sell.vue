<template>
  <view class="page">
    <text class="title">卖车寄售</text>
    <view class="card">
      <text class="label">品牌、型号和车辆情况</text>
      <textarea v-model="brandModelText" :disabled="formDisabled" placeholder="请输入品牌、型号和车辆情况" />
      <text class="label">联系电话</text>
      <input v-model="phone" :disabled="formDisabled" type="number" placeholder="联系电话" />
      <button :disabled="formDisabled || choosing || images.length >= 20" @tap="chooseImage">上传车辆图片（{{ images.length }}/20）</button>
      <view v-if="images.length" class="images">
        <image v-for="item in images" :key="item" :src="item" mode="aspectFill" />
      </view>
    </view>
    <view class="actions">
      <button class="primary" :loading="state.busy && !state.canRetry" :disabled="formDisabled || choosing" @tap="submit">提交评估资料</button>
      <text v-if="state.canRetry">卖车意向已提交，部分图片上传失败，请重试</text>
      <text v-else-if="state.success">卖车意向已提交</text>
      <text v-else-if="resultUnknown">未能确认提交结果，请先查看进度，避免重复提交。</text>
      <text v-else-if="state.message">{{ state.message }}</text>
      <button v-if="state.canRetry" :loading="state.busy" :disabled="state.busy" @tap="retryImages">重试上传失败图片</button>
      <button v-if="state.success || state.canRetry" @tap="openProgress">查看申请进度</button>
      <button v-else-if="resultUnknown" @tap="openProgress">查看进度</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { submitSellApplication, uploadSellApplicationImage } from '@/api/mall'
import { requireLogin } from '@/utils/auth'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { createMallSell, type MallSellState } from '@/utils/mall-intent'
import { createMallSession } from '@/utils/mall-progress'

const brandModelText = ref('')
const phone = ref('')
const images = ref<string[]>([])
const choosing = ref(false)
const state = ref<MallSellState>({ busy: false, message: '', success: false, canRetry: false, locked: false })
const formDisabled = computed(() => state.value.busy || state.value.locked)
const resultUnknown = computed(() => state.value.locked && !state.value.busy && !state.value.success && !state.value.canRetry)
const session = createMallSession()
const sell = createMallSell({
  session,
  submitSellApplication,
  uploadSellApplicationImage,
  onChange: next => { state.value = next }
})
let visible = false
let owner = ''
let formGeneration = 0

function chooseImage() {
  if (!visible || formDisabled.value || choosing.value || images.value.length >= 20) return
  const ticket = formGeneration
  const requestSession = session()
  choosing.value = true
  uni.chooseImage({
    count: Math.min(9, 20 - images.value.length),
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: result => {
      if (ticket !== formGeneration || requestSession !== session() || formDisabled.value) return
      images.value = [...new Set([...images.value, ...result.tempFilePaths])].slice(0, 20)
    },
    complete: () => {
      if (ticket === formGeneration) choosing.value = false
    }
  })
}
function submit() {
  if (!visible || formDisabled.value || choosing.value) return
  if (!brandModelText.value.trim() || !phone.value.trim()) {
    uni.showToast({ title: '请填写车辆和联系电话', icon: 'none' })
    return
  }
  if (!requireLogin('/pages/mall-sub/sell')) return
  void sell.submit({ brandModelText: brandModelText.value, phone: phone.value, images: [...images.value] })
}
function retryImages() {
  if (visible && state.value.canRetry && !state.value.busy) void sell.retryImages()
}
function openProgress() {
  if (state.value.success || state.value.canRetry || resultUnknown.value) {
    uni.navigateTo({ url: '/pages/mall-sub/progress' })
  }
}
function clearForm() {
  formGeneration++
  choosing.value = false
  brandModelText.value = ''
  phone.value = ''
  images.value = []
}
function resetSession() {
  owner = session()
  clearForm()
  sell.hide()
  if (visible) sell.show()
}

uni.$on(AUTH_SESSION_CLEARED_EVENT, resetSession)
onShow(() => {
  visible = true
  const current = session()
  if (owner && current !== owner) clearForm()
  owner = current
  sell.show()
})
onHide(() => {
  visible = false
  sell.hide()
})
onUnload(() => {
  visible = false
  clearForm()
  uni.$off(AUTH_SESSION_CLEARED_EVENT, resetSession)
  sell.dispose()
})
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.title {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  margin-bottom: 24rpx;
}
.card {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  margin-bottom: 24rpx;
}
.label {
  display: block;
  font-size: $uni-font-size-base;
  font-weight: 600;
  margin-bottom: 12rpx;
}
textarea,
input {
  box-sizing: border-box;
  width: 100%;
  margin-bottom: 24rpx;
  padding: 20rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-btn;
}
textarea {
  height: 220rpx;
}
input {
  height: 88rpx;
}
.images {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 16rpx;
}
.images image {
  width: 144rpx;
  height: 144rpx;
  border-radius: $uni-radius-xs;
}
button {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
.primary {
  background: $uni-color-primary;
  border-color: $uni-color-primary;
  color: var(--dd-action-primary-text);
}
.primary:not([disabled]):hover,
.primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
.actions {
  display: grid;
  gap: 16rpx;
}
button::after {
  border: 0;
}
</style>
