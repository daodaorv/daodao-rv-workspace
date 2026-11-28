<template>
  <div class="hours-field">
    <div class="hours-range">
      <input :value="start" type="time" aria-label="开始营业" placeholder="开始营业" @input="setTime('start', $event)" />
      <span>至</span>
      <input :value="end" type="time" aria-label="结束营业" placeholder="结束营业" @input="setTime('end', $event)" />
    </div>
    <small v-if="modelValue && !parseBusinessHours(modelValue)">原营业时间：{{ modelValue }}；可重新选择时间范围，未选择时保留原值。</small>
  </div>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { parseBusinessHours } from '../store-form-fields'
const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const start = ref('')
const end = ref('')
watch(() => props.modelValue, value => {
  const range = parseBusinessHours(value)
  start.value = range?.[0] ?? ''
  end.value = range?.[1] ?? ''
}, { immediate: true })
function setTime(field: 'start' | 'end', event: Event) {
  const input = event.target as HTMLInputElement
  if (field === 'start') start.value = input.value
  else end.value = input.value
  if (start.value && end.value) emit('update:modelValue', `${start.value}-${end.value}`)
}
</script>
<style scoped>
.hours-field { width: 100%; }
.hours-range { display: flex; align-items: center; gap: 8px; }
.hours-range input { flex: 1; min-width: 0; padding: 5px 8px; font: inherit; color: inherit; border: 1px solid var(--el-border-color); border-radius: var(--el-border-radius-base); }
small { color: var(--el-text-color-secondary); }
</style>
