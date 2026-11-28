<template>
  <view>
    <button v-if="!open" size="mini" @tap="open = true">填写异常金额</button>
    <view v-else>
      <picker :range="responsibilities" range-key="label" :disabled="busy" @change="responsibilityIndex = Number($event.detail.value)">
        <view>责任归属：{{ responsibilities[responsibilityIndex].label }}</view>
      </picker>
      <input v-model="claimAmount" type="digit" placeholder="申报责任金额（元）" :disabled="busy" />
      <input v-model="approvedAmount" type="digit" placeholder="确认责任金额（元）" :disabled="busy" />
      <input v-model="deduction" type="digit" placeholder="拟扣保证金（元）" :disabled="busy" />
      <textarea v-model="description" maxlength="1000" placeholder="请输入处理说明" :disabled="busy" />
      <button size="mini" :disabled="busy" @tap="submit">保存金额方案</button>
      <button size="mini" :disabled="busy" @tap="open = false">收起</button>
      <view v-if="error" class="error">{{ error }}</view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'

const props = defineProps({ incidentId: { type: String, required: true } })
const emit = defineEmits(['saved'])
const responsibilities = [
  { code: 'unknown', label: '待确认' }, { code: 'customer', label: '客户' },
  { code: 'platform', label: '平台' }, { code: 'vehicle_owner', label: '车主' },
  { code: 'third_party', label: '第三方' }, { code: 'shared', label: '共同承担' },
]
const responsibilityIndex = ref(0)
const claimAmount = ref('')
const approvedAmount = ref('')
const deduction = ref('')
const description = ref('')
const open = ref(false)
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  if (!description.value.trim()) {
    error.value = '请填写处理说明'
    return
  }
  const amounts = [claimAmount.value, approvedAmount.value, deduction.value]
  if (amounts.some(amount => amount !== '' && !/^\d+(\.\d{1,2})?$/.test(amount))) {
    error.value = '请输入有效金额，最多保留两位小数'
    return
  }
  busy.value = true
  error.value = ''
  try {
    await request(`/ops/v1/orders/incidents/${encodeURIComponent(props.incidentId)}/resolution`, {
      method: 'POST', data: {
        responsibility: responsibilities[responsibilityIndex.value].code,
        claimAmount: Number(claimAmount.value), approvedClaimAmount: Number(approvedAmount.value),
        deductGuaranteeAmount: Number(deduction.value), resolution: description.value.trim(),
      },
    })
    open.value = false
    claimAmount.value = ''
    approvedAmount.value = ''
    deduction.value = ''
    description.value = ''
    responsibilityIndex.value = 0
    emit('saved')
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
}
</script>
