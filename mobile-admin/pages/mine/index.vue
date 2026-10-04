<template>
  <view class="page">
    <view class="panel">
      <text class="title">我的账号</text>
      <text class="desc">优先展示本地会话资料，并同步刷新服务器中的最新账号信息。</text>
    </view>

    <view class="panel status-panel" v-if="profile">
      <text class="item-title">昵称</text>
      <text class="item-value">{{ profileDisplay.nickname }}</text>
      <text class="item-title">手机号</text>
      <text class="item-value">{{ profileDisplay.phone }}</text>
      <text class="item-title">角色</text>
      <text class="item-value">{{ profileDisplay.roleSummary }}</text>
    </view>

    <button class="logout-btn" @click="handleLogout">退出登录</button>
    <text class="app-version">版本 {{ APP_VERSION }}</text>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { fetchProfile } from '@/utils/api'
import { createMinePageFlow, createMineProfileDisplay, refreshMineProfile } from '@/utils/mine-page-logic.mjs'
import { clearSession, getSession, saveSession } from '@/utils/session'
import { APP_VERSION } from '@/utils/app-version'

const profile = ref(null)
const loading = ref(false)

const profileDisplay = computed(() => createMineProfileDisplay(profile.value))

const pageFlow = createMinePageFlow({
  state: {
    profile,
    loading
  },
  getSession,
  refreshMineProfile: ({ session }) =>
    refreshMineProfile({
      session,
      fetchProfile,
      saveSession,
      clearSession
    }),
  clearSession,
  showToast: (options) => uni.showToast(options),
  reLaunch: (options) => uni.reLaunch(options),
  delay: (callback, timeout) => setTimeout(callback, timeout)
})

const loadPage = pageFlow.loadPage
const handleLogout = pageFlow.handleLogout

onShow(async () => {
  await loadPage()
})
</script>

<style lang="scss">
.page {
  padding: 28rpx;
}

.panel {
  padding: 28rpx;
  border-radius: 24rpx;
  background: #ffffff;
}

.title,
.desc {
  display: block;
}

.title {
  font-size: 34rpx;
  font-weight: 700;
}

.desc {
  margin-top: 12rpx;
  color: #6b7280;
}

.status-panel {
  margin-top: 20rpx;
}

.item-title,
.item-value {
  display: block;
}

.item-title + .item-value {
  margin-top: 8rpx;
}

.item-value + .item-title {
  margin-top: 20rpx;
}

.logout-btn {
  margin-top: 24rpx;
  background: #166534;
  color: #ffffff;
}

.app-version {
  display: block;
  margin-top: 32rpx;
  color: #9ca3af;
  font-size: 24rpx;
  text-align: center;
}
</style>
