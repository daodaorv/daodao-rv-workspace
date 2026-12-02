<template>
  <view class="screen">
    <view class="title">员工登录</view>
    <view class="card">
      <input id="staff-login-phone" v-model="phone" type="number" maxlength="11" placeholder="请输入手机号" />
      <input id="staff-login-password" v-model="password" password placeholder="请输入密码" confirm-type="done" @confirm="submit" />
      <view v-if="error" class="error">{{ error }}</view>
      <button :loading="busy" :disabled="busy" @tap="submit">登录</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { login } from '../../utils/api.js'

const phone = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
let onsiteServiceId
onLoad(options => { onsiteServiceId = options?.onsiteServiceId })

async function submit() {
  if (busy.value) return
  if (!/^1\d{10}$/.test(phone.value.trim()) || !password.value) {
    error.value = '请输入有效手机号和密码'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await login(phone.value.trim(), password.value, onsiteServiceId)
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
input { padding: 24rpx 0; border-bottom: 1px solid #e0e6e3; }
button { margin-top: 28rpx; }
</style>
