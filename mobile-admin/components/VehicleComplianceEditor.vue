<template>
  <view class="card">
    <button v-if="!draft" size="mini" @tap="edit">编辑保险、年检与维保日期</button>
    <view v-else>
      <picker :range="options" range-key="label" :value="insuranceIndex" @change="draft.insuranceStatus = options[Number($event.detail.value)].code"><view>保险状态：{{ options[insuranceIndex]?.label || '待核查' }}</view></picker>
      <view v-for="field in dates" :key="field.key">
        <picker mode="date" :value="draft[field.key] || ''" @change="draft[field.key] = $event.detail.value"><view>{{ field.label }}：{{ draft[field.key] || '未登记' }}</view></picker>
        <button v-if="draft[field.key]" size="mini" @tap="draft[field.key] = null">清除{{ field.label }}</button>
      </view>
      <view v-if="error" class="error">{{ error }}</view>
      <button size="mini" :disabled="busy" @tap="save">保存资料</button><button size="mini" :disabled="busy" @tap="draft = null">取消</button>
    </view>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ vehicle: { type: Object, required: true } })
const emit = defineEmits(['refresh'])
const options = [{ code: null, label: '未登记' }, { code: 'insured', label: '在保' }, { code: 'uninsured', label: '未投保' }]
const dates = [{ key: 'insuranceExpireAt', label: '保险到期' }, { key: 'inspectionExpireAt', label: '年检到期' }, { key: 'nextMaintenanceAt', label: '下次维保' }]
const draft = ref(null), busy = ref(false), error = ref('')
const insuranceIndex = computed(() => options.findIndex(option => option.code === draft.value?.insuranceStatus))
let original = {}
function edit() {
  original = { insuranceStatus: props.vehicle.insuranceStatus ?? null }
  for (const { key } of dates) original[key] = props.vehicle[key]?.slice(0,10) || null
  draft.value = { ...original }; error.value = ''
}
async function save() {
  if (busy.value) return
  const changes = {}, previous = {}
  for (const key of Object.keys(original)) if (draft.value[key] !== original[key]) { changes[key] = draft.value[key]; previous[key] = original[key] }
  if (!Object.keys(changes).length) { draft.value = null; return }
  busy.value = true
  try {
    await request('/ops/v1/vehicles/' + encodeURIComponent(props.vehicle.id) + '/compliance', { method: 'PATCH', data: { previous, changes } })
    draft.value = null; emit('refresh')
  } catch (cause) {
    if ([403,404,409].includes(cause.statusCode)) { uni.showModal({ title: '资料未保存', content: cause.message, showCancel: false }); emit('refresh') }
    else error.value = cause.message
  } finally { busy.value = false }
}
</script>
