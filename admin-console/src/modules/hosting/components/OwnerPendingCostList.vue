<template>
  <section class="pending-costs" aria-labelledby="owner-pending-title">
    <h2 id="owner-pending-title">车主待付只读列表</h2>
    <p>这些费用由车主在小程序中确认并支付。</p>
    <p v-if="loading" role="status">正在加载车主待付单</p>
    <div v-else-if="error" role="alert">
      <p>{{ error }}</p>
      <button type="button" @click="load">重试</button>
    </div>
    <p v-else-if="!items.length">暂无车主待付单</p>
    <el-table v-else :data="items" aria-label="车主待付单">
      <el-table-column prop="chargeNo" label="费用单号" min-width="150" />
      <el-table-column prop="plateNumber" label="车牌号码" min-width="110" />
      <el-table-column prop="costType" label="成本类型" min-width="100" />
      <el-table-column label="金额" min-width="105">
        <template #default="{ row }">{{ formatAmount(row) }} 元</template>
      </el-table-column>
      <el-table-column prop="reason" label="费用原因" min-width="150" />
      <el-table-column label="状态" min-width="115">
        <template #default>待车主支付</template>
      </el-table-column>
      <el-table-column label="创建时间" min-width="165">
        <template #default="{ row }">{{ new Date(row.createdAt).toLocaleString('zh-CN') }}</template>
      </el-table-column>
    </el-table>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import * as hosting from '@/api/hosting'
import { useAuthStore } from '@/stores/auth'

type OwnerPendingCost = {
  chargeNo: string; plateNumber: string; ownerId: string; vehicleId: string;
  costType: string; reason: string; amount: number; amountCents: number; createdAt: string;
  status: 'pending'; ownerConfirmationRequired: true; authorized: false;
}
const hostingViews = hosting as typeof hosting & {
  fetchOwnerPendingHostingCosts?: () => Promise<{ items: OwnerPendingCost[] }>
}
const auth = useAuthStore()
const items = ref<OwnerPendingCost[]>([])
const loading = ref(false)
const error = ref('')
let loadRevision = 0

function formatAmount(item: OwnerPendingCost) {
  return (item.amountCents / 100).toFixed(2)
}

async function load() {
  const revision = ++loadRevision
  error.value = ''
  items.value = []
  if (!auth.permissionSet.has('finance.hosting_cost.collect')) {
    loading.value = false
    error.value = '需要平台财务收款权限'
    return
  }
  loading.value = true
  try {
    const result = await hostingViews.fetchOwnerPendingHostingCosts?.()
    if (revision !== loadRevision) return
    if (!result) throw new Error('车主待付单加载失败，请重试')
    items.value = result.items
  } catch (cause) {
    if (revision !== loadRevision) return
    const message = cause instanceof Error ? cause.message : ''
    if (['admin action permission required', 'request failed: 403'].includes(message)) {
      error.value = '需要平台财务收款权限'
    } else {
      error.value = /登录状态已失效|平台财务收款权限|总部工作范围/.test(message)
        ? message : '车主待付单加载失败，请重试'
    }
  } finally {
    if (revision === loadRevision) loading.value = false
  }
}

defineExpose({ load })
</script>

<style scoped>
.pending-costs { padding: 20px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius-lg); background: var(--dd-surface); }
h2 { margin: 0; color: var(--dd-nav); }
p { color: var(--dd-text-secondary); }
button { color: var(--dd-link); }
</style>
