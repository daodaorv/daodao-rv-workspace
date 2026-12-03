<template>
  <view class="direction-b-screen service-order-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action service-order-secondary" size="mini" :disabled="busy" @tap="load(page + 1)">重试</button>
    <picker v-if="rows.length" :range="rows" range-key="label" @change="select"
      ><view class="service-order-field service-order-picker">{{ chosen?.label || prompt }}</view></picker
    >
    <view v-else-if="!error && !busy">暂无可选{{ label }}</view>
    <button v-if="rows.length < total" class="action service-order-secondary" size="mini" :disabled="busy" @tap="load(page + 1)">
      更多{{ label }}
    </button>
  </view>
</template>
<script setup>
import { ref, watch } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({
  kind: { type: String, required: true },
  label: String,
  prompt: String,
  serviceCode: String,
  storeId: String
})
const emit = defineEmits(['select'])
const rows = ref([]),
  total = ref(0),
  page = ref(0),
  busy = ref(false),
  error = ref(''),
  chosen = ref(null)
let generation = 0
async function load(next) {
  const version = generation
  busy.value = true
  error.value = ''
  try {
    const result = await request('/ops/v1/service-work-orders/' + props.kind + '-options', {
      data: {
        ...(props.serviceCode ? { serviceCode: props.serviceCode } : {}),
        ...(props.storeId ? { storeId: props.storeId } : {}),
        page: next,
        pageSize: 50
      }
    })
    if (version !== generation) return
    const options = result.items.map((row) => ({
      ...row,
      label: [row.name, row.licensePlate].filter(Boolean).join(' · ')
    }))
    rows.value = next === 1 ? options : [...rows.value, ...options]
    page.value = result.page
    total.value = result.total
  } catch (cause) {
    if (version === generation) error.value = cause.message
  } finally {
    if (version === generation) busy.value = false
  }
}
function select(e) {
  chosen.value = rows.value[Number(e.detail.value)]
  if (chosen.value) emit('select', chosen.value)
}
watch(
  () => [props.kind, props.serviceCode, props.storeId],
  () => {
    generation++
    rows.value = []
    page.value = 0
    total.value = 0
    chosen.value = null
    load(1)
  },
  { immediate: true }
)
</script>

<style scoped src="../styles/service-work-orders-direction-b.css"></style>
