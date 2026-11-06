<template>
  <view class="page">
    <view class="header"><text class="title">企业租赁订单</text><button size="mini" @click="load">刷新</button></view>
    <view v-if="error" class="notice">{{ error }}</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="row"><text class="order-no">{{ item.masterOrderNo }}</text><text>{{ item.status }}</text></view>
      <text class="meta">应收 ¥{{ (item.actualAmount / 100).toFixed(2) }} · 已收 ¥{{ (item.paidAmount / 100).toFixed(2) }}</text>
      <text class="meta">子订单 {{ item.subOrders?.length || 0 }} 个 · 保证金 ¥{{ (item.guaranteeAmount / 100).toFixed(2) }}</text>
      <button size="mini" @click="toggle(item.id)">{{ selected?.id === item.id ? '收起详情' : '查看详情' }}</button>
      <view v-if="selected?.id === item.id" class="detail">
        <text class="meta">合同：{{ selected.contractStatus }} · 支付：{{ selected.paymentStatus }} · 发票：{{ selected.invoiceStatus }}</text>
        <button size="mini" @click="payPendingGuarantees">余额支付待处理保证金</button>
        <button size="mini" @click="issueInvoice">生成统一发票</button>
        <view v-for="sub in selected.subOrders" :key="sub.id" class="detail-row"><text>{{ sub.subOrderNo }}</text><text>{{ sub.status }} / {{ sub.inventoryStatus }}</text><button v-if="sub.inventoryStatus === 'confirmed' && !['fulfilled','cancelled','refunded'].includes(sub.status)" size="mini" @click="fulfill(sub.id)">完成履约</button></view>
        <view v-for="guarantee in selected.guaranteeLedgers" :key="guarantee.id" class="detail-row"><text>{{ guarantee.guaranteeType === 'vehicle' ? '车辆保证金' : '违章保证金' }}</text><text>{{ guarantee.status }} ¥{{ (guarantee.amount / 100).toFixed(2) }}</text></view>
      </view>
    </view>
    <view v-if="!loading && !items.length" class="empty">暂无企业主订单</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { createEnterpriseInvoice, fulfillEnterpriseSubOrder, getEnterpriseMasterOrder, listEnterpriseMasterOrders, payEnterpriseGuarantee } from '../../utils/enterprise-orders-api.mjs'
const items = ref([])
const loading = ref(false)
const error = ref('')
const selected = ref(null)
async function load() {
  loading.value = true; error.value = ''
  try { const result = await listEnterpriseMasterOrders({ page: 1, pageSize: 50 }); items.value = result?.items || result?.data?.items || [] }
  catch (err) { error.value = err?.message || '加载失败' }
  finally { loading.value = false }
}
async function toggle(id) {
  if (selected.value?.id === id) { selected.value = null; return }
  try { selected.value = await getEnterpriseMasterOrder(id) } catch (err) { error.value = err?.message || '详情加载失败' }
}
async function payPendingGuarantees() {
  if (!selected.value) return
  try { for (const row of selected.value.guaranteeLedgers.filter((item) => item.status === 'pending')) await payEnterpriseGuarantee(row.id); selected.value = await getEnterpriseMasterOrder(selected.value.id) } catch (err) { error.value = err?.message || '保证金操作失败' }
}
async function issueInvoice() {
  if (!selected.value) return
  try { await createEnterpriseInvoice(selected.value.id); selected.value = await getEnterpriseMasterOrder(selected.value.id) } catch (err) { error.value = err?.message || '发票操作失败' }
}
async function fulfill(id) {
  try { await fulfillEnterpriseSubOrder(id); if (selected.value) selected.value = await getEnterpriseMasterOrder(selected.value.id) } catch (err) { error.value = err?.message || '履约操作失败' }
}
load()
</script>

<style scoped>
.page{padding:24rpx;background:#f8fafc;min-height:100vh}.header,.row,.detail-row{display:flex;justify-content:space-between;align-items:center}.title{font-size:36rpx;font-weight:700}.card{margin-top:20rpx;padding:24rpx;background:#fff;border-radius:18rpx;display:flex;gap:12rpx;flex-direction:column}.order-no{font-weight:600}.meta,.notice,.empty{color:#64748b;font-size:26rpx}.notice{padding:20rpx;background:#fee2e2;color:#b91c1c;border-radius:12rpx}.detail{padding-top:12rpx;border-top:1rpx solid #e2e8f0;display:flex;gap:12rpx;flex-direction:column}.detail-row{padding:8rpx 0;font-size:25rpx}
</style>
