<template>
  <view class="card">
    <button v-if="!draft" size="mini" @tap="edit">编辑车辆基本资料</button>
    <view v-else>
      <label v-for="field in fields" :key="field.key">{{ field.label }}<input v-model="draft[field.key]" :type="field.numeric ? 'number' : 'text'" maxlength="500" :disabled="busy" /></label>
      <view v-if="error" class="error">{{ error }}</view>
      <button size="mini" :disabled="busy" @tap="save">保存基本资料</button>
      <button size="mini" :disabled="busy" @tap="draft = null">取消</button>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ vehicle: { type: Object, required: true } })
const emit = defineEmits(['refresh'])
const fields = [{ key: 'name', label: '车辆名称' }, { key: 'seats', label: '座位数', numeric: true }, { key: 'beds', label: '床位数', numeric: true }, { key: 'transmission', label: '变速箱' }, { key: 'fuelType', label: '燃料类型' }]
const draft = ref(null), busy = ref(false), error = ref('')
function edit() {
  draft.value = Object.fromEntries(fields.map(({ key }) => [key, String(props.vehicle[key])]))
  error.value = ''
}
async function save() {
  if (busy.value) return
  const previous = {}, changes = {}
  for (const { key, label, numeric } of fields) {
    const input = String(draft.value[key]).trim()
    if ((numeric && (!/^\d+$/.test(input) || Number(input) > 2147483647)) || (key === 'name' && !input)) { error.value = `请填写有效的${label}`; return }
    const value = numeric ? Number(input) : input
    if (value !== props.vehicle[key]) { changes[key] = value; previous[key] = props.vehicle[key] }
  }
  if (!Object.keys(changes).length) { draft.value = null; return }
  busy.value = true
  try {
    await request('/ops/v1/vehicles/' + encodeURIComponent(props.vehicle.id) + '/basic-profile', { method: 'PATCH', data: { previous, changes } })
    emit('refresh')
  } catch (cause) {
    if ([403,404,409].includes(cause.statusCode)) { uni.showModal({ title: '资料未保存', content: cause.message, showCancel: false }); emit('refresh') }
    else error.value = cause.message || '车辆资料保存失败'
  } finally { busy.value = false }
}
</script>
