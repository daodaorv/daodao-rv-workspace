<template>
  <section class="guarantees">
    <strong>共享保证金</strong>
    <p v-if="!order.guaranteeLedgers?.length">暂无保证金池</p>
    <form v-if="order.canCreateGuarantees === true && order.guaranteeLedgers?.length === 0" @submit.prevent="createPools">
      <label>车辆保证金（元）<input v-model="vehicle" inputmode="decimal" :disabled="locked" placeholder="0.00" /></label>
      <label>违章保证金（元）<input v-model="traffic" inputmode="decimal" :disabled="locked" placeholder="0.00" /></label>
      <button :disabled="locked">创建保证金池</button>
    </form>
    <article v-for="g in order.guaranteeLedgers" :key="g.id">
      <header><b>{{ enterpriseGuaranteeTypeLabel(g.guaranteeType) }}</b><span>{{ enterpriseRentalStatusLabel('guarantee', g.status) }}</span><small>{{ g.guaranteeNo }} · 版本 {{ g.version || '待核查' }}</small></header>
      <div class="amounts"><span>应缴 {{ money(g.amount) }}</span><span>已缴 {{ money(g.paidAmount) }}</span><b>余额 {{ money(g.remainingAmount) }}</b></div>
      <div class="history">冻结 {{ money(g.frozenAmount) }} · 扣减 {{ money(g.deductedAmount) }} · 释放 {{ money(g.releasedAmount) }}</div>
      <p>代付授权：{{ authorizationLabel(g.authorizationStatus) }} {{ g.authorizationId }}</p>
      <p v-if="g.status === 'pending' && !Array.isArray(g.allowedActions)">后台余额支付未开放</p>
      <p v-if="g.authorizationStatus === 'pending_review'" class="warning">{{ g.manualReview ? '需人工复核。' : '' }}待复核不扣款，执行前重验。{{ g.reviewBlockedReason || '发起人不能复核，请由另一名有权限的管理人员处理。' }}</p>
      <p v-else-if="g.manualReview || g.reviewBlockedReason" class="warning">{{ g.reviewBlockedReason || '需人工处置，请先核实保证金记录。' }}</p>
      <p v-else-if="can(g, 'pay-wallet')">{{ needsReview(g.amount, 'admin') ? '代付超过 1500 元，须由另一名有权限的管理人员复核，待复核不扣款，执行前重验。' : '代付不超过 1500 元，无需复核。' }}</p>
      <p v-for="(reason, i) in g.settlementBlockers" :key="i" class="warning">暂不可结清：{{ reason }}</p>
      <div class="actions">
        <button v-if="can(g, 'pay-wallet')" :disabled="locked" @click="operate(g, 'pay-wallet')">{{ needsReview(g.amount, 'admin') ? '提交代付复核' : '授权代付' }}</button>
        <template v-if="can(g, 'review')">
          <button :disabled="locked" @click="operate(g, 'review', true)">复核通过</button>
          <button :disabled="locked" @click="operate(g, 'review', false)">拒绝代付</button>
        </template>
        <button v-if="canRegister(g)" :disabled="locked" @click="editing = editing === g.id ? '' : g.id">{{ editing === g.id ? '收起表单' : g.status === 'settled' ? '迟报登记' : '扣罚' }}</button>
        <button v-if="g.allowedActions?.includes('settle') || g.settlementBlockers?.length" :disabled="locked || !can(g, 'settle')" @click="operate(g, 'settle')">结清本池</button>
      </div>
      <form v-if="editing === g.id && canRegister(g)" @submit.prevent="operate(g, 'deduct')">
        <label>关联子订单<select v-model="draft(g.id).subOrderId" :disabled="locked"><option value="">请选择</option><option v-for="sub in order.subOrders" :key="sub.id" :value="sub.id">{{ sub.subOrderNo }}</option></select></label>
        <label>{{ g.status === 'settled' ? '迟报' : '扣罚' }}金额（元）<input v-model="draft(g.id).amount" :disabled="locked" inputmode="decimal" /></label>
        <label>{{ g.status === 'settled' ? '迟报' : '扣罚' }}原因<input v-model="draft(g.id).reason" :disabled="locked" /></label>
        <p v-if="notice(g)" class="warning registration" role="status">{{ notice(g) }}</p>
        <button :disabled="locked">{{ notice(g) ? '确认转人工登记' : '确认扣罚' }}</button>
      </form>
    </article>
    <aside v-if="cases.length" class="warning" aria-label="保证金人工追踪">
      <b>保证金人工追踪</b>
      <section v-for="item in cases" :key="item.id" class="case-row">
        <span>{{ item.label }} · 子订单 {{ item.subOrder }}</span>
        <span>{{ item.time }}（北京时间）</span>
        <span>{{ item.summary }}</span>
      </section>
    </aside>
    <p v-if="busy" role="status">正在提交，请勿重复操作…</p>
    <p v-if="message" role="alert" :class="message.startsWith('操作已提交') ? 'success' : 'warning'">{{ message }}</p>
    <button v-if="stale" :disabled="busy" @click="reload">刷新保证金记录</button>
  </section>
</template>
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { manualCases, registrationNotice } from '../guarantee-manual-cases'
import type { fetchEnterpriseMasterOrderDetail } from '@/api/enterprise'
import { writeEnterpriseGuarantee, type AdminGuaranteeWrite, type GuaranteeLedger } from '@/api/enterprise-guarantee'
import { authorizationLabel, cents, money, needsReview, permitted, retryKeys } from '../../../../../mobile-admin/utils/enterprise-guarantee'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../../../mobile-admin/utils/enterprise-rental-labels.mjs'

const props = defineProps<{ blocked: boolean; order: Awaited<ReturnType<typeof fetchEnterpriseMasterOrderDetail>>; refresh: (id: string) => Promise<void> }>()
const cases = computed(() => manualCases(props.order.guaranteeManualCases, props.order.subOrders))
const busy = ref(false), stale = ref(false), message = ref(''), editing = ref('')
const emit = defineEmits<{ busy: [boolean] }>()
watch(busy, value => emit('busy', value), { flush: 'sync' })
const locked = computed(() => props.blocked || busy.value || stale.value)
const vehicle = ref(''), traffic = ref('')
const drafts = reactive<Record<string, { subOrderId: string; amount: string; reason: string }>>(Object.create(null))
const draft = (id: string) => drafts[id] ??= { subOrderId: '', amount: '', reason: '' }
const keys = retryKeys()
const can = (g: GuaranteeLedger, action: GuaranteeLedger['allowedActions'][number]) => permitted(g, action, 'admin')
const canRegister = (g: GuaranteeLedger) => can(g, g.status === 'settled' ? 'report' : 'deduct')
const notice = (g: GuaranteeLedger) => registrationNotice(g, cents(draft(g.id).amount))
async function reload() {
  if (busy.value || props.blocked) return
  busy.value = true
  const previous = props.order
  try {
    await props.refresh(previous.id)
    stale.value = previous === props.order
    if (stale.value && !message.value.includes('刷新失败')) message.value += '刷新失败，请重试读取记录。'
  } finally { busy.value = false }
}
async function submit(id: string, input: AdminGuaranteeWrite, summary: string) {
  if (locked.value || !window.confirm(`${props.order.masterOrderNo}\n${summary}`)) return
  busy.value = true
  message.value = ''
  try {
    const result = await writeEnterpriseGuarantee(id, input)
    const detail = result?.message
    message.value = result?.manualReview === true
      ? (typeof detail === 'string' && /[\u3400-\u9fff]/.test(detail) ? detail + ' ' : '') + '已转人工追踪，资金未变动，不会直接扣款。'
      : '操作已提交，请核对最新记录。'
    editing.value = ''
    delete drafts[id]
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    const reason = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '提交结果未确认'
    if (status !== 409) {
      message.value = `${reason}。${status ? '请核对后重试。' : '原参数重试将沿用原请求编号。'}`
      return
    }
    message.value = '记录已变更，请核对刷新后的金额与版本，重新确认将使用新请求编号。'
  } finally { busy.value = false }
  stale.value = true
  keys.reset(id, input.action)
  await reload()
}
function createPools() {
  if (props.order.canCreateGuarantees !== true || props.order.guaranteeLedgers?.length !== 0) return
  const vehicleAmount = cents(vehicle.value), trafficAmount = cents(traffic.value)
  if (vehicleAmount === null || trafficAmount === null || !(vehicleAmount || trafficAmount)) {
    message.value = '请输入两项金额，最多两位小数，合计须大于零。'
    return
  }
  const data = { vehicleAmount, trafficAmount }
  return submit(props.order.id, { action: 'create', data: { ...data, idempotencyKey: keys.forRequest(props.order.id, 'create', data) } }, `确认建池？车辆 ${money(vehicleAmount)}，违章 ${money(trafficAmount)}`)
}
function operate(g: GuaranteeLedger, action: Exclude<AdminGuaranteeWrite['action'], 'create'>, approved = false) {
  if (locked.value || !(action === 'deduct' ? canRegister(g) : can(g, action))) return
  const title = enterpriseGuaranteeTypeLabel(g.guaranteeType)
  const versioned = (fields: object) => ({ version: g.version, idempotencyKey: keys.forRequest(g.id, action, { version: g.version, ...fields }) })
  if (action === 'settle') return submit(g.id, { action, data: versioned({ remainingAmount: g.remainingAmount }) }, `确认结清${title}？余额 ${money(g.remainingAmount)} 将按原批次退回。`)
  if (action === 'deduct') {
    const form = draft(g.id), amount = cents(form.amount), reason = form.reason.trim()
    const sub = props.order.subOrders.find(row => row.id === form.subOrderId)
    if (!sub || !amount || !reason) {
      message.value = '请选择子订单，填写原因和大于零的申请金额，最多两位小数。'
      return
    }
    const fields = { subOrderId: sub.id, amount, reason }
    const warning = registrationNotice(g, amount)
    const summary = warning ? `${warning}\n确认将${title}申请 ${money(amount)} 转人工登记？` : `确认从${title}扣罚 ${money(amount)}？`
    return submit(g.id, { action, data: { ...fields, ...versioned(fields) } }, `${summary}\n${sub.subOrderNo} · ${reason}`)
  }
  if (!g.authorizationId) return
  const auth = { authorizationId: g.authorizationId, confirmedAmount: g.amount }
  if (action === 'review') {
    const fields = { ...auth, approved }
    return submit(g.id, { action, data: { ...fields, ...versioned(fields) } }, `确认${approved ? '通过' : '拒绝'}${title}代付 ${money(g.amount)}？执行前重验。`)
  }
  return submit(g.id, { action, data: { ...auth, ...versioned(auth) } }, `确认${title}代付 ${money(g.amount)}？${needsReview(g.amount, 'admin') ? '待复核不扣款。' : '将一次实扣充值本金。'}`)
}
</script>
<style scoped>
.guarantees { margin-top: 12px; padding: 16px; background: var(--dd-surface); border: 1px solid var(--dd-line); border-radius: var(--dd-radius); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
strong, b { color: var(--dd-nav); }
article { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--dd-line); }
header, form, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
small { margin-left: auto; }
p, small, .history { color: var(--dd-text-secondary); margin-block: 8px; }
.amounts { display: grid; grid-template-columns: repeat(3,1fr); padding: 10px; background: var(--dd-teal-50); border-radius: var(--dd-radius); }
.amounts, .history, input[inputmode] { text-align: right; }
.registration { flex-basis: 100%; margin: 0; }
.case-row { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin-top: 8px; }
.case-row span:last-child { grid-column: 1 / -1; text-align: right; }
.success { padding: 8px 12px; background: var(--dd-success-soft); color: var(--dd-ink); }
.warning { padding: 8px 12px; border-left: 3px solid var(--dd-warning); background: var(--dd-warning-soft); color: var(--dd-ink); }
form { margin-top: 12px; align-items: end; }
label { display: grid; gap: 4px; }
input, select, button { box-sizing: border-box; min-height: 36px; padding: 6px 12px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); color: var(--dd-ink); font: inherit; }
button { color: var(--dd-nav); border-color: var(--dd-nav); cursor: pointer; }
button:not(:disabled):hover { background: var(--dd-teal-50); }
button:not(:disabled):active { background: var(--dd-teal-100); }
:focus-visible { outline: 2px solid var(--dd-link); outline-offset: 2px; }
:disabled { opacity: .55; cursor: default; }
</style>
