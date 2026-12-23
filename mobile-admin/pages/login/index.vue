<template>
  <view class="screen direction-b-screen">
    <view class="login-brand-hero">
      <view class="login-brand-lockup">
        <image class="login-brand-logo" src="/static/brand/ddrv-1c-horizontal-darkbg.png" mode="aspectFit" aria-hidden="true" />
        <image class="login-brand-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
      </view>
      <view class="title login-brand-title">员工登录</view>
      <view class="login-brand-subtitle">叨叨房车移动管理端</view>
    </view>
    <view class="card">
      <input id="staff-login-phone" v-model="phone" type="number" maxlength="11" placeholder="请输入手机号" />
      <input id="staff-login-password" v-model="password" password placeholder="请输入密码" confirm-type="done" @confirm="submit" />
      <ConsentPanel ref="consentPanel" :account="getSessionAccountId" :locked="busy" />
      <view v-if="error" class="error">{{ error }}</view>
      <button class="action action-primary" :loading="busy" :disabled="busy" @tap="submit">登录</button>
    </view>
    <button v-if="partnerServicesEnabled" @tap="openPartnerServices">合作商登录</button>
  </view>
</template>

<script setup>
import { ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { clearSession, getAccessToken, getSessionAccountId, login, request } from '../../utils/api.js'
import { openAfterLogin } from '../../utils/login-return.mjs'
import ConsentPanel from '../../components/ConsentPanel.vue'
import { createLoginConsentIntent } from '../../../shared/ui/consent-panel.ts'

const handoffEnabled = import.meta.env.VITE_HANDOFF_SERVICES_ENABLED === 'true'
const partnerServicesEnabled = handoffEnabled || (import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true')
function openPartnerServices() {
  intent.clear()
  uni.navigateTo({ url: handoffEnabled ? '/pages/cooperation/handoff' : '/pages/cooperation/applications' })
}

const phone = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')
const consentPanel = ref(null)
const intent = createLoginConsentIntent(() => consentPanel.value)
watch(phone, intent.clear, { flush: 'sync' })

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
  const panel = consentPanel.value
  const attempt = intent.capture()
  const submittedPhone = phone.value.trim()
  const confirm = panel?.prepareLoginConfirmation(attempt.selected, attempt.current)
  try {
    await login(submittedPhone, password.value)
  } catch (cause) {
    error.value = cause.message
    return
  } finally {
    busy.value = false
  }

  // The existing login helper navigates and does not return the authenticated profile.
  const account = getSessionAccountId()
  if (!account || !confirm || !attempt.current()) return
  const profile = await request('/v1/users/profile').catch(() => null)
  if (!attempt.current() || account !== getSessionAccountId() || profile?.id !== account || profile.phone !== submittedPhone) return
  const notice = await confirm(account)
  if (notice && attempt.current() && account === getSessionAccountId()) uni.showModal({ title: '协议确认提示', content: notice, showCancel: false })
}
</script>

<style scoped>
.login-brand-hero {
  margin-bottom: 28rpx;
  padding: 40rpx 32rpx 36rpx;
  border-radius: var(--dd-radius-lg);
  background: var(--dd-teal-800, #044A54);
  color: var(--dd-surface, #FFFFFF);
}

.login-brand-lockup {
  display: flex;
  align-items: flex-end;
  gap: 22rpx;
  margin-bottom: 24rpx;
}

.login-brand-logo {
  width: 230rpx;
  height: 78rpx;
  flex-shrink: 0;
}

.login-brand-wordmark {
  width: 218rpx;
  height: 56rpx;
  flex-shrink: 0;
  filter: brightness(0) invert(1);
}

.login-brand-title {
  margin-bottom: 8rpx;
  color: var(--dd-surface, #FFFFFF);
}

.login-brand-subtitle {
  color: var(--dd-teal-100, #E6F4F6);
  font-size: var(--dd-mobile-support);
  line-height: var(--dd-leading-support);
}

input {
  padding: 24rpx 0;
  border-bottom: 1px solid var(--dd-line);
}

.direction-b-screen .action {
  margin-top: 28rpx;
}
</style>
