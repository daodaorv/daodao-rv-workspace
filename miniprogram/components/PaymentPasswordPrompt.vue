<template>
  <view v-if="visible" class="password-overlay" @tap="finish(null)">
    <view class="password-dialog" @tap.stop>
      <text>输入支付密码</text>
      <input v-model="password" :password="true" type="text" :maxlength="6" placeholder="请输入6位数字支付密码" />
      <view class="password-actions">
        <button size="mini" @tap="finish(null)">取消</button>
        <button size="mini" type="primary" :disabled="!valid" @tap="confirm">确认</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { getPaymentPasswordStatus } from '@/api/auth'
import { showPaymentPasswordSetup } from '@/utils/payment-password'

const visible = ref(false)
const password = ref('')
const valid = computed(() => /^\d{6}$/.test(password.value))
let resolveRequest: ((value: string | null) => void) | undefined
let checking = false
let disposed = false

function finish(value: string | null) {
  const resolve = resolveRequest
  resolveRequest = undefined
  password.value = ''
  visible.value = false
  resolve?.(value)
}

function confirm() {
  if (valid.value) finish(password.value)
}

async function ask(): Promise<string | null> {
  if (checking || resolveRequest || disposed) return null
  checking = true
  try {
    const configured = await getPaymentPasswordStatus()
    if (disposed) return null
    if (!configured) {
      await showPaymentPasswordSetup()
      return null
    }
    return new Promise(resolve => {
      resolveRequest = resolve
      visible.value = true
    })
  } catch {
    if (!disposed) uni.showToast({ title: '无法确认支付密码状态，请稍后重试', icon: 'none' })
    return null
  } finally {
    checking = false
  }
}

onBeforeUnmount(() => {
  disposed = true
  finish(null)
})
defineExpose({ ask })
</script>

<style scoped>
.password-overlay { position: fixed; inset: 0; z-index: 11000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .45); }
.password-dialog { box-sizing: border-box; width: min(640rpx, 90vw); padding: 32rpx; border-radius: 20rpx; background: #fff; color: #222; }
.password-dialog input { margin: 24rpx 0; padding: 12rpx; border: 1px solid #ddd; border-radius: 8rpx; }
.password-actions { display: flex; justify-content: flex-end; gap: 16rpx; }
</style>
