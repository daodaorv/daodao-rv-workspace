<template>
  <section v-if="enabled && auth.hasPermission('fulfillment.dispatch')">
    <h4>车辆验收历史</h4>
    <el-button v-if="!loaded" :loading="loading" @click="load(1)">查看验收记录</el-button>
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <template v-if="loaded">
      <el-table :data="rows" row-key="id" empty-text="暂无已冻结的验收记录">
        <el-table-column label="验收场景" prop="actionLabel" />
        <el-table-column label="交接编号" prop="taskNo" />
        <el-table-column label="冻结时间"><template #default="{ row }">{{ new Date(row.frozenAt).toLocaleString('zh-CN') }}</template></el-table-column>
        <el-table-column label="冻结版本"><template #default="{ row }"><el-button link :disabled="loading" @click="open(row)">查看第 {{ row.version }} 版</el-button></template></el-table-column>
      </el-table>
      <div v-if="page > 1 || hasMore">
        <el-button :disabled="loading || page === 1" @click="load(page - 1)">上一页</el-button>
        <el-button :disabled="loading || !hasMore" @click="load(page + 1)">下一页</el-button>
      </div>
    </template>
    <el-dialog v-model="preview" title="冻结验收单" append-to-body @closed="html = ''">
      <iframe v-if="html" :srcdoc="html" title="冻结验收单正文" sandbox="" style="width: 100%; height: 65vh; border: 0" />
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { request } from '@/api/http'
import { useAuthStore } from '@/stores/auth'

interface Entry { id: string; taskId: string; taskNo: string; version: number; actionLabel: string; frozenAt: string }
const props = defineProps<{vehicleId: string}>()
const enabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const auth = useAuthStore()
const rows = ref<Entry[]>([]), page = ref(1), hasMore = ref(false), loaded = ref(false)
const loading = ref(false), error = ref(''), preview = ref(false), html = ref('')
async function load(target: number) {
  loading.value = true
  error.value = ''
  try {
    const result = await request<{items: Entry[]; hasMore: boolean}>(`/admin/v1/vehicles/${encodeURIComponent(props.vehicleId)}/acceptance-history?page=${target}`)
    rows.value = result.items
    hasMore.value = result.hasMore
    page.value = target
    loaded.value = true
  } catch (e) { error.value = e instanceof Error ? e.message : '读取验收历史失败' }
  finally { loading.value = false }
}
async function open(entry: Entry) {
  loading.value = true
  error.value = ''
  try {
    const result = await request<{html: string}>(`/admin/v1/fulfillment/tasks/${encodeURIComponent(entry.taskId)}/acceptance/print?format=a4&version=${entry.version}`)
    html.value = result.html
    preview.value = true
  } catch (e) { error.value = e instanceof Error ? e.message : '读取冻结版本失败' }
  finally { loading.value = false }
}
</script>
