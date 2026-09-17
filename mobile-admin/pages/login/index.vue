<template>
  <view class="page login-page">
    <view class="panel">
      <text class="kicker">移动管理端</text>
      <text class="title">{{ mode === 'login' ? '运营登录' : '申请注册' }}</text>
      <text class="subtitle">{{ mode === 'login' ? '登录后进入现场履约工作台，处理订单节点自动衔接的现场记录。' : '提交真实资料后，由管理端审核并分配岗位。' }}</text>
      <view class="mode-switch">
        <text :class="{ active: mode === 'login' }" @tap="mode = 'login'">账号登录</text>
        <text :class="{ active: mode === 'register' }" @tap="mode = 'register'">申请注册</text>
      </view>
      <view v-if="mode === 'register'" class="field">
        <text>姓名</text>
        <input v-model="applicantName" placeholder="请输入真实姓名" />
      </view>

      <view class="field">
        <text>手机号</text>
        <input v-model="phone" placeholder="请输入手机号" />
      </view>

      <view class="field">
        <text>密码</text>
        <input v-model="password" password placeholder="请输入密码" />
      </view>
      <template v-if="mode === 'register'">
        <view class="field">
          <text>申请身份</text>
          <picker :range="identityOptions" range-key="label" @change="handleIdentityChange">
            <view class="picker-value">{{ identityOptions[identityIndex].label }}</view>
          </picker>
        </view>
        <view class="field">
          <text>意向门店编号</text>
          <input v-model="storeId" placeholder="选填，由管理端复核" />
        </view>
        <view class="field">
          <text>申请说明</text>
          <textarea v-model="reason" placeholder="请说明相关经历、意向岗位和申请原因" />
        </view>
      </template>

      <view v-if="credentialHint" class="notice">
        <text>{{ credentialHint }}</text>
      </view>

      <button class="primary" type="primary" :loading="loading" @click="handleSubmit">{{ mode === 'login' ? '进入工作台' : '提交注册申请' }}</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { fetchProfile, loginWithPassword, registerMobileAdmin } from '@/utils/api'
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
const mode = ref('login')
const applicantName = ref('')
const identityIndex = ref(0)
const storeId = ref('')
const reason = ref('')
const credentialHint = loginInitialState.credentialHint
const identityOptions = [
  { label: '现场履约人员', value: 'fulfillment_operator' },
  { label: '车辆核验人员', value: 'vehicle_inspector' },
  { label: '门店服务人员', value: 'store_service' },
  { label: '其他岗位', value: 'other' }
]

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

function handleIdentityChange(event) {
  identityIndex.value = Number(event.detail.value) || 0
}

async function handleSubmit() {
  if (mode.value === 'login') return goWorkbench()
  if (loading.value) return
  loading.value = true
  try {
    const result = await registerMobileAdmin({
      phone: phone.value,
      password: password.value,
      applicantName: applicantName.value,
      requestedIdentity: identityOptions[identityIndex.value].value,
      storeId: storeId.value,
      reason: reason.value
    })
    uni.showModal({ title: '申请已提交', content: `${result.message}\n申请单号：${result.applicationNo}`, showCancel: false })
    mode.value = 'login'
  } catch (error) {
    uni.showToast({ title: error?.message || '注册申请提交失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}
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

.field textarea,
.picker-value {
  min-height: 88rpx;
  padding: 22rpx 24rpx;
  border-radius: 20rpx;
  background: #f8faf8;
}

.field textarea { height: 150rpx; }
.mode-switch { display: flex; gap: 32rpx; margin-top: 32rpx; color: #64748b; }
.mode-switch .active { color: #166534; font-weight: 700; }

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
