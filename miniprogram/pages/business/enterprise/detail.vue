<template>
  <scroll-view scroll-y class="page">
    <view v-if="quoteExpired" class="panel">
      <text class="muted">{{ refreshing ? '报价已变更，正在刷新订单' : '报价已变更，刷新失败，请重试' }}</text>
      <button v-if="!refreshing" class="primary-btn" @tap="retryQuote">重试刷新报价</button>
    </view>
    <view v-if="order" class="panel">
      <view class="title-row"><text class="title">{{ order.masterOrderNo }}</text><text class="status">{{ enterpriseRentalStatusLabel('master', order.status) }}</text></view>
      <view class="amount">{{ yuan(order.actualAmount) }}</view>
      <text class="muted">创建于 {{ formatDate(order.createdAt) }}</text>
      <button v-if="canPay" class="primary-btn" :loading="paying" @tap="payByWallet">余额支付</button>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">订单金额</view>
      <view class="row"><text>报价金额</text><text>{{ yuan(order.totalAmount) }}</text></view>
      <view class="row"><text>最终应收</text><text>{{ yuan(order.actualAmount) }}</text></view>
      <view class="row"><text>已支付</text><text>{{ yuan(order.paidAmount) }}</text></view>
      <view class="row"><text>保证金</text><text>{{ yuan(order.guaranteeAmount) }}</text></view>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">租赁子订单</view>
      <view v-for="item in order.subOrders" :key="item.id" class="sub-order">
        <view class="row"><text>{{ item.subOrderNo }}</text><text>{{ enterpriseRentalStatusLabel('subOrder', item.status) }}</text></view>
        <view class="row muted"><text>库存：{{ enterpriseRentalStatusLabel('inventory', item.inventoryStatus) }}</text><text>{{ yuan(item.actualAmount || item.quoteAmount) }}</text></view>
      </view>
      <view v-if="!order.subOrders.length" class="muted">暂无子订单</view>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">保证金记录</view>
      <view v-for="item in order.guaranteeLedgers" :key="item.id" class="row">
        <text>{{ enterpriseGuaranteeTypeLabel(item.guaranteeType) }}</text><text>{{ enterpriseRentalStatusLabel('guarantee', item.status) }} {{ yuan(item.amount) }}</text>
      </view>
      <view v-if="!order.guaranteeLedgers.length" class="muted">暂无保证金记录</view>
    </view>
    <view v-if="order?.invoices?.length" class="panel">
      <view class="section-title">发票</view>
      <view v-for="invoice in order.invoices" :key="invoice.id" class="row"><text>{{ invoice.invoiceNo }}</text><text>{{ yuan(invoice.amount) }} · {{ enterpriseRentalStatusLabel('invoice', invoice.status) }}</text></view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { getEnterpriseMasterOrderDetail, payEnterpriseMasterOrderByWallet, type EnterpriseMasterOrderRecord } from '@/api/enterprise'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../../mobile-admin/utils/enterprise-rental-labels.mjs'
import { isLoggedIn, requireLogin, buildRedirectUrl } from '@/utils/auth'

const order = ref<EnterpriseMasterOrderRecord | null>(null)
const paying = ref(false)
let pageVersion = 0
const orderId = ref('')
const quoteExpired = ref(false)
const refreshing = ref(false)
let revision = 0
const canPay = computed(() => !quoteExpired.value && !!order.value && order.value.canPay !== false && ['quoted', 'pending_payment'].includes(order.value.status) && order.value.actualAmount > order.value.paidAmount)
const yuan = (cents: number) => Number.isFinite(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'
const formatDate = (value: string) => new Date(value).toLocaleString()

async function load() {
  const id = orderId.value
  if (!isLoggedIn() || !id) return
  const request = ++revision
  const current = () => request === revision && orderId.value === id
  refreshing.value = true
  try {
    const { data } = await getEnterpriseMasterOrderDetail(id)
    if (!current()) return
    if (data?.id !== id || !Number.isSafeInteger(data.actualAmount)) throw new Error('订单信息异常，请刷新重试')
    order.value = data
    if (quoteExpired.value) {
      quoteExpired.value = false
      uni.showToast({ title: '报价已更新，请重新确认', icon: 'none' })
    }
  } catch (error) {
    if (current()) uni.showToast({ title: error instanceof Error ? error.message : '订单加载失败', icon: 'none' })
  } finally {
    if (current()) refreshing.value = false
  }
}
async function retryQuote() {
  if (quoteExpired.value && !refreshing.value) await load()
}
async function payByWallet() {
  if (!order.value || !canPay.value || paying.value) return
  const { id, actualAmount: confirmedAmount } = order.value
  const snapshot = revision
  const current = () => snapshot === revision && orderId.value === id && order.value?.id === id
  if (!id || id !== orderId.value || !Number.isSafeInteger(confirmedAmount) || confirmedAmount <= 0) {
    uni.showToast({ title: '订单信息异常，请刷新后重试', icon: 'none' })
    return
  }
  const page = pageVersion
  paying.value = true
  try {
    const password = await new Promise<string>((resolve) => uni.showModal({
      title: '确认支付' + yuan(confirmedAmount), editable: true, placeholderText: '请输入6位数字支付密码',
      success: result => resolve(result.confirm ? String(result.content || '').trim() : ''), fail: () => resolve('')
    }))
    if (!current()) return
    if (!/^\d{6}$/.test(password)) {
      if (password) uni.showToast({ title: '请输入6位数字支付密码', icon: 'none' })
      return
    }
    await payEnterpriseMasterOrderByWallet(id, password, confirmedAmount)
    if (!current()) return
    uni.showToast({ title: '支付成功', icon: 'success' })
    await load()
  } catch (error) {
    if (!current()) return
    if ((error as { raw?: { errorCode?: string } } | null)?.raw?.errorCode === 'ENTERPRISE_QUOTE_CHANGED') {
      quoteExpired.value = true
      order.value = null
      await load()
      return
    }
    uni.showToast({ title: error instanceof Error ? error.message : '支付失败', icon: 'none' })
  } finally {
    if (page === pageVersion) paying.value = false
  }
}
onLoad((query) => {
  revision++
  orderId.value = String(query?.id || '')
  order.value = null
  quoteExpired.value = false
  refreshing.value = false
  pageVersion++
  paying.value = false
  if (!requireLogin(buildRedirectUrl(`/pages/business/enterprise/detail?id=${orderId.value}`))) return
  load()
})
onUnload(() => { revision++ })
</script>

<style scoped>
.page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 24rpx;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.panel {
  margin-bottom: 24rpx;
  padding: 28rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.title-row, .row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx 16rpx;
}

.title, .section-title {
  color: var(--dd-nav);
  font-size: 32rpx;
  font-weight: 700;
}

.status {
  padding: 4rpx 12rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-100);
  color: var(--dd-nav);
  font-size: 24rpx;
}

.amount {
  margin: 24rpx 0 8rpx;
  color: var(--dd-action-primary);
  font-size: 56rpx;
  font-weight: 700;
}

.muted { color: var(--dd-text-secondary); font-size: 24rpx; }
.section-title { margin-bottom: 16rpx; }
.row { padding: 16rpx 0; }
.sub-order { border-top: 1rpx solid var(--dd-line-soft); }

.primary-btn {
  min-height: 88rpx;
  margin-top: 24rpx;
  border-radius: var(--dd-radius);
  background: var(--dd-action-primary);
  color: var(--dd-surface);
}
.primary-btn::after { border: 0; }
</style>
