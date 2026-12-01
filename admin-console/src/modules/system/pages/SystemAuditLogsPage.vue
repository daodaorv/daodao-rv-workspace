<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">审计日志</p>
        <h2>后台敏感操作追踪</h2>
      </div>
      <div class="toolbar__actions">
        <el-select v-model="moduleFilter" placeholder="审计模块" @change="loadLogs">
          <el-option
            v-for="item in SYSTEM_AUDIT_MODULE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-input v-model="actionFilter" clearable placeholder="actionCode" @keyup.enter="loadLogs" />
        <el-input v-model="targetIdFilter" clearable placeholder="目标 ID" @keyup.enter="loadLogs" />
        <el-select v-model="targetTypeFilter" placeholder="目标类型" @change="loadLogs">
          <el-option label="全部" value="all" />
          <el-option label="账号" value="account" />
          <el-option label="角色" value="role" />
        </el-select>
        <el-button type="primary" @click="loadLogs">刷新</el-button>
        <el-button :loading="exporting" @click="exportLogs">导出</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="logs" row-key="id" border empty-text="暂无审计日志">
      <el-table-column prop="createdAt" label="时间" min-width="190" />
      <el-table-column prop="action" label="动作" min-width="230" />
      <el-table-column prop="actorPhone" label="操作人" min-width="150" />
      <el-table-column label="目标" min-width="220">
        <template #default="{ row }">{{ row.targetType }} / {{ row.targetId || '-' }}</template>
      </el-table-column>
      <el-table-column prop="reason" label="原因" min-width="220" />
      <el-table-column label="操作" min-width="100">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="520px" title="审计详情">
      <pre class="detail-json">{{ selectedLogJson }}</pre>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDrawer, ElInput, ElOption, ElSelect, ElTable, ElTableColumn } from 'element-plus'
import { exportSystemAuditLogs, fetchSystemAuditLogs } from '@/api/system'
import type { SystemAuditLogRecord } from '@/api/types/system'
import {
  SYSTEM_AUDIT_MODULE_OPTIONS,
  buildSystemAuditLogExportPlan,
  evaluateSystemAuditLogLoad,
  normalizeSystemAuditLogListPayload
} from '../system-audit-logs-page-logic'

const logs = ref<SystemAuditLogRecord[]>([])
const loading = ref(false)
const exporting = ref(false)
const errorMessage = ref('')
const moduleFilter = ref('all')
const actionFilter = ref('')
const targetIdFilter = ref('')
const targetTypeFilter = ref('all')
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const detailVisible = ref(false)
const selectedLogJson = ref('')

function cleanFilter(value: string) {
  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

async function loadLogs() {
  if (evaluateSystemAuditLogLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemAuditLogs({
      module: cleanFilter(moduleFilter.value),
      action: cleanFilter(actionFilter.value),
      targetType: cleanFilter(targetTypeFilter.value),
      targetId: cleanFilter(targetIdFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeSystemAuditLogListPayload(payload, pagination.value)
    logs.value = normalized.logs
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审计日志加载失败'
  } finally {
    loading.value = false
  }
}

function showDetail(log: SystemAuditLogRecord) {
  selectedLogJson.value = JSON.stringify(log, null, 2)
  detailVisible.value = true
}

function downloadCsv(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

async function exportLogs() {
  const plan = buildSystemAuditLogExportPlan({
    exporting: exporting.value,
    filters: {
      module: moduleFilter.value,
      action: actionFilter.value,
      targetType: targetTypeFilter.value,
      targetId: targetIdFilter.value,
      pageSize: 1000
    }
  })
  if (plan.status === 'busy') {
    return
  }

  exporting.value = true
  errorMessage.value = ''
  try {
    const payload = await exportSystemAuditLogs(plan.query)
    downloadCsv(`${payload.exportBatchNo}.csv`, payload.csvText)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审计日志导出失败'
  } finally {
    exporting.value = false
  }
}

onMounted(loadLogs)
</script>

<style scoped>
.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: 140px minmax(140px, 220px) 180px 120px auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.detail-json {
  margin: 0;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
  color: var(--dd-ink);
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 1100px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar__actions {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }
}
.page > :deep(.el-table) {
  width: 100%;
  min-width: 0;
  border-radius: var(--dd-radius-lg);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-text-color: var(--dd-ink);
}

.page > :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}
</style>
