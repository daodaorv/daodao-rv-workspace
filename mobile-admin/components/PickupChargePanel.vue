<template>
  <view>
    <button :disabled="busy" @tap="load">选择交车收费项目</button>
    <picker v-if="options.length" :range="options" range-key="label" :disabled="busy" @change="select">
      <view>{{ selected?.label || '请选择收费项目' }}</view>
    </picker>
    <view v-if="selected">
      <input v-if="selected.pricingUnit !== 'per_order'" v-model="quantity" type="number" placeholder="请输入数量" />
      <text v-if="valid">预计费用：¥{{ (selected.amountCents * Number(quantity) / 100).toFixed(2) }}</text>
      <button :disabled="busy || !valid" @tap="submit">提交给客户确认</button>
    </view>
    <text>{{ message }}</text>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'
const props = defineProps({ orderId: String })
const emit = defineEmits(['charged'])
const actor = getSessionAccountId()
const options = ref([]), selected = ref(null), quantity = ref('1'), message = ref(''), busy = ref(false)
const valid = computed(() => selected.value && Number.isInteger(Number(quantity.value)) && Number(quantity.value) >= 1 && Number(quantity.value) <= (selected.value.maxQuantity ?? 100))
const path = () => '/ops/v1/orders/' + encodeURIComponent(props.orderId)
function select(event) {
  selected.value = options.value[Number(event.detail.value)]
  quantity.value = '1'
}
async function load() {
  busy.value = true
  selected.value = null
  options.value = []
  try {
    const rows = await request(path() + '/additional-charge-options')
    options.value = rows.map(row => ({ ...row, label: row.name + ' · ¥' + (row.amountCents / 100).toFixed(2) }))
    message.value = rows.length ? '' : '当前暂无可追加的费用项目'
  } catch (e) { message.value = e.message || '读取费用失败' }
  finally { busy.value = false }
}
async function submit() {
  if (busy.value || !valid.value) return
  busy.value = true
  try {
    const item = selected.value
    const confirmed = await new Promise(resolve => uni.showModal({ title: '新增交车附加费用', content: `提交${item.name}，数量 ${quantity.value}，请客户在30分钟内确认并支付。`, success: res => resolve(res.confirm), fail: () => resolve(false) }))
    if (!confirmed || !actor || actor !== getSessionAccountId()) return
    await request(path() + '/delivery-additional-charges', { method: 'POST', data: { feeId: item.feeId, version: item.version, quantity: Number(quantity.value) } })
    selected.value = null
    message.value = '已提交给客户确认'
    emit('charged')
  } catch (e) { message.value = e.message || '提交费用失败' }
  finally { busy.value = false }
}
</script>
