<template>
  <view class="screen direction-b-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="detailId">
      <view class="toolbar">
        <button class="action" :disabled="busy || pendingQuote" @tap="showList">返回主订单列表</button>
        <button class="action" :disabled="busy || pendingQuote" @tap="load()">刷新详情</button>
      </view>
      <view v-if="quoteRefreshPending && !busy" class="error" role="alert">
        报价已保存，当前详情尚未刷新。请点击「刷新详情」重试。
      </view>
      <template v-if="detail">
        <view class="card">
          <view class="section-title">{{ detail.masterOrderNo }}</view>
          <view>{{ detail.enterpriseRequest?.companyName || '企业订单' }}<text v-if="detail.enterpriseRequest"> · {{ detail.enterpriseRequest.requestNo }}</text></view>
          <view>{{ status('master', detail.status) }} · {{ status('payment', detail.paymentStatus) }}</view>
          <view>应收 {{ money(detail.actualAmount) }} · 已收 {{ money(detail.paidAmount) }}</view>
          <view>合同：{{ status('contract', detail.contractStatus) }} · 授信：{{ status('credit', detail.creditStatus) }}</view>
        </view>
        <view v-if="detail.transferProofs?.length" class="card">
          <view class="section-title">对公转账凭证</view>
          <view v-for="proof in detail.transferProofs" :key="proof.id" class="row">
            <view>{{ proofReviewStatusLabel(proof.reviewStatus) }}</view>
            <view v-if="proof.remark">提交备注：{{ proof.remark }}</view>
            <view v-if="proof.reviewRemark">审核意见：{{ proof.reviewRemark }}</view>
          </view>
        </view>
        <view class="card">
          <view class="section-title">子订单</view>
          <view v-if="!detail.subOrders.length">暂无子订单</view>
          <view v-for="sub in detail.subOrders" :key="sub.id" class="row">
            <view>{{ sub.subOrderNo }} · {{ status('subOrder', sub.status) }}</view>
            <view>{{ sub.vehicle?.name || '待分配车辆' }} {{ sub.vehicle?.licensePlate || '' }} · {{ status('inventory', sub.inventoryStatus) }}</view>
            <view>报价 {{ sub.isFree === true ? '免费' : sub.quoteAmount > 0 ? money(sub.quoteAmount) : '待报价' }} · 应收 {{ money(sub.actualAmount) }}</view>
            <EnterpriseSubOrderQuote :sub-order-id="sub.id" :requote="saveDetailQuote" :disabled="busy || pendingQuote || quoteRefreshPending" :locked="['proof_pending', 'paid'].includes(detail.paymentStatus)" />
          </view>
        </view>
        <view class="card">
          <view class="section-title">共享保证金</view>
          <view v-if="hasPendingGuarantee" class="support">后台余额支付未开放</view>
          <view v-if="!detail.guaranteeLedgers.length">暂无保证金台账</view>
          <view v-for="row in detail.guaranteeLedgers" :key="row.id" class="row">
            <view>{{ guaranteeType(row.guaranteeType) }} · {{ status('guarantee', row.status) }}</view>
            <view>{{ row.guaranteeNo }}</view>
            <view>应收 {{ money(row.amount) }} · 冻结 {{ money(row.frozenAmount) }}</view>
            <view>扣减 {{ money(row.deductedAmount) }} · 释放 {{ money(row.releasedAmount) }}</view>
          </view>
        </view>
        <view class="card">
          <view class="section-title">发票 · {{ status('invoice', detail.invoiceStatus) }}</view>
          <view class="support">后台开票未开放</view>
          <view>最近发票（最多 10 条）</view>
          <view v-if="!detail.invoices.length">暂无开票记录</view>
          <view v-for="invoice in detail.invoices" :key="invoice.id" class="row">
            {{ invoice.invoiceNo }} · {{ status('invoice', invoice.status) }} · {{ money(invoice.amount) }}
          </view>
        </view>
      </template>
    </template>
    <template v-else>
      <view class="card search">
        <picker :range="enterpriseMasterStatusOptions" range-key="label" :value="statusIndex" :disabled="busy" @change="filterStatus"><view>{{ enterpriseMasterStatusOptions[statusIndex].label }} ▾</view></picker>
        <input v-model="keyword" maxlength="80" placeholder="输入主订单号" confirm-type="search" @confirm="submitSearch" />
        <button class="action action-primary" :disabled="busy" @tap="submitSearch">查询</button>
        <button class="action" :disabled="busy" @tap="resetSearch">清除条件</button>
      </view>
      <view v-if="!busy && !error && !items.length">暂无企业主订单</view>
      <view v-for="item in items" :key="item.id" class="card">
        <view class="section-title">{{ item.masterOrderNo }}</view>
        <view>{{ item.enterpriseRequest?.companyName || '企业订单' }} · {{ status('master', item.status) }}</view>
        <view>应收 {{ money(item.actualAmount) }} · 已收 {{ money(item.paidAmount) }}</view>
        <view>共享保证金 {{ money(item.guaranteeAmount) }} · 子订单 {{ item._count.subOrders }} 个</view>
        <button class="action" :disabled="busy" @tap="openDetail(item.id)">查看详情</button>
      </view>
      <button class="action" v-if="items.length < total" :disabled="busy" @tap="load(page + 1)">加载更多订单</button>
    </template>
    <view v-if="busy">正在加载</view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { enterpriseGuaranteeTypeLabel as guaranteeType, enterpriseRentalStatusLabel as status, enterpriseMasterStatusOptions } from '../../utils/enterprise-rental-labels.mjs'
import { requoteEnterpriseSubOrder } from '../../utils/enterprise-orders.js'
import EnterpriseSubOrderQuote from './EnterpriseSubOrderQuote.vue'
import { proofReviewStatusLabel } from '../../../shared/ui/enterprise-proof-review.ts'

const base = '/ops/v1/enterprise-bookings/master-orders'
const items = ref([])
const detailId = ref('')
const detail = ref(null)
const hasPendingGuarantee = computed(() => detail.value?.guaranteeLedgers.some(row => row.status === 'pending'))
const keyword = ref('')
const search = ref('')
const statusIndex = ref(0)
function filterStatus(event) {
  statusIndex.value = Number(event.detail.value)
  return submitSearch()
}
function submitSearch() {
  search.value = keyword.value.trim()
  return load(1)
}
function resetSearch() {
  keyword.value = ''; statusIndex.value = 0
  return submitSearch()
}
const total = ref(0)
const page = ref(1)
const busy = ref(false)
const pendingQuote = ref(false)
const quoteRefreshPending = ref(false)
let reloadAfterQuote = false
const error = ref('')
const money = cents => Number.isSafeInteger(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'

let revision = 0
let displayedAccount

function clearResults() {
  items.value = []
  total.value = 0
  page.value = 1
  detail.value = null
  quoteRefreshPending.value = false
}

async function saveDetailQuote(id, amount, confirmed, isFree) {
  if (busy.value || pendingQuote.value || quoteRefreshPending.value || !detailId.value || !requireSession()) return
  const account = getSessionAccountId()
  const version = revision
  pendingQuote.value = true
  try {
    await requoteEnterpriseSubOrder(id, amount, confirmed, isFree)
    if (version === revision && account === getSessionAccountId()) quoteRefreshPending.value = true
    reloadAfterQuote = true
  } finally {
    pendingQuote.value = false
    const refresh = reloadAfterQuote
    reloadAfterQuote = false
    if (version === revision && (refresh || account !== getSessionAccountId())) await load()
  }
}

async function load(nextPage = 1) {
  if (pendingQuote.value) {
    reloadAfterQuote = true
    if (displayedAccount !== undefined && displayedAccount !== getSessionAccountId()) clearResults()
    return
  }
  const version = ++revision
  const account = getSessionAccountId()
  if (displayedAccount !== undefined && displayedAccount !== account) {
    detailId.value = ''
    statusIndex.value = 0
    keyword.value = search.value = ''
    clearResults()
  }
  displayedAccount = account
  if (nextPage === 1 && !detailId.value) clearResults()
  if (!requireSession()) {
    clearResults()
    busy.value = false
    return
  }
  busy.value = true
  error.value = ''
  try {
    const id = detailId.value
    const query = search.value
    const result = id ? await request(`${base}/${encodeURIComponent(id)}`)
      : await request(base, { data: { keyword: query, ...(statusIndex.value ? { status: enterpriseMasterStatusOptions[statusIndex.value].value } : {}), page: nextPage, pageSize: 20 } })
    if (version !== revision || account !== getSessionAccountId()) return
    if (id) {
      detail.value = result
      quoteRefreshPending.value = false
    } else {
      items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
      total.value = result.total
      page.value = result.page
      search.value = query
    }
  } catch (cause) {
    if (version !== revision || account !== getSessionAccountId()) return
    if ([401, 403].includes(cause.statusCode)) clearResults()
    if (!quoteRefreshPending.value) error.value = cause.message || '查询失败，请重试'
  } finally {
    if (version === revision) busy.value = false
  }
}

function openDetail(id) {
  detailId.value = id
  return load()
}

function showList() {
  if (pendingQuote.value) return
  detailId.value = ''
  detail.value = null
  return load()
}

onLoad(options => {
  detailId.value = typeof options?.id === 'string' ? options.id : ''
})
onShow(() => load())
onUnload(() => { revision++ })
</script>

<style scoped>
.toolbar, .search { display: flex; flex-wrap: wrap; align-items: center; gap: 12rpx; margin-bottom: 24rpx; }
.search input {
  box-sizing: border-box;
  flex: 1 1 100%;
  min-height: 96rpx;
  padding: 20rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}
.search input:focus { border-color: var(--dd-action-primary); }
.card:not(.search) .action { margin-top: 16rpx; }
.row { border-top: 1rpx solid var(--dd-line-soft); margin-top: 12rpx; padding-top: 12rpx; }
.error { margin-bottom: 12rpx; }
</style>
