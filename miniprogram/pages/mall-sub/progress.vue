<template>
  <view class="page">
    <text class="title">我的咨询进度</text>
    <view v-if="state.phase === 'loggedOut'" class="section">
      <text>登录后可查看本人的咨询、看车预约和卖车意向。</text>
      <button class="retry" @tap="login">去登录</button>
    </view>
    <view v-else-if="state.phase === 'loading'" class="section">正在加载…</view>
    <view v-else-if="state.phase === 'error'" class="section">
      <text>{{ state.message }}</text>
      <button class="retry" @tap="progress.retry()">重新加载</button>
    </view>
    <template v-else-if="state.phase === 'ready'">
      <view v-for="group in groups" :key="group.title" class="section">
        <text class="heading">{{ group.title }}（{{ group.rows.length }}）</text>
        <view v-for="row in group.rows" :key="row.id" class="row appointment">
          <text>{{ row.label }} · {{ row.time }}</text>
          <button v-if="group.cancellable && row.canCancel" class="cancel" size="mini" :disabled="state.cancelling" @tap="cancel(row.id)">取消预约</button>
        </view>
        <text v-if="!group.rows.length" class="row">{{ group.empty }}</text>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { cancelViewingAppointment, getMyMallProgress } from '@/api/mall'
import { requireLogin } from '@/utils/auth'
import { AUTH_SESSION_CLEARED_EVENT } from '@/utils/auth-session'
import { createMallProgress, createMallSession, type MallCancelledAppointment, type MallProgressState } from '@/utils/mall-progress'

const state = ref<MallProgressState>({
  phase: 'loggedOut', leads: [], appointments: [], applications: [], cancelling: false, message: ''
})
const groups = computed(() => [
  { title: '咨询记录', rows: state.value.leads, empty: '暂无咨询记录', cancellable: false },
  { title: '看车预约', rows: state.value.appointments, empty: '暂无看车预约', cancellable: true },
  { title: '卖车意向', rows: state.value.applications, empty: '暂无卖车意向', cancellable: false }
])
const MALL_APPOINTMENT_CANCELLED_EVENT = 'mall:viewing-appointment-cancelled'
const progress = createMallProgress({
  session: createMallSession(),
  getMyMallProgress,
  cancelViewingAppointment,
  onCancelled: ({ id, listingId, slotId, status }: MallCancelledAppointment) => {
    uni.$emit(MALL_APPOINTMENT_CANCELLED_EVENT, { id, listingId, slotId, status })
  },
  confirm: () => new Promise<boolean>(resolve => uni.showModal({
    title: '取消看车预约',
    content: '确认取消本次看车预约？',
    success: result => resolve(result.confirm === true),
    fail: () => resolve(false)
  })),
  onChange: next => { state.value = next }
})
let visible = false

function login() {
  if (state.value.phase === 'loggedOut') requireLogin('/pages/mall-sub/progress')
}
function cancel(id: string) {
  if (!state.value.cancelling) void progress.cancel(id)
}
function resetSession() {
  progress.hide()
  if (visible) void progress.show()
}

uni.$on(AUTH_SESSION_CLEARED_EVENT, resetSession)
onShow(() => {
  visible = true
  void progress.show()
})
onHide(() => {
  visible = false
  progress.hide()
})
onUnload(() => {
  visible = false
  uni.$off(AUTH_SESSION_CLEARED_EVENT, resetSession)
  progress.dispose()
})
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.title {
  font-size: 40rpx;
  font-weight: 700;
  display: block;
  margin-bottom: 24rpx;
}
.section {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  margin-bottom: 16rpx;
}
.heading,
.row {
  display: block;
}
.heading {
  font-size: $uni-font-size-lg;
  font-weight: 600;
}
.row {
  margin-top: 16rpx;
  color: $uni-text-color-secondary;
  font-size: $uni-font-size-base;
}
.row + .row {
  border-top: 1px solid $uni-border-color-light;
  padding-top: 16rpx;
}
.appointment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}
.cancel,
.retry {
  margin: 0;
  border: 1px solid $uni-color-secondary;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
}
.cancel {
  border-color: $uni-color-error;
  color: $uni-color-error;
}
.retry {
  margin-top: 16rpx;
}
button::after {
  border: 0;
}
</style>
