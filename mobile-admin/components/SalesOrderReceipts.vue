<template>
  <view class="mall-step direction-b-screen">
    <view class="section-title">收退款登记</view>
    <view class="operation-actions">
      <button class="action" v-if="canPay" size="mini" :disabled="busy" @tap="begin('payment')">登记已收款</button>
      <button class="action" v-if="canRefund" size="mini" :disabled="busy" @tap="begin('refund')">登记已退款</button>
    </view>
    <view v-if="mode" class="form">
      <view>{{ mode === 'payment' ? '本次最多可登记收款' : '本次最多可登记退款' }} {{ money(limit) }}</view>
      <view class="support">请核对渠道到账记录后填写实际流水号和金额。提交仅更新销售账务。</view>
      <input v-model="reference" maxlength="120" :disabled="busy" :placeholder="mode === 'payment' ? '支付流水号' : '退款流水号'" />
      <input v-model="amount" type="digit" maxlength="12" :disabled="busy" placeholder="实际金额（元）" />
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="mode = ''; $emit('close')">取消</button>
        <button class="action" size="mini" :class="{ 'action-primary': primary }" :disabled="busy" @tap="submit">核对并登记</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="access.events">
    <view v-if="loaded && !items.length">暂无收退款流水</view>
    <view v-for="row in items" :key="row.id" class="record">
      <view>{{ row.eventType === 'payment' ? '收款' : '退款' }} {{ money(row.amountCents) }} · {{ formatTime(row.createdAt) }}</view>
      <view>流水号 {{ row.reference }}</view>
    </view>
    <button class="action" v-if="hasMore" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多流水</button>
    <button class="action" v-if="!busy" size="mini" @tap="load(1)">刷新流水</button>
    </template>
  </view>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'

const props = defineProps({ access: { type: Object, required: true }, primary: Boolean, order: { type: Object, required: true } })
const emit = defineEmits(['saved', 'activate', 'close'])
const actor = getSessionAccountId()
const orderId = props.order.id
let active = true
const current = () => active && !!actor && actor === getSessionAccountId() && orderId === props.order.id
onBeforeUnmount(() => { active = false })
const base = computed(() => `/ops/v1/sales-orders/${encodeURIComponent(props.order.id)}`)
const paymentLimit = computed(() => props.order.totalAmountCents - props.order.paidAmountCents)
const refundLimit = computed(() => props.order.paidAmountCents - props.order.refundedAmountCents)
const canPay = computed(() => props.access.payment && ['pending_payment', 'paid'].includes(props.order.status) && paymentLimit.value > 0)
const canRefund = computed(() => props.access.refund && ['pending_payment', 'paid', 'delivered', 'completed'].includes(props.order.status) && refundLimit.value > 0)
const mode = ref('')
const reference = ref('')
const amount = ref('')
const items = ref([])
const page = ref(1)
const hasMore = ref(false)
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
const limit = computed(() => mode.value === 'payment' ? paymentLimit.value : refundLimit.value)
const money = cents => `¥${(cents / 100).toFixed(2)}`

function formatTime(value) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '时间待核查'
}

const allowed = kind => kind === 'payment' ? canPay.value : kind === 'refund' && canRefund.value
function begin(kind) {
  if (!allowed(kind)) return
  mode.value = kind
  emit('activate')
  reference.value = ''
  amount.value = ''
  error.value = ''
}

async function run(action) {
  if (props.access.checking || busy.value || !current()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = cause.message || '操作失败，请重试'
  } finally {
    busy.value = false
  }
}

async function readPage(nextPage) {
  if (props.access.checking || !props.access.events || !current()) return
  const result = await request(`${base.value}/financial-events`, { data: { page: nextPage } })
  if (!current()) return
  items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
  page.value = result.page
  hasMore.value = result.hasMore
  loaded.value = true
}

function load(nextPage) {
  return run(() => readPage(nextPage))
}

function submit() {
  return run(async () => {
    const kind = mode.value
    if (!allowed(kind)) throw new Error('订单当前不可登记该款项')
    const receipt = reference.value.trim()
    if (receipt.length < 3) throw new Error('请填写有效的渠道流水号')
    const value = String(amount.value ?? '').trim()
    if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('请输入有效金额，最多两位小数')
    const [yuan, decimal = ''] = value.split('.')
    const cents = Number(yuan) * 100 + Number(decimal.padEnd(2, '0'))
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > limit.value) throw new Error('金额超出可登记范围')
    const title = kind === 'payment' ? '确认登记已收款' : '确认登记已退款'
    const confirmed = await new Promise(resolve => uni.showModal({ title, content: `${props.order.orderNo}\n${money(cents)}\n流水号 ${receipt}`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (props.access.checking || !confirmed || !current() || !allowed(kind)) return
    const updated = await request(`${base.value}/${kind}`, { method: 'POST', data: { reference: receipt, amountCents: cents, evidence: { source: 'mobile_admin' } } })
    if (!current()) return
    mode.value = ''
    emit('saved', updated)
    uni.showToast({ title: '款项已登记', icon: 'success' })
    await readPage(1)
  })
}

onMounted(() => load(1))
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

<style scoped>
.mall-step {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}

.form,
.record {
  padding: 12rpx 0;
}

.record {
  overflow-wrap: anywhere;
  border-bottom: 1px solid var(--dd-line);
}
</style>
