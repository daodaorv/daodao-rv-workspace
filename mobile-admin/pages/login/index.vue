<template>
  <view class="page login-page">
    <view class="panel">
      <text class="kicker">移动管理端</text>
      <text class="title">运营登录</text>
      <text class="subtitle">登录后进入现场履约工作台，处理订单节点自动衔接的现场记录。</text>

      <view class="field">
        <text>手机号</text>
        <input v-model="phone" placeholder="请输入手机号" />
      </view>

      <view class="field">
        <text>密码</text>
        <input v-model="password" password placeholder="请输入密码" />
      </view>

      <view v-if="credentialHint" class="notice">
        <text>{{ credentialHint }}</text>
      </view>

      <button class="primary" type="primary" :loading="loading" @click="goWorkbench">进入工作台</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { fetchProfile, loginWithPassword } from '@/utils/api'
import {
  createLoginInitialState,
  createLoginPageFlow,
  submitLoginAndFetchProfile
} from '@/utils/login-page-logic.mjs'
import { saveSession } from '@/utils/session'

const loginInitialState = createLoginInitialState(import.meta.env)
const phone = ref(loginInitialState.phone)
const password = ref(loginInitialState.password)
const loading = ref(false)
const credentialHint = loginInitialState.credentialHint

const pageFlow = createLoginPageFlow({
  state: {
    phone,
    password,
    loading
  },
  submitLoginAndFetchProfile: ({ phone, password }) =>
    submitLoginAndFetchProfile({
      phone,
      password,
      loginWithPassword,
      fetchProfile,
      saveSession,
      now: Date.now
    }),
  showToast: (options) => uni.showToast(options),
  switchTab: (options) => uni.switchTab(options)
})

const goWorkbench = pageFlow.submit
</script>

<style lang="scss">
.page {
  min-height: 100vh;
  padding: 40rpx 28rpx;
}

.panel {
  margin-top: 120rpx;
  padding: 40rpx 32rpx;
  border-radius: 32rpx;
  background: linear-gradient(180deg, #ffffff 0%, #f2f6f3 100%);
  box-shadow: 0 24rpx 64rpx rgba(22, 101, 52, 0.08);
}

.kicker,
.subtitle,
.notice text {
  display: block;
}

.kicker {
  color: #166534;
  font-size: 24rpx;
  letter-spacing: 0.2em;
}

.title {
  display: block;
  margin-top: 12rpx;
  font-size: 56rpx;
  font-weight: 700;
}

.subtitle,
.notice text {
  margin-top: 16rpx;
  color: #6b7280;
}

.field {
  display: grid;
  gap: 12rpx;
  margin-top: 24rpx;
}

.field input {
  padding: 22rpx 24rpx;
  border-radius: 20rpx;
  background: #f8faf8;
}

.notice {
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: 20rpx;
  background: #f8fafc;
}

.primary {
  margin-top: 32rpx;
  border-radius: 20rpx;
  background: #166534;
}
</style>
