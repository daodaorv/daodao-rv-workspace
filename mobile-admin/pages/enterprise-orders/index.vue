<template>
  <view class="screen direction-b-screen">
    <button class="action refresh-action" :disabled="busy || recording" @tap="load(1)">刷新企业订单</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-else-if="!busy && !items.length">暂无本店相关企业订单</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="section-title">{{ item.masterOrderNo }} · {{ enterpriseRentalStatusLabel('master', item.status) }}</view>
      <view class="support">本店相关子订单 {{ item.subOrders.length }} 个</view>
      <button class="action" :disabled="busy || recording" @tap="toggle(item)">{{ selected?.id === item.id ? '收起详情' : '查看详情' }}</button>
      <template v-if="selected?.id === item.id">
        <view>主单创建时间：{{ formatTime(selected.createdAt) }}</view>
        <view v-for="sub in selected.subOrders" :key="sub.id" class="sub-order">
          <view>{{ sub.subOrderNo }} · {{ enterpriseRentalStatusLabel('subOrder', sub.status) }}</view>
          <view>取车门店：{{ sub.pickupStoreName || '待确认' }}</view>
          <view>还车门店：{{ sub.returnStoreName || '待确认' }}</view>
          <view>库存状态：{{ enterpriseRentalStatusLabel('inventory', sub.inventoryStatus) }}</view>
          <button class="action" v-if="sub.canFulfill === true" :disabled="busy || recording" @tap="fulfill(item, sub)">完成履约</button>
          <GuaranteeEvidence :sub="sub" :busy="busy || recording" @pending="recording = $event" :format-time="formatTime" :refresh="() => run(() => readDetail(item.id))" />
        </view>
      </template>
    </view>
    <button class="action" v-if="items.length < total" :disabled="busy || recording" @tap="load(page + 1)">加载更多订单</button>
  </view>
</template>

<script setup>
import GuaranteeEvidence from './GuaranteeEvidence.vue'
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import { enterpriseRentalStatusLabel } from '../../utils/enterprise-rental-labels.mjs'

const base = '/ops/v1/enterprise-master-orders'
const items = ref([])
const selected = ref(null)
const total = ref(0)
const page = ref(1)
const busy = ref(false)
const recording = ref(false)
const error = ref('')

function formatTime(value) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return '暂无记录'
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}

async function run(action) {
  if (recording.value || busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
}

function load(nextPage) {
  return run(async () => {
    if (nextPage === 1) {
      items.value = []
      total.value = 0
      selected.value = null
    }
    const result = await request(base, { data: { page: nextPage, pageSize: 20 } })
    items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
    total.value = result.total
    page.value = result.page
  })
}

async function readDetail(id) {
  const detail = await request(base + '/' + encodeURIComponent(id))
  items.value = items.value.map(item => item.id === id ? detail : item)
  selected.value = detail
}

function toggle(item) {
  return run(async () => {
    const previous = selected.value?.id
    selected.value = null
    if (previous !== item.id) await readDetail(item.id)
  })
}

function fulfill(item, sub) {
  return run(async () => {
    if (sub.canFulfill !== true) return
    const confirmed = await new Promise(resolve => uni.showModal({
      title: '确认完成履约',
      content: '确认子订单 ' + sub.subOrderNo + ' 已在还车门店完成履约？',
      success: result => resolve(result.confirm),
      fail: () => resolve(false),
    }))
    if (!confirmed) return
    const latest = await request(base + '/' + encodeURIComponent(item.id))
    if (!latest.subOrders.some(row => row.id === sub.id && row.canFulfill === true)) {
      items.value = items.value.map(row => row.id === item.id ? latest : row)
      selected.value = latest
      uni.showToast({ title: '当前子订单暂不可履约', icon: 'none' })
      return
    }
    selected.value = null
    await request('/ops/v1/enterprise-sub-orders/' + encodeURIComponent(sub.id) + '/fulfill', { method: 'POST', data: {} })
    uni.showToast({ title: '已完成履约', icon: 'success' })
    await readDetail(item.id)
  })
}

onShow(() => load(1))
</script>

<style scoped>
.screen { font-variant-numeric: tabular-nums; }
.direction-b-screen .action { margin-top: 16rpx; }
.direction-b-screen .refresh-action { margin: 0 0 24rpx; }
.sub-order {
  margin-top: 20rpx;
  padding: 20rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
}
</style>
