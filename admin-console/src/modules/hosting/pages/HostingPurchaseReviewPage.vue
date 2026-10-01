<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">托管购车申请</p>
        <h2>托管购车申请审核台</h2>
      </div>

      <div class="toolbar">
        <el-select v-model="statusFilter" placeholder="筛选状态" clearable @change="handleFilterChange">
          <el-option label="待审核" value="pending" />
          <el-option label="已通过" value="approved" />
          <el-option label="已驳回" value="rejected" />
        </el-select>
        <el-button @click="loadApplications">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="applications" border empty-text="暂无购车申请">
      <el-table-column prop="applicationNo" label="申请单号" min-width="180" />
      <el-table-column label="申请来源" min-width="120">
        <template #default="{ row }">
          {{ getSourceLabel(row.source) }}
        </template>
      </el-table-column>
      <el-table-column label="车型信息" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.model?.name || row.modelName || '--' }}</strong>
            <span>{{ row.model?.brand || row.city || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="联系人" min-width="180">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.contactName || row.applicant?.nickname || '--' }}</strong>
            <span>{{ row.contactPhone || row.applicant?.phone || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="购置方式" min-width="140">
        <template #default="{ row }">
          {{ getPurchaseMethodLabel(row.purchaseMethod) }}
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getStatusTagType(row.status)">
            {{ getStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="申请时间" min-width="170">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="审核备注" min-width="220">
        <template #default="{ row }">
          {{ row.reviewRemark || row.remark || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="180" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'pending'"
            link
            type="success"
            :loading="activeApplicationId === row.id && activeAction === 'approve'"
            @click="handleReview(row, 'approve')"
          >
            审核通过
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
import {
  ElAlert,
  ElButton,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { fetchHostingPurchaseApplications, reviewHostingPurchaseApplication } from '@/api/hosting'
import type { HostingPurchaseApplicationRecord, HostingPurchaseApplicationStatus } from '@/api/types/hosting'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  buildHostingPurchaseReviewPlan,
  evaluateHostingPurchaseLoad,
  normalizeHostingPurchaseListPayload,
  normalizeHostingPurchaseStatusFilter
} from '../hosting-purchase-review-page-logic'

const applications = ref<HostingPurchaseApplicationRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const statusFilter = ref<HostingPurchaseApplicationStatus | ''>('pending')
const activeApplicationId = ref('')
const activeAction = ref<'approve' | 'reject' | ''>('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function getSourceLabel(source?: string | null) {
  return (
    {
      new_car_apply: '新车购置',
      model_booking: '车型预约'
    }[source || ''] || source || '--'
  )
}

function getPurchaseMethodLabel(method?: string | null) {
  return (
    {
      full_payment: '全款购置',
      financing: '金融分期',
      mortgage: '按揭贷款'
    }[method || ''] || method || '--'
  )
}

function getStatusLabel(status?: string | null) {
  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回'
    }[status || ''] || '--'
  )
}

function getStatusTagType(status?: string | null) {
  return (
    {
      pending: 'warning',
      approved: 'success',
      rejected: 'danger'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

async function loadApplications() {
  const loadPlan = evaluateHostingPurchaseLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchHostingPurchaseApplications({
      status: normalizeHostingPurchaseStatusFilter(statusFilter.value) as HostingPurchaseApplicationStatus | undefined,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const nextState = normalizeHostingPurchaseListPayload(payload, pagination.value)

    applications.value = nextState.applications
    pagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管购车审核数据加载失败'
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

async function handleReview(application: HostingPurchaseApplicationRecord, action: 'approve' | 'reject') {
  const actionPlan = buildHostingPurchaseReviewPlan({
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
      `确认通过申请 ${actionPlan.applicationNo} 的托管购车审核吗？`,
      '审核通过',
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
        inputPlaceholder: '例如：联系方式待补充',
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
    const payload = await reviewHostingPurchaseApplication({
      id: actionPlan.applicationId,
      action: actionPlan.action,
      remark: remark || undefined
    })

    ElMessage.success(
      actionPlan.action === 'approve'
        ? `申请 ${payload.applicationNo} 已审核通过`
        : `申请 ${payload.applicationNo} 已驳回`
    )
    await loadApplications()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管购车审核失败'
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
.action-placeholder {
  color: rgba(22, 33, 47, 0.64);
}

.pagination {
  display: flex;
  justify-content: flex-end;
}
</style>
