<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">企业团建</p>
        <h2>企业团建需求台账</h2>
        <p class="hero-copy">统一承接企业租车、团建活动、长期用车和活动保障需求，跟踪合同、发票、授信与对公结算准备度。</p>
      </div>

      <div class="page__actions">
        <el-button :loading="loading" @click="loadPage">刷新</el-button>
        <el-button type="primary" @click="openCreateDrawer">新增需求</el-button>
      </div>
    </section>

    <section class="page__filters">
      <el-input v-model="filters.keyword" clearable placeholder="企业 / 单号 / 联系人" @change="handleFilterChange" />
      <el-select v-model="filters.status" placeholder="状态" @change="handleFilterChange">
        <el-option v-for="option in statusOptions" :key="option.value" :label="option.label" :value="option.value" />
      </el-select>
      <el-select v-model="filters.businessScenario" placeholder="场景" @change="handleFilterChange">
        <el-option v-for="option in scenarioOptions" :key="option.value" :label="option.label" :value="option.value" />
      </el-select>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="summary-grid">
      <div class="summary-item">
        <span>需求总数</span>
        <strong>{{ summary.total }}</strong>
      </div>
      <div class="summary-item">
        <span>待评估</span>
        <strong>{{ summary.pendingCount + summary.reviewingCount }}</strong>
      </div>
      <div class="summary-item">
        <span>已通过</span>
        <strong>{{ summary.approvedCount }}</strong>
      </div>
      <div class="summary-item">
        <span>准备受阻</span>
        <strong>{{ summary.blockedReadinessCount }}</strong>
      </div>
      <div class="summary-item">
        <span>预算合计</span>
        <strong>{{ formatAmount(summary.budgetAmount) }}</strong>
      </div>
    </section>

    <el-table v-loading="loading" :data="requests" border aria-label="企业团建需求列表" :scrollbar-tabindex="0" empty-text="暂无企业团建需求">
      <el-table-column prop="requestNo" label="需求单号" min-width="170" />
      <el-table-column label="企业 / 场景" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.companyName }}</strong>
            <span>{{ getEnterpriseBookingScenarioLabel(row.businessScenario) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="联系人" min-width="160">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.contactName }}</strong>
            <span>{{ row.contactPhone }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="规模 / 预算" min-width="160">
        <template #default="{ row }">
          <div class="cell-stack">
            <span>{{ row.vehicleCount }} 台 / {{ row.attendeeCount }} 人</span>
            <strong>{{ formatAmount(row.budgetAmount || 0) }}</strong>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="用车时间" min-width="220">
        <template #default="{ row }">
          <div class="cell-stack">
            <span>{{ formatDateTime(row.startTime) }}</span>
            <span>{{ formatDateTime(row.endTime) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="准备度" min-width="280">
        <template #default="{ row }">
          <div class="readiness-tags">
            <el-tag
              v-for="item in row.readinessSummary.items"
              :key="item.code"
              :type="getEnterpriseReadinessTagType(item.status)"
            >
              {{ item.label }}：{{ item.statusText }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="130">
        <template #default="{ row }">
          <el-tag :type="getEnterpriseStatusTagType(row.status)">
            {{ row.statusText }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" fixed="right" min-width="130">
        <template #default="{ row }">
          <el-button v-if="canReview(row)" size="small" type="primary" plain @click="openReviewDrawer(row)">评估</el-button>
          <template v-if="row.status === 'approved'">
            <el-button size="small" :disabled="submitting || !!conversionBlocker(row)" @click="convert(row)">生成企业订单</el-button>
            <div v-if="conversionBlocker(row)">{{ conversionBlocker(row) }}</div>
          </template>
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

    <el-drawer class="direction-b-drawer" v-model="createVisible" title="新增企业团建需求" size="min(100%, 520px)">
      <el-alert v-if="createError" type="error" :closable="false" :title="createError" />
      <el-form label-position="top">
        <el-form-item label="企业名称">
          <el-input v-model="createDraft.companyName" placeholder="请输入企业或组织名称" />
        </el-form-item>
        <el-form-item label="联系人">
          <el-input v-model="createDraft.contactName" />
        </el-form-item>
        <el-form-item label="联系电话">
          <el-input v-model="createDraft.contactPhone" maxlength="11" placeholder="请输入已绑定手机号的客户账号手机号" />
        </el-form-item>
        <el-form-item label="业务场景">
          <el-select v-model="createDraft.businessScenario">
            <el-option
              v-for="option in scenarioOptions.filter((item) => item.value)"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <div class="form-row">
          <el-form-item label="车辆数">
            <el-input-number v-model="createDraft.vehicleCount" :min="1" :max="200" />
          </el-form-item>
          <el-form-item label="人数">
            <el-input-number v-model="createDraft.attendeeCount" :min="1" :max="2000" />
          </el-form-item>
        </div>
        <el-form-item label="开始时间">
          <el-date-picker v-model="createDraft.startTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" placeholder="选择开始时间" style="width:100%" />
        </el-form-item>
        <el-form-item label="结束时间">
          <el-date-picker v-model="createDraft.endTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" placeholder="选择结束时间" style="width:100%" />
        </el-form-item>
        <el-form-item label="预算金额">
          <el-input-number v-model="createDraft.budgetAmount" :min="0" :precision="2" :step="1000" />
        </el-form-item>
        <el-form-item label="对公结算方式">
          <el-select v-model="createDraft.settlementMethod">
            <el-option v-for="option in settlementOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </el-form-item>
        <div class="switch-row">
          <el-checkbox v-model="createDraft.contractRequired">需要合同</el-checkbox>
          <el-checkbox v-model="createDraft.invoiceRequired">需要发票</el-checkbox>
          <el-checkbox v-model="createDraft.creditRequired">需要授信</el-checkbox>
        </div>
        <el-form-item label="行程与备注">
          <el-input v-model="createDraft.itinerary" type="textarea" :rows="4" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">保存需求</el-button>
      </template>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="reviewVisible" title="需求评估与准备度" size="min(100%, 520px)">
      <el-alert v-if="reviewError" type="error" :closable="false" :title="reviewError" />
      <el-form v-if="selectedRequest" label-position="top">
        <el-form-item label="需求单号">
          <el-input :model-value="selectedRequest.requestNo" disabled />
        </el-form-item>
        <el-form-item label="审核状态">
          <el-select v-model="reviewDraft.status">
            <el-option
              v-for="option in statusOptions.filter((item) => item.value === selectedRequest?.status || ['reviewing', 'approved', 'rejected', 'cancelled'].includes(item.value))"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="线下合同">
          <span>{{ reviewStatusText('contract') }}</span>
          <el-checkbox v-if="selectedRequest.contractRequired && selectedRequest.contractStatus !== 'signed'" v-model="signed">登记线下合同已签署</el-checkbox>
          <el-checkbox v-if="canCorrectReadiness(selectedRequest, 'contract')" v-model="reviewDraft.contractStatus" true-value="blocked" false-value="signed">更正为受阻</el-checkbox>
        </el-form-item>
        <el-form-item label="发票准备度">
          <el-select v-model="reviewDraft.invoiceStatus">
            <el-option v-for="option in readinessOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="授信">
          <span>{{ reviewStatusText('credit') }}</span>
          <el-checkbox v-if="selectedRequest.creditRequired && selectedRequest.creditStatus !== 'approved'" v-model="creditApproved">登记授信通过</el-checkbox>
          <el-checkbox v-if="canCorrectReadiness(selectedRequest, 'credit')" v-model="reviewDraft.creditStatus" true-value="blocked" false-value="approved">更正为受阻</el-checkbox>
        </el-form-item>
        <el-form-item label="对公结算准备度">
          <el-select v-model="reviewDraft.settlementStatus">
            <el-option v-for="option in readinessOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="风险备注">
          <el-input v-model="reviewDraft.riskNotes" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="审核备注" required>
          <el-input v-model="reviewDraft.reviewRemark" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitReview">保存评估</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import {
  createEnterpriseBookingRequest,
  fetchEnterpriseBookingRequests,
  convertEnterpriseBooking,
  updateEnterpriseBookingRequest
} from '@/api/enterprise'
import { useRouter } from 'vue-router'
import type { EnterpriseBookingRecord, EnterpriseBookingListSummary } from '@/api/types/enterprise'
import type { PaginationPayload } from '@/api/types/shared'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import {
  buildCreateEnterpriseBookingPayload,
  buildEnterpriseBookingReviewPayload,
  createDefaultEnterpriseBookingDraft,
  createEmptyEnterpriseBookingSummary,
  createEnterpriseBookingReviewDraft,
  ENTERPRISE_BOOKING_SCENARIO_OPTIONS,
  ENTERPRISE_BOOKING_STATUS_OPTIONS,
  ENTERPRISE_READINESS_OPTIONS,
  ENTERPRISE_SETTLEMENT_OPTIONS,
  getEnterpriseBookingScenarioLabel,
  getEnterpriseReadinessTagType,
  getEnterpriseStatusTagType,
  normalizeEnterpriseBookingPayload
} from '../enterprise-booking-page-logic'

const router = useRouter()
const loading = ref(false)
const submitting = ref(false)
const errorMessage = ref('')
const requests = ref<EnterpriseBookingRecord[]>([])
const summary = ref<EnterpriseBookingListSummary>(createEmptyEnterpriseBookingSummary())
const pagination = ref<PaginationPayload>({ current: 1, pageSize: 20, total: 0, pages: 0 })
const filters = reactive({
  keyword: '',
  status: '',
  businessScenario: '',
  settlementStatus: ''
})

const statusOptions = ENTERPRISE_BOOKING_STATUS_OPTIONS
const scenarioOptions = ENTERPRISE_BOOKING_SCENARIO_OPTIONS
const readinessOptions = ENTERPRISE_READINESS_OPTIONS
const settlementOptions = ENTERPRISE_SETTLEMENT_OPTIONS

const createVisible = ref(false)
const createError = ref('')
const reviewVisible = ref(false)
const reviewError = ref('')
const signed = ref(false), creditApproved = ref(false)
const createDraft = reactive(createDefaultEnterpriseBookingDraft())
const reviewDraft = reactive(createEnterpriseBookingReviewDraft({
  id: '',
  requestNo: '',
  accountId: '',
  companyName: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  businessScenario: 'team_building',
  vehicleCount: 1,
  attendeeCount: 1,
  startTime: '',
  endTime: '',
  pickupCity: '',
  pickupStoreId: '',
  pickupStoreName: '',
  returnStoreId: '',
  returnStoreName: '',
  itinerary: '',
  budgetAmount: 0,
  contractRequired: true,
  invoiceRequired: true,
  creditRequired: false,
  settlementMethod: 'offline_bank_transfer',
  contractStatus: 'pending',
  invoiceStatus: 'pending',
  creditStatus: 'not_required',
  settlementStatus: 'pending',
  readinessSummary: { items: [], requiredTotal: 0, readyTotal: 0, blockedTotal: 0, allRequiredReady: false },
  status: 'pending',
  statusText: '',
  riskNotes: '',
  reviewRemark: '',
  reviewedAt: null,
  reviewedById: null,
  approvedAt: null,
  rejectedAt: null,
  createdAt: '',
  updatedAt: ''
}))
const selectedRequest = ref<EnterpriseBookingRecord | null>(null)

async function loadPage() {
  loading.value = true
  errorMessage.value = ''
  try {
    const payload = normalizeEnterpriseBookingPayload(await fetchEnterpriseBookingRequests({
      keyword: filters.keyword,
      status: filters.status,
      businessScenario: filters.businessScenario,
      settlementStatus: filters.settlementStatus,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    }))
    requests.value = payload.requests
    summary.value = payload.summary
    pagination.value = payload.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '企业团建需求加载失败'
  } finally {
    loading.value = false
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadPage()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadPage()
}

function openCreateDrawer() {
  createError.value = ''
  Object.assign(createDraft, createDefaultEnterpriseBookingDraft())
  createVisible.value = true
}

async function submitCreate() {
  submitting.value = true
  try {
    await createEnterpriseBookingRequest(buildCreateEnterpriseBookingPayload(createDraft))
    ElMessage.success('企业团建需求已保存')
    createVisible.value = false
    await loadPage()
  } catch (error) {
    createError.value = error instanceof Error ? error.message : '企业团建需求保存失败'
    ElMessage.error(createError.value)
  } finally {
    submitting.value = false
  }
}

function canReview(row: EnterpriseBookingRecord) {
  return ['pending', 'reviewing', 'approved'].includes(row.status)
}

function canCorrectReadiness(row: EnterpriseBookingRecord, field: 'contract' | 'credit') {
  return row.status === 'approved' && (field === 'contract'
    ? row.contractRequired && row.contractStatus === 'signed'
    : row.creditRequired && row.creditStatus === 'approved')
}

function openReviewDrawer(row: EnterpriseBookingRecord) {
  if (submitting.value || !canReview(row)) return
  reviewError.value = ''
  signed.value = false
  creditApproved.value = false
  selectedRequest.value = row
  Object.assign(reviewDraft, createEnterpriseBookingReviewDraft(row))
  reviewVisible.value = true
}

function reviewStatusText(code: 'contract' | 'credit') {
  return selectedRequest.value?.readinessSummary.items.find(item => item.code === code)?.statusText || '待核查'
}

async function submitReview() {
  const row = selectedRequest.value
  if (!row || submitting.value || !canReview(row)) return
  reviewError.value = ''
  if (!reviewDraft.reviewRemark.trim()) {
    reviewError.value = '请填写审核备注'
    return
  }
  const blockContract = canCorrectReadiness(row, 'contract') && reviewDraft.contractStatus === 'blocked'
  const blockCredit = canCorrectReadiness(row, 'credit') && reviewDraft.creditStatus === 'blocked'
  if ((blockContract || blockCredit) && !row.updatedAt) {
    reviewError.value = '请刷新企业需求后再提交'
    return
  }
  submitting.value = true
  try {
    const payload = buildEnterpriseBookingReviewPayload(row, reviewDraft)
    if (payload.status === row.status || blockContract || blockCredit) delete payload.status
    if (row.updatedAt) payload.expectedUpdatedAt = row.updatedAt
    if (blockContract) payload.contractStatus = 'blocked'
    else if (signed.value && row.contractRequired) payload.contractStatus = 'signed'
    else delete payload.contractStatus
    if (blockCredit) payload.creditStatus = 'blocked'
    else if (creditApproved.value && row.creditRequired) payload.creditStatus = 'approved'
    else delete payload.creditStatus
    await updateEnterpriseBookingRequest(payload)
    ElMessage.success('企业团建需求评估已保存')
    reviewVisible.value = false
    await loadPage()
  } catch (error) {
    // 请求封装仅保留错误消息，识别审核接口的冲突响应。
    if (error instanceof Error && /企业需求已变化|当前状态不能继续审核|当前需求无需该项确认|^request failed: 409$/.test(error.message)) {
      reviewVisible.value = false
      selectedRequest.value = null
      requests.value = []
      await loadPage()
      errorMessage.value = ['企业需求状态已变化，请重新核对', errorMessage.value].filter(Boolean).join('。')
      return
    }
    reviewError.value = error instanceof Error && /[\u3400-\u9fff]/.test(error.message)
      ? error.message
      : '审核保存失败，请刷新后核对需求状态'
  } finally {
    submitting.value = false
  }
}

function conversionBlocker(row: EnterpriseBookingRecord) {
  if (row.contractRequired && row.contractStatus !== 'signed') return '转单前须完成合同签署'
  if (row.creditRequired && row.creditStatus !== 'approved') return '转单前须通过授信'
  return ''
}

async function convert(row: EnterpriseBookingRecord) {
  if (submitting.value || row.status !== 'approved' || conversionBlocker(row)) return
  submitting.value = true
  try {
    const result = await convertEnterpriseBooking(row.id)
    ElMessage.success(`已生成企业订单 ${result.masterOrderNo}`)
    await router.push({ name: 'enterprise-master-orders', query: { id: result.masterOrderId, keyword: result.masterOrderNo } })
  } catch (error) {
    errorMessage.value = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '转单失败，请刷新后核对'
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void loadPage()
})
</script>

<style scoped>
.page {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page__hero {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: flex-start;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: 13px;
}

h2 {
  margin: 0;
  font-size: 24px;
}

.hero-copy {
  max-width: 720px;
  color: var(--dd-text-secondary);
}

.page__actions,
.page__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.page__actions { flex-shrink: 0; }
.page__actions :deep(.el-button + .el-button) { margin-left: 0; }

.page__filters {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.page__filters :deep(.el-input),
.page__filters :deep(.el-select) {
  width: 220px;
  max-width: 100%;
}

.page :deep(.el-table .el-scrollbar__wrap:focus-visible) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(120px, 1fr));
  gap: 12px;
}

.summary-item {
  border: 1px solid var(--dd-line);
  border-radius: 6px;
  padding: 12px;
  background: var(--dd-surface);
}

.summary-item span {
  display: block;
  color: var(--dd-text-secondary);
  font-size: 13px;
}

.summary-item strong {
  display: block;
  margin-top: 6px;
  color: var(--dd-ink);
  font-size: 20px;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cell-stack span {
  color: var(--dd-text-secondary);
}

.readiness-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
}

.pagination :deep(.el-pagination) {
  flex-wrap: wrap;
  max-width: 100%;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
}

.direction-b-drawer :deep(.el-drawer__title) {
  color: var(--dd-nav);
  font-weight: 700;
}

.direction-b-drawer :deep(.el-drawer__footer) {
  border-top: 1px solid var(--dd-line);
}

.form-row,
.switch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
}

@media (max-width: 960px) {
  .page__hero {
    flex-direction: column;
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
