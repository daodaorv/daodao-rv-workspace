<template>
  <scroll-view scroll-y class="page">
    <view v-if="loading && !order" class="panel">正在加载订单详情</view>
    <view v-if="loadError" class="panel" role="alert">
      <text>{{ loadError }}</text>
      <button v-if="orderId" class="retry-btn" :disabled="loading || paying" @tap="load">重试</button>
    </view>
    <view v-if="order" class="panel">
      <view class="title-row"><text class="title">{{ order.masterOrderNo }}</text><text class="status">{{ enterpriseRentalStatusLabel('master', order.status) }}</text></view>
      <view class="amount">{{ yuan(order.actualAmount) }}</view>
      <text class="muted">创建于 {{ formatDate(order.createdAt) }}</text>
      <view class="muted">支付状态：{{ enterpriseRentalStatusLabel('payment', order.paymentStatus) }}</view>
      <button v-if="canPay" class="primary-btn" :loading="paying" :disabled="paying || loading || !!loadError" @tap="payByWallet">余额支付</button>
      <view v-else-if="order.paymentStatus === 'proof_pending'" class="muted">对公凭证待审核，余额支付已暂停</view>
      <view v-else-if="order.canPay === undefined && order.paymentStatus !== 'paid'" class="muted">暂无法核实余额支付资格</view>
    </view>
    <view v-if="paymentReceipt" class="panel" role="status">{{ paymentReceipt }}</view>
    <view v-if="order?.settlementMethod === 'offline_bank_transfer'" class="panel">
      <EnterpriseTransferProofFlow :key="order.id" :order-id="order.id" :can-submit="order.canSubmitProof === true" :proofs="order.transferProofs || []" :upload-proof="uploadEnterpriseTransferProof" :submit-proof="submitEnterpriseTransferProof" @refresh="load" />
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
        <view class="row muted"><text>库存：{{ enterpriseRentalStatusLabel('inventory', item.inventoryStatus) }}</text><text>{{ item.isFree === true ? '免费' : item.quoteAmount > 0 ? yuan(item.quoteAmount) : '待报价' }}</text></view>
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
import { onLoad } from '@dcloudio/uni-app'
import { getEnterpriseMasterOrderDetail, payEnterpriseMasterOrderByWallet, uploadEnterpriseTransferProof, submitEnterpriseTransferProof, type EnterpriseMasterOrderRecord } from '@/api/enterprise'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../../mobile-admin/utils/enterprise-rental-labels.mjs'
import { isLoggedIn, requireLogin, buildRedirectUrl, getCurrentUser } from '@/utils/auth'
import EnterpriseTransferProofFlow from './EnterpriseTransferProofFlow.vue'

type OrderDetailView = Omit<EnterpriseMasterOrderRecord, 'subOrders'> & {
  canPay?: boolean
  canSubmitProof?: boolean
  settlementMethod?: string | null
  subOrders: (EnterpriseMasterOrderRecord['subOrders'][number] & { isFree?: boolean })[]
  transferProofs?: { id: string; reviewStatus: string; remark?: string | null; reviewRemark?: string | null }[]
}
const order = ref<OrderDetailView | null>(null)
const paying = ref(false)
const loading = ref(false)
const loadError = ref('')
const paymentReceipt = ref('')
const orderId = ref('')
const canPay = computed(() => order.value?.canPay === true && !['proof_pending', 'paid'].includes(order.value.paymentStatus))
const yuan = (cents: number) => Number.isFinite(cents) ? `¥${(cents / 100).toFixed(2)}` : '待核查'
const formatDate = (value: string) => new Date(value).toLocaleString()

async function load() {
  if (!orderId.value) {
    loadError.value = '缺少企业订单编号'
    return
  }
  if (!isLoggedIn() || loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    order.value = (await getEnterpriseMasterOrderDetail(orderId.value)).data
  } catch (error) {
    order.value = null
    loadError.value = errorMessage(error, '订单加载失败，请重试')
  } finally {
    loading.value = false
  }
}

function errorMessage(error: unknown, fallback: string) {
  const statusCode = (error as { statusCode?: number } | null)?.statusCode
  if (statusCode === 403) return '您无权操作该企业订单'
  if (statusCode === 404) return '企业订单不存在或已不可用'
  if (statusCode === 409) return '订单状态已变化，请查看最新详情'
  return error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : fallback
}
async function payByWallet() {
  if (!order.value || !canPay.value || paying.value || loading.value || loadError.value) return
  const id = order.value.id
  const accountId = getCurrentUser()?.id
  paying.value = true
  try {
    const password = await new Promise<string | null>((resolve) => uni.showModal({
      title: '输入支付密码',
      editable: true,
      placeholderText: '请输入6位数字支付密码',
      success: result => resolve(result.confirm ? String(result.content || '').trim() : null),
      fail: () => resolve(null)
    }))
    if (password === null || !isLoggedIn() || accountId !== getCurrentUser()?.id) return
    if (!canPay.value || order.value?.id !== id || loading.value || loadError.value) return
    if (!/^\d{6}$/.test(password)) {
      uni.showToast({ title: '请输入6位数字支付密码', icon: 'none' })
      return
    }
    const { data } = await payEnterpriseMasterOrderByWallet(id, password)
    if (accountId !== getCurrentUser()?.id) return
    paymentReceipt.value = Number.isFinite(data.amount) ? `余额支付成功，已支付 ¥${data.amount.toFixed(2)}` : '余额支付成功'
    await load()
  } catch (error) {
    uni.showToast({ title: errorMessage(error, '余额支付失败，请重试'), icon: 'none' })
    if ([403, 404, 409].includes((error as { statusCode?: number } | null)?.statusCode ?? 0)) await load()
  } finally {
    paying.value = false
  }
}
onLoad((query) => {
  orderId.value = String(query?.id || '')
  if (!requireLogin(buildRedirectUrl('/pages/business/enterprise/detail', { id: orderId.value }))) return
  void load()
})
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
.retry-btn { margin-top: 16rpx; background: var(--dd-surface); color: var(--dd-nav); }
</style>
