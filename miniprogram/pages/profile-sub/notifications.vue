<template>
  <view class="notifications">
    <text class="summary">未读 {{ unreadCount }} 条</text>
    <view v-for="item in items" :key="item.id" class="notification">
      <text class="title">{{ item.title }}</text>
      <text class="content">{{ item.content }}</text>
      <text class="time">{{ formatTime(item.createdAt) }}</text>
      <button v-if="!item.readAt" size="mini" :disabled="reading" @tap="markRead(item)">标为已读</button>
    </view>
    <text v-if="loading">正在加载通知</text>
    <button v-else-if="loadFailed" size="mini" @tap="load(failedPage)">通知加载失败，点击重试</button>
    <text v-else-if="!items.length">暂无通知</text>
    <button v-else-if="items.length < total" size="mini" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getUnreadNotifications, listNotifications, readNotification, type CustomerNotification } from '@/api/notification'

const items = ref<CustomerNotification[]>([])
const unreadCount = ref(0)
const page = ref(0)
const failedPage = ref(1)
const total = ref(0)
const loading = ref(false)
const loadFailed = ref(false)
const reading = ref(false)

async function load(nextPage: number) {
  if (loading.value) return
  loading.value = true
  loadFailed.value = false
  try {
    const [list, unread] = await Promise.all([listNotifications(nextPage), getUnreadNotifications()])
    items.value = nextPage === 1 ? list.notifications : [...items.value, ...list.notifications]
    unreadCount.value = unread
    total.value = list.pagination.total
    page.value = nextPage
  } catch {
    failedPage.value = nextPage
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

async function markRead(item: CustomerNotification) {
  reading.value = true
  try {
    const updated = await readNotification(item.id)
    items.value = items.value.map(row => row.id === item.id ? updated : row)
    unreadCount.value = await getUnreadNotifications()
  } catch {
    uni.showToast({ title: '通知状态更新失败，请重试', icon: 'none' })
  } finally {
    reading.value = false
  }
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN')
}

onShow(() => { void load(1) })
</script>

<style scoped>
.notifications { padding: 24rpx; }
.summary { display: block; margin-bottom: 20rpx; color: #666; }
.notification { padding: 24rpx; margin-bottom: 20rpx; border-radius: 16rpx; background: #fff; }
.title, .content, .time { display: block; margin-bottom: 12rpx; }
.title { font-weight: 600; }
.time { font-size: 24rpx; color: #666; }
</style>
