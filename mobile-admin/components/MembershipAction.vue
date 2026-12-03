<template>
  <form class="card operation-panel" @submit="confirm">
    <view class="section-title">{{ action.label }}</view>
    <view v-if="row.orderNo">订单：{{ row.orderNo }}</view><view v-if="row.refundNo">退款单：{{ row.refundNo }}</view>
    <view v-if="row.benefitName">权益：{{ row.benefitName }}</view>
    <view v-if="accountId">会员账号：{{ accountId }}</view>
    <label v-if="action.code === 'grant'">套餐<picker :range="packages" range-key="name" @change="packageIndex = Number($event.detail.value)"><view>{{ packages[packageIndex]?.name || '暂无可选套餐' }}</view></picker></label>
    <label v-if="action.number">{{ action.number }}<input v-model="quantity" :type="action.code === 'adjust' ? 'text' : action.code === 'refund' ? 'digit' : 'number'" /></label>
    <label>办理原因<input v-model.trim="reason" maxlength="120" /></label>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action action-primary" form-type="submit" :disabled="busy" size="mini">确认办理</button><button class="action" :disabled="busy" size="mini" @tap="$emit('cancel')">取消</button>
  </form>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ action: { type: Object, required: true }, row: { type: Object, required: true } })
const emit = defineEmits(['cancel','saved'])
const packages = ref([]), packageIndex = ref(0), reason = ref(''), busy = ref(false), error = ref('')
const quantity = ref(props.action.code === 'refund' ? String(props.row.amount) : '1')
const accountId = computed(() => props.row.accountId || props.row.account?.id || '')
const key = `wx-member-${Date.now()}-${Math.random().toString(36).slice(2,12)}`
onMounted(async () => {
  if (props.action.code !== 'grant') return
  busy.value = true
  try { packages.value = (await request('/ops/v1/membership/packages', { data: { status: 'active' } })).packages }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
})
function operation() {
  const code = props.action.code, row = props.row, n = Number(quantity.value)
  const note = reason.value
  if (!note) throw new Error('请填写办理原因')
  if (code === 'refund' && (!/^\d+(\.\d{1,2})?$/.test(quantity.value) || n <= 0)) throw new Error('请输入大于零的退款金额，最多两位小数')
  if (code !== 'refund' && props.action.number && (!Number.isSafeInteger(n) || n === 0 || (code !== 'adjust' && n < 0))) throw new Error('请核对数量或金额')
  switch (code) {
    case 'refund': return { path: 'refunds', data: { orderNo: row.orderNo, amount: n, reason: note } }
    case 'approve': case 'reject': return { path: 'refunds/' + encodeURIComponent(row.id) + '/review', method: 'PATCH', data: { action: code, remark: note } }
    case 'adjust': return { path: 'growth-ledgers/adjust', data: { accountId: accountId.value, points: n, reason: note, sourceId: key } }
    case 'grant': {
      const pkg = packages.value[packageIndex.value]; if (!pkg) throw new Error('请选择有效的套餐')
      return { path: 'manual-grants', data: { accountId: accountId.value, packageId: pkg.id, reason: note, idempotencyKey: key } }
    }
    default: return { path: `entitlements/${encodeURIComponent(row.id)}/${code}`, data: { accountId: accountId.value, expectedVersion: row.version, idempotencyKey: key, reason: note, ...(code === 'consume' ? { quantity: n } : {}) } }
  }
}
async function confirm() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    const {path, method = 'POST', data} = operation()
    const answer = await new Promise((resolve, reject) => uni.showModal({ title: props.action.label, content: `确认${props.action.label}？${props.action.number ? props.action.number + '：' + quantity.value + '。' : ''}原因：${reason.value}`, success: resolve, fail: reject }))
    if (!answer.confirm) return
    await request('/ops/v1/membership/' + path, { method, data, idempotencyKey: key }); emit('saved')
  } catch (cause) { error.value = cause.message || '办理失败，请核对记录' }
  finally { busy.value = false }
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>
