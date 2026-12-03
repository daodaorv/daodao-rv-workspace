<template>
  <el-form label-position="top" @submit.prevent="submit">
    <p class="cost-binding">{{ vehicle }} · {{ store }}</p>
    <el-form-item label="成本类型">
      <el-select v-model="costType">
        <el-option v-for="type in costTypes" :key="type" :label="type" :value="type" />
      </el-select>
    </el-form-item>
    <el-form-item label="金额（元）">
      <el-input-number v-model="amount" :min="0.01" :max="21474836.47" :precision="2" />
    </el-form-item>
    <el-form-item label="原因说明">
      <el-input v-model="reason" maxlength="1000" type="textarea" show-word-limit />
    </el-form-item>
    <p class="cost-note">成本单不关联租赁订单。车主支付后，车辆所属门店可安排服务。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button type="primary" native-type="submit" :loading="busy" :disabled="!amount || !reason.trim()">
      提交成本单，通知车主确认
    </el-button>
  </el-form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ElAlert, ElButton, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect } from 'element-plus'
import { createHostingCostCharge } from '@/api/hosting'

const props = defineProps<{ bindingId: string; vehicle: string; store: string }>()
const emit = defineEmits<{ saved: [] }>()
const costTypes = ['维修', '保养', '其他运营成本']
const costType = ref(costTypes[0])
const amount = ref<number>()
const reason = ref('')
const busy = ref(false)
const error = ref('')
let previousPayload = ''
let requestId = ''

async function submit() {
  if (busy.value || !amount.value || !reason.value.trim()) return
  const payload = { costType: costType.value, amount: amount.value, reason: reason.value.trim() }
  const key = JSON.stringify(payload)
  if (key !== previousPayload) {
    requestId = `pc-${Date.now()}-${Math.random().toString(36).slice(2)}`
    previousPayload = key
  }
  busy.value = true
  error.value = ''
  try {
    await createHostingCostCharge(props.bindingId, { ...payload, requestId })
    ElMessage.success('成本单已提交，等待车主确认支付')
    emit('saved')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '成本单提交失败'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.cost-binding {
  padding: 12px 14px;
  border-radius: var(--dd-radius);
  background: var(--dd-teal-50);
  color: var(--dd-nav);
  overflow-wrap: anywhere;
}

.cost-note {
  color: var(--dd-text-secondary);
}
</style>
