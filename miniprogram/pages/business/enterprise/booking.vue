<template>
  <scroll-view scroll-y class="page">
    <view class="view-tabs">
      <button :class="{ active: !showOrders }" @tap="showBooking">申请用车</button>
      <button :class="{ active: showOrders }" @tap="showOrders = true">企业订单</button>
    </view>
    <EnterpriseOrderList v-if="showOrders" ref="orderList" :load-page="loadOrders" />
    <view v-show="!showOrders">
    <view class="hero">
      <text class="hero-title">企业团建需求</text>
      <text class="hero-desc">提交企业租车、团建活动、长期用车或活动保障需求后，运营会在后台评估合同、发票、授信和对公结算准备度。</text>
    </view>

    <view v-if="needsPhone" class="phone-warning">
      <text class="phone-warning-title">办理企业用车需先绑定手机号</text>
      <text>当前账号尚未绑定真实手机号，请先绑定后再提交企业用车需求。</text>
      <button @tap="openBusinessPhoneBinding('enterprise')">去绑定手机号</button>
    </view>

    <view class="panel">
      <view class="section-title">企业信息</view>
      <input v-model="form.companyName" class="input" maxlength="120" placeholder="企业或组织名称" />
      <input v-model="form.contactName" class="input" maxlength="60" placeholder="联系人姓名" />
      <input v-model="form.contactPhone" class="input" type="number" maxlength="11" placeholder="联系人手机号" />
      <input v-model="form.contactEmail" class="input" maxlength="120" placeholder="邮箱（选填）" />
    </view>

    <view class="panel">
      <view class="section-title">用车需求</view>
      <view class="option-grid">
        <view
          v-for="item in scenarioOptions"
          :key="item.value"
          class="option-item"
          :class="{ active: form.businessScenario === item.value }"
          @tap="form.businessScenario = item.value"
        >
          {{ item.label }}
        </view>
      </view>

      <view class="counter-row">
        <text>车辆数</text>
        <view class="counter">
          <button class="counter-btn" @tap="updateCount('vehicleCount', -1)" :disabled="form.vehicleCount <= 1">-</button>
          <text class="counter-value">{{ form.vehicleCount }}</text>
          <button class="counter-btn" @tap="updateCount('vehicleCount', 1)">+</button>
        </view>
      </view>
      <view class="counter-row">
        <text>出行人数</text>
        <view class="counter">
          <button class="counter-btn" @tap="updateCount('attendeeCount', -1)" :disabled="form.attendeeCount <= 1">-</button>
          <text class="counter-value">{{ form.attendeeCount }}</text>
          <button class="counter-btn" @tap="updateCount('attendeeCount', 1)">+</button>
        </view>
      </view>

      <input v-model="form.startTime" class="input" placeholder="开始时间：2026-08-01T09:00:00.000Z" />
      <input v-model="form.endTime" class="input" placeholder="结束时间：2026-08-03T18:00:00.000Z" />
      <input v-model="form.pickupCity" class="input" maxlength="60" placeholder="取车城市（选填）" />
      <input v-model="form.budgetAmount" class="input" type="digit" placeholder="预算金额（元，选填）" />
      <textarea v-model="form.itinerary" class="textarea" maxlength="1000" placeholder="行程、活动安排或用车说明（选填）" />
    </view>

    <view class="panel">
      <view class="section-title">资料准备</view>
      <label class="check-row">
        <checkbox :checked="form.contractRequired" color="#FF8A1F" @tap.stop="toggleFlag('contractRequired')" />
        <text>需要合同</text>
      </label>
      <label class="check-row">
        <checkbox :checked="form.invoiceRequired" color="#FF8A1F" @tap.stop="toggleFlag('invoiceRequired')" />
        <text>需要发票</text>
      </label>
      <label class="check-row">
        <checkbox :checked="form.creditRequired" color="#FF8A1F" @tap.stop="toggleFlag('creditRequired')" />
        <text>需要授信或月结</text>
      </label>

      <view class="option-grid settlement-grid">
        <view
          v-for="item in settlementOptions"
          :key="item.value"
          class="option-item"
          :class="{ active: form.settlementMethod === item.value }"
          @tap="form.settlementMethod = item.value"
        >
          {{ item.label }}
        </view>
      </view>
    </view>

    <view v-if="latestRequest" class="panel result-panel">
      <view class="section-title">最近提交</view>
      <view class="result-row">
        <text>需求单号</text>
        <text>{{ latestRequest.requestNo }}</text>
      </view>
      <view class="result-row">
        <text>当前状态</text>
        <text>{{ latestRequest.statusText || '状态待核查' }}</text>
      </view>
      <view class="readiness-list">
        <view v-for="item in latestRequest.readinessSummary.items" :key="item.code" class="readiness-item">
          <text>{{ item.label }}</text>
          <text>{{ item.statusText }}</text>
        </view>
      </view>
    </view>

    <view class="bottom-space" />
    <view class="bottom-bar">
      <button class="submit-btn" :loading="submitting" @tap="submitRequest">提交需求</button>
      <button class="secondary-btn" :loading="loadingList" @tap="loadLatestRequest">刷新进度</button>
    </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import EnterpriseOrderList from './EnterpriseOrderList.vue'
import {
  createEnterpriseBooking,
  getMyEnterpriseBookings,
  getMyEnterpriseMasterOrders,
  type EnterpriseBookingRequestRecord,
  type EnterpriseBookingScenario,
  type EnterpriseBookingSettlementMethod
} from '@/api/enterprise'
import { buildRedirectUrl, isLoggedIn, requireLogin } from '@/utils/auth'
import { buildEnterpriseBookingPayload } from '@/utils/enterprise'
import { useUserStore } from '@/stores/user'
import { enterprisePhoneRequired, hasMainlandMobile, openBusinessPhoneBinding } from '@/utils/business-phone'
import { logger } from '@/utils/logger'

type CountField = 'vehicleCount' | 'attendeeCount'
type FlagField = 'contractRequired' | 'invoiceRequired' | 'creditRequired'

const redirectUrl = '/pages/business/enterprise/booking'
const showOrders = ref(false)
const orderList = ref<InstanceType<typeof EnterpriseOrderList> | null>(null)
const loadOrders = async (query: { page: number; pageSize: number }) => (await getMyEnterpriseMasterOrders(query)).data
const user = useUserStore()
const needsPhone = ref(false)
const submitting = ref(false)
const loadingList = ref(false)
const latestRequest = ref<EnterpriseBookingRequestRecord | null>(null)
let bookingRead: Promise<void> | undefined
let bookingVersion = 0
let refreshingByGesture = false

const scenarioOptions: Array<{ value: EnterpriseBookingScenario; label: string }> = [
  { value: 'team_building', label: '团建活动' },
  { value: 'enterprise_rental', label: '企业租车' },
  { value: 'event_support', label: '活动保障' },
  { value: 'long_term_contract', label: '长期用车' }
]

const settlementOptions: Array<{ value: EnterpriseBookingSettlementMethod; label: string }> = [
  { value: 'offline_bank_transfer', label: '对公转账' },
  { value: 'platform_balance', label: '平台余额' },
  { value: 'monthly_settlement', label: '月结授信' }
]

const form = reactive({
  companyName: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  businessScenario: 'team_building' as EnterpriseBookingScenario,
  vehicleCount: 1,
  attendeeCount: 10,
  startTime: '',
  endTime: '',
  pickupCity: '',
  itinerary: '',
  budgetAmount: '',
  contractRequired: true,
  invoiceRequired: true,
  creditRequired: false,
  settlementMethod: 'offline_bank_transfer' as EnterpriseBookingSettlementMethod
})

function updateCount(field: CountField, delta: number) {
  form[field] = Math.max(1, form[field] + delta)
}

function toggleFlag(field: FlagField) {
  form[field] = !form[field]
}

function loadLatestRequest() {
  if (!isLoggedIn() || needsPhone.value || loadingList.value) return

  loadingList.value = true
  bookingRead = fetchLatestRequest().finally(() => {
    loadingList.value = false
    bookingRead = undefined
  })
  return bookingRead
}

async function fetchLatestRequest() {
  const version = ++bookingVersion
  try {
    const response = await getMyEnterpriseBookings({ page: 1, pageSize: 1 })
    if (version === bookingVersion && !needsPhone.value) {
      latestRequest.value = response.data.requests[0] ?? null
    }
  } catch (error) {
    logger.error('加载企业团建需求进度失败', error)
    if (version !== bookingVersion || needsPhone.value) return
    uni.showToast({
      title: error instanceof Error ? error.message : '进度加载失败',
      icon: 'none'
    })
  }
}

function promptPhoneBinding() {
  uni.showModal({
    title: '需先绑定手机号',
    content: enterprisePhoneRequired,
    confirmText: '去绑定',
    cancelText: '稍后再说',
    confirmColor: '#FF8A1F',
    success: ({ confirm }) => { if (confirm) openBusinessPhoneBinding('enterprise') }
  })
}

async function submitRequest() {
  if (!requireLogin(buildRedirectUrl(redirectUrl))) {
    return
  }

  if (needsPhone.value) {
    promptPhoneBinding()
    return
  }
  if (submitting.value) return

  let payload
  try {
    payload = buildEnterpriseBookingPayload({
      companyName: form.companyName,
      contactName: form.contactName,
      contactPhone: form.contactPhone,
      contactEmail: form.contactEmail,
      businessScenario: form.businessScenario,
      vehicleCount: form.vehicleCount,
      attendeeCount: form.attendeeCount,
      startTime: form.startTime,
      endTime: form.endTime,
      pickupCity: form.pickupCity,
      itinerary: form.itinerary,
      budgetAmount: Number(form.budgetAmount),
      contractRequired: form.contractRequired,
      invoiceRequired: form.invoiceRequired,
      creditRequired: form.creditRequired,
      settlementMethod: form.settlementMethod
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '请补齐需求信息',
      icon: 'none'
    })
    return
  }

  if (!/^1[3-9]\d{9}$/.test(payload.contactPhone)) {
    uni.showToast({
      title: '请输入正确的联系人手机号',
      icon: 'none'
    })
    return
  }

  submitting.value = true
  try {
    const response = await createEnterpriseBooking(payload)
    ++bookingVersion
    latestRequest.value = response.data
    uni.showToast({
      title: '需求已提交',
      icon: 'success'
    })
  } catch (error) {
    if (error instanceof Error && error.message === enterprisePhoneRequired) {
      needsPhone.value = true
      latestRequest.value = null
      promptPhoneBinding()
      return
    }
    logger.error('提交企业团建需求失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '提交失败，请重试',
      icon: 'none'
    })
  } finally {
    submitting.value = false
  }
}

onLoad((query) => { showOrders.value = query?.view === 'orders' })

function showBooking() {
  if (!showOrders.value) return
  showOrders.value = false
  void loadLatestRequest()
}

onShow(() => {
  user.syncUserInfoFromStorage()
  needsPhone.value = isLoggedIn() && !hasMainlandMobile(user.userInfo?.phone)
  if (!isLoggedIn()) {
    requireLogin(buildRedirectUrl(redirectUrl, showOrders.value ? { view: 'orders' } : undefined))
    return
  }
  if (needsPhone.value) latestRequest.value = null
  if (showOrders.value) return orderList.value?.refresh()
  return loadLatestRequest()
})

onPullDownRefresh(async () => {
  if (refreshingByGesture) return
  refreshingByGesture = true
  try {
    if (showOrders.value) {
      await orderList.value?.refresh()
    } else {
      const version = bookingVersion
      if (bookingRead) await bookingRead
      if (version === bookingVersion) await loadLatestRequest()
    }
  } finally {
    refreshingByGesture = false
    uni.stopPullDownRefresh()
  }
})
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  background: var(--dd-bg);
}

.view-tabs {
  display: flex;
  gap: 16rpx;
  padding: 24rpx;
}

.view-tabs button {
  flex: 1;
  background: var(--dd-surface);
  color: var(--dd-nav);
  font-size: var(--dd-mini-body);
}

.view-tabs .active {
  background: var(--dd-teal-100);
  font-weight: 700;
}

.phone-warning {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-bottom: 24rpx;
  padding: 24rpx;
  border-left: 6rpx solid var(--dd-warning);
  border-radius: 16rpx;
  background: var(--dd-warning-soft);
  color: var(--dd-ink);
}
.phone-warning-title { font-weight: 700; }
.phone-warning button {
  align-self: flex-start;
  margin: 0;
  background: var(--dd-action-primary);
  color: var(--dd-ink);
  font-size: var(--dd-mini-button);
}

.hero {
  padding: 44rpx 32rpx 28rpx;
  background: var(--dd-surface);
}

.hero-title {
  display: block;
  font-size: 42rpx;
  line-height: 1.25;
  font-weight: 700;
  color: var(--dd-ink);
}

.hero-desc {
  display: block;
  margin-top: 16rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--dd-text-secondary);
}

.panel {
  margin: 24rpx;
  padding: 28rpx;
  background: var(--dd-surface);
  border-radius: 16rpx;
  border: 1rpx solid var(--dd-line);
}

.section-title {
  margin-bottom: 20rpx;
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.input,
.textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 88rpx;
  margin-top: 18rpx;
  padding: 0 24rpx;
  border-radius: 12rpx;
  background: var(--dd-bg);
  font-size: 28rpx;
  color: var(--dd-ink);
}

.textarea {
  height: 180rpx;
  padding-top: 22rpx;
  line-height: 1.6;
}

.option-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.settlement-grid {
  margin-top: 20rpx;
}

.option-item {
  min-height: 78rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 16rpx;
  border-radius: 12rpx;
  background: var(--dd-bg);
  border: 1rpx solid var(--dd-line);
  font-size: 26rpx;
  color: var(--dd-text-secondary);
}

.option-item.active {
  background: var(--dd-teal-50);
  border-color: var(--dd-action-primary);
  color: var(--dd-nav);
  font-weight: 600;
}

.counter-row,
.check-row,
.result-row,
.readiness-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 84rpx;
  font-size: 28rpx;
  color: var(--dd-ink);
  border-bottom: 1rpx solid var(--dd-line-soft);
}

.counter {
  display: flex;
  align-items: center;
  gap: 20rpx;
}

.counter-btn {
  width: 64rpx;
  height: 64rpx;
  padding: 0;
  border-radius: 50%;
  line-height: 64rpx;
  background: var(--dd-teal-50);
  color: var(--dd-nav);
  font-size: 34rpx;
}

.counter-value {
  min-width: 60rpx;
  text-align: center;
  font-weight: 700;
}

.readiness-list {
  margin-top: 8rpx;
}

.result-panel {
  margin-bottom: 120rpx;
}

.bottom-space {
  height: calc(132rpx + env(safe-area-inset-bottom));
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: grid;
  grid-template-columns: 1fr 220rpx;
  gap: 16rpx;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  background: var(--dd-surface);
  border-top: 1rpx solid var(--dd-line);
}

.submit-btn,
.secondary-btn {
  height: 88rpx;
  border-radius: var(--dd-radius);
  width: 100%;
  font-size: 30rpx;
}

.submit-btn::after,
.secondary-btn::after { border: 0; }

.submit-btn {
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
}
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.secondary-btn {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  color: var(--dd-nav);
}
.phone-warning button:not([disabled]):hover,
.phone-warning button:not([disabled]):active,
.phone-warning button.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
