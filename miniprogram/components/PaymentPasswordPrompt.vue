<template>
  <view v-if="visible" class="password-overlay" @tap.self="finish(null)">
    <view class="password-dialog">
      <text>输入支付密码</text>
      <input v-model="password" password type="number" :maxlength="6" placeholder="请输入6位数字支付密码" />
      <view class="password-actions">
        <button size="mini" @tap="finish(null)">取消</button>
        <button size="mini" type="primary" :disabled="!valid" @tap="confirm">确认</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

const visible = ref(false)
const password = ref('')
const valid = computed(() => /^\d{6}$/.test(password.value))
let resolveRequest: ((value: string | null) => void) | undefined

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

function ask(): Promise<string | null> {
  if (resolveRequest) return Promise.resolve(null)
  visible.value = true
  return new Promise(resolve => { resolveRequest = resolve })
}

onBeforeUnmount(() => finish(null))
defineExpose({ ask })
</script>

<style scoped>
.password-overlay { position: fixed; inset: 0; z-index: 11000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .45); }
.password-dialog { box-sizing: border-box; width: min(640rpx, 90vw); padding: 32rpx; border-radius: 20rpx; background: #fff; color: #222; }
.password-dialog input { margin: 24rpx 0; padding: 12rpx; border: 1px solid #ddd; border-radius: 8rpx; }
.password-actions { display: flex; justify-content: flex-end; gap: 16rpx; }
</style>
