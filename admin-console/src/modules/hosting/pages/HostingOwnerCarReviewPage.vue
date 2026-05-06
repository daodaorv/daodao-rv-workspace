<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">自有车托管申请</p>
        <h2>自有车托管申请审核台</h2>
      </div>

      <div class="toolbar">
        <el-select v-model="statusFilter" placeholder="筛选状态" clearable @change="handleFilterChange">
          <el-option label="待审核" value="pending" />
          <el-option label="待现场核验" value="verify_pending" />
          <el-option label="已核验" value="verified" />
          <el-option label="已通过" value="approved" />
          <el-option label="已驳回" value="rejected" />
        </el-select>
        <el-button @click="loadApplications">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="applications" border empty-text="暂无自有车托管申请">
      <el-table-column prop="applicationNo" label="申请单号" min-width="180" />
      <el-table-column label="车主信息" min-width="180">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.ownerName || '--' }}</strong>
            <span>{{ row.phone || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="城市 / 门店" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.cityName || row.cityId || '--' }}</strong>
            <span>{{ row.storeName || row.storeId || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="证件照片" min-width="120">
        <template #default="{ row }">
          <div v-if="row.licenseImage" class="media-cell">
            <el-image
              :src="row.licenseImage"
              :preview-src-list="[row.licenseImage]"
              fit="cover"
              preview-teleported
            />
          </div>
          <span v-else class="placeholder">--</span>
        </template>
      </el-table-column>
      <el-table-column label="车辆照片" min-width="220">
        <template #default="{ row }">
          <div v-if="row.photos?.length" class="photo-list">
            <el-image
              v-for="(photo, index) in row.photos.slice(0, 3)"
              :key="`${row.id}-${index}`"
              :src="photo"
              :preview-src-list="row.photos"
              fit="cover"
              preview-teleported
            />
            <span v-if="row.photos.length > 3" class="photo-list__count">共 {{ row.photos.length }} 张</span>
          </div>
          <span v-else class="placeholder">--</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="130">
        <template #default="{ row }">
          <el-tag :type="getStatusTagType(row.status)">
            {{ getStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="核验任务" min-width="180">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.fulfillmentTaskNo || '--' }}</strong>
            <span>{{ getTaskStatusLabel(row.fulfillmentTaskStatus) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="申请时间" min-width="170">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="审核备注" min-width="220">
        <template #default="{ row }">
          {{ row.reviewRemark || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="210" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'pending'"
            link
            type="success"
            :loading="activeApplicationId === row.id && activeAction === 'approve'"
            @click="handleReview(row, 'approve')"
          >
            通过并生成核验任务
          </el-button>
          <el-button
            v-if="row.status === 'pending'"
            link
            type="danger"
            :loading="activeApplicationId === row.id && activeAction === 'reject'"
            @click="handleReview(row, 'reject')"
          >
            驳回
          </el-button>
          <span v-else class="action-placeholder">已处理</span>
        </template>
      </el-table-column>
    </el-table>

    <div class="pagination">
      <el-pagination
        background
        layout="total, prev, pager, next"
        :current-page="pagination.current"
        :page-size="pagination.pageSize"
        :total="pagination.total"
        @current-change="handlePageChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElImage,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { fetchHostingOwnerCarApplications, reviewHostingOwnerCarApplication } from '@/api/hosting'
import type {
  HostingOwnerCarApplicationRecord,
  HostingOwnerCarApplicationStatus
} from '@/api/types'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  buildHostingOwnerCarReviewPlan,
  buildHostingOwnerCarReviewSuccessPlan,
  evaluateHostingOwnerCarLoad,
  normalizeHostingOwnerCarListPayload,
  normalizeHostingOwnerCarStatusFilter
} from '../hosting-owner-car-review-page-logic'

const router = useRouter()
const applications = ref<HostingOwnerCarApplicationRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const statusFilter = ref<HostingOwnerCarApplicationStatus | ''>('pending')
const activeApplicationId = ref('')
const activeAction = ref<'approve' | 'reject' | ''>('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function getStatusLabel(status?: string | null) {
  return (
    {
      pending: '待审核',
      verify_pending: '待现场核验',
      verified: '已核验',
      approved: '已通过',
      rejected: '已驳回'
    }[status || ''] || '--'
  )
}

function getStatusTagType(status?: string | null) {
  return (
    {
      pending: 'warning',
      verify_pending: 'primary',
      verified: 'success',
      approved: 'success',
      rejected: 'danger'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info' | 'primary'
}

function getTaskStatusLabel(status?: string | null) {
  return (
    {
      pending: '待指派',
      accepted: '已接单',
      in_progress: '处理中',
      completed: '已完成',
      cancelled: '已取消'
    }[status || ''] || status || '--'
  )
}

async function loadApplications() {
  const loadPlan = evaluateHostingOwnerCarLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchHostingOwnerCarApplications({
      status: normalizeHostingOwnerCarStatusFilter(statusFilter.value) as HostingOwnerCarApplicationStatus | undefined,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const nextState = normalizeHostingOwnerCarListPayload(payload, pagination.value)

    applications.value = nextState.applications
    pagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '自有车托管审核数据加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadApplications()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadApplications()
}

async function handleReview(application: HostingOwnerCarApplicationRecord, action: 'approve' | 'reject') {
  const actionPlan = buildHostingOwnerCarReviewPlan({
    activeApplicationId: activeApplicationId.value,
    activeAction: activeAction.value,
    application,
    action
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid' || actionPlan.status === 'not_reviewable') {
    errorMessage.value = actionPlan.message
    return actionPlan.status
  }

  let remark = ''

  if (actionPlan.action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认通过申请 ${actionPlan.applicationNo}，并生成现场核验任务吗？`,
      '通过并生成核验任务',
      {
        type: 'warning'
      }
    ).catch(() => false)

    if (!confirmed) {
      return 'cancelled'
    }
  } else {
    const promptResult = await ElMessageBox.prompt(
      `请填写申请 ${actionPlan.applicationNo} 的驳回原因，用户会看到这条审核备注。`,
      '驳回申请',
      {
        inputPlaceholder: '例如：证件照片不清晰',
        inputPattern: /\S+/,
        inputErrorMessage: '请填写驳回原因'
      }
    ).catch(() => null)

    if (!promptResult) {
      return 'cancelled'
    }

    remark = promptResult.value.trim()
  }

  activeApplicationId.value = actionPlan.applicationId
  activeAction.value = actionPlan.action
  errorMessage.value = ''

  try {
    const payload = await reviewHostingOwnerCarApplication({
      id: actionPlan.applicationId,
      action: actionPlan.action,
      remark: remark || undefined
    })
    const successPlan = buildHostingOwnerCarReviewSuccessPlan(payload, actionPlan.action)

    if (successPlan.status === 'route_to_fulfillment') {
      ElMessage.success(`申请 ${successPlan.applicationNo} 已进入现场核验，正在打开指派页`)
      await router.push(successPlan.route)
      return 'routed'
    }

    ElMessage.success(
      actionPlan.action === 'approve'
        ? `申请 ${successPlan.applicationNo} 已审核通过`
        : `申请 ${successPlan.applicationNo} 已驳回`
    )
    await loadApplications()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '自有车托管审核失败'
    return 'error'
  } finally {
    activeApplicationId.value = ''
    activeAction.value = ''
  }
}

onMounted(() => {
  void loadApplications()
})
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.page__hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero h2,
.eyebrow {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.summary {
  display: grid;
  gap: 4px;
}

.summary strong {
  font-size: 14px;
}

.summary span,
.action-placeholder,
.placeholder,
.photo-list__count {
  color: rgba(22, 33, 47, 0.64);
}

.media-cell,
.photo-list {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.media-cell :deep(.el-image),
.photo-list :deep(.el-image) {
  width: 64px;
  height: 64px;
  border-radius: 12px;
  border: 1px solid var(--dd-line);
  overflow: hidden;
  background: rgba(22, 33, 47, 0.04);
}

.pagination {
  display: flex;
  justify-content: flex-end;
}
</style>
