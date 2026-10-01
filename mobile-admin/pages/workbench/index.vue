<template>
  <view class="page">
    <view class="hero">
      <text class="kicker">现场履约</text>
      <text class="title">工作台</text>
      <text class="subtitle">{{ greeting }}</text>
    </view>

    <view v-if="errorText" class="notice notice--error">
      <text class="notice-title">加载失败</text>
      <text class="notice-copy">{{ errorText }}</text>
    </view>

    <view class="card-grid">
      <view v-for="item in cards" :key="item.label" class="card">
        <text class="label">{{ item.label }}</text>
        <text class="value">{{ item.value }}</text>
        <text class="tip">{{ item.tip }}</text>
      </view>
    </view>
    <button v-if="cooperationEnabled" @tap="openCooperation">合作车辆现场服务</button>
    <button @tap="openMall">看车接待任务</button>`r`n    <button @tap="openDeliveries">销售交付任务</button>

    <view class="panel">
      <view class="panel__header">
        <text class="section-title">最近记录</text>
        <button class="ghost-btn" size="mini" :disabled="loading" @click="loadPage">
          {{ loading ? '刷新中...' : '刷新' }}
        </button>
      </view>

      <view v-if="recentTaskList.length === 0" class="empty-state">
        <text class="notice-copy">当前暂无现场执行记录，订单节点生成后会显示在这里。</text>
      </view>

      <view v-for="item in recentTaskCards" :key="item.display.taskId || item.display.taskNo" class="task-item">
        <view>
          <text class="task-title">{{ item.display.taskTypeName }}</text>
          <text class="task-copy">{{ item.display.orderVehicleText }}</text>
        </view>
        <view class="task-side">
          <text class="task-status">{{ item.display.taskStatusName }}</text>
          <text class="task-copy">{{ item.display.storeName }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { fetchOpsWorkbench, fetchProfile } from '@/utils/api'
import { clearSession, getSession, saveSession } from '@/utils/session'
import { ensureArray } from '@/utils/array-guard.mjs'
import { createWorkbenchCards, createWorkbenchGreeting } from '@/utils/workbench-logic.mjs'
import {
  createWorkbenchPageFlow,
  createWorkbenchTaskCardDisplay
} from '@/utils/workbench-page-logic.mjs'

const profile = ref(null)
const cooperationEnabled=import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true'&&import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true'
const openCooperation=()=>uni.navigateTo({url:'/pages/cooperation/index'})
const openMall=()=>uni.navigateTo({url:'/pages/mall/appointments'})
const openDeliveries=()=>uni.navigateTo({url:'/pages/mall/deliveries'})
const loading = ref(false)
const errorText = ref('')
const summary = ref({
  total: 0,
  pending: 0,
  accepted: 0,
  inProgress: 0,
  completed: 0
})
const recentTasks = ref([])

const greeting = computed(() => createWorkbenchGreeting(profile.value))
const cards = computed(() => ensureArray(createWorkbenchCards(profile.value, summary.value), 'workbench.cards'))
const recentTaskList = computed(() => ensureArray(recentTasks.value, 'workbench.recentTasks'))
const recentTaskCards = computed(() => {
  return ensureArray(recentTaskList.value, 'workbench.recentTaskList').map((task) => ({
    task,
    display: createWorkbenchTaskCardDisplay(task)
  }))
})

const pageFlow = createWorkbenchPageFlow({
  state: {
    profile,
    loading,
    errorText,
    summary,
    recentTasks
  },
  getSession,
  fetchProfile,
  fetchOpsWorkbench,
  saveSession,
  clearSession,
  showToast: (options) => uni.showToast(options),
  reLaunch: (options) => uni.reLaunch(options),
  delay: (callback, timeout) => setTimeout(callback, timeout),
  now: Date.now
})

const loadPage = pageFlow.loadPage

onShow(() => {
  void loadPage()
})
</script>

<style lang="scss">
.page {
  padding: 28rpx;
}

.hero,
.card,
.panel,
.notice {
  background: #ffffff;
  border-radius: 16rpx;
  box-shadow: 0 16rpx 44rpx rgba(15, 23, 42, 0.06);
}

.hero {
  padding: 32rpx;
  background: #17412d;
  color: #f9fafb;
}

.kicker,
.subtitle,
.label,
.tip,
.value,
.notice-title,
.notice-copy,
.section-title,
.task-title,
.task-copy,
.task-status {
  display: block;
}

.kicker {
  opacity: 0.75;
  letter-spacing: 0.18em;
  font-size: 22rpx;
}

.title {
  display: block;
  margin-top: 10rpx;
  font-size: 48rpx;
  font-weight: 700;
}

.subtitle {
  margin-top: 12rpx;
}

.notice {
  margin-top: 24rpx;
  padding: 24rpx;
}

.notice--error {
  background: #fff7ed;
  box-shadow: none;
}

.notice-title {
  font-size: 30rpx;
  font-weight: 600;
}

.notice-copy,
.tip,
.task-copy {
  margin-top: 8rpx;
  color: #64748b;
  font-size: 24rpx;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20rpx;
  margin-top: 24rpx;
}

.card {
  padding: 24rpx;
}

.value {
  margin-top: 10rpx;
  font-size: 36rpx;
  font-weight: 700;
}

.panel {
  margin-top: 24rpx;
  padding: 24rpx;
}

.panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.section-title {
  font-size: 32rpx;
  font-weight: 700;
}

.ghost-btn {
  min-height: 72rpx;
  margin: 0;
  background: #f1f5f9;
  color: #334155;
  border-radius: 16rpx;
}

.empty-state {
  margin-top: 18rpx;
}

.task-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
  padding: 18rpx 0;
  border-top: 1rpx solid #e2e8f0;
}

.task-title {
  font-size: 28rpx;
  font-weight: 700;
  color: #0f172a;
}

.task-side {
  text-align: right;
}

.task-status {
  font-size: 24rpx;
  font-weight: 600;
  color: #166534;
}
</style>

