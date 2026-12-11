<template>
  <section class="panel" aria-label="履约通知">
    <div class="panel__header"><h3>履约通知</h3><el-button :loading="loading" @click="load(1)">刷新通知</el-button></div>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-table v-loading="loading" :data="items" row-key="id" empty-text="暂无履约通知">
      <el-table-column prop="title" label="事项" /><el-table-column prop="content" label="通知内容" />
      <el-table-column label="阅读状态" width="120"><template #default="{ row }">
        <span v-if="row.readAt">已读</span><el-button v-else link type="primary" :disabled="pending.has(row.id)" @click="markRead(row)">标为已读</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-if="total > pageSize" :current-page="page" :page-size="pageSize" :total="total" layout="prev, pager, next" @current-change="load" />
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { request } from '@/api/http'

type Notice = { id: string; title: string; content: string; readAt: string | null }
const base = '/ops/v1/handoff-notifications'
const items = ref<Notice[]>([]), page = ref(1), total = ref(0), loading = ref(false), error = ref('')
const pending = ref(new Set<string>())
const pageSize = 10
let version = 0
async function load(next: number) {
  const current = ++version
  loading.value = true
  error.value = ''
  try {
    const response = await request<{ items: Notice[]; pagination: { total: number } }>(`${base}?page=${next}&pageSize=${pageSize}`)
    if (version !== current) return
    items.value = response.items; page.value = next; total.value = response.pagination.total
  } catch {
    if (version !== current) return
    items.value = []; total.value = 0; error.value = '未能读取履约通知，请刷新重试。'
  } finally { if (version === current) loading.value = false }
}
async function markRead(row: Notice) {
  if (pending.value.has(row.id)) return
  pending.value.add(row.id)
  try {
    const result = await request<{ readAt: string }>(`${base}/${encodeURIComponent(row.id)}/read`, { method: 'PUT' })
    row.readAt = result.readAt
  } catch { await load(page.value); error.value = '未能标记已读，请确认当前门店和岗位权限。' }
  finally { pending.value.delete(row.id) }
}
onMounted(() => load(1))
</script>
