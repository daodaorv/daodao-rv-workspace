<template>
  <view class="page">
    <view v-if="loading" class="card">正在加载…</view>
    <view v-else-if="error" class="card error">{{ error }}</view>
    <view v-else-if="item">
      <view class="card">
        <image v-if="cover" class="cover" :src="cover" mode="aspectFill" />
        <text class="title">{{ item.title }}</text>
        <text class="meta">{{ typeLabel(item.listingType) }}</text>
        <text v-if="item.quote" class="price">¥{{ (item.quote.amountCents / 100).toFixed(2) }}</text>
        <text class="body">{{ summary(item.publicSnapshot) }}</text>
        <view class="actions">
          <button :class="{ primary: !slotsVisible || !slots.length }" :disabled="intentState.busy" @tap="lead">咨询这台车</button>
          <button :loading="slotLoading" :disabled="slotLoading || intentState.busy" @tap="showSlots">选择看车时间</button>
        </view>
      </view>
      <view v-if="slotsVisible" class="card">
        <text class="slot-heading">看车时间（北京时间）</text>
        <picker v-if="slots.length" :range="slotLabels" :value="selectedSlot + 1" @change="selectSlot">
          <view class="slot-value">{{ slotLabels[selectedSlot + 1] }}</view>
        </picker>
        <text v-else class="body">暂无可预约时段，请稍后重试或咨询门店。</text>
        <button v-if="slots.length" class="primary" :loading="intentState.busy" :disabled="intentState.busy || slotLoading || selectedSlot < 0" @tap="appointment">确认预约</button>
      </view>
      <view v-if="intentState.message || intentState.success || intentState.uncertain" class="card">
        <text v-if="intentState.message" class="body">{{ intentState.message }}</text>
        <button v-if="intentState.success || intentState.uncertain" @tap="openProgress">{{ intentState.uncertain ? '查看进度' : '查看咨询进度' }}</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onHide, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
import { getMallListing, getMallViewingSlots, submitMallLead, submitViewingAppointment, type MallListing, type MallViewingSlot } from '@/api/mall'
import { requireLogin } from '@/utils/auth'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { createMallIntent, type MallIntentState } from '@/utils/mall-intent'
import { createMallSession, type MallCancelledAppointment } from '@/utils/mall-progress'

const pages = getCurrentPages()
const currentPage = pages[pages.length - 1] as { options?: { id?: string } } | undefined
const id = String(currentPage?.options?.id ?? '')
const detailRoute = `/pages/mall-sub/detail?id=${encodeURIComponent(id)}`
const item = ref<MallListing>()
const loading = ref(true)
const error = ref('')
const slots = ref<MallViewingSlot[]>([])
const selectedSlot = ref(0)
const slotLoading = ref(false)
const slotsVisible = ref(false)
const cover = computed(() => {
  const media = item.value?.media
  if (!Array.isArray(media)) return ''
  const first = media[0]
  return typeof first === 'string' ? first : first && typeof first.url === 'string' ? first.url : ''
})
const intentState = ref<MallIntentState>({ busy: false, message: '', success: '' })
const session = createMallSession()
const MALL_APPOINTMENT_CANCELLED_EVENT = 'mall:viewing-appointment-cancelled'
let visible = false
let owner = ''
let slotGeneration = 0
let pendingSlotRefresh = false
let needsSlotSelection = false
const intent = createMallIntent({
  session,
  submitMallLead,
  submitViewingAppointment,
  onChange: next => {
    const appointmentSucceeded = next.success === 'appointment' && intentState.value.success !== 'appointment'
    intentState.value = next
    if (visible && appointmentSucceeded) void showSlots()
  }
})

const localTime = (value: string) => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
const slotLabels = computed(() => [
  '请选择看车时间',
  ...slots.value.map(slot => `${localTime(slot.startsAt)} 至 ${localTime(slot.endsAt).slice(11)} · 剩余${slot.remaining}位`)
])
function selectSlot(event: { detail: { value: string | number } }) {
  selectedSlot.value = Number(event.detail.value) - 1
  needsSlotSelection = selectedSlot.value < 0
}
function clearSlots() {
  slotGeneration++
  slots.value = []
  selectedSlot.value = 0
  slotLoading.value = false
  slotsVisible.value = false
}
async function showSlots() {
  if (!visible || slotLoading.value) return
  const ticket = ++slotGeneration
  const requestSession = session()
  const isCurrent = () => visible && ticket === slotGeneration && requestSession === session()
  slotLoading.value = true
  try {
    const result = await getMallViewingSlots(id)
    if (!isCurrent()) return
    slots.value = result.items.filter(slot => slot.remaining > 0)
    selectedSlot.value = needsSlotSelection ? -1 : 0
    slotsVisible.value = true
  } catch {
    if (isCurrent()) uni.showToast({ title: '时段加载失败，请重试', icon: 'none' })
  } finally {
    if (ticket === slotGeneration) slotLoading.value = false
  }
}
async function load() {
  try { item.value = await getMallListing(id) }
  catch { error.value = '详情加载失败' }
  finally { loading.value = false }
}
function lead() {
  if (visible && !intentState.value.busy && requireLogin(detailRoute)) void intent.lead(id)
}
function appointment() {
  const slot = slots.value[selectedSlot.value]
  if (visible && slot && !slotLoading.value && !intentState.value.busy && requireLogin(detailRoute)) {
    void intent.appointment(id, slot.id)
  }
}
function openProgress() {
  if (intentState.value.success || intentState.value.uncertain) {
    uni.navigateTo({ url: '/pages/mall-sub/progress' })
  }
}
function resetSession() {
  owner = session()
  pendingSlotRefresh = false
  needsSlotSelection = false
  clearSlots()
  intent.hide()
  if (visible) intent.show()
}
function refreshCancelledSlot() {
  if (!visible || !pendingSlotRefresh) return
  pendingSlotRefresh = false
  void showSlots()
}
function handleAppointmentCancelled(payload: MallCancelledAppointment) {
  if (!intent.releaseCancelled(payload)) return
  clearSlots()
  selectedSlot.value = -1
  needsSlotSelection = true
  pendingSlotRefresh = true
  refreshCancelledSlot()
}

uni.$on(AUTH_SESSION_CLEARED_EVENT, resetSession)
uni.$on(MALL_APPOINTMENT_CANCELLED_EVENT, handleAppointmentCancelled)
onShow(() => {
  visible = true
  const current = session()
  if (current !== owner) {
    pendingSlotRefresh = false
    needsSlotSelection = false
    clearSlots()
  }
  owner = current
  intent.show()
  refreshCancelledSlot()
})
onHide(() => {
  visible = false
  slotGeneration++
  slotLoading.value = false
  intent.hide()
})
onUnload(() => {
  visible = false
  pendingSlotRefresh = false
  clearSlots()
  uni.$off(AUTH_SESSION_CLEARED_EVENT, resetSession)
  uni.$off(MALL_APPOINTMENT_CANCELLED_EVENT, handleAppointmentCancelled)
  intent.dispose()
})

function typeLabel(type: MallListing['listingType']) {
  return type === 'new_stock' ? '新车现车' : type === 'new_preorder' ? '新车预售' : '二手车'
}
function summary(value: Record<string, unknown>) {
  return typeof value.description === 'string' ? value.description : '欢迎咨询车辆配置、车况和看车安排'
}
onMounted(() => void load())
onShareAppMessage(() => ({ title: item.value?.title || '房车商城车源', path: detailRoute }))
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.card {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  margin-bottom: 24rpx;
}
.cover {
  display: block;
  width: 100%;
  height: 360rpx;
  border-radius: $uni-radius-xs;
  margin-bottom: 24rpx;
}
.title,
.meta,
.price,
.body,
.slot-heading {
  display: block;
}
.title {
  font-size: 40rpx;
  font-weight: 700;
}
.meta {
  margin-top: 12rpx;
  color: $uni-color-secondary;
  font-size: $uni-font-size-sm;
}
.price {
  margin-top: 16rpx;
  color: $uni-color-primary;
  font-size: 40rpx;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.body {
  margin: 24rpx 0;
  line-height: $uni-line-height-base;
  color: $uni-text-color-secondary;
}
.actions {
  display: grid;
  gap: 16rpx;
}
.slot-heading {
  font-size: $uni-font-size-base;
  font-weight: 600;
}
.slot-value {
  margin: 16rpx 0 24rpx;
  padding: 20rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-btn;
  color: $uni-color-secondary;
}
button {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
.primary {
  background: $uni-color-primary;
  border-color: $uni-color-primary;
  color: var(--dd-action-primary-text);
}
.primary:not([disabled]):hover,
.primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
button::after {
  border: 0;
}
.error {
  color: $uni-color-error;
}
</style>
