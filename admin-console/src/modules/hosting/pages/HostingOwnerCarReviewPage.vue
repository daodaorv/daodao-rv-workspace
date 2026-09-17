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
            <span>{{ getTaskAssigneeText(row) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="现场入库结果" min-width="240">
        <template #default="{ row }">
          <div class="summary">
            <strong>VIN {{ row.vin || '--' }}</strong>
            <span>{{ getAssetStatusLabel(row.assetStatus) }} / 车辆 {{ row.vehicleId || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="合同 / 签名" min-width="260">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.contractNo || '--' }}</strong>
            <span>
              <a v-if="row.contractFileUrl" :href="row.contractFileUrl" target="_blank" rel="noreferrer">合同</a>
              <span v-else>合同未归档</span>
              /
              <a v-if="row.signatureAssetUrl" :href="row.signatureAssetUrl" target="_blank" rel="noreferrer">签名</a>
              <span v-else>签名未上传</span>
            </span>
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
            v-if="row.fulfillmentTaskId && row.status === 'verify_pending'"
            link
            type="primary"
            :loading="activeApplicationId === row.id && activeAction === 'assign'"
            @click="startAssignTask(row)"
          >
            {{ row.fulfillmentAssigneeId ? '改派核验人' : '指派核验人' }}
          </el-button>
          <el-button
            v-if="row.fulfillmentTaskId && row.status === 'verify_pending'"
            link
            type="success"
            data-testid="owner-car-pc-verification-button"
            :loading="verifyingTaskId === row.fulfillmentTaskId"
            @click="startCompleteVerification(row)"
          >
            PC 录入核验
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

    <el-dialog
      v-model="assignDialogVisible"
      title="指派现场核验人"
      width="480px"
      destroy-on-close
    >
      <div class="assign-dialog">
        <div class="assign-dialog__summary">
          <strong>{{ activeAssignApplication?.applicationNo || '--' }}</strong>
          <span>
            {{ activeAssignApplication?.fulfillmentTaskNo || '--' }} /
            {{ getTaskStatusLabel(activeAssignApplication?.fulfillmentTaskStatus) }}
          </span>
        </div>

        <el-form label-position="top">
          <el-form-item label="现场核验人">
            <el-select v-model="assignDraft.assigneeId" filterable placeholder="请选择移动管理端执行人">
              <el-option
                v-for="assignee in assignees"
                :key="assignee.id"
                :label="`${assignee.nickname} / ${assignee.phone}`"
                :value="assignee.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="截止时间">
            <el-date-picker
              v-model="assignDraft.dueAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选填"
            />
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button @click="closeAssignDialog">取消</el-button>
        <el-button type="primary" :loading="Boolean(assigningTaskId)" @click="submitAssignTask">保存指派</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="verificationDialogVisible"
      title="PC 录入自有车核验结果"
      width="760px"
      destroy-on-close
    >
      <div class="verify-dialog" data-testid="owner-car-pc-verification-dialog">
        <div class="assign-dialog__summary">
          <strong>{{ activeVerificationApplication?.applicationNo || '--' }}</strong>
          <span>{{ activeVerificationApplication?.ownerName || '--' }} / {{ activeVerificationApplication?.phone || '--' }}</span>
        </div>

        <el-form :model="verificationDraft" label-position="top" class="verify-form">
          <el-form-item label="VIN">
            <el-input data-testid="owner-car-verification-vin" v-model="verificationDraft.vin" placeholder="请输入车辆 VIN" />
          </el-form-item>
          <el-form-item label="车牌号">
            <el-input data-testid="owner-car-verification-license-plate" v-model="verificationDraft.licensePlate" placeholder="请输入车牌号" />
          </el-form-item>
          <el-form-item label="车辆名称">
            <el-input data-testid="owner-car-verification-vehicle-name" v-model="verificationDraft.vehicleName" placeholder="例如：张三的托管房车" />
          </el-form-item>
          <el-form-item label="车辆状态">
            <el-select v-model="verificationDraft.vehicleStatus">
              <el-option label="可用" value="available" />
              <el-option label="维护中" value="maintenance" />
              <el-option label="暂不可用" value="inactive" />
            </el-select>
          </el-form-item>
          <el-form-item label="品牌">
            <el-input data-testid="owner-car-verification-brand" v-model="verificationDraft.brand" placeholder="选填" />
          </el-form-item>
          <el-form-item label="型号">
            <el-input data-testid="owner-car-verification-model" v-model="verificationDraft.model" placeholder="选填" />
          </el-form-item>
          <el-form-item label="日租金（元）">
            <el-input data-testid="owner-car-verification-daily-price" v-model="verificationDraft.dailyPriceYuan" placeholder="选填，例如 699" />
          </el-form-item>
          <el-form-item label="车主分成（%）">
            <el-input data-testid="owner-car-verification-revenue-share" v-model="verificationDraft.revenueSharePercent" placeholder="选填，0-100" />
          </el-form-item>
          <el-form-item label="座位数">
            <el-input data-testid="owner-car-verification-seats" v-model="verificationDraft.seats" placeholder="选填" />
          </el-form-item>
          <el-form-item label="床位数">
            <el-input data-testid="owner-car-verification-beds" v-model="verificationDraft.beds" placeholder="选填" />
          </el-form-item>
          <el-form-item label="变速箱">
            <el-input data-testid="owner-car-verification-transmission" v-model="verificationDraft.transmission" placeholder="选填" />
          </el-form-item>
          <el-form-item label="能源类型">
            <el-input data-testid="owner-car-verification-fuel-type" v-model="verificationDraft.fuelType" placeholder="选填" />
          </el-form-item>
          <el-form-item label="签名凭证 URL">
            <el-input data-testid="owner-car-verification-signature-url" v-model="verificationDraft.signatureAssetUrl" placeholder="请输入签名凭证 URL" />
          </el-form-item>
          <el-form-item label="合同编号">
            <el-input data-testid="owner-car-verification-contract-no" v-model="verificationDraft.contractNo" placeholder="请输入托管合同编号" />
          </el-form-item>
          <el-form-item label="合同文件 URL">
            <el-input data-testid="owner-car-verification-contract-file-url" v-model="verificationDraft.contractFileUrl" placeholder="请输入合同文件 URL" />
          </el-form-item>
          <el-form-item label="合同签署时间">
            <el-date-picker
              v-model="verificationDraft.contractSignedAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="合同开始日期">
            <el-date-picker
              v-model="verificationDraft.contractStartDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="合同结束日期">
            <el-date-picker
              v-model="verificationDraft.contractEndDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="运营证号">
            <el-input data-testid="owner-car-verification-operation-certificate-no" v-model="verificationDraft.operationCertificateNo" placeholder="选填" />
          </el-form-item>
          <el-form-item label="保险状态">
            <el-input data-testid="owner-car-verification-insurance-status" v-model="verificationDraft.insuranceStatus" placeholder="选填" />
          </el-form-item>
          <el-form-item label="保险到期日">
            <el-date-picker
              v-model="verificationDraft.insuranceExpireAt"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="年检到期日">
            <el-date-picker
              v-model="verificationDraft.inspectionExpireAt"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="下次保养时间">
            <el-date-picker
              v-model="verificationDraft.nextMaintenanceAt"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选填"
            />
          </el-form-item>
          <el-form-item label="照片 / 附件 URL">
            <el-input
              data-testid="owner-car-verification-photo-urls"
              v-model="verificationDraft.photoUrls"
              type="textarea"
              :rows="3"
              placeholder="每行一个 URL，支持使用申请已上传照片"
            />
          </el-form-item>
          <el-form-item label="核验结论摘要">
            <el-input
              data-testid="owner-car-verification-summary"
              v-model="verificationDraft.summary"
              type="textarea"
              :rows="3"
              placeholder="请输入车况、资料、合同和入库结论"
            />
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button @click="closeVerificationDialog">取消</el-button>
        <el-button data-testid="owner-car-pc-verification-submit" type="success" :loading="Boolean(verifyingTaskId)" @click="submitCompleteVerification">
          完成核验并入库
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { assignFulfillmentTask, fetchFulfillmentAssignees, updateFulfillmentTaskStatus } from '@/api/fulfillment'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDialog,
  ElForm,
  ElFormItem,
  ElImage,
  ElInput,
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
  FulfillmentAssignee,
  HostingOwnerCarApplicationRecord,
  HostingOwnerCarApplicationStatus
} from '@/api/types'
import { formatDateTime } from '@/modules/orders/order-utils'
import {
  buildDefaultHostingOwnerCarVerificationDraft,
  buildHostingOwnerCarVerificationCompletionPlan,
  buildHostingOwnerCarReviewPlan,
  buildHostingOwnerCarReviewSuccessPlan,
  evaluateHostingOwnerCarLoad,
  normalizeHostingOwnerCarListPayload,
  normalizeHostingOwnerCarStatusFilter,
  type HostingOwnerCarVerificationDraft
} from '../hosting-owner-car-review-page-logic'

const router = useRouter()
const applications = ref<HostingOwnerCarApplicationRecord[]>([])
const assignees = ref<FulfillmentAssignee[]>([])
const loading = ref(false)
const errorMessage = ref('')
const statusFilter = ref<HostingOwnerCarApplicationStatus | ''>('pending')
const activeApplicationId = ref('')
const activeAction = ref<'approve' | 'reject' | 'assign' | ''>('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const assignDialogVisible = ref(false)
const verificationDialogVisible = ref(false)
const assigningTaskId = ref('')
const verifyingTaskId = ref('')
const assignTargetApplicationId = ref('')
const verificationTargetApplicationId = ref('')
const assignDraft = ref({
  assigneeId: '',
  dueAt: ''
})
const verificationDraft = ref<HostingOwnerCarVerificationDraft>(
  buildDefaultHostingOwnerCarVerificationDraft()
)

const activeAssignApplication = computed(() =>
  applications.value.find((item) => item.id === assignTargetApplicationId.value) ?? null
)
const activeVerificationApplication = computed(() =>
  applications.value.find((item) => item.id === verificationTargetApplicationId.value) ?? null
)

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

function getTaskAssigneeText(application?: HostingOwnerCarApplicationRecord | null) {
  if (!application?.fulfillmentTaskId) {
    return '未生成核验任务'
  }

  if (application.fulfillmentAssigneeName || application.fulfillmentAssigneePhone) {
    return `${application.fulfillmentAssigneeName || '已指派'} / ${application.fulfillmentAssigneePhone || '--'}`
  }

  return '待指派'
}

async function loadAssignees() {
  const payload = await fetchFulfillmentAssignees()
  assignees.value = Array.isArray(payload) ? payload : []
}

function getAssetStatusLabel(status?: string | null) {
  return (
    {
      pending: '待入库',
      onboarded: '已入库',
      failed: '入库失败'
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
    const [payload, assigneePayload] = await Promise.all([
      fetchHostingOwnerCarApplications({
        status: normalizeHostingOwnerCarStatusFilter(statusFilter.value) as HostingOwnerCarApplicationStatus | undefined,
        page: pagination.value.current,
        pageSize: pagination.value.pageSize
      }),
      assignees.value.length > 0 ? Promise.resolve(assignees.value) : fetchFulfillmentAssignees()
    ])
    const nextState = normalizeHostingOwnerCarListPayload(payload, pagination.value)

    applications.value = nextState.applications
    pagination.value = nextState.pagination
    assignees.value = Array.isArray(assigneePayload) ? assigneePayload : []
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '自有车托管审核数据加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function closeAssignDialog() {
  assignDialogVisible.value = false
  assignDraft.value = {
    assigneeId: '',
    dueAt: ''
  }
  assignTargetApplicationId.value = ''
}

function startAssignTask(application: HostingOwnerCarApplicationRecord) {
  if (!application.fulfillmentTaskId) {
    errorMessage.value = '当前申请尚未生成核验任务'
    return
  }

  assignTargetApplicationId.value = application.id
  assignDraft.value = {
    assigneeId: application.fulfillmentAssigneeId || '',
    dueAt: ''
  }
  assignDialogVisible.value = true
}

function closeVerificationDialog() {
  verificationDialogVisible.value = false
  verificationTargetApplicationId.value = ''
  verificationDraft.value = buildDefaultHostingOwnerCarVerificationDraft()
}

function startCompleteVerification(application: HostingOwnerCarApplicationRecord) {
  if (!application.fulfillmentTaskId) {
    errorMessage.value = '当前申请尚未生成核验任务'
    return
  }

  verificationTargetApplicationId.value = application.id
  verificationDraft.value = buildDefaultHostingOwnerCarVerificationDraft(application)
  verificationDialogVisible.value = true
}

async function submitCompleteVerification() {
  const application = activeVerificationApplication.value

  if (!application) {
    errorMessage.value = '缺少待核验申请'
    return 'invalid'
  }

  const completionPlan = buildHostingOwnerCarVerificationCompletionPlan({
    acting: Boolean(verifyingTaskId.value),
    application,
    draft: verificationDraft.value
  })

  if (completionPlan.status === 'busy') {
    return 'busy'
  }

  if (completionPlan.status === 'invalid') {
    errorMessage.value = completionPlan.message
    return completionPlan.reason
  }

  verifyingTaskId.value = completionPlan.taskId
  activeApplicationId.value = application.id
  errorMessage.value = ''

  try {
    await updateFulfillmentTaskStatus(completionPlan.taskId, completionPlan.payload)
    ElMessage.success('PC 端核验结果已提交，车辆入库信息已同步')
    closeVerificationDialog()
    statusFilter.value = 'verified'
    pagination.value.current = 1
    await loadApplications()
    return 'completed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'PC 端核验提交失败'
    return 'error'
  } finally {
    verifyingTaskId.value = ''
    activeApplicationId.value = ''
  }
}

async function submitAssignTask() {
  const application = activeAssignApplication.value
  const taskId = typeof application?.fulfillmentTaskId === 'string' ? application.fulfillmentTaskId.trim() : ''
  const draftAssigneeId = typeof assignDraft.value.assigneeId === 'string' ? assignDraft.value.assigneeId.trim() : ''
  const fallbackAssigneeId =
    !draftAssigneeId && assignees.value.length === 1 && typeof assignees.value[0]?.id === 'string'
      ? assignees.value[0].id.trim()
      : ''
  const assigneeId = draftAssigneeId || fallbackAssigneeId

  if (!taskId) {
    errorMessage.value = '缺少核验任务 ID'
    return 'invalid'
  }

  if (!assigneeId) {
    errorMessage.value = '请选择现场核验人'
    return 'invalid'
  }

  assigningTaskId.value = taskId
  activeApplicationId.value = application?.id || ''
  activeAction.value = 'assign'
  errorMessage.value = ''

  try {
    await assignFulfillmentTask(taskId, {
      assigneeId,
      dueAt: assignDraft.value.dueAt || undefined
    })
    ElMessage.success('现场核验任务已完成指派')
    closeAssignDialog()
    await loadApplications()
    return 'assigned'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '现场核验任务指派失败'
    return 'error'
  } finally {
    assigningTaskId.value = ''
    activeApplicationId.value = ''
    activeAction.value = ''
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
    activeAction: activeAction.value === 'assign' ? '' : activeAction.value,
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

    if (successPlan.status === 'reload_with_assignment') {
      ElMessage.success(`申请 ${successPlan.applicationNo} 已审核通过，请在托管中心继续指派现场核验人`)
      statusFilter.value = 'verify_pending'
      pagination.value.current = 1
      await loadApplications()
      assignTargetApplicationId.value = application.id
      startAssignTask(
        applications.value.find((item) => item.id === application.id) ?? application
      )
      return 'assigned_in_hosting'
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
  void Promise.all([loadAssignees(), loadApplications()])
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

.assign-dialog,
.verify-dialog {
  display: grid;
  gap: 16px;
}

.verify-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.verify-form :deep(.el-form-item) {
  margin-bottom: 0;
}

.verify-form :deep(.el-form-item:nth-last-child(-n + 2)) {
  grid-column: 1 / -1;
}

.assign-dialog__summary {
  display: grid;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: rgba(22, 33, 47, 0.03);
}

.assign-dialog__summary span {
  color: rgba(22, 33, 47, 0.64);
}
</style>
