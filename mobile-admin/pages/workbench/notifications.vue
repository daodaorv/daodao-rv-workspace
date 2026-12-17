<template>
  <view class="screen direction-b-screen">
    <button class="action notice-secondary notice-refresh" size="mini" :disabled="loading" @tap="load(1)">刷新通知</button>
    <view v-for="notice in items" :key="notice.id" class="card notice-card">
      <view class="section-title">{{ notice.title }}</view>
      <view v-if="notice.sentAt" class="support">{{ formatTime(notice.sentAt) }}</view>
      <view class="notice-content">{{ notice.content }}</view>
      <text v-if="notice.readAt" class="support">已读</text>
      <button v-else class="action" size="mini" @tap="markRead(notice)">标为已读</button>
      <button class="action action-primary notice-card-action" v-if="notice.metadata?.applicationId && canAccessParkingCustody(identity)" size="mini" @tap="openParking">查看静态停放任务</button>
      <button class="action action-primary notice-card-action" v-else-if="orderTarget(notice)" size="mini" @tap="openOrder(notice)">{{ orderTarget(notice).label }}</button>
    </view>
    <view v-if="error" class="error notice-error">{{ error }}</view>
    <button class="action action-primary" v-if="error" size="mini" :disabled="loading" @tap="load(failedPage)">重试</button>
    <view class="support notice-status" v-else-if="loading">正在加载通知</view>
    <view class="support notice-status" v-else-if="!items.length">暂无本店工作通知</view>
    <button class="action notice-secondary" v-else-if="page < pages" size="mini" @tap="load(page + 1)">加载更多通知</button>
  </view>
</template>

<script setup>
import { useStaffIdentity, canAccessParkingCustody } from '../../utils/staff-identity.js'
const { identity } = useStaffIdentity()
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'

const items = ref([])
const page = ref(0)
const pages = ref(0)
const loading = ref(false)
const error = ref('')
const failedPage = ref(1)
let version = 0

async function load(nextPage) {
  if (loading.value && nextPage !== 1) return
  const current = ++version
  const signedIn = requireSession()
  if (nextPage === 1 || !signedIn) {
    items.value = []
    page.value = 0
    pages.value = 0
  }
  if (!signedIn) { loading.value = false; return }
  loading.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/handoff-notifications', { data: { page: nextPage, pageSize: 20 } })
    if (current !== version) return
    const indexed = new Map(items.value.map(notice => [notice.id, notice]))
    for (const notice of result.items) indexed.set(notice.id, notice)
    items.value = [...indexed.values()]
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403 || cause.statusCode === 401) {
      items.value = []
      page.value = 0
      pages.value = 0
    }
    failedPage.value = page.value ? nextPage : 1
    error.value = cause.message
  } finally {
    if (current === version) loading.value = false
  }
}
async function markRead(notice) {
  try {
    const result = await request('/ops/v1/handoff-notifications/' + encodeURIComponent(notice.id) + '/read', { method: 'PUT', data: {} })
    notice.readAt = result.readAt
  } catch (cause) {
    uni.showToast({ title: cause.message || '标记已读失败', icon: 'none' })
  }
}
function openParking() {
  uni.navigateTo({ url: '/pages/hosting/static-parking' })
}
const serviceTypes = ['handoff_service_due', 'handoff_schedule_changed', 'handoff_return_rescheduled', 'handoff_return_store_changed', 'handoff_order_cancelled']
function orderTarget(notice) {
  const id = notice.metadata?.orderId
  if (!id) return null
  if (serviceTypes.includes(notice.type)) {
    if (import.meta.env.VITE_HANDOFF_SERVICES_ENABLED !== 'true' || !identity.value?.permissions.includes('handoff.orders.view')) return null
    return { label: '查看取还车服务单', url: '/pages/value-fees/handoff-orders?id=' + encodeURIComponent(id) }
  }
  if (!['rental_task_created', 'rental_cross_store_pickup_completed', 'rental_schedule_risk', 'rental_task_needs_staff'].includes(notice.type)) return null
  return { label: '查看订单', url: '/pages/orders/detail?id=' + encodeURIComponent(id) }
}
function openOrder(notice) {
  const target = orderTarget(notice)
  if (target) uni.navigateTo({ url: target.url })
}
function formatTime(value) {
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}
onShow(() => load(1))
</script>

<style scoped src="../../styles/workbench-notifications-direction-b.css"></style>
