<template>
  <view v-if="requote">
    <view v-if="locked">主订单当前报价已锁定</view>
    <button v-else-if="!editing" class="action" :disabled="disabled" @tap="editing = true">调整报价</button>
    <view v-else>
      <view v-if="error" role="alert">{{ error }}</view>
      <view>免费 <switch :checked="isFree" :disabled="disabled || busy" @change="isFree = $event.detail.value; confirmed = false" /></view>
      <input v-if="!isFree" v-model="amount" :disabled="disabled || busy" type="digit" placeholder="报价（元）" @input="confirmed = false" />
      <view>客户已确认本次报价 <switch :checked="confirmed" :disabled="disabled || busy" @change="confirmed = $event.detail.value" /></view>
      <button class="action action-primary" :disabled="disabled || busy || !payload" @tap="save">保存报价</button>
      <button class="action" :disabled="disabled || busy" @tap="reset">取消</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId } from '../../utils/api.js'
import { enterpriseQuotePayload, type EnterpriseRequoteAction } from '../../../shared/ui/enterprise-quote.ts'
import { proofReviewError } from '../../../shared/ui/enterprise-proof-review.ts'

const props = defineProps<{ subOrderId: string; locked: boolean; disabled?: boolean; requote?: EnterpriseRequoteAction }>()
const amount = ref(''), error = ref('')
const editing = ref(false), isFree = ref(false), confirmed = ref(false), busy = ref(false)
const payload = computed(() => enterpriseQuotePayload(amount.value, isFree.value, confirmed.value))
const actor = getSessionAccountId()
let mounted = true
const active = () => mounted && actor === getSessionAccountId()
function reset() {
  editing.value = false
  amount.value = ''
  isFree.value = false
  confirmed.value = false
  error.value = ''
}
async function save() {
  const quote = payload.value
  if (!active() || !props.requote || props.locked || props.disabled || busy.value || !quote) return
  busy.value = true
  error.value = ''
  try {
    await props.requote(props.subOrderId, quote.amount, quote.enterpriseConfirmed, quote.isFree)
    if (!active()) return
    reset()
  } catch (cause) {
    if (active()) error.value = proofReviewError(cause)
  } finally {
    if (active()) busy.value = false
  }
}
onBeforeUnmount(() => { mounted = false })
</script>
