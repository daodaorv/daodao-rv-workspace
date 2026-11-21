<template>
  <scroll-view scroll-y class="page">
    <view v-if="order" class="panel hero">
      <view class="title-row"><text class="title">{{ order.masterOrderNo }}</text><text class="status">{{ enterpriseRentalStatusLabel('master', order.status) }}</text></view>
      <view class="amount">¥{{ yuan(order.actualAmount) }}</view>
      <text class="muted">创建于 {{ formatDate(order.createdAt) }}</text>
      <button v-if="canPay" class="primary-btn" :loading="paying" @tap="payByWallet">余额支付</button>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">订单金额</view>
      <view class="row"><text>报价金额</text><text>¥{{ yuan(order.totalAmount) }}</text></view>
      <view class="row"><text>最终应收</text><text>¥{{ yuan(order.actualAmount) }}</text></view>
      <view class="row"><text>已支付</text><text>¥{{ yuan(order.paidAmount) }}</text></view>
      <view class="row"><text>保证金</text><text>¥{{ yuan(order.guaranteeAmount) }}</text></view>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">租赁子订单</view>
      <view v-for="item in order.subOrders" :key="item.id" class="sub-order">
        <view class="row"><text>{{ item.subOrderNo }}</text><text>{{ enterpriseRentalStatusLabel('subOrder', item.status) }}</text></view>
        <view class="row muted"><text>库存：{{ enterpriseRentalStatusLabel('inventory', item.inventoryStatus) }}</text><text>¥{{ yuan(item.actualAmount || item.quoteAmount) }}</text></view>
      </view>
      <view v-if="!order.subOrders.length" class="muted">暂无子订单</view>
    </view>
    <view v-if="order" class="panel">
      <view class="section-title">保证金记录</view>
      <view v-for="item in order.guaranteeLedgers" :key="item.id" class="row">
        <text>{{ enterpriseGuaranteeTypeLabel(item.guaranteeType) }}</text><text>{{ enterpriseRentalStatusLabel('guarantee', item.status) }} ¥{{ yuan(item.amount) }}</text>
      </view>
      <view v-if="!order.guaranteeLedgers.length" class="muted">暂无保证金记录</view>
    </view>
    <view v-if="order?.invoices?.length" class="panel">
      <view class="section-title">发票</view>
      <view v-for="invoice in order.invoices" :key="invoice.id" class="row"><text>{{ invoice.invoiceNo }}</text><text>¥{{ yuan(invoice.amount) }} · {{ enterpriseRentalStatusLabel('invoice', invoice.status) }}</text></view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getEnterpriseMasterOrderDetail, payEnterpriseMasterOrderByWallet, type EnterpriseMasterOrderRecord } from '@/api/enterprise'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../../mobile-admin/utils/enterprise-rental-labels.mjs'
import { isLoggedIn, requireLogin, buildRedirectUrl } from '@/utils/auth'

const order = ref<EnterpriseMasterOrderRecord | null>(null)
const paying = ref(false)
const orderId = ref('')
const canPay = computed(() => !!order.value && ['quoted', 'pending_payment'].includes(order.value.status) && order.value.actualAmount > order.value.paidAmount)
const yuan = (cents: number) => (Number(cents || 0) / 100).toFixed(2)
const formatDate = (value: string) => new Date(value).toLocaleString()

async function load() {
  if (!isLoggedIn() || !orderId.value) return
  try { order.value = (await getEnterpriseMasterOrderDetail(orderId.value)).data } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '订单加载失败', icon: 'none' }) }
}
async function payByWallet() {
  if (!order.value || paying.value) return
  const password = await new Promise<string>((resolve) => uni.showModal({ title: '输入支付密码', editable: true, placeholderText: '请输入6位数字支付密码', success: result => resolve(result.confirm ? String(result.content || '').trim() : '') }))
  if (!/^\d{6}$/.test(password)) { if (password) uni.showToast({ title: '请输入6位数字支付密码', icon: 'none' }); return }
  paying.value = true
  try { await payEnterpriseMasterOrderByWallet(order.value.id, password); uni.showToast({ title: '支付成功', icon: 'success' }); await load() } catch (error) { uni.showToast({ title: error instanceof Error ? error.message : '支付失败', icon: 'none' }) } finally { paying.value = false }
}
onLoad((query) => { orderId.value = String(query?.id || ''); if (!requireLogin(buildRedirectUrl(`/pages/business/enterprise/detail?id=${orderId.value}`))) return; load() })
</script>

<style scoped>
.page{min-height:100vh;background:#f6f7f9;padding:24rpx;box-sizing:border-box}.panel{background:#fff;border-radius:20rpx;padding:28rpx;margin-bottom:20rpx}.hero{background:linear-gradient(135deg,#243b53,#486581);color:#fff}.title-row,.row{display:flex;justify-content:space-between;align-items:center;gap:16rpx}.title{font-size:32rpx;font-weight:700}.status{font-size:24rpx}.amount{font-size:56rpx;font-weight:700;margin:28rpx 0 8rpx}.muted{color:#829ab1;font-size:24rpx}.hero .muted{color:#d9e2ec}.section-title{font-size:30rpx;font-weight:700;margin-bottom:20rpx}.row{padding:16rpx 0;font-size:28rpx}.sub-order{border-top:1rpx solid #e4e7eb;padding:12rpx 0}.primary-btn{margin-top:24rpx;background:#ff9f29;color:#fff}.status{color:#ffcf80}
</style>
