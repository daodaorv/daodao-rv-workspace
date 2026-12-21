<template>
  <el-config-provider :locale="zhCn">
    <section class="page rating-page">
      <div class="toolbar">
        <h2>评价审核</h2>
        <p>统一管理车辆、营地和旅行路线评价，只有已发布评价会展示给用户。</p>
        <div class="filters">
          <el-select v-model="type" aria-label="业务类型" clearable placeholder="全部业务类型" @change="load(1)">
            <el-option v-for="(label, value) in labels" :key="value" :label="label" :value="value" />
          </el-select>
          <el-select v-model="status" aria-label="评价状态" clearable placeholder="全部状态" @change="load(1)">
            <el-option v-for="(label, value) in statusLabels" :key="value" :label="label" :value="value" />
          </el-select>
          <el-input v-model="keyword" aria-label="搜索评价内容或对象" clearable placeholder="搜索评价内容或对象" @keyup.enter="load(1)" />
          <el-button type="primary" @click="load(1)">查询</el-button>
        </div>
      </div>
      <el-table v-loading="loading" :data="items" border row-key="id" empty-text="暂无评价">
        <el-table-column label="业务类型" width="130">
          <template #default="{ row }">{{ labels[row.type] || '未知类型' }}</template>
        </el-table-column>
        <el-table-column prop="targetName" label="评价对象" min-width="150" />
        <el-table-column label="用户" width="130">
          <template #default="{ row }">{{ row.account?.nickname || row.account?.phone || '用户' }}</template>
        </el-table-column>
        <el-table-column label="评分" width="80">
          <template #default="{ row }">{{ row.rating }} 星</template>
        </el-table-column>
        <el-table-column prop="content" label="评价内容" min-width="220" show-overflow-tooltip />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">{{ statusLabels[row.status] || '未知状态' }}</template>
        </el-table-column>
        <el-table-column label="官方回复" min-width="200">
          <template #default="{ row }">
            <template v-if="row.replyContent">
              <div class="reply-content">{{ row.replyContent }}</div>
              <time v-if="row.replyCreatedAt" :datetime="row.replyCreatedAt">{{ formatDateTime(row.replyCreatedAt) }}</time>
            </template>
            <span v-else>暂无回复</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200">
          <template #default="{ row }">
            <el-button v-if="row.status !== 'PUBLISHED'" link type="success" @click="review(row, 'publish')">发布</el-button>
            <el-button v-if="row.status === 'PUBLISHED'" link type="warning" @click="review(row, 'hide')">隐藏</el-button>
            <el-button v-if="row.status !== 'REJECTED'" link type="danger" @click="review(row, 'reject')">驳回</el-button>
            <el-button link type="primary" @click="openReply(row)">{{ row.replyContent ? '编辑回复' : '回复' }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="prev, pager, next, total" @current-change="load" />
      <el-dialog v-model="replyOpen" :title="replyTitle" width="min(480px, 90vw)" :show-close="!savingReply" :close-on-click-modal="false" :close-on-press-escape="!savingReply">
        <el-form label-position="top" @submit.prevent="saveReply">
          <el-form-item label="回复内容">
            <el-input v-model="replyDraft" type="textarea" :rows="5" :disabled="savingReply" :aria-invalid="Boolean(replyError)" :aria-describedby="replyError ? 'rating-reply-error' : undefined" placeholder="请输入 1 至 500 字" />
            <div v-if="replyError" id="rating-reply-error" class="reply-error" role="alert">{{ replyError }}</div>
          </el-form-item>
          <el-button :disabled="savingReply" @click="replyOpen = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="savingReply" :disabled="savingReply">保存回复</el-button>
        </el-form>
      </el-dialog>
    </section>
  </el-config-provider>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { request } from '@/api/http'
import { replyRating } from '@/api/ratings'
import { formatDateTime } from '@/modules/orders/order-utils'

interface RatingRow {
  id: string
  type: string
  targetName: string
  account?: { nickname?: string; phone?: string } | null
  rating: number
  content: string
  status: string
  replyContent: string | null
  replyCreatedAt: string | null
}

const labels: Record<string, string> = { VEHICLE: '车辆', CAMPSITE: '营地', TOUR: '旅行路线' }
const statusLabels: Record<string, string> = { PENDING: '待审核', PUBLISHED: '已发布', HIDDEN: '已隐藏', REJECTED: '已驳回' }
const items = ref<RatingRow[]>([])
const loading = ref(false)
const page = ref(1)
const pageSize = 20
const total = ref(0)
const type = ref('')
const status = ref('')
const keyword = ref('')
const replyOpen = ref(false)
const replyTitle = ref('回复评价')
const replyId = ref('')
const replyDraft = ref('')
const replyError = ref('')
const savingReply = ref(false)
let loadRevision = 0

async function load(next = page.value, failureMessage = '评价加载失败，请重试') {
  const revision = ++loadRevision
  loading.value = true
  try {
    const query = new URLSearchParams({ page: String(next), pageSize: String(pageSize) })
    if (type.value) query.set('type', type.value)
    if (status.value) query.set('status', status.value)
    if (keyword.value) query.set('keyword', keyword.value)
    const data = await request<{ items: RatingRow[]; total: number }>(`/admin/v1/ratings?${query}`)
    if (revision !== loadRevision) return
    items.value = data.items
    total.value = data.total
    page.value = next
  } catch {
    if (revision === loadRevision) ElMessage.error(failureMessage)
  } finally {
    if (revision === loadRevision) loading.value = false
  }
}

async function review(row: RatingRow, action: 'publish' | 'hide' | 'reject') {
  try {
    await request(`/admin/v1/ratings/${encodeURIComponent(row.id)}/review`, {
      method: 'PATCH', body: JSON.stringify({ action })
    })
    ElMessage.success('评价状态已更新')
    await load()
  } catch {
    ElMessage.error('评价状态更新失败，请重试')
  }
}

function openReply(row: RatingRow) {
  replyId.value = row.id
  replyTitle.value = row.replyContent ? '编辑回复' : '回复评价'
  replyDraft.value = row.replyContent || ''
  replyError.value = ''
  replyOpen.value = true
}

async function saveReply() {
  if (!replyOpen.value || savingReply.value) return
  const content = replyDraft.value.trim()
  if (!content || content.length > 500) {
    replyError.value = '请输入 1 至 500 字的回复'
    return
  }
  const id = replyId.value
  savingReply.value = true
  replyError.value = ''
  try {
    const result = await replyRating(id, content)
    const confirmed = result?.replyContent && result.replyCreatedAt
    if (confirmed) {
      const row = items.value.find((item) => item.id === id)
      if (row) {
        row.replyContent = result.replyContent
        row.replyCreatedAt = result.replyCreatedAt
      }
    }
    replyOpen.value = false
    ElMessage.success('回复已保存')
    if (loading.value || !confirmed) {
      await load(page.value, '回复已保存，评价列表刷新失败，请重新查询')
    }
  } catch {
    replyError.value = '回复保存失败，请重试'
  } finally {
    savingReply.value = false
  }
}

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
  margin-top: 12px;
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

.reply-content {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.reply-error {
  color: var(--dd-danger);
  line-height: var(--dd-leading-support);
}

time {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}
</style>
