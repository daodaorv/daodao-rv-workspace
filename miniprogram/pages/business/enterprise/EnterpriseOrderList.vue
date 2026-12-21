<template>
  <view class="orders">
    <view v-if="!loadPage" class="panel">企业订单列表暂不可用</view>
    <view v-else-if="error" class="panel" role="alert">
      <text>{{ error }}</text>
      <button class="action" @tap="load(attemptedPage)">重试</button>
    </view>
    <view v-else-if="loading" class="panel">正在加载企业订单</view>
    <view v-else-if="!items.length" class="panel">暂无企业订单</view>
    <template v-else>
      <view v-for="item in items" :key="item.id" class="panel">
        <view class="title">{{ item.masterOrderNo }}</view>
        <view>{{ status('master', item.status) }} · {{ status('payment', item.paymentStatus) }}</view>
        <view v-if="item.enterpriseRequest">{{ item.enterpriseRequest.companyName }} · {{ item.enterpriseRequest.requestNo }}</view>
        <view>应收 {{ yuan(item.actualAmount) }} · 已支付 {{ yuan(item.paidAmount) }}</view>
        <view>子订单 {{ item.subOrderCount }} 个 · {{ dateLabel(item.createdAt) }}</view>
        <button class="action" @tap="openDetail(item.id)">查看详情</button>
      </view>
    </template>
    <view v-if="loadPage && !loading && !error && (total > pageSize || page > 1)" class="pager">
      <button class="action" :disabled="page <= 1" @tap="load(page - 1)">上一页</button>
      <text>第 {{ page }} 页 · 共 {{ total }} 单</text>
      <button class="action" :disabled="page * pageSize >= total" @tap="load(page + 1)">下一页</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { enterpriseRentalStatusLabel as status } from '../../../../mobile-admin/utils/enterprise-rental-labels.mjs'

interface OrderRow {
  id: string
  masterOrderNo: string
  status: string
  paymentStatus: string
  actualAmount: number
  paidAmount: number
  createdAt: string
  enterpriseRequest: { companyName: string; requestNo: string } | null
  subOrderCount: number
}

interface OrderPage {
  items: OrderRow[]
  total: number
  page: number
  pageSize: number
}

const props = defineProps<{ loadPage?: (query: { page: number; pageSize: number }) => Promise<OrderPage> }>()
const items = ref<OrderRow[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const attemptedPage = ref(1)
let requestVersion = 0
const yuan = (cents: number) => Number.isSafeInteger(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'
function dateLabel(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : '时间待核查'
}

async function load(next: number) {
  if (!props.loadPage) return
  const version = ++requestVersion
  attemptedPage.value = next
  loading.value = true
  error.value = ''
  try {
    const result = await props.loadPage({ page: next, pageSize: pageSize.value })
    if (version !== requestVersion) return
    items.value = result.items
    total.value = result.total
    page.value = result.page
    pageSize.value = result.pageSize
  } catch {
    if (version === requestVersion) error.value = '企业订单加载失败，请重试'
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

function openDetail(id: string) {
  uni.navigateTo({ url: `/pages/business/enterprise/detail?id=${encodeURIComponent(id)}` })
}

defineExpose({ refresh: () => load(page.value) })
onMounted(() => { void load(1) })
</script>

<style scoped>
.orders { padding: 0 24rpx 24rpx; color: var(--dd-ink); }
.panel { margin-bottom: 20rpx; padding: 24rpx; line-height: 1.5; border: 1rpx solid var(--dd-line); border-radius: var(--dd-radius-lg); background: var(--dd-surface); }
.title { color: var(--dd-nav); font-weight: 700; }
.pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12rpx; }
.action { min-height: 80rpx; margin: 12rpx 0 0; color: var(--dd-nav); background: var(--dd-surface); font-size: var(--dd-mini-body); }
.action[disabled] { color: var(--dd-text-muted); }
</style>
