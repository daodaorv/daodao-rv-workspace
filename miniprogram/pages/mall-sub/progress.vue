<template>
  <view class="page">
    <text class="title">我的商城进度</text>
    <text v-if="loading">正在加载…</text>
    <view v-if="error" class="section"><text>{{ error }}</text><button class="retry" @click="load">重新加载</button></view>
    <view class="section"><text class="heading">咨询线索（{{ data.leads.length }}）</text><text v-for="item in data.leads" :key="item.id" class="row">{{ statusLabel(item.status) }} · {{ item.createdAt }}</text><text v-if="!loading && !data.leads.length" class="row">暂无咨询记录</text></view>
    <view class="section">
      <text class="heading">看车预约（{{ data.appointments.length }}）</text>
      <view v-for="item in data.appointments" :key="item.id" class="row appointment"><text>{{ statusLabel(item.status) }} · {{ item.startsAt }}</text><button v-if="['requested', 'confirmed'].includes(item.status)" class="cancel" size="mini" :disabled="!!cancelling" @click="cancel(item.id)">取消预约</button></view>
      <text v-if="!loading && !data.appointments.length" class="row">暂无看车预约</text>
    </view>
    <view class="section"><text class="heading">卖车申请（{{ data.applications.length }}）</text><text v-for="item in data.applications" :key="item.id" class="row">{{ statusLabel(item.status) }} · {{ item.createdAt }}</text><text v-if="!loading && !data.applications.length" class="row">暂无卖车申请</text></view>
  </view>
</template>
<script setup lang="ts">
import { reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { cancelViewingAppointment, getMyMallProgress } from '@/api/mall'
const data = reactive({ leads: [] as any[], appointments: [] as any[], applications: [] as any[] })
const loading = ref(false)
const error = ref('')
const cancelling = ref('')
const labels: Record<string, string> = { new: '待跟进', requested: '待确认', confirmed: '已确认', cancelled: '已取消', submitted: '已提交', evaluating: '评估中', completed: '已完成', rejected: '未通过', contacted: '已联系', closed: '已结束' }
const statusLabel = (status: string) => labels[status] ?? '处理中'
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try { Object.assign(data, await getMyMallProgress()) }
  catch (e) { error.value = e instanceof Error ? e.message : '加载失败，请重试' }
  finally { loading.value = false }
}
function cancel(id: string) {
  if (cancelling.value) return
  uni.showModal({ title: '取消看车预约', content: '确认取消本次看车预约？', success: async result => {
    if (!result.confirm || cancelling.value) return
    cancelling.value = id
    try { await cancelViewingAppointment(id); await load(); uni.showToast({ title: '预约已取消', icon: 'success' }) }
    catch (e) { uni.showToast({ title: e instanceof Error ? e.message : '取消失败，请重试', icon: 'none' }) }
    finally { cancelling.value = '' }
  } })
}
onShow(load)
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
