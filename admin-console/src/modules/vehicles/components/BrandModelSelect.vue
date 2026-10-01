<template>
  <div class="model-select">
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button @click="load">重试</el-button></el-alert>
    <el-select :model-value="modelValue || undefined" :disabled="disabled" :loading="loading" filterable clearable placeholder="请选择品牌车型" @update:model-value="select">
      <el-option v-for="item in items" :key="item.id" :value="item.id" :label="`${item.brand} · ${item.model}`" />
    </el-select>
    <small v-if="!loading && !error && !items.length">暂无有效车型，请先在品牌车型库完善资料。</small>
  </div>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { request } from '@/api/http'
defineProps<{ modelValue?: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
type Profile = { id: string; brand: string; model: string; status: string }
const items = ref<Profile[]>([]), loading = ref(false), error = ref('')
function select(value: string | undefined) { emit('update:modelValue', value || '') }
async function load() {
  loading.value = true; error.value = ''
  try {
    const rows: Profile[] = []
    for (let page = 1; ; page++) {
      const data = await request<{ items: Profile[]; pagination: { pages: number } }>(`/admin/v1/brand-models?page=${page}&pageSize=50`)
      rows.push(...data.items.filter(item => item.status === 'active'))
      if (!data.items.length || page >= data.pagination.pages) break
    }
    items.value = rows
  } catch (e) { error.value = e instanceof Error ? e.message : '车型资料加载失败' }
  finally { loading.value = false }
}
onMounted(load)
</script>
<style scoped>.model-select{display:grid;gap:8px;width:100%}.model-select :deep(.el-select){width:100%}small{color:#667085}</style>
