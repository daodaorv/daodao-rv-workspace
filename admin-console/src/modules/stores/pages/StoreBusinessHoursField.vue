<template>
  <div class="hours-field">
    <el-time-picker v-model="range" is-range format="HH:mm" value-format="HH:mm" range-separator="至"
      start-placeholder="开始营业" end-placeholder="结束营业" :clearable="false" style="width: 100%" />
    <small v-if="modelValue && !range">原营业时间：{{ modelValue }}；可重新选择时间范围，未选择时保留原值。</small>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { ElTimePicker } from 'element-plus'
import { parseBusinessHours } from '../store-form-fields'
const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const range = computed({
  get: () => parseBusinessHours(props.modelValue),
  set: (value: [string, string] | null) => {
    if (value?.length === 2) emit('update:modelValue', value.join('-'))
  }
})
</script>
<style scoped>
.hours-field { width: 100%; }
small { color: var(--el-text-color-secondary); }
</style>
