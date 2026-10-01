<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">托管自用申请</p>
        <h2>托管自用申请审核台</h2>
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

    <el-alert
      v-if="recentApprovedResult"
      type="success"
      show-icon
      :closable="false"
      title="最近一次审核通过已保留订单与履约结果"
      :description="getRecentApprovedDescription(recentApprovedResult)"
    />

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert type="info" :closable="false" title="本页只审核托管自用申请并查看已冻结结果；服务费、保险费和异地费的目录配置统一在增值费用中心维护。">
      <template #default>
        <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
      </template>
    </el-alert>

    <el-table v-loading="loading" :data="applications" border empty-text="暂无托管自用申请">
      <el-table-column prop="applicationNo" label="申请单号" min-width="180" />
      <el-table-column label="申请人" min-width="180">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.applicant?.nickname || '--' }}</strong>
            <span>{{ row.applicant?.phone || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="车辆" min-width="200">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.vehicleName || '--' }}</strong>
            <span>{{ row.plateNumber || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="取还车门店" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>取：{{ row.pickupStoreName || row.pickupStoreId || '--' }}</strong>
            <span>还：{{ row.returnStoreName || row.returnStoreId || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="时间区间" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ formatDateTime(row.pickupTime) }}</strong>
            <span>{{ formatDateTime(row.returnTime) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="保险方案" min-width="180">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.insurancePlan || '--' }}</strong>
            <span>{{ row.differentLocation ? '异地还车' : '同门店取还' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="费用" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ formatAmount(row.totalFee) }}</strong>
            <span>
              服务费 {{ formatAmount(row.serviceFee) }} / 保险 {{ formatAmount(row.insuranceFee) }} / 异地费
              {{ formatAmount(row.crossCityFee) }}
            </span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getStatusTagType(row.status)">
            {{ getStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="审核备注" min-width="220">
        <template #default="{ row }">
          {{ row.reviewRemark || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="订单 / 任务结果" min-width="220">
        <template #default="{ row }">
          <div class="summary">
            <strong>订单：{{ getOrderNo(row) }}</strong>
            <span>记录：{{ getFulfillmentTaskNo(row) }}</span>
          </div>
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
import { useRouter } from 'vue-router'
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
import { fetchHostingSelfUseRequests, reviewHostingSelfUseRequest } from '@/api/hosting'
import type {
  HostingSelfUseRequestRecord,
  HostingSelfUseRequestStatus,
  ReviewHostingSelfUseRequestResult
} from '@/api/types'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import {
  buildHostingSelfUseReviewPlan,
  buildHostingSelfUseReviewSuccessPlan,
  evaluateHostingSelfUseLoad,
  normalizeHostingSelfUseListPayload,
  normalizeHostingSelfUseStatusFilter
} from '../hosting-self-use-review-page-logic'

const applications = ref<HostingSelfUseRequestRecord[]>([])
const loading = ref(false)
const router = useRouter()
const errorMessage = ref('')
const statusFilter = ref<HostingSelfUseRequestStatus | ''>('pending')
const activeApplicationId = ref('')
const activeAction = ref<'approve' | 'reject' | ''>('')
const recentApprovedResult = ref<ReviewHostingSelfUseRequestResult | null>(null)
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

function getOrderNo(row: HostingSelfUseRequestRecord) {
  if (row.orderNo) {
    return row.orderNo
  }

  if (recentApprovedResult.value?.id === row.id && recentApprovedResult.value.orderNo) {
    return recentApprovedResult.value.orderNo
  }

  return '--'
}

function getFulfillmentTaskNo(row: HostingSelfUseRequestRecord) {
  if (row.fulfillmentTaskNo) {
    return row.fulfillmentTaskNo
  }

  if (recentApprovedResult.value?.id === row.id && recentApprovedResult.value.fulfillmentTaskNo) {
    return recentApprovedResult.value.fulfillmentTaskNo
  }

  return '--'
}

function getRecentApprovedDescription(result: ReviewHostingSelfUseRequestResult) {
  const orderPart = result.orderNo ? `订单号 ${result.orderNo}` : '订单号待返回'
  const taskPart = result.fulfillmentTaskNo ? `现场记录号 ${result.fulfillmentTaskNo}` : '现场记录号待返回'
  return `申请单 ${result.applicationNo} 已审核通过，${orderPart}，${taskPart}。`
}

async function loadApplications() {
  const loadPlan = evaluateHostingSelfUseLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchHostingSelfUseRequests({
      status: normalizeHostingSelfUseStatusFilter(statusFilter.value) as HostingSelfUseRequestStatus | undefined,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const nextState = normalizeHostingSelfUseListPayload(payload, pagination.value)

    applications.value = nextState.applications
    pagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管自用审核数据加载失败'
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

async function handleReview(application: HostingSelfUseRequestRecord, action: 'approve' | 'reject') {
  const actionPlan = buildHostingSelfUseReviewPlan({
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

  const applicationId = actionPlan.applicationId
  const applicationNo = actionPlan.applicationNo
  let remark = ''

  if (action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认通过申请 ${applicationNo} 的托管自用审核吗？`,
      '审核通过',
      {
        type: 'warning'
      }
    ).catch(() => false)

    if (!confirmed) {
      return
    }
  } else {
    const promptResult = await ElMessageBox.prompt(
      `请填写申请 ${applicationNo} 的驳回原因，用户会看到这条审核备注。`,
      '驳回申请',
      {
        inputPlaceholder: '例如：取还车信息需要重新确认',
        inputPattern: /\S+/,
        inputErrorMessage: '请填写驳回原因'
      }
    ).catch(() => null)

    if (!promptResult) {
      return
    }

    remark = promptResult.value.trim()
  }

  activeApplicationId.value = applicationId
  activeAction.value = action
  errorMessage.value = ''

  try {
    const payload = await reviewHostingSelfUseRequest({
      id: applicationId,
      action,
      remark: remark || undefined
    })
    const successPlan = buildHostingSelfUseReviewSuccessPlan(payload, action)

    if (successPlan.status === 'record_approval_result') {
      recentApprovedResult.value = successPlan.result
    }

    ElMessage.success(
      action === 'approve'
        ? `申请 ${payload.applicationNo} 已审核通过`
        : `申请 ${payload.applicationNo} 已驳回`
    )
    await loadApplications()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管自用审核失败'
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
