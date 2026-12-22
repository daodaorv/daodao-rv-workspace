<template>
  <view class="progress-page">
    <view v-if="loading" role="status">正在加载申请进度</view>
    <view v-else-if="error" role="alert">
      <text>{{ error }}</text>
      <button v-if="loginExpired" size="mini" @tap="retryLogin">重新登录</button>
      <button v-else size="mini" @tap="refresh">重试</button>
    </view>
    <template v-else>
      <view v-if="selectedId && !sections.length">暂无该申请记录</view>
      <view v-for="section in sections" :key="section.title" class="section">
        <view class="title">{{ section.title }}</view>
        <view v-if="!section.items.length">暂无申请记录</view>
        <view v-for="item in section.items" :key="item.id" class="card">
          <button v-if="!selectedId" size="mini" @tap="openDetails(item.id)">查看详情</button>
          <view>申请编号 {{ item.applicationNo }}</view>
          <view>{{ applicationStatus(item.status, section.ownerCar) }}</view>
          <view>提交时间 {{ formatDate(item.createdAt) }}</view>
          <view v-if="item.status === 'rejected' && item.rejectionReason">
            {{ section.ownerCar ? '退回原因' : '驳回原因' }} {{ item.rejectionReason }}
          </view>
          <template v-if="section.ownerCar">
            <view v-if="item.revenueSharePercent != null">{{ item.assetStatus === 'onboarded' ? '合同分成' : '申请分成' }} {{ item.revenueSharePercent }}%</view>
            <view v-if="item.status !== 'rejected' && isUnsignedLegacyApplication(item)">
              原方案待平台处理
            </view>
            <view v-if="item.assetStatus || item.fulfillmentTaskStatus">
              <view v-if="item.assetStatus">车辆入库 {{ item.assetStatus === 'onboarded' ? '已入库' : '待入库' }}</view>
              <view v-if="item.fulfillmentTaskStatus">{{ item.status === 'rejected' ? '原核验记录' : '现场核验' }} {{ taskStatus(item.fulfillmentTaskStatus) }}</view>
            </view>
            <button v-if="canReapplyOwnerCar(item)" size="mini" @tap="applyAgain(item)">重新申请</button>
          </template>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getCurrentUser, requireLogin } from '@/utils/auth'
import {
  applicationStatus, canReapplyOwnerCar, isUnsignedLegacyApplication, loadHostingProgress, taskStatus,
  type ApplicationProgress, type HostingProgress
} from '../hosting-view'

const progress = ref<HostingProgress>({ purchase: [], ownerCar: [] })
const selectedId = ref('')
const loading = ref(true)
const error = ref('')
const loginExpired = ref(false)
let revision = 0
let lastAccount: string | undefined
const sections = computed(() => [
  { title: '托管购车', items: progress.value.purchase.filter(matchesSelected), ownerCar: false },
  { title: '自有车托管', items: progress.value.ownerCar.filter(matchesSelected), ownerCar: true }
].filter(section => !selectedId.value || section.items.length))

function matchesSelected(item: { id: string }) {
  return !selectedId.value || item.id === selectedId.value
}

function progressUrl(id: string) {
  const path = '/pages/hosting-sub/application-progress/index'
  return id ? `${path}?id=${encodeURIComponent(id)}` : path
}

function openDetails(id: string) {
  uni.navigateTo({ url: progressUrl(id) })
}

async function retryLogin() {
  if (requireLogin(progressUrl(selectedId.value))) await refresh()
}

async function refresh() {
  const account = getCurrentUser()?.id
  const version = ++revision
  if (account !== lastAccount) progress.value = { purchase: [], ownerCar: [] }
  lastAccount = account
  const isCurrent = () => version === revision && account === getCurrentUser()?.id
  loading.value = true
  error.value = ''
  loginExpired.value = false
  try {
    const result = await loadHostingProgress()
    if (isCurrent()) progress.value = result
  } catch (cause) {
    if (version !== revision) return
    const currentAccount = getCurrentUser()?.id
    const unauthorized = typeof cause === 'object' && cause !== null && (
      ('statusCode' in cause && cause.statusCode === 401) || ('code' in cause && cause.code === 401)
    )
    if (unauthorized && (!currentAccount || currentAccount === account)) {
      progress.value = { purchase: [], ownerCar: [] }
      loginExpired.value = true
      error.value = '登录状态已失效，请重新登录'
    } else if (currentAccount === account) {
      error.value = '申请进度加载失败，请重试'
    }
  } finally {
    if (version === revision) {
      if (!isCurrent()) progress.value = { purchase: [], ownerCar: [] }
      loading.value = false
    }
  }
}

function invalidate() {
  revision += 1
  progress.value = { purchase: [], ownerCar: [] }
}

function formatDate(value: string) {
  return value.replace('T', ' ').slice(0, 16)
}

function applyAgain(item: ApplicationProgress) {
  if (!canReapplyOwnerCar(item)) return
  uni.navigateTo({ url: '/pages/hosting-sub/old-car/index?fresh=1' })
}

onLoad(options => { selectedId.value = options?.id || '' })
onShow(refresh)
onHide(invalidate)
onUnload(invalidate)
</script>

<style scoped>
.progress-page { min-height: 100vh; padding: 28rpx; background: var(--dd-bg, #fff8f0); color: var(--dd-ink, #2d2d2d); }
.section { margin-bottom: 28rpx; }
.title { font-size: 36rpx; font-weight: 600; color: var(--dd-nav, #055e6b); margin-bottom: 16rpx; }
.card { background: var(--dd-surface, #fff); border-radius: 16rpx; padding: 24rpx; margin-bottom: 16rpx; line-height: 1.6; }
.card button { color: var(--dd-nav, #055e6b); background: var(--dd-orange-100, #fff3e6); margin-top: 16rpx; }
</style>
