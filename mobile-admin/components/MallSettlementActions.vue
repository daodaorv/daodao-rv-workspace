<template>
  <view v-if="settlement.version || canSubmit || canReview || canRecordPayment || mode || error" class="mall-step direction-b-screen">
    <view v-if="settlement.version">结算版本 {{ settlement.version }} · {{ labels[settlement.status] }}</view>
    <view v-if="settlement.version">净收款 {{ money(settlement.grossCents) }} 元，佣金 {{ money(settlement.commissionCents) }} 元，费用 {{ money(settlement.expenseCents) }} 元，车主应得 {{ money(settlement.ownerCents) }} 元</view>
    <view v-if="settlement.paymentReference">付款流水 {{ settlement.paymentReference }}</view>
    <view v-if="!mode" class="operation-actions">
      <button class="action" v-if="canSubmit" size="mini" @tap="begin('submit')">申请结算</button>
      <template v-if="canReview">
        <button class="action" size="mini" @tap="begin('approve')">复核通过</button><button class="action" size="mini" @tap="begin('reject')">驳回结算</button>
      </template>
      <button class="action" v-if="canRecordPayment" size="mini" @tap="begin('payment')">登记实际付款</button>
    </view>
    <view v-else>
      <template v-if="mode === 'submit'">
        <input v-model="bps" type="number" placeholder="佣金比例（基点，100 表示 1%）" />
        <input v-model="expense" type="digit" placeholder="约定费用（元）" />
      </template>
      <template v-if="mode === 'payment'">
        <input v-model="reference" maxlength="120" placeholder="实际付款流水号" />
        <button class="action" :disabled="busy" size="mini" @tap="upload">{{ proof ? '重新选择付款凭证' : '上传付款凭证' }}</button>
        <view v-if="proof">凭证已上传</view>
      </template>
      <textarea v-model="reason" maxlength="300" placeholder="填写办理说明" />
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="mode = ''">取消</button>
        <button class="action" size="mini" :class="{ 'action-primary': primary }" :disabled="busy" @tap="save">{{ actions[mode] }}</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId, request, uploadPhoto } from '../utils/api.js'
const props = defineProps({ primary: Boolean, mandate: { type: Object, required: true }, permissions: { type: Array, required: true } })
const emit = defineEmits(['saved', 'activate'])
const actor = getSessionAccountId(), mandateId = props.mandate.id
let mounted = true
const current = () => mounted && !!actor && actor === getSessionAccountId() && mandateId === props.mandate.id
onBeforeUnmount(() => { mounted = false })
const settlement = computed(() => props.mandate.settlement || {})
const canSubmit = computed(() => ['sold','settlement_pending'].includes(props.mandate.status) && !['pending_review','approved','paid_recorded'].includes(settlement.value.status) && props.permissions.includes('mall.settlements.submit'))
const canReview = computed(() => settlement.value.status === 'pending_review' && settlement.value.calculatedById !== actor && props.permissions.includes('mall.settlements.review'))
const canRecordPayment = computed(() => settlement.value.status === 'approved' && settlement.value.reviewedById !== actor && props.permissions.includes('mall.settlements.payment-record'))
const base = computed(() => '/ops/v1/mall/consignment-mandates/' + encodeURIComponent(props.mandate.id) + '/settlement')
const actions = { submit: '提交结算申请', approve: '确认通过结算', reject: '确认驳回结算', payment: '确认已付款' }
const labels = { pending_review: '待复核', approved: '已批准', rejected: '已驳回', paid_recorded: '已登记付款' }
const money = cents => (Number(cents) / 100).toFixed(2)
const mode = ref(''), reason = ref(''), bps = ref(''), expense = ref('0'), reference = ref(''), proof = ref(''), busy = ref(false), error = ref('')
const settlementVersion = ref(0)
function begin(action) {
  if (!current() || busy.value) return
  const allowed = action === 'submit' ? canSubmit.value : action === 'payment' ? canRecordPayment.value : canReview.value
  if (!allowed) return
  settlementVersion.value = settlement.value.version
  mode.value = action
  emit('activate')
  reason.value = reference.value = proof.value = error.value = bps.value = ''
  expense.value = '0'
}
async function run(action) {
  if (busy.value || !current()) return
  busy.value = true
  error.value = ''
  try { await action() } catch (cause) { error.value = cause.message || '办理失败，请重试' } finally { busy.value = false }
}
function upload() {
  return run(async () => {
    const file = await new Promise(resolve => uni.chooseImage({ count: 1, success: res => resolve(res.tempFilePaths[0]), fail: () => resolve(null) }))
    if (!file || !current() || mode.value !== 'payment' || settlementVersion.value !== settlement.value.version) return
    const uploaded = await uploadPhoto(base.value + '/payment-evidence/upload', file, '付款凭证上传失败，请重试')
    if (current() && mode.value === 'payment' && settlementVersion.value === settlement.value.version) proof.value = uploaded.id
  })
}
function save() {
  return run(async () => {
    const action = mode.value
    const data = { reason: reason.value.trim() }
    if (mode.value !== 'submit') data.expectedVersion = settlementVersion.value
    if (!data.reason) throw new Error('请填写办理说明')
    let suffix = '', summary = '车主应得 ' + money(settlement.value.ownerCents) + ' 元'
    if (mode.value === 'submit') {
      if (!/^\d+$/.test(bps.value) || Number(bps.value) > 10000 || !/^\d+(\.\d{1,2})?$/.test(expense.value)) throw new Error('请输入 0 至 10000 的整数基点及有效费用')
      data.commissionPercentBps = Number(bps.value)
      data.expenseCents = Math.round(Number(expense.value) * 100)
      summary = '佣金 ' + data.commissionPercentBps / 100 + '%，费用 ' + money(data.expenseCents) + ' 元'
    } else if (mode.value === 'payment') {
      if (reference.value.trim().length < 3 || !proof.value) throw new Error('请填写有效流水号并上传付款凭证')
      suffix = '/payment-record'
      data.paymentReference = reference.value.trim()
      data.paymentProofAssetId = proof.value
      summary += '，流水 ' + data.paymentReference
    } else {
      suffix = '/review'
      data.approved = mode.value === 'approve'
    }
    const ok = await new Promise(resolve => uni.showModal({ title: actions[mode.value], content: summary, success: res => resolve(res.confirm), fail: () => resolve(false) }))
    if (!ok || !current() || mode.value !== action) return
    if (action !== 'submit' && settlementVersion.value !== settlement.value.version) throw new Error('结算版本已更新，请关闭表单后重新核对')
    await request(base.value + suffix, { method: 'POST', data })
    if (!current()) return
    mode.value = ''
    uni.showToast({ title: '已办理', icon: 'success' })
    emit('saved')
  })
}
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
</style>
