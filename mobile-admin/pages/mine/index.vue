<template>
  <view class="screen">
    <view class="title">我的</view>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" size="mini" @tap="load">重试</button>
    <view v-if="identity" class="card">
      <view>{{ identity.nickname }}</view>
      <view>所属门店：{{ identity.store }}</view>
      <view>角色：{{ identity.roles }}</view>
    </view>
    <view v-if="identityError" class="error">{{ identityError }}</view>
    <button v-if="identityError" size="mini" @tap="loadIdentity">重新读取员工资料</button>
    <button v-if="canOpenRefunds" @tap="openRefunds">退款办理</button>
    <button @tap="logout">退出登录</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { clearSession, request, requireSession } from '../../utils/api.js'

import { useStaffIdentity } from '../../utils/staff-identity.js'

const { identity, identityError, loadIdentity } = useStaffIdentity()
const error = ref('')
const canOpenRefunds = ref(false)
async function load() {
  if (!requireSession()) return
  error.value = ''
  canOpenRefunds.value = false
  try {
    const capabilities = await request('/ops/v1/finance/refunds/capabilities')
    canOpenRefunds.value = capabilities.canView || capabilities.canCreate || capabilities.canReview
  } catch (cause) {
    error.value = cause.message
  }
}

function openRefunds() {
  uni.navigateTo({ url: '/pages/finance/refunds' })
}

function logout() {
  clearSession()
  canOpenRefunds.value = false
  requireSession()
}

onShow(load)
</script>
