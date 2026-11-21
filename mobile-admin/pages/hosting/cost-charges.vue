<template>
  <view class="page">
    <view class="header"><text class="title">托管成本收款</text><button size="mini" @click="load">刷新</button></view>
    <view class="filters"><button v-for="item in statuses" :key="item.value" size="mini" :type="status === item.value ? 'primary' : 'default'" @click="status = item.value; load()">{{ item.label }}</button></view>
    <view v-if="error" class="notice">{{ error }}</view>
    <view v-for="item in items" :key="item.id" class="card">
      <view class="row"><text class="charge-no">{{ item.chargeNo }}</text><text>{{ statusLabel(item.status) }}</text></view>
      <text class="meta">{{ item.costType }} · ¥{{ Number(item.amount || 0).toFixed(2) }}</text>
      <text class="reason">原因：{{ item.reason }}</text>
      <button v-if="item.status === 'pending'" size="mini" :loading="paying === item.id" @click="pay(item.id)">余额收款</button>
    </view>
    <view v-if="!loading && !items.length" class="empty">暂无成本收款单</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import * as request from '../../utils/request.js'

const statuses = [{ value: '', label: '全部' }, { value: 'pending', label: '待收款' }, { value: 'paid', label: '已收款' }]
const status = ref('')
const items = ref([])
const loading = ref(false)
const paying = ref('')
const error = ref('')
const statusLabel = (value) => value === 'paid' ? '已收款' : value === 'pending' ? '待收款' : value
async function load() {
  loading.value = true; error.value = ''
  try { const result = await request.get('/api/v1/hosting/cost-charges', status.value ? { status: status.value } : {}); items.value = result?.items || result?.data?.items || [] }
  catch (err) { error.value = err?.message || '加载失败' }
  finally { loading.value = false }
}
async function pay(id) {
  paying.value = id; error.value = ''
  try { await request.post(`/api/v1/hosting/cost-charges/${encodeURIComponent(id)}/pay-wallet`, {}); await load() }
  catch (err) { error.value = err?.message || '收款失败' }
  finally { paying.value = '' }
}
load()
</script>

<style scoped>
.page{padding:24rpx;background:#f8fafc;min-height:100vh}.header,.row{display:flex;justify-content:space-between;align-items:center}.title{font-size:36rpx;font-weight:700}.filters{display:flex;gap:12rpx;margin:20rpx 0}.card{margin-top:20rpx;padding:24rpx;background:#fff;border-radius:18rpx;display:flex;gap:12rpx;flex-direction:column}.charge-no{font-weight:600}.meta,.reason,.notice,.empty{color:#64748b;font-size:26rpx}.notice{padding:20rpx;background:#fee2e2;color:#b91c1c;border-radius:12rpx}
</style>
