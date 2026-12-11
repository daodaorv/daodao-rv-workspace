<template>
  <view class="screen direction-b-screen">
    <view class="title">员工登录</view>
    <view class="card">
      <input id="staff-login-phone" v-model="phone" type="number" maxlength="11" placeholder="请输入手机号" />
      <input id="staff-login-password" v-model="password" password placeholder="请输入密码" confirm-type="done" @confirm="submit" />
      <view v-if="error" class="error">{{ error }}</view>
      <button class="action action-primary" :loading="busy" :disabled="busy" @tap="submit">登录</button>
    </view>
    <button v-if="partnerServicesEnabled" @tap="openPartnerServices">合作商登录</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { clearSession, getAccessToken, login, request } from '../../utils/api.js'
import { openAfterLogin } from '../../utils/login-return.mjs'

const handoffEnabled = import.meta.env.VITE_HANDOFF_SERVICES_ENABLED === 'true'
const partnerServicesEnabled = handoffEnabled || (import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true')
function openPartnerServices() {
  uni.navigateTo({ url: handoffEnabled ? '/pages/cooperation/handoff' : '/pages/cooperation/applications' })
}

const phone = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')

onLoad(async () => {
  if (!getAccessToken()) return
  busy.value = true
  try {
    const profile = await request('/v1/users/profile')
    if (profile.userType !== 'staff') {
      clearSession()
      throw new Error('请使用已授权的员工账号')
    }
    await openAfterLogin(null, profile.id)
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
})

async function submit() {
  if (busy.value) return
  if (!/^1\d{10}$/.test(phone.value.trim()) || !password.value) {
    error.value = '请输入有效手机号和密码'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await login(phone.value.trim(), password.value)
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
input {
  padding: 24rpx 0;
  border-bottom: 1px solid var(--dd-line);
}

.direction-b-screen .action {
  margin-top: 28rpx;
}
</style>
