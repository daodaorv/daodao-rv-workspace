<template>
  <section class="page rating-page">
    <div class="toolbar"><div><h2>评价审核</h2><p>统一管理车辆、营地和旅行路线评价，只有已发布评价会展示给用户。</p></div><div class="filters"><el-select v-model="type" clearable placeholder="全部业务类型" @change="load"><el-option label="车辆评价" value="VEHICLE" /><el-option label="营地评价" value="CAMPSITE" /><el-option label="旅行路线评价" value="TOUR" /></el-select><el-select v-model="status" clearable placeholder="全部状态" @change="load"><el-option label="待审核" value="PENDING" /><el-option label="已发布" value="PUBLISHED" /><el-option label="已隐藏" value="HIDDEN" /><el-option label="已驳回" value="REJECTED" /></el-select><el-input v-model="keyword" clearable placeholder="搜索评价内容或对象" @keyup.enter="load" /><el-button type="primary" @click="load">查询</el-button></div></div>
    <el-table v-loading="loading" :data="items" border row-key="id"><el-table-column prop="type" label="业务类型" width="130"><template #default="{ row }">{{ labels[row.type] || row.type }}</template></el-table-column><el-table-column prop="targetName" label="评价对象" min-width="180" /><el-table-column label="用户" width="150"><template #default="{ row }">{{ row.account?.nickname || row.account?.phone || '用户' }}</template></el-table-column><el-table-column label="评分" width="90"><template #default="{ row }">{{ row.rating }} 星</template></el-table-column><el-table-column prop="content" label="评价内容" min-width="320" show-overflow-tooltip /><el-table-column prop="status" label="状态" width="100" /><el-table-column label="操作" width="180"><template #default="{ row }"><el-button v-if="row.status !== 'PUBLISHED'" link type="success" @click="review(row, 'publish')">发布</el-button><el-button v-if="row.status === 'PUBLISHED'" link type="warning" @click="review(row, 'hide')">隐藏</el-button><el-button v-if="row.status !== 'REJECTED'" link type="danger" @click="review(row, 'reject')">驳回</el-button></template></el-table-column></el-table><el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="prev, pager, next, total" @current-change="load" />
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'
const labels: Record<string, string> = { VEHICLE: '车辆', CAMPSITE: '营地', TOUR: '旅行路线' }
const items = ref<any[]>([]), loading = ref(false), page = ref(1), pageSize = 20, total = ref(0), type = ref(''), status = ref(''), keyword = ref('')
async function load(next = page.value) { loading.value = true; try { const query = new URLSearchParams({ page: String(next), pageSize: String(pageSize) }); if (type.value) query.set('type', type.value); if (status.value) query.set('status', status.value); if (keyword.value) query.set('keyword', keyword.value); const data = await request<{ items: any[]; total: number }>(`/admin/v1/ratings?${query}`); items.value = data.items; total.value = data.total; page.value = next } finally { loading.value = false } }
async function review(row: any, action: 'publish' | 'hide' | 'reject') { await request(`/admin/v1/ratings/${encodeURIComponent(row.id)}/review`, { method: 'PATCH', body: JSON.stringify({ action }) }); ElMessage.success('评价状态已更新'); await load() }
onMounted(() => load())
</script>
<style scoped>
.rating-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.toolbar {
  padding: 20px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.toolbar h2 {
  margin: 0 0 8px;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.toolbar p {
  margin: 0;
  color: var(--dd-text-secondary);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.filters .el-select {
  width: 150px;
  max-width: 100%;
}

.filters .el-input {
  width: 220px;
  max-width: 100%;
}

.rating-page :deep(.el-table) {
  min-width: 0;
  border-radius: var(--dd-radius);
}

.el-pagination {
  justify-content: flex-end;
}
</style>
