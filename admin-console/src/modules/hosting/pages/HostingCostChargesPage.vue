<template>
  <section class="page"><header class="header"><div><h1>托管成本收款</h1><p>车主维修、运营等成本独立收款，不进入收益分润。</p></div><button class="btn" @click="refresh">刷新</button></header>
    <h2>原授权收款单</h2>
    <div class="filters"><button v-for="item in statuses" :key="item.value" class="btn" :aria-pressed="status === item.value" @click="status = item.value; load()">{{ item.label }}</button></div>
    <div v-if="error" class="error" role="alert">{{ error }}</div><div v-else class="table"><div class="tr head"><span>收款单号</span><span>成本类型</span><span>金额</span><span>状态</span><span>原因</span><span>操作</span></div><div v-for="item in items" :key="item.id" class="tr"><span>{{ item.chargeNo }}</span><span>{{ item.costType }}</span><span>¥{{ Number(item.amount).toFixed(2) }}</span><span>{{ label(item.status) }}</span><span>{{ item.reason }}<small v-if="item.authorizationId" class="grant">授权凭证 {{ item.authorizationId }}<br>累计额度 ¥{{ item.authorizationLimit }}，当前剩余 ¥{{ item.authorizationRemaining }}<br>有效至 {{ item.expiresAt ? new Date(item.expiresAt).toLocaleString() : '' }}</small></span><button v-if="item.status === 'pending'" class="btn btn--row" :disabled="!!paying || !item.authorized" @click="pay(item)">{{ item.authorized ? '按车主授权收款' : '待有效授权' }}</button><span v-else>—</span></div><div v-if="!items.length" class="empty">暂无成本收款单</div></div>
    <OwnerPendingCostList ref="pendingList" />
  </section>
</template>
<script setup lang="ts">
import OwnerPendingCostList from '../components/OwnerPendingCostList.vue'
import { onMounted, ref } from 'vue'
import { fetchHostingCostCharges, payHostingCostChargeByWallet, type HostingCostCharge } from '@/api/hosting'
const statuses = [{value:'',label:'全部'},{value:'pending',label:'待收款'},{value:'paid',label:'已收款'}]
const status = ref(''); const items = ref<HostingCostCharge[]>([]); const error = ref(''); const paying = ref('')
const pendingList = ref<InstanceType<typeof OwnerPendingCostList> | null>(null)
let loadRevision = 0
const label = (value: string) => value === 'pending' ? '待收款' : value === 'paid' ? '已收款' : value
function isOwnerPending(item: HostingCostCharge) {
  return Reflect.get(item, 'ownerConfirmationRequired') === true
}

function financeErrorMessage(cause: unknown, fallback: string) {
  const message = cause instanceof Error ? cause.message : fallback
  return ['admin action permission required', 'request failed: 403'].includes(message) ? '需要平台财务收款权限' : message
}

async function load() {
  const revision = ++loadRevision
  error.value = ''
  try {
    const result = await fetchHostingCostCharges(status.value ? { status: status.value } : {})
    if (revision === loadRevision) items.value = result.items.filter(item => !isOwnerPending(item))
  } catch (cause) {
    if (revision !== loadRevision) return
    items.value = []
    error.value = financeErrorMessage(cause, '加载失败')
  }
}

async function refresh() {
  await Promise.all([load(), pendingList.value?.load()])
}

async function pay(item: HostingCostCharge) {
  if (!item.authorized || isOwnerPending(item) || item.status !== 'pending') return
  if (!window.confirm(`确认从车主余额扣收 ${item.amount.toFixed(2)} 元，用于收款单 ${item.chargeNo}？`)) return
  paying.value = item.id
  try {
    await payHostingCostChargeByWallet(item.id)
    await load()
  } catch (cause) {
    error.value = financeErrorMessage(cause, '收款失败')
  } finally {
    paying.value = ''
  }
}

onMounted(refresh)
</script>
<style scoped>
.page {
  display: grid;
  gap: 16px;
  min-width: 0;
  color: var(--dd-ink);
}

.header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: space-between;
  align-items: end;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.header h1 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.header p {
  margin: 6px 0 0;
  color: var(--dd-text-secondary);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn {
  padding: 7px 14px;
  border: 1px solid var(--dd-teal-100);
  border-radius: var(--dd-radius-sm);
  background: var(--dd-surface);
  color: var(--dd-link);
  cursor: pointer;
}

.btn:not(:disabled):hover,
.btn[aria-pressed='true'] {
  border-color: var(--dd-link);
  background: var(--dd-teal-50);
  color: var(--dd-nav);
}

.btn--row {
  justify-self: start;
  padding: 4px 0;
  border: 0;
  background: transparent;
  text-align: start;
}

.btn:disabled {
  color: var(--dd-text-muted);
  cursor: not-allowed;
}

.table {
  overflow-x: auto;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.tr {
  display: grid;
  grid-template-columns: 1.4fr 1fr .8fr .8fr 2fr 1fr;
  align-items: center;
  gap: 12px;
  min-width: 700px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--dd-line-soft);
  overflow-wrap: anywhere;
}

.head {
  background: var(--dd-bg);
  font-weight: 600;
}

.grant {
  display: block;
  color: var(--dd-text-secondary);
}

.empty,
.error {
  padding: 16px;
  color: var(--dd-text-secondary);
}

.error {
  border-radius: var(--dd-radius);
  background: var(--dd-danger-soft);
  color: var(--dd-danger);
}
</style>
