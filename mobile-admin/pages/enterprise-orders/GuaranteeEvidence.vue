<template>
  <view class="evidence">
    <view v-if="restriction" class="hint">{{ restriction }}</view>
    <button v-else :disabled="busy || pending" @tap="open = !open">{{ open ? '收起凭证' : '补录保证金凭证' }}</button>
    <view v-if="open && !restriction">
      <view class="warn">实际还车后 30 日终查，超池、迟报或历史缺证转人工处理。缺完整取消证据不免验。</view>
      <radio-group @change="type = $event.detail.value">
        <label v-for="option in types" :key="option"><radio :value="option" :checked="type === option" :disabled="locked" />{{ option === 'vehicle' ? '车辆验车' : '违章终查' }}</label>
      </radio-group>
      <label>{{ type === 'traffic' ? '官方交管终查编号' : '验车记录编号' }}<input v-model="form.recordNo" placeholder="请输入凭证编号" :disabled="locked" /></label>
      <view v-if="sub.actualReturnedAt">已登记还车时间（北京时间）：{{ formatTime(sub.actualReturnedAt) }}</view>
      <label v-else>实际还车时间（北京时间）<input v-model="form.returnedAt" placeholder="年-月-日 时:分" :disabled="locked" /></label>
      <label>{{ type === 'traffic' ? '终查' : '验车' }}时间（北京时间）<input v-model="form.checkedAt" placeholder="例如 2026-12-20 15:30" :disabled="locked" /></label>
      <radio-group @change="form.disputesClosed = $event.detail.value === 'yes'">
        <label><radio value="yes" :checked="form.disputesClosed === true" :disabled="locked" />争议已结案或无争议</label>
        <label><radio value="no" :checked="form.disputesClosed === false" :disabled="locked" />争议未结案</label>
      </radio-group>
      <button v-if="stale" :disabled="busy" @tap="refresh">刷新并核对凭证</button>
      <button v-else :disabled="locked" :loading="pending" @tap="submit">提交凭证并留痕</button>
    </view>
    <view v-if="message" class="warn" role="alert">{{ message }}</view>
  </view>
</template>
<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { submitGuaranteeEvidence } from '../../utils/enterprise-orders.js'
import { buildEvidence, evidenceRestriction } from '../../utils/guarantee-evidence.mjs'
import { retryKeys } from '../../utils/enterprise-guarantee.ts'
const props = defineProps({ sub: Object, busy: Boolean, refresh: Function, formatTime: Function })
const emit = defineEmits(['pending'])
const restriction = computed(() => evidenceRestriction(props.sub))
const types = computed(() => ['vehicle', 'traffic'].filter(value => props.sub.evidenceTypes?.includes(value)))
const type = ref(types.value[0]), open = ref(false), pending = ref(false), stale = ref(false), message = ref('')
const locked = computed(() => pending.value || props.busy || stale.value)
const keys = retryKeys()
const forms = reactive({})
const form = computed(() => forms[type.value] ??= { recordNo: '', checkedAt: '', returnedAt: '', disputesClosed: null })
watch(() => props.sub, () => {
  stale.value = false
  if (!types.value.includes(type.value)) type.value = types.value[0]
})
async function submit() {
  if (locked.value || restriction.value) return
  const sub = props.sub
  pending.value = true
  emit('pending', true)
  try {
    const data = buildEvidence(sub, { ...form.value, guaranteeType: type.value })
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认提交凭证', content: `子订单 ${sub.subOrderNo}，凭证 ${data.recordNo}。提交后将记录操作人员和时间。若保证金已结清，确认转人工追踪，不会直接扣款。`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || sub !== props.sub) return
    const result = await submitGuaranteeEvidence(sub.id, { ...data, idempotencyKey: keys.forRequest(sub.id, 'evidence', data) })
    message.value = result?.manualReview === true
      ? (typeof result.message === 'string' && /[\u3400-\u9fff]/.test(result.message) ? result.message : '迟报已转人工处理') + '。凭证和资金未变动，不会直接扣款。'
      : '凭证已提交，请核对最新状态。'
    delete forms[type.value]
  } catch (error) {
    if (error.statusCode !== 409) {
      message.value = (/[\u3400-\u9fff]/.test(error.message) ? error.message : '提交失败') + ' 原参数重试沿用原请求编号。'
      return
    }
    message.value = '记录已变化，刷新后请重新确认，新提交将使用新请求编号。'
  } finally { pending.value = false; emit('pending', false) }
  keys.reset(sub.id, 'evidence')
  stale.value = true
  await props.refresh()
}
</script>
<style scoped>
.evidence { font-variant-numeric: tabular-nums; margin-top: 16rpx; line-height: 1.6; }
.hint { color: var(--dd-text-secondary); font-size: var(--dd-mobile-support); }
.warn { border-left: 6rpx solid var(--dd-warning); padding: 16rpx; background: var(--dd-warning-soft); color: var(--dd-ink); }
label { display: block; margin: 16rpx 0; }
button, input { font-size: var(--dd-mobile-body); border: 1px solid var(--dd-line); padding: 12rpx; min-height: 80rpx; border-radius: var(--dd-radius); background: var(--dd-surface); }
button { color: var(--dd-nav); }
button:not([disabled]):hover, button:not([disabled]):active { background: var(--dd-teal-100); }
button[disabled] { opacity: .55; }
input:focus, button:focus-visible { outline: 2px solid var(--dd-nav); }
</style>
