<template>
  <view class="card">
    <button v-if="!draft" size="mini" :disabled="busy" @tap="edit">编辑车辆规格与设备</button>
    <view v-else>
      <VehicleSpecificationFields :draft="draft" />
      <label>车辆特色（每行一项）<textarea v-model="draft.features" maxlength="-1" /></label>
      <label>车辆标签（每行一项）<textarea v-model="draft.tags" maxlength="-1" /></label>
      <button size="mini" :disabled="busy" @tap="save">保存车辆规格</button>
      <button size="mini" :disabled="busy" @tap="draft = null">取消编辑</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import VehicleSpecificationFields from './VehicleSpecificationFields.vue'
import { request } from '../utils/api.js'
import { specificationDraft, specificationPayload } from '../utils/vehicle-specification.mjs'
const props = defineProps({ vehicleId: { type: String, required: true } })
const draft = ref(null), busy = ref(false), error = ref('')
let original
const path = () => '/ops/v1/vehicles/' + encodeURIComponent(props.vehicleId) + '/specification'
function lines(value) { return [...new Set(value.split('\n').map(item => item.trim()).filter(Boolean))] }
async function edit() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    original = await request(path())
    draft.value = { ...specificationDraft(original), features: (original.features || []).join('\n'), tags: (original.tags || []).join('\n') }
  } catch (cause) { error.value = cause.message || '规格读取失败' }
  finally { busy.value = false }
}
async function save() {
  if (busy.value || !draft.value) return
  busy.value = true; error.value = ''
  try {
    const changes = { ...specificationPayload(draft.value), features: lines(draft.value.features), tags: lines(draft.value.tags) }
    await request(path(), { method: 'PATCH', data: { previous: original, changes } })
    draft.value = null
    uni.showToast({ title: '车辆规格已保存', icon: 'success' })
  } catch (cause) {
    error.value = cause.message || '车辆规格保存失败'
    if ([403,404,409].includes(cause.statusCode)) draft.value = null
  } finally { busy.value = false }
}
</script>
