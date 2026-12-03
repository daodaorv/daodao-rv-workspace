<template>
  <view class="direction-b-screen">
    <view v-for="item in booking.refunds" :key="item.refundNo">
      <view>{{ item.refundNo }} · ¥{{ item.amount }} · {{ item.statusText || refundLabels[item.status] || '待核对' }}</view>
      <view v-if="manage && item.status === 'pending'" class="operation-actions">
        <button class="action action-primary" :disabled="busy" @tap="review(item, 'approve')">批准原路退款</button>
        <button class="action refund-reject" :disabled="busy" @tap="review(item, 'reject')">驳回退款</button>
      </view>
      <button class="action" v-if="manage && ['processing','needs_review'].includes(item.status)" size="mini" :disabled="busy" @tap="query(item)">核对渠道</button>
    </view>
    <template v-if="manage && booking.status === 'paid' && booking.paymentStatus === 'success'">
      <button class="action" v-if="!editing" size="mini" @tap="editing = true">发起退款</button>
      <view v-else>
        <input v-model="amount" type="digit" placeholder="退款金额（元）" />
        <input v-model.trim="reason" maxlength="300" placeholder="退款原因" />
        <button class="action" size="mini" :disabled="busy || !reason || !(Number(amount) > 0)" @tap="create">提交退款申请</button>
      </view>
    </template>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request, getSessionAccountId } from '../utils/api.js'
const props = defineProps({ booking: { type: Object, required: true }, manage: Boolean, campsite: Boolean })
const refundLabels = { pending: '待审核', processing: '渠道处理中', succeeded: '已退款', failed: '退款失败', rejected: '已驳回', needs_review: '待核对' }
const emit = defineEmits(['changed'])
const editing = ref(false), busy = ref(false), error = ref(''), amount = ref(''), reason = ref('')
let requestKey = ''
async function run(title, path, method, data) {
  if (!props.manage || busy.value) return
  busy.value = true; error.value = ''
  const actor = getSessionAccountId()
  try {
    const confirm = await new Promise(resolve => uni.showModal({ title, content: `${props.campsite ? '营地' : '旅游'}订单 ${props.booking.orderNo}`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirm || actor !== getSessionAccountId()) return
    await request((props.campsite ? '/ops/v1/campsites/' : '/ops/v1/tours/') + path, { method, data })
    if (actor !== getSessionAccountId()) return
    requestKey = ''; editing.value = false; amount.value = ''; reason.value = ''
    emit('changed')
  } catch (cause) { if (actor === getSessionAccountId()) error.value = cause.message }
  finally { busy.value = false }
}
function create() {
  if (!requestKey) requestKey = `tour-${Date.now()}-${Math.random().toString(36).slice(2)}`
  return run('提交退款申请', 'bookings/' + encodeURIComponent(props.booking.orderNo) + '/refunds', 'POST', { amount: Number(amount.value), reason: reason.value, requestKey })
}
function review(item, action) { return run(action === 'approve' ? `确认原路退回 ¥${item.amount}` : '驳回退款申请', 'refunds/' + encodeURIComponent(item.refundNo) + '/review', 'PATCH', { action }) }
function query(item) { return run('核对退款渠道状态', 'refunds/' + encodeURIComponent(item.refundNo) + '/query', 'POST', {}) }
</script>

<style scoped>
.refund-reject:not([disabled]) {
  border-color: var(--dd-danger);
  color: var(--dd-danger);
}
</style>

<style scoped src="../styles/operations-direction-b.css"></style>
