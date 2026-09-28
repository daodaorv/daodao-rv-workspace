<template>
  <view class="page login-page"><view class="panel"><text class="kicker">移动管理端</text><text class="title">运营登录</text><text class="subtitle">登录后进入现场履约工作台，处理订单节点自动衔接的现场记录。</text><view class="field"><text>手机号</text><input v-model="phone" placeholder="请输入手机号" /></view><view class="field"><text>密码</text><input v-model="password" password placeholder="请输入密码" /></view><view v-if="credentialHint" class="notice"><text>{{ credentialHint }}</text></view><button class="primary" type="primary" :loading="loading" @click="goWorkbench">进入工作台</button></view></view>
</template>

<script setup>
import { ref } from 'vue'
import { fetchProfile, loginWithPassword } from '@/utils/api'
import { createLoginInitialState, createLoginPageFlow, submitLoginAndFetchProfile } from '@/utils/login-page-logic.mjs'
import { saveSession } from '@/utils/session'
const initial = createLoginInitialState(import.meta.env)
const phone = ref(initial.phone), password = ref(initial.password), loading = ref(false), credentialHint = initial.credentialHint
const goWorkbench = createLoginPageFlow({ state: { phone, password, loading }, submitLoginAndFetchProfile: ({ phone, password }) => submitLoginAndFetchProfile({ phone, password, loginWithPassword, fetchProfile, saveSession, now: Date.now }), showToast: (options) => uni.showToast(options), switchTab: (options) => uni.switchTab(options) }).submit
</script>

<style lang="scss">
.page{min-height:100vh;padding:40rpx 28rpx}.panel{margin-top:120rpx;padding:40rpx 32rpx;border-radius:32rpx;background:linear-gradient(180deg,#fff 0%,#f2f6f3 100%);box-shadow:0 24rpx 64rpx rgba(22,101,52,.08)}.kicker,.subtitle,.notice text{display:block}.kicker{color:#166534;font-size:24rpx;letter-spacing:.2em}.title{display:block;margin-top:12rpx;font-size:56rpx;font-weight:700}.subtitle,.notice text{margin-top:16rpx;color:#6b7280}.field{display:grid;gap:12rpx;margin-top:24rpx}.field text{font-size:26rpx;color:#374151}.field input{padding:20rpx;border:1px solid #d1d5db;border-radius:16rpx;background:#fff}.notice{margin-top:20rpx;padding:18rpx;border-radius:16rpx;background:#ecfdf5}.primary{margin-top:32rpx}
</style>
