<template>
  <view class="screen">
    <view class="title">订单</view>
    <view class="card">
      <input v-model="keyword" maxlength="80" placeholder="订单号、车牌或手机号后四位" confirm-type="search" @confirm="search" />
      <picker :range="sourceOptions" range-key="name" :value="sourceIndex" @change="sourceIndex = Number($event.detail.value)"><view>订单来源：{{ sourceOptions[sourceIndex].name }}</view></picker>
      <picker :range="statusOptions" range-key="name" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>订单状态：{{ statusOptions[statusIndex].name }}</view></picker>
      <picker :range="roleOptions" range-key="name" :value="roleIndex" @change="roleIndex = Number($event.detail.value)">
        <view>本店职责：{{ roleOptions[roleIndex].name }}</view>
      </picker>
      <picker mode="date" :value="pickupDate" @change="pickupDate = $event.detail.value"><view>取车日期：{{ pickupDate || '不限' }}</view></picker>
      <picker mode="date" :value="returnDate" @change="returnDate = $event.detail.value"><view>还车日期：{{ returnDate || '不限' }}</view></picker>
      <button id="search-orders" size="mini" :disabled="loading" @tap="search">查询</button>
      <button size="mini" :disabled="loading" @tap="reset">清除条件</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" size="mini" @tap="load(failedPage)">重试</button>
    <view v-else-if="!loading && !orders.length">暂无本店订单</view>
    <view v-for="order in orders" :key="order.id" class="card" @tap="openOrder(order.id)">
      <view>{{ order.orderNo }} · {{ order.vehicleName }} · {{ order.licensePlate || "车牌待登记" }}</view>
      <view>订单状态：{{ rentalLifecycleLabels[order.status] || '状态待核查' }}</view>
      <view>本店职责：{{ roles[order.storeRole] || '待确认' }}</view>
      <view v-for="handoff in order.handoffs" :key="handoff.id">{{ handoff.taskType === 'pickup' ? '交车' : '收车' }}：{{ handoff.statusName }}</view>
      <view>取车：{{ order.pickupStoreName }} · {{ formatTime(order.pickupTime) }}</view>
      <view>还车：{{ order.returnStoreName }} · {{ formatTime(order.returnTime) }}</view>
    </view>
    <button v-if="!error && orders.length < total" :disabled="loading" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { rentalLifecycleLabels, rentalLifecycleStatuses } from '../../utils/rental-contract.mjs'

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

function reset() {
  keyword.value = ''
  sourceIndex.value = 0
  roleIndex.value = 0
  statusIndex.value = 0
  pickupDate.value = ''
  returnDate.value = ''
  return search()
}

onShow(() => {
  const account = getSessionAccountId()
  if (displayedAccount !== account) {
    displayedAccount = account
    return reset()
  }
  return load(1)
})
</script>
