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
        <el-button type="primary" plain @click="loadApplications">刷新</el-button>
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
          <div v-if="row.licenseAssetId" class="media-cell">
            <PrivateAssetImage :asset-id="row.licenseAssetId" alt="车主驾驶证" compact />
          </div>
          <span v-else class="placeholder">--</span>
        </template>
      </el-table-column>
      <el-table-column label="车辆照片" min-width="220">
        <template #default="{ row }">
          <div v-if="row.photoAssetIds?.length" class="photo-list">
            <PrivateAssetImage
              v-for="assetId in row.photoAssetIds.slice(0, 3)"
              :key="`${row.id}-${assetId}`"
              :asset-id="assetId"
              alt="托管车辆照片"
              compact
            />
            <span v-if="row.photoAssetIds.length > 3" class="photo-list__count">共 {{ row.photoAssetIds.length }} 张</span>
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
            <strong>车辆 {{ row.vehicleId || '--' }}</strong>
            <span>{{ getAssetStatusLabel(row.assetStatus) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="合同 / 签名" min-width="260">
        <template #default="{ row }">
          <div class="summary">
            <strong>{{ row.contractNo || '--' }}</strong>
            <span>
              <PrivateAssetLink v-if="row.contractFileAssetId" :asset-id="row.contractFileAssetId" label="合同" />
              <span v-else>合同未归档</span>
              /
              <PrivateAssetImage v-if="row.signatureAssetId" :asset-id="row.signatureAssetId" alt="托管签名" compact />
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
          <div v-if="row.revenueSharePercent != null">{{ row.assetStatus === 'onboarded' ? '合同分成' : '申请分成' }} {{ row.revenueSharePercent }}%</div>
          <div v-if="canReturnLegacy(row)">旧方案待退回，车主需重新申请</div>
          <div v-else-if="row.assetStatus === 'pending' && row.status !== 'rejected' && !hasNewPlan(row)">托管方案待确认</div>
          {{ row.reviewRemark || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="210" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'pending' && hasNewPlan(row)"
            link
            type="primary"
            :loading="activeApplicationId === row.id && activeAction === 'approve'"
            @click="handleReview(row, 'approve')"
          >
            通过并生成核验任务
          </el-button>
          <VehicleIntakePanel v-if="row.status === 'verify_pending' && hasNewPlan(row)" scene="hosting_owner" :source-id="row.id" :store-id="row.storeId" :vehicle-id="row.vehicleId" button-label="托管接收入库"/><el-button
            v-if="row.fulfillmentTaskId && row.status === 'verify_pending' && hasNewPlan(row)"
            link
            type="primary"
            :loading="activeApplicationId === row.id && activeAction === 'assign'"
            @click="startAssignTask(row)"
          >
            {{ row.fulfillmentAssigneeId ? '改派核验人' : '指派核验人' }}
          </el-button>
          <el-button
            v-if="row.fulfillmentTaskId && hasNewPlan(row) && row.status === 'verified' && row.fulfillmentTaskStatus === 'completed' && row.assetStatus !== 'onboarded'"
            link
            type="primary"
            data-testid="owner-car-pc-verification-button"
            :loading="verifyingTaskId === row.fulfillmentTaskId"
            @click="startCompleteVerification(row)"
          >
            录入托管签约
          </el-button>
          <el-button
            v-if="canReject(row)"
            link
            type="danger"
            :loading="activeApplicationId === row.id && activeAction === 'reject'"
            @click="handleReview(row, 'reject')"
          >
            {{ canReturnLegacy(row) ? '退回后重新申请' : '驳回' }}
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
      title="验收后录入托管签约"
      width="760px"
      destroy-on-close
    >
      <div class="verify-dialog" data-testid="owner-car-pc-verification-dialog">
        <div class="assign-dialog__summary">
          <strong>{{ activeVerificationApplication?.applicationNo || '--' }}</strong>
          <span>{{ activeVerificationApplication?.ownerName || '--' }} / {{ activeVerificationApplication?.phone || '--' }}</span>
        </div>

        <el-alert title="请先在车辆库完成录入并勾选托管业务形态；核验时选择本门店车辆并核对车牌。车辆品牌、配置和租赁价格统一在车辆库维护。" type="info" :closable="false" />
        <el-form :model="verificationDraft" label-position="top" class="verify-form">
          <el-form-item label="托管车辆">
            <VehicleLibrarySelect v-model="verificationDraft.vehicleId" :store="activeVerificationApplication?.storeId || ''" business-form="hosting" :allowed-ids="activeVerificationApplication?.vehicleId ? [activeVerificationApplication.vehicleId] : undefined" @restored="selectVerificationVehicle" @change="selectVerificationVehicle" />
          </el-form-item>
          <el-form-item label="车牌号">
            <el-input data-testid="owner-car-verification-license-plate" v-model="verificationDraft.licensePlate" readonly placeholder="选择车辆后显示车牌号" />
          </el-form-item>
          <el-form-item label="车辆状态">
            <el-select v-model="verificationDraft.vehicleStatus">
              <el-option label="可用" value="available" />
              <el-option label="维护中" value="maintenance" />
              <el-option label="暂不可用" value="offline" />
            </el-select>
          </el-form-item>
          <el-form-item label="车主分成（%）">
            <el-input data-testid="owner-car-verification-revenue-share" :model-value="verificationDraft.revenueSharePercent" readonly />
          </el-form-item>
          <el-form-item label="签名凭证资产编号">
            <el-input data-testid="owner-car-verification-signature-asset-id" v-model="verificationDraft.signatureAssetId" placeholder="上传签名凭证后填写" />
            <input type="file" accept="image/*" :disabled="uploadingVerificationAsset" aria-label="上传签名凭证" @change="uploadVerificationAsset('signatureAssetId', $event)" />
          </el-form-item>
          <el-form-item label="合同编号">
            <el-input data-testid="owner-car-verification-contract-no" v-model="verificationDraft.contractNo" placeholder="请输入托管合同编号" />
          </el-form-item>
          <el-form-item label="合同文件资产编号">
            <el-input data-testid="owner-car-verification-contract-file-asset-id" v-model="verificationDraft.contractFileAssetId" placeholder="上传托管合同后填写" />
            <input type="file" accept="image/*" :disabled="uploadingVerificationAsset" aria-label="上传托管合同归档照片" @change="uploadVerificationAsset('contractFileAssetId', $event)" />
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
          <el-form-item label="照片资产编号">
            <el-input
              data-testid="owner-car-verification-photo-asset-ids"
              v-model="verificationDraft.photoAssetIds"
              type="textarea"
              :rows="3"
              placeholder="每行填写一个本次现场照片资产编号"
            />
            <input type="file" accept="image/*" :disabled="uploadingVerificationAsset" aria-label="上传现场照片" @change="uploadVerificationAsset('photoAssetIds', $event)" />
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
        <el-button type="primary" plain @click="closeVerificationDialog">取消</el-button>
        <el-button data-testid="owner-car-pc-verification-submit" type="primary" :loading="Boolean(verifyingTaskId)" :disabled="uploadingVerificationAsset" @click="submitCompleteVerification">
          完成核验并入库
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import VehicleIntakePanel from '@/modules/fulfillment/VehicleIntakePanel.vue'
import { computed, onMounted, ref } from 'vue'
import { assignFulfillmentTask, fetchFulfillmentAssignees, updateFulfillmentTaskStatus, uploadFulfillmentTaskEvidence } from '@/api/fulfillment'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDialog,
  ElForm,
  ElFormItem,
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
import { useAuthStore } from '@/stores/auth'
import * as ownerReviewLogic from '../hosting-owner-car-review-page-logic'
import { fetchHostingOwnerCarApplications, reviewHostingOwnerCarApplication } from '@/api/hosting'
import type { FulfillmentAssignee } from '@/api/types/fulfillment'
import type { HostingOwnerCarApplicationRecord, HostingOwnerCarApplicationStatus } from '@/api/types/hosting'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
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
import PrivateAssetImage from '../components/PrivateAssetImage.vue'
import PrivateAssetLink from '../components/PrivateAssetLink.vue'
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'

const applications = ref<HostingOwnerCarApplicationRecord[]>([])
const assignees = ref<FulfillmentAssignee[]>([])
const loading = ref(false)
const errorMessage = ref('')
const auth = useAuthStore()
const ownerReviewViews = ownerReviewLogic as typeof ownerReviewLogic & {
  canReturnLegacyHostingOwnerCarApplication?: (row: HostingOwnerCarApplicationRecord) => boolean
}

function hasNewPlan(row: HostingOwnerCarApplicationRecord) {
  return [30, 40].includes(row.revenueSharePercent ?? 0)
}

function canReturnLegacy(row: HostingOwnerCarApplicationRecord) {
  return auth.permissionSet.has('hosting.owner_car.review') &&
    ownerReviewViews.canReturnLegacyHostingOwnerCarApplication?.(row) === true
}

function canReject(row: HostingOwnerCarApplicationRecord) {
  return canReturnLegacy(row) || (row.status === 'pending' && hasNewPlan(row) &&
    auth.permissionSet.has('hosting.owner_car.review'))
}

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
const uploadingVerificationAsset = ref(false)
const assignTargetApplicationId = ref('')
const verificationTargetApplicationId = ref('')
const assignDraft = ref({
  assigneeId: '',
  dueAt: ''
})
const verificationDraft = ref<HostingOwnerCarVerificationDraft>(
  buildDefaultHostingOwnerCarVerificationDraft()
)
const selectedVerificationVehicle = ref<AdminVehicleRecord | null>(null)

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
  if (!hasNewPlan(application)) {
    errorMessage.value = '托管方案加载失败，请重试'
    return
  }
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
  selectedVerificationVehicle.value = null
}

function selectVerificationVehicle(vehicle: AdminVehicleRecord | undefined) {
  selectedVerificationVehicle.value = vehicle ?? null
  verificationDraft.value.licensePlate = vehicle?.licensePlate ?? ''
}

function startCompleteVerification(application: HostingOwnerCarApplicationRecord) {
  if (!hasNewPlan(application)) {
    errorMessage.value = '托管方案加载失败，请重试'
    return
  }
  if (!application.fulfillmentTaskId) {
    errorMessage.value = '当前申请尚未生成核验任务'
    return
  }

  verificationTargetApplicationId.value = application.id
  verificationDraft.value = buildDefaultHostingOwnerCarVerificationDraft(application)
  selectedVerificationVehicle.value = null
  verificationDialogVisible.value = true
}

async function uploadVerificationAsset(field: 'signatureAssetId' | 'contractFileAssetId' | 'photoAssetIds', event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const taskId = activeVerificationApplication.value?.fulfillmentTaskId
  input.value = ''
  if (!file || !taskId || uploadingVerificationAsset.value) return

  uploadingVerificationAsset.value = true
  try {
    const asset = await uploadFulfillmentTaskEvidence(taskId, file)
    if (activeVerificationApplication.value?.fulfillmentTaskId !== taskId) return
    const draft = verificationDraft.value
    draft[field] = field === 'photoAssetIds' ? [draft.photoAssetIds, asset.id].filter(Boolean).join('\n') : asset.id
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '上传现场资料失败，请重试')
  } finally {
    uploadingVerificationAsset.value = false
  }
}

async function submitCompleteVerification() {
  const application = activeVerificationApplication.value

  if (!application || !hasNewPlan(application)) {
    errorMessage.value = '托管方案加载失败，请重试'
    return 'invalid'
  }

  const completionPlan = buildHostingOwnerCarVerificationCompletionPlan({
    acting: Boolean(verifyingTaskId.value),
    application,
    draft: verificationDraft.value,
    selectedVehicle: selectedVerificationVehicle.value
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
  if (action === 'reject' && !canReject(application)) return 'not_reviewable'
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
        inputValidator: value => { const length = value?.trim().length ?? 0; return (length >= 1 && length <= 200) || '请填写 1 至 200 字的原因' },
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
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.page__hero h2,
.eyebrow {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--dd-nav);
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
  color: var(--dd-text-secondary);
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
  background: var(--dd-bg);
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
  background: var(--dd-teal-50);
}

.assign-dialog__summary span {
  color: var(--dd-text-secondary);
}
</style>
