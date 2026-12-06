<template>
  <section>
    <h4>实物接收与费用</h4>
    <el-button @click="load">读取还车办理信息</el-button>
    <p v-if="receipt">车辆已收回 · {{ receipt.note }}</p>
    <el-button v-else-if="vehicleId" @click="receive">登记车辆已收回</el-button
    ><el-form v-if="editable" label-position="top"
      ><el-form-item label="收费项目"
        ><el-select v-model="choice"
          ><el-option label="手工定价（需复核）" value="manual" /><el-option
            v-for="f in options"
            :key="f.feeId"
            :label="f.name"
            :value="f.feeId" /></el-select></el-form-item
      ><el-form-item label="关联差异"
        ><el-input v-model="difference" placeholder="例如起居室钥匙缺失" maxlength="120" /></el-form-item
      ><el-form-item label="事项及收费依据"><el-input v-model="reason" maxlength="500" /></el-form-item
      ><el-form-item label="数量"><el-input-number v-model="qty" :min="1" :max="100" /></el-form-item
      ><el-form-item v-if="choice === 'manual'" label="单价（元）"
        ><el-input-number v-model="price" :min="0.01" :precision="2" /></el-form-item
      ><el-button :disabled="busy || !difference.trim() || reason.trim().length < 2" @click="submit"
        >提交费用</el-button
      ></el-form
    >
    <p role="status">{{ message }}</p>
  </section>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { request } from '../../api/http'
const props = defineProps<{ orderId: string; taskId: string; vehicleId?: string; editable: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const options = ref<Array<{ feeId: string; name: string; version: number }>>([]),
  receipt = ref<{ note: string } | null>(null),
  choice = ref('manual'),
  difference = ref(''),
  reason = ref(''),
  qty = ref(1),
  price = ref(1),
  busy = ref(false),
  message = ref('')
const path = () => '/admin/v1/orders/' + encodeURIComponent(props.orderId)
async function load() {
  const results = await Promise.allSettled([
    request<typeof options.value>(path() + '/return-charge-options'),
    request<typeof receipt.value>(path() + '/return-receipt')
  ])
  if (results[0].status === 'fulfilled') options.value = results[0].value
  if (results[1].status === 'fulfilled') receipt.value = results[1].value
  message.value = results
    .filter((r) => r.status === 'rejected')
    .map((r) => String(r.reason?.message || '读取失败'))
    .join('；')
}
async function receive() {
  try {
    const { value } = await ElMessageBox.prompt('请填写实际接收情况', '登记实物收车', {
      inputValidator: (v) => Boolean(v && v.trim().length >= 2) || '请至少填写两个字'
    })
    await request(path() + '/return-receipt', {
      method: 'POST',
      body: JSON.stringify({ taskId: props.taskId, vehicleId: props.vehicleId, note: value })
    })
    await load()
    emit('changed')
  } catch (e) {
    if (e instanceof Error) message.value = e.message
  }
}
async function submit() {
  busy.value = true
  try {
    const fee = options.value.find((f) => f.feeId === choice.value)
    const body = {
      taskId: props.taskId,
      differenceKey: difference.value.trim(),
      reason: reason.value.trim(),
      quantity: qty.value,
      ...(fee
        ? { feeId: fee.feeId, version: fee.version }
        : { unitPriceCents: Math.round(price.value * 100) })
    }
    await request(path() + '/return-charges', { method: 'POST', body: JSON.stringify(body) })
    message.value = fee ? '费用已登记，请客户确认' : '手工费用已提交复核'
    emit('changed')
  } catch (e) {
    message.value = e instanceof Error ? e.message : '提交失败'
  } finally {
    busy.value = false
  }
}
</script>
