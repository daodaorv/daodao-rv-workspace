<template>
  <view class="card">
    <view class="section-title">车主待付只读列表</view>
    <view class="support">这些费用由车主在小程序中确认并支付。</view>
    <view v-if="loading">正在加载车主待付单</view>
    <view v-else-if="error">
      <view class="error">{{ error }}</view>
      <button class="action" size="mini" @tap="load">重试</button>
    </view>
    <view v-else-if="!items.length">暂无车主待付单</view>
    <view v-for="item in items" :key="item.chargeNo" class="card">
      <view>{{ item.plateNumber }} · {{ item.chargeNo }}</view>
      <view>{{ item.costType }} · {{ formatAmount(item) }} 元</view>
      <view>{{ item.reason }}</view>
      <view>{{ item.createdAt.replace('T', ' ').slice(0, 16) }}</view>
      <text class="status-pill">待车主支付</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { getSessionAccountId } from '../utils/api.js'
import { useStaffIdentity } from '../utils/staff-identity.js'

// 事项 105 的 API 文件随契约一并合入，基线缺少导出时进入错误态。
/** @typedef {{ chargeNo: string, plateNumber: string, ownerId: string, vehicleId: string, costType: string, reason: string, amount: number, amountCents: number, createdAt: string, status: 'pending', ownerConfirmationRequired: true, authorized: false }} OwnerPendingCost */
/** @type {Record<string, { fetchOwnerPendingHostingCosts?: () => Promise<{ items: OwnerPendingCost[] }> }>} */
const modules = import.meta.glob('../api/hosting-costs.ts', { eager: true })
const { identity, loadIdentity } = useStaffIdentity({ loadOnShow: false })
const items = ref([])
const loading = ref(true)
const error = ref('')
let revision = 0

function formatAmount(item) {
  return (item.amountCents / 100).toFixed(2)
}

async function load() {
  const version = ++revision
  const account = getSessionAccountId()
  const active = () => version === revision && account === getSessionAccountId()
  items.value = []
  loading.value = true
  error.value = ''
  try {
    if (!(await loadIdentity())) throw new Error('车主待付单加载失败，请重试')
    if (!active()) return
    if (!identity.value?.isPlatform || !identity.value.permissions.includes('finance.hosting_cost.collect')) {
      error.value = '请在总部工作范围办理，需要平台财务收款权限'
      return
    }
    const result = await modules['../api/hosting-costs.ts']?.fetchOwnerPendingHostingCosts?.()
    if (!result) throw new Error('车主待付单加载失败，请重试')
    if (active()) items.value = result.items
  } catch (cause) {
    if (!active()) return
    error.value = cause.statusCode === 401 ? '登录状态已失效，请重新登录'
      : cause.statusCode === 403 ? '请在总部工作范围办理，需要平台财务收款权限'
      : '车主待付单加载失败，请重试'
  } finally {
    if (version === revision) loading.value = false
  }
}

function invalidate() {
  revision += 1
  items.value = []
}

defineExpose({ load, invalidate })
</script>
<style scoped src="../styles/operations-direction-b.css"></style>
