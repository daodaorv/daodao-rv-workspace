<template>
  <view
    ><text>还车费用及实物接收</text><button @tap="load">读取收费项目与接收记录</button
    ><text v-if="receipt">车辆已收回：{{ receipt.note }}</text
    ><view v-else-if="canReceive && receiptLoaded"
      ><input v-model="receiptNote" placeholder="实际收车情况" /><button
        :disabled="busy || receiptNote.trim().length < 2 || !vehicleId"
        @tap="receive"
      >
        登记车辆已收回
      </button></view
    ><view v-if="editable && chargeOptionsLoaded"><picker :range="names" :value="index" @change="index = Number($event.detail.value)"
      ><view>收费项目：{{ names[index] }}</view></picker
    ><input v-model="difference" maxlength="120" placeholder="关联差异，如起居室钥匙缺失" /><input
      v-model="reason"
      maxlength="500"
      placeholder="发生事项和依据"
    /><input type="number" v-model="qty" placeholder="数量" /><input
      v-if="!index"
      v-model="price"
      type="digit"
      placeholder="手工单价（元）"
    /><text v-if="chargeError">{{ chargeError }}</text><button :disabled="busy || !!chargeError || !difference.trim() || reason.trim().length < 2" @tap="submit">
      提交费用</button
    ></view><text>{{ message }}</text></view
  >
</template>
<script setup>
import { ref, computed, onMounted } from 'vue'
import { request } from '../utils/api.js'
import { chargeStatuses } from '../utils/rental-charge-status.mjs'
const props = defineProps({ orderId: String, taskId: String, vehicleId: String, editable: Boolean, canReceive: Boolean })
const emit = defineEmits(['charged'])
const options = ref([]),
  index = ref(0),
  chargeOptionsLoaded = ref(false),
  receiptLoaded = ref(false),
  names = computed(() => ['手工定价（需复核）', ...options.value.map((f) => f.name)]),
  receipt = ref(null),
  receiptNote = ref(''),
  difference = ref(''),
  reason = ref(''),
  qty = ref('1'),
  price = ref(''),
  busy = ref(false),
  message = ref('')
const path = () => '/ops/v1/orders/' + encodeURIComponent(props.orderId)
const chargeError = computed(() => {
  const quantity = Number(qty.value)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) return '数量请填写 1 至 100 的整数'
  if (!index.value && (!/^\d+(\.\d{1,2})?$/.test(price.value) || Number(price.value) <= 0 || Number(price.value) > 21474836.47)) {
    return '请填写有效手工单价，最多保留两位小数'
  }
  return ''
})
async function load() {
  const r = await Promise.allSettled([
    request(path() + '/return-charge-options'),
    request(path() + '/return-receipt')
  ])
  chargeOptionsLoaded.value = r[0].status === 'fulfilled'
  receiptLoaded.value = r[1].status === 'fulfilled'
  options.value = chargeOptionsLoaded.value ? r[0].value : []
  receipt.value = receiptLoaded.value && r[1].value?.taskId === props.taskId ? r[1].value : null
  index.value = 0
  message.value = r
    .filter((v) => v.status === 'rejected')
    .map((v) => v.reason?.message || '读取失败')
    .join('；')
}
onMounted(load)
async function receive() {
  if (busy.value || !props.canReceive || !receiptLoaded.value) return
  busy.value = true
  try {
    await request(path() + '/return-receipt', {
      method: 'POST',
      data: { taskId: props.taskId, vehicleId: props.vehicleId, note: receiptNote.value }
    })
    await load()
  } catch (e) {
    message.value = e.message || '收车登记失败'
  } finally {
    busy.value = false
  }
}
async function submit() {
  if (busy.value || chargeError.value || !difference.value.trim() || reason.value.trim().length < 2) return
  busy.value = true
  try {
    const fee = options.value[index.value - 1]
    const charge = await request(path() + '/return-charges', {
      method: 'POST',
      data: {
        taskId: props.taskId,
        differenceKey: difference.value.trim(),
        reason: reason.value.trim(),
        quantity: Number(qty.value),
        ...(fee
          ? { feeId: fee.feeId, version: fee.version }
          : { unitPriceCents: Math.round(Number(price.value) * 100) })
      }
    })
    difference.value = ''
    reason.value = ''
    qty.value = '1'
    price.value = ''
    emit('charged')
    message.value = '费用状态：' + (chargeStatuses[charge.status] || '状态待核查')
  } catch (e) {
    message.value = e.message || '提交失败'
  } finally {
    busy.value = false
  }
}
</script>
