<template>
  <section class="page">
    <header class="page-header">
      <div>
        <h1>企业主订单</h1>
        <p>统一收款、共享保证金与子订单履约</p>
      </div>
      <button class="btn" :disabled="loading || quoteBusy" @click="load(page)">刷新</button>
    </header>
    <form class="filters" @submit.prevent="search">
      <label>
        主订单号
        <input v-model="keyword" maxlength="80" placeholder="输入主订单号或前缀" />
      </label>
      <label>
        主单状态
        <select v-model="statusFilter">
          <option v-for="item in enterpriseMasterStatusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <button type="submit" class="btn btn-primary" :disabled="loading || quoteBusy">查询</button>
      <button type="button" class="btn" :disabled="loading || quoteBusy" @click="keyword = ''; statusFilter = ''; search()">清除条件</button>
    </form>
    <div v-if="error" class="error">{{ error }}</div>
    <div class="table" role="region" aria-label="企业主订单列表" tabindex="0">
      <div class="tr head">
        <span>主订单号</span>
        <span>状态</span>
        <span>应收</span>
        <span>已收</span>
        <span>子订单</span>
        <span>共享保证金</span>
        <span>操作</span>
      </div>
      <template v-for="item in items" :key="item.id">
        <div class="tr">
          <span>{{ item.masterOrderNo }}</span>
          <span>{{ enterpriseRentalStatusLabel('master', item.status) }}</span>
          <span>{{ quoteRefreshPending.has(item.id) ? '待刷新' : balance(item.actualAmount) }}</span>
          <span>{{ balance(item.paidAmount) }}</span>
          <span>{{ item.subOrders?.length || 0 }}</span>
          <span>{{ balance(item.guaranteeAmount) }}</span>
          <button class="link" :disabled="quoteBusy" @click="toggle(item.id)">{{ selected?.id === item.id ? '收起' : '详情' }}</button>
        </div>
        <div v-if="quoteRefreshPending.has(item.id) && !quoteBusy" class="error" role="alert">
          报价已保存，详情未刷新。请重试读取订单。
          <button class="link" :disabled="loading" @click="retryQuoteDetail(item.id)">重试读取详情</button>
        </div>
        <div v-if="selected?.id === item.id && !quoteRefreshPending.has(item.id)" class="detail">
          <div class="detail-head">
            <b>订单详情</b>
            <span>合同：{{ enterpriseRentalStatusLabel('contract', selected.contractStatus) }} · 授信：{{ enterpriseRentalStatusLabel('credit', selected.creditStatus) }} · 支付：{{ enterpriseRentalStatusLabel('payment', selected.paymentStatus) }} · 发票：{{ enterpriseRentalStatusLabel('invoice', selected.invoiceStatus) }}</span>
          </div>
          <section v-if="selected.transferProofs?.length" class="detail-section">
            <b>对公转账凭证</b>
            <div v-for="proof in selected.transferProofs" :key="proof.id" class="detail-row">
              <span>{{ proofReviewStatusLabel(proof.reviewStatus) }}</span>
              <span v-if="proof.remark">提交备注：{{ proof.remark }}</span>
              <span v-if="proof.reviewRemark">审核意见：{{ proof.reviewRemark }}</span>
            </div>
          </section>
          <section v-if="selected.subOrders.length" class="detail-section">
            <b>子订单</b>
            <p v-if="quoteLocked" class="payment-note">主订单当前报价已锁定</p>
            <div v-for="sub in selected.subOrders" :key="sub.id" class="detail-row">
              <span>{{ sub.subOrderNo }}</span>
              <span>{{ enterpriseRentalStatusLabel('subOrder', sub.status) }} / {{ enterpriseRentalStatusLabel('inventory', sub.inventoryStatus) }}</span>
              <span>报价 {{ quoteLabel(sub) }} · 应收 {{ balance(sub.actualAmount) }}</span>
              <button v-if="!quoteLocked" class="link" :disabled="quoteBusy" @click="beginQuote(sub.id)">调整报价</button>
              <form v-if="!quoteLocked && quoteId === sub.id" class="filters" @submit.prevent="saveQuote">
                <label><input v-model="quoteFree" :disabled="quoteBusy" type="checkbox" @change="quoteConfirmed = false" /> 免费</label>
                <label v-if="!quoteFree">报价（元）<input v-model="quoteAmount" :disabled="quoteBusy" inputmode="decimal" @input="quoteConfirmed = false" /></label>
                <label><input v-model="quoteConfirmed" :disabled="quoteBusy" type="checkbox" /> 客户已确认本次报价</label>
                <button type="submit" class="btn btn-primary" :disabled="quoteBusy || !quotePayload">保存报价</button>
                <button type="button" class="btn" :disabled="quoteBusy" @click="quoteId = ''">取消</button>
              </form>
            </div>
          </section>
          <section v-if="selected.guaranteeLedgers.length" class="detail-section">
            <b>共享保证金</b>
            <p v-if="selected.guaranteeLedgers.some(row => row.status === 'pending')" class="payment-note">后台余额支付未开放</p>
            <div v-for="g in selected.guaranteeLedgers" :key="g.id" class="detail-row">
              <span>{{ enterpriseGuaranteeTypeLabel(g.guaranteeType) }}</span>
              <span>{{ enterpriseRentalStatusLabel('guarantee', g.status) }}</span>
              <span>应收 {{ balance(g.amount) }}</span>
              <span>{{ g.guaranteeNo }}</span>
              <span>冻结 {{ balance(g.frozenAmount) }} · 扣减 {{ balance(g.deductedAmount) }} · 释放 {{ balance(g.releasedAmount) }}</span>
            </div>
          </section>
          <section class="detail-section">
            <p class="payment-note">后台开票未开放</p>
            <b>最近发票（最多 10 条）</b>
            <p v-if="!selected.invoices.length">暂无开票记录</p>
            <div v-for="invoice in selected.invoices" :key="invoice.id" class="detail-row">
              <span>{{ invoice.invoiceNo }}</span>
              <span>{{ enterpriseRentalStatusLabel('invoice', invoice.status) }}</span>
              <span>{{ balance(invoice.amount) }}</span>
            </div>
          </section>
        </div>
      </template>
      <div v-if="!items.length && !loading" class="empty">暂无企业主订单</div>
    </div>
    <nav v-if="total > pageSize || page > 1" aria-label="企业主订单分页" class="pager">
      <button class="btn" :disabled="loading || quoteBusy || page === 1" @click="load(page - 1)">上一页</button>
      <span>第 {{ page }} 页 · 共 {{ total }} 单</span>
      <button class="btn" :disabled="loading || quoteBusy || page * pageSize >= total" @click="load(page + 1)">下一页</button>
    </nav>
  </section>
</template>
<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { routeLocationKey } from 'vue-router'
import { enterpriseQuotePayload } from '../../../../../shared/ui/enterprise-quote'
import { proofReviewError, proofReviewStatusLabel } from '../../../../../shared/ui/enterprise-proof-review'
import { enterpriseMasterStatusOptions, enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../../../mobile-admin/utils/enterprise-rental-labels.mjs'
import { fetchEnterpriseMasterOrderDetail, fetchEnterpriseMasterOrders, requoteEnterpriseSubOrder } from '@/api/enterprise'
const items = ref<Array<{ id:string; masterOrderNo:string; status:string; actualAmount:number; paidAmount:number; guaranteeAmount:number; subOrders:Array<unknown> }>>([])
const loading = ref(false); const error = ref('')
type MasterOrderDetailView = Awaited<ReturnType<typeof fetchEnterpriseMasterOrderDetail>> & {
  transferProofs?: Array<{ id: string; reviewStatus: string; remark?: string | null; reviewRemark?: string | null }>
}
const selected = ref<MasterOrderDetailView | null>(null)
const quoteId = ref(''), quoteAmount = ref('')
const quoteFree = ref(false), quoteConfirmed = ref(false), quoteBusy = ref(false)
const quoteRefreshPending = ref(new Set<string>())
const quoteLocked = computed(() => ['proof_pending', 'paid'].includes(selected.value?.paymentStatus || ''))
const quotePayload = computed(() => enterpriseQuotePayload(quoteAmount.value, quoteFree.value, quoteConfirmed.value))
function beginQuote(id: string) {
  quoteId.value = id
  quoteAmount.value = ''
  quoteFree.value = false
  quoteConfirmed.value = false
}
async function saveQuote() {
  const order = selected.value
  const payload = quotePayload.value
  if (!order || quoteRefreshPending.value.has(order.id) || quoteLocked.value || quoteBusy.value || !payload || !order.subOrders.some(sub => sub.id === quoteId.value)) return
  error.value = ''
  quoteBusy.value = true
  try {
    await requoteEnterpriseSubOrder(quoteId.value, payload.amount, payload.enterpriseConfirmed, payload.isFree)
    quoteId.value = ''
    quoteRefreshPending.value.add(order.id)
    await readDetail(order.id)
  } catch (cause) {
    error.value = proofReviewError(cause)
  } finally {
    quoteBusy.value = false
  }
}
async function readDetail(id: string) {
  const version = ++detailVersion
  try {
    const detail = await fetchEnterpriseMasterOrderDetail(id)
    if (version !== detailVersion) return
    selected.value = detail
    items.value = items.value.map(item => item.id === id ? { ...item, actualAmount: detail.actualAmount } : item)
    quoteRefreshPending.value.delete(id)
  } catch (cause) {
    if (version === detailVersion && !quoteRefreshPending.value.has(id)) {
      error.value = cause instanceof Error ? cause.message : '详情加载失败'
    }
  }
}

async function retryQuoteDetail(id: string) {
  if (loading.value || quoteBusy.value || !quoteRefreshPending.value.has(id)) return
  quoteBusy.value = true
  error.value = ''
  try { await readDetail(id) }
  finally { quoteBusy.value = false }
}
const money = (value:number) => (value / 100).toFixed(2)
const balance = (value: number) => Number.isFinite(value) ? `¥${money(value)}` : '待核查'
function quoteLabel(sub: { quoteAmount: number; isFree?: boolean }) {
  if (sub.isFree === true) return '免费'
  return sub.quoteAmount > 0 ? balance(sub.quoteAmount) : '待报价'
}
const page = ref(1), pageSize = 50, total = ref(0)
let detailVersion = 0
const keyword = ref(''), appliedKeyword = ref(''), statusFilter = ref(''), appliedStatus = ref('')
function search() {
  if (loading.value || quoteBusy.value) return
  appliedKeyword.value = keyword.value.trim(); appliedStatus.value = statusFilter.value; items.value = []; total.value = 0; page.value = 1
  return load(1)
}
async function load(target: number) {
  if (loading.value || quoteBusy.value || target < 1) return
  loading.value = true; error.value = ''; detailVersion++; selected.value = null
  try {
    const result = await fetchEnterpriseMasterOrders({ page: target, pageSize, ...(appliedStatus.value ? { status: appliedStatus.value } : {}), ...(appliedKeyword.value ? { keyword: appliedKeyword.value } : {}) })
    items.value = result.items; total.value = result.total; page.value = target
  } catch (e) { error.value = e instanceof Error ? e.message : '加载失败' }
  finally { loading.value = false }
}
async function toggle(id: string) {
  if (loading.value || quoteBusy.value) return
  const closing = selected.value?.id === id
  selected.value = null
  error.value = ''
  quoteId.value = ''
  if (closing) { detailVersion++; return }
  await readDetail(id)
}
const route = inject(routeLocationKey, null)
onMounted(async () => {
  const searchKeyword = route?.query.keyword
  const id = route?.query.id
  if (typeof searchKeyword === 'string') {
    keyword.value = searchKeyword
    appliedKeyword.value = searchKeyword
  }
  await load(1)
  if (typeof id === 'string' && items.value.some(item => item.id === id)) await toggle(id)
})
</script>
<style scoped>
.page {
  min-width: 0;
  padding: clamp(12px, 3vw, 24px);
  color: var(--dd-ink);
}

.page-header, .filters, .pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.page-header { justify-content: space-between; margin-bottom: 20px; }
.page-header h1 { margin: 0; }
.page-header p { margin: 8px 0 0; color: var(--dd-text-secondary); }

.filters {
  align-items: flex-end;
  margin-bottom: 16px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.filters label { display: grid; gap: 4px; min-width: 0; max-width: 100%; }
.filters input, .filters select, .btn {
  box-sizing: border-box;
  min-height: 36px;
  max-width: 100%;
  padding: 6px 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}

.btn { color: var(--dd-nav); }
.btn-primary { background: var(--dd-action-primary); border-color: var(--dd-action-primary); color: var(--dd-action-primary-text); }
.btn-primary:not(:disabled):is(:hover, :active) { color: var(--dd-action-primary-interactive-text); background: var(--dd-orange-700); border-color: var(--dd-orange-700); }
.btn:disabled { opacity: 0.55; cursor: default; }
.link { padding: 0; border: 0; background: transparent; color: var(--dd-link); cursor: pointer; }

.table {
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.table:focus-visible { outline: 2px solid var(--dd-link); outline-offset: 2px; }
.tr, .detail { box-sizing: border-box; min-width: 740px; }
.tr {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr 1fr 1fr 1fr 80px;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--dd-line-soft);
}

.head { background: var(--dd-bg); color: var(--dd-text-secondary); font-size: 12px; font-weight: 600; }
.tr span:nth-child(3), .tr span:nth-child(4), .tr span:nth-child(6) { text-align: right; }
.tr span:last-child { text-align: center; }
.detail { padding: 16px 24px; background: var(--dd-teal-50); }
.detail-head, .detail-row { display: flex; justify-content: space-between; gap: 16px; align-items: center; padding: 8px 0; }
.detail-section { margin-top: 12px; padding: 12px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); }
.detail-section b, .detail-head b { color: var(--dd-nav); }
.payment-note { margin: 8px 0; color: var(--dd-text-secondary); }
.empty, .error { padding: 24px; color: var(--dd-text-secondary); }
.error { color: var(--dd-danger); }
.pager { justify-content: center; margin-top: 16px; }
</style>
