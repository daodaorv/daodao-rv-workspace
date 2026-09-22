<template>
  <div class="tags-field">
    <el-checkbox-group v-model="selected" :max="20">
      <el-checkbox v-for="tag in options" :key="tag" :value="tag" border>{{ tag }}</el-checkbox>
    </el-checkbox-group>
    <div class="custom-tag">
      <el-input v-model="draft" :placeholder="`新增${label}标签`" :aria-label="`新增${label}标签`" @keydown.enter.prevent="addTag" />
      <el-button @click="addTag">添加标签</el-button>
    </div>
    <small>可勾选或自定义添加，最多选择 20 项。</small>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElButton, ElCheckbox, ElCheckboxGroup, ElInput, ElMessage } from 'element-plus'
import { normalizeStoreTags } from '../store-form-fields'
const props = defineProps<{ modelValue: string; presets: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const draft = ref('')
const customOptions = ref<string[]>([])
watch(() => props.modelValue, value => {
  customOptions.value = [...new Set([...customOptions.value, ...normalizeStoreTags(value)])]
}, { immediate: true })
const options = computed(() => [...new Set([...normalizeStoreTags(props.presets), ...customOptions.value])])
const selected = computed({
  get: () => normalizeStoreTags(props.modelValue),
  set: (value: string[]) => emit('update:modelValue', value.join('\n'))
})
function addTag() {
  const tag = draft.value.trim()
  if (!tag) return
  if (/[\n,，;；]/.test(tag)) { ElMessage.warning('请一次添加一个标签，不要包含逗号、分号或换行'); return }
  if (selected.value.includes(tag)) { draft.value = ''; return }
  if (selected.value.length >= 20) { ElMessage.warning('最多选择 20 项标签'); return }
  customOptions.value = [...new Set([...customOptions.value, tag])]
  selected.value = [...selected.value, tag]
  draft.value = ''
}
</script>
<style scoped>
.tags-field { width: 100%; }
.el-checkbox { margin: 0 8px 8px 0; }
.custom-tag { display: flex; gap: 8px; margin-top: 4px; }
small { color: var(--el-text-color-secondary); }
</style>
