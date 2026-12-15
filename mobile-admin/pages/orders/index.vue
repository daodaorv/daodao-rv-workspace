<template>
  <view class="screen direction-b-screen order-screen">
    <image class="direction-b-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
    <view class="title">订单</view>
    <view class="card order-filters">
      <view class="filter-field">
        <text>搜索订单</text>
        <input v-model="keyword" class="filter-control" maxlength="80" placeholder="订单号、车牌或手机号后四位" confirm-type="search" @confirm="search" />
      </view>
      <view class="filter-grid">
        <view class="filter-field">
          <text>订单来源</text>
          <picker :range="sourceOptions" range-key="name" :value="sourceIndex" @change="sourceIndex = Number($event.detail.value)">
            <view class="filter-control">{{ sourceOptions[sourceIndex].name }} ▾</view>
          </picker>
        </view>
        <view class="filter-field">
          <text>订单状态</text>
          <picker :range="statusOptions" range-key="name" :value="statusIndex" @change="statusIndex = Number($event.detail.value)">
            <view class="filter-control">{{ statusOptions[statusIndex].name }} ▾</view>
          </picker>
        </view>
        <view class="filter-field">
          <text>本店职责</text>
          <picker :range="roleOptions" range-key="name" :value="roleIndex" @change="roleIndex = Number($event.detail.value)">
            <view class="filter-control">{{ roleOptions[roleIndex].name }} ▾</view>
          </picker>
        </view>
        <view class="filter-field">
          <text>取车日期</text>
          <picker mode="date" :value="pickupDate" @change="pickupDate = $event.detail.value">
            <view class="filter-control">{{ pickupDate || '不限' }} ▾</view>
          </picker>
        </view>
        <view class="filter-field">
          <text>还车日期</text>
          <picker mode="date" :value="returnDate" @change="returnDate = $event.detail.value">
            <view class="filter-control">{{ returnDate || '不限' }} ▾</view>
          </picker>
        </view>
      </view>
      <view class="filter-actions">
        <button id="search-orders" class="action action-primary" :disabled="loading" @tap="search">查询</button>
        <button class="action" :disabled="loading" @tap="reset">清除条件</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action" @tap="load(failedPage)">重试</button>
    <view v-else-if="!loading && !orders.length" class="card support">暂无本店订单</view>
    <view v-for="order in orders" :key="order.id" class="card order-card" @tap="openOrder(order.id)">
      <view class="order-header">
        <text class="order-no">{{ order.orderNo }}</text>
        <text class="status-pill" :class="orderStatusClass[order.status]">{{ rentalLifecycleLabels[order.status] || '状态待核查' }}</text>
      </view>
      <view>{{ order.vehicleName }} · {{ order.licensePlate || '车牌待登记' }}</view>
      <view class="support">本店职责：{{ roles[order.storeRole] || '待确认' }}</view>
      <view v-for="handoff in order.handoffs" :key="handoff.id" class="support">{{ handoff.taskType === 'pickup' ? '交车' : '收车' }}：{{ handoff.statusName }}</view>
      <view class="support">取车：{{ order.pickupStoreName }} · {{ formatTime(order.pickupTime) }}</view>
      <view class="support">还车：{{ order.returnStoreName }} · {{ formatTime(order.returnTime) }}</view>
      <button class="action order-detail-action" @tap.stop="openOrder(order.id)">查看订单</button>
    </view>
    <button v-if="!error && orders.length < total" class="action" :disabled="loading" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { rentalLifecycleLabels, rentalLifecycleStatuses } from '../../utils/rental-contract.mjs'

const orderStatusClass = {
  pending: 'status-pending',
  paid: 'status-pending',
  ready: 'status-pending',
  suspended: 'status-danger',
  settled_pending_payment: 'status-warning',
  completed: 'status-neutral',
  cancelled: 'status-neutral',
  refunded: 'status-neutral',
}
const orderStatuses = rentalLifecycleStatuses.map(code => ({ code, name: rentalLifecycleLabels[code] }))
const roles = { pickup: '取车', return: '还车', both: '取车和还车' }
const roleOptions = [
  { name: '全部', code: '' },
  { name: '仅取车', code: 'pickup' },
  { name: '仅还车', code: 'return' },
  { name: '取车和还车', code: 'both' },
]
const statusOptions = [{ code: '', name: '全部' }, ...orderStatuses]
const sourceOptions = [
  { code: '', name: '全部' },
  { code: 'ordinary', name: '普通租赁' },
  { code: 'special-offer', name: '特惠租车' },
  { code: 'special-offer-return-exception', name: '特惠还车异常' },
]
const sourceIndex = ref(0)
const statusIndex = ref(0)
const roleIndex = ref(0)
const keyword = ref('')
const pickupDate = ref('')
const returnDate = ref('')
const failedPage = ref(1)
let filters = {}
let displayedAccount = ''
let requestVersion = 0
const orders = ref([])
const page = ref(1)
const total = ref(0)
const loading = ref(false)
const error = ref('')

function openOrder(id) {
  uni.navigateTo({ url: '/pages/orders/detail?id=' + encodeURIComponent(id) })
}

function formatTime(value) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return '时间待确认'
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}

async function load(nextPage) {
  if (nextPage !== 1 && loading.value) return
  const version = ++requestVersion
  if (nextPage === 1) {
    orders.value = []
    total.value = 0
    page.value = 1
    failedPage.value = 1
  }
  if (!requireSession()) { loading.value = false; return }
  loading.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/rental-orders', { data: { ...filters, page: nextPage, pageSize: 20 } })
    if (version !== requestVersion) return
    orders.value = nextPage === 1 ? result.orders : [...orders.value, ...result.orders]
    total.value = result.pagination.total
    page.value = nextPage
  } catch (cause) {
    if (version !== requestVersion) return
    if (cause.statusCode === 403 || cause.statusCode === 401) {
      orders.value = []
      page.value = 1
      total.value = 0
      failedPage.value = 1
    } else {
      failedPage.value = nextPage
    }
    error.value = cause.message
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

function search() {
  filters = Object.fromEntries(Object.entries({
    keyword: keyword.value.trim(), storeRole: roleOptions[roleIndex.value].code,
    rentalSource: sourceOptions[sourceIndex.value].code,
    pickupDate: pickupDate.value, returnDate: returnDate.value, status: statusOptions[statusIndex.value].code,
  }).filter(([, value]) => value))
  return load(1)
}

function reset(source = '') {
  keyword.value = ''
  sourceIndex.value = Math.max(0, sourceOptions.findIndex(item => item.code === source))
  roleIndex.value = 0
  statusIndex.value = 0
  pickupDate.value = ''
  returnDate.value = ''
  return search()
}

onShow(() => {
  const account = getSessionAccountId()
  const exceptionAccount = uni.getStorageSync?.('specialOfferExceptionsAccount')
  if (exceptionAccount) uni.removeStorageSync('specialOfferExceptionsAccount')
  if (exceptionAccount && exceptionAccount === account) {
    displayedAccount = account
    return reset('special-offer-return-exception')
  }
  if (displayedAccount !== account) {
    displayedAccount = account
    return reset()
  }
  return load(1)
})
</script>

<style scoped>
.order-filters, .filter-field, .order-card {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}
.order-filters { gap: 16rpx; }
.filter-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}
.filter-control {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  min-height: 96rpx;
  padding: 12rpx 16rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
  font-size: var(--dd-mobile-body);
}
.filter-control:focus { border-color: var(--dd-action-primary); }
.filter-actions, .order-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}
.filter-actions .action { flex: 1 1 auto; }
.order-no { font-weight: 700; overflow-wrap: anywhere; }
.order-card .order-detail-action { margin-top: 8rpx; }
</style>
