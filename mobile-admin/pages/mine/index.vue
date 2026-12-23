<template>
  <view class="screen direction-b-screen mine-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action" @tap="load">重试</button>
    <view v-if="identity" class="card">
      <view class="identity-name">{{ identity.nickname }}</view>
      <view>所属门店：{{ identity.store }}</view>
      <view>角色：{{ identity.roles }}</view>
    </view>
    <view v-if="identityError" class="error">{{ identityError }}</view>
    <button v-if="identityError" class="action" @tap="loadIdentity">重新读取员工资料</button>
    <button v-if="canOpenRefunds" class="action refund-action" @tap="openRefunds">退款办理</button>
    <ConsentPanel v-if="consentId" :key="consentId" ref="consentPanel" personal :account="getSessionAccountId" />
    <button class="action logout-action" @tap="logout">退出登录</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { clearSession, getSessionAccountId, request, requireSession } from '../../utils/api.js'
import ConsentPanel from '../../components/ConsentPanel.vue'

import { useStaffIdentity } from '../../utils/staff-identity.js'

const { identity, identityError, loadIdentity } = useStaffIdentity()
const error = ref('')
const canOpenRefunds = ref(false)
const consentId = ref('')
const consentPanel = ref(null)
async function load() {
  consentId.value = getSessionAccountId()
  if (consentId.value) void consentPanel.value?.refresh()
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
  consentPanel.value?.reset()
  consentId.value = ''
  clearSession()
  canOpenRefunds.value = false
  requireSession()
}

onShow(load)
</script>

<style scoped>
.identity-name {
  margin-bottom: 12rpx;
  font-size: var(--dd-mobile-title);
  font-weight: 700;
}
.mine-screen .action {
  width: 100%;
  margin-top: 24rpx;
}
.mine-screen .refund-action {
  border-color: var(--dd-nav);
}
.mine-screen .logout-action {
  border-color: var(--dd-danger);
  color: var(--dd-danger);
}
</style>
