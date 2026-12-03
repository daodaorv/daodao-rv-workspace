<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">旅游订单</p>
        <h2>旅游订单工作台</h2>
        <p class="hero-copy">直连真实后端旅游订单接口，按支付、确认成团、登记出发和完成行程等业务节点衔接。</p>
      </div>

      <div class="page__filters">
        <el-select v-model="selectedStatus" clearable placeholder="订单状态" @change="handleFilterChange">
          <el-option label="全部状态" value="" />
          <el-option
            v-for="status in bookingStatuses"
            :key="status.value"
            :label="status.label"
            :value="status.value"
          />
        </el-select>
        <el-select v-model="selectedTourId" clearable placeholder="线路" @change="handleFilterChange">
          <el-option label="全部线路" value="" />
          <el-option v-for="tour in tours" :key="tour.id" :label="tour.title" :value="tour.id" />
        </el-select>
        <el-button :loading="loading" @click="loadPage">刷新</el-button>
        <el-button :disabled="!canReviewRefunds" @click="refundReviewVisible = true">退款审核</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="bookings" border empty-text="暂无旅游订单数据">
      <el-table-column prop="orderNo" label="订单号" min-width="180" />
      <el-table-column label="线路 / 团期" min-width="260">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.tourTitle }}</strong>
            <span>{{ row.destination }} · {{ row.batchDate }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="联系人" min-width="180">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.contactName }}</strong>
            <span>{{ row.contactPhone }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="人数 / 金额" min-width="150">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.guests }} 人</strong>
            <span>{{ formatAmount(row.actualAmount) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="保险 / 附加服务" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ formatTourBookingExtras(row).insuranceLabel }}</strong>
            <span>{{ formatTourBookingExtras(row).servicesLabel }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="支付" min-width="150">
        <template #default="{ row }">
          <div class="cell-stack">
            <el-tag :type="getPaymentTagType(row.paymentStatus)">
              {{ getPaymentLabel(row.paymentStatus, row.paymentMethod) }}
            </el-tag>
            <span>{{ formatAmount(row.totalAmount) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="订单状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getBookingTagType(row.status)">
            {{ getBookingLabel(row.status, row.statusText) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="团期状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getBatchTagType(row.batchStatus)">
            {{ row.batchStatusText || getBatchLabel(row.batchStatus) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="业务节点" fixed="right" min-width="170">
        <template #default="{ row }">
          <el-button
            v-if="getNextTourBookingStatus(row)"
            size="small"
            type="primary"
            :disabled="!canManageBookingNodes"
            :loading="activeStatusOrderNo === row.orderNo"
            @click="handleAdvanceBooking(row)"
          >
            {{ getTourBookingProgressLabel(getNextTourBookingStatus(row)) }}
          </el-button>
          <span v-else class="cell-muted">暂无待处理节点</span>
        </template>
      </el-table-column>
      <el-table-column label="创建时间" min-width="180">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="退款操作" fixed="right" min-width="140">
        <template #default="{ row }">
          <el-button
            size="small"
            type="primary"
            plain
            :disabled="!canReviewRefunds || row.status !== 'paid' || row.paymentStatus !== 'success'"
            :loading="activeRefundOrderNo === row.orderNo"
            @click="openRefundCreate(row)"
          >
            发起退款
          </el-button>
          <div v-for="refund in row.refunds" :key="refund.refundNo">{{ refund.refundNo }} · ¥{{ refund.amount }} · {{ refund.statusText }}
            <el-button v-if="canReviewRefunds && refund.status === 'pending'" link @click="refundReviewForm.refundNo = refund.refundNo; refundReviewVisible = true">审核</el-button>
            <el-button v-if="canReviewRefunds && ['processing', 'needs_review'].includes(refund.status)" link @click="refreshRefund(refund.refundNo)">核对渠道</el-button>
          </div>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog class="booking-dialog" v-model="refundCreateVisible" title="发起旅游退款" width="520px">
      <el-form label-position="top">
        <el-form-item label="订单号">
          <el-input :model-value="selectedRefundBooking?.orderNo || ''" disabled />
        </el-form-item>
        <el-form-item label="退款金额">
          <el-input-number v-model="refundCreateForm.amount" :min="0" :precision="2" :step="100" />
          <span class="form-hint">最多 {{ formatAmount(selectedRefundBooking?.actualAmount || 0) }}</span>
        </el-form-item>
        <el-form-item label="退款原因">
          <el-input v-model="refundCreateForm.reason" type="textarea" :rows="3" placeholder="请填写用户申请、行程变更、成团异常等原因" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="refundCreateVisible = false">取消</el-button>
        <el-button type="primary" :loading="activeRefundOrderNo === selectedRefundBooking?.orderNo" @click="submitRefundCreate">提交退款申请</el-button>
      </template>
    </el-dialog>

    <el-dialog class="booking-dialog" v-model="refundReviewVisible" title="旅游退款审核" width="520px">
      <el-alert type="info" :closable="false" title="当前后端按退款单号审核，请使用发起退款后返回的退款单号或财务流转单号。" />
      <el-form label-position="top" class="review-form">
        <el-form-item label="退款单号">
          <el-input v-model="refundReviewForm.refundNo" placeholder="例如 TR20260510XXXXXX" />
        </el-form-item>
        <el-form-item label="审核动作">
          <el-radio-group v-model="refundReviewForm.action" class="review-action">
            <el-radio-button label="approve">通过</el-radio-button>
            <el-radio-button label="reject">驳回</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="审核备注">
          <el-input v-model="refundReviewForm.remark" type="textarea" :rows="3" placeholder="请输入审核说明，可同步用于审计记录" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="refundReviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="activeRefundNo === refundReviewForm.refundNo" @click="submitRefundReview">提交审核</el-button>
      </template>
    </el-dialog>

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
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import {
  createAdminTourBookingRefund,
  fetchAdminTourBookings,
  fetchAdminTours,
  reviewAdminTourRefund,
  queryAdminTourRefund,
  updateAdminTourBookingStatus
} from '@/api/tour'
import type { AdminTourBatchStatus, AdminTourBookingRecord, AdminTourBookingStatus, AdminTourPaymentStatus, AdminTourRecord } from '@/api/types/tours'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import { useAuthStore } from '@/stores/auth'
import {
  buildTourBookingStatusUpdatePlan,
  buildTourRefundCreatePlan,
  buildTourRefundReviewPlan,
  evaluateTourBookingsLoad,
  formatTourBookingExtras,
  getNextTourBookingStatus,
  getTourBookingProgressLabel,
  normalizeTourBookingFilter,
  normalizeTourBookingsPagePayload
} from '@/modules/tour/tour-bookings-page-logic'

const authStore = useAuthStore()

const bookingStatuses: Array<{ value: AdminTourBookingStatus; label: string }> = [
  { value: 'pending_payment', label: '待支付' },
  { value: 'paid', label: '已支付' },
  { value: 'confirmed', label: '已成团' },
  { value: 'departed', label: '已出发' },
  { value: 'completed', label: '已完成' },
  { value: 'cancelled', label: '已取消' }
]

const tours = ref<AdminTourRecord[]>([])
const bookings = ref<AdminTourBookingRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const selectedStatus = ref<AdminTourBookingStatus | ''>('paid')
const selectedTourId = ref('')
const canManageBookingNodes = computed(() => authStore.permissionSet.has('tour.bookings.view'))
const canReviewRefunds = computed(() => authStore.permissionSet.has('tour.resources.manage'))
const activeStatusOrderNo = ref('')
const refundCreateVisible = ref(false)
const refundReviewVisible = ref(false)
const selectedRefundBooking = ref<AdminTourBookingRecord | null>(null)
const activeRefundOrderNo = ref('')
const activeRefundNo = ref('')
let refundRequestKey = ''
const refundCreateForm = ref({ amount: 0, reason: '' })
const refundReviewForm = ref<{ refundNo: string; action: 'approve' | 'reject'; remark: string }>({
  refundNo: '',
  action: 'approve',
  remark: ''
})
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function showPlanMessage(plan: { status: string; message?: string }) {
  if (plan.status === 'forbidden' || plan.status === 'invalid') {
    ElMessage.warning(plan.message || '当前退款操作不可执行')
  }
}

function openRefundCreate(booking: AdminTourBookingRecord) {
  refundRequestKey = crypto.randomUUID()
  selectedRefundBooking.value = booking
  const reserved = (booking.refunds || []).filter(refund => !['rejected', 'failed'].includes(refund.status)).reduce((sum, refund) => sum + Math.round(refund.amount * 100), 0)
  refundCreateForm.value = { amount: Math.max(0, Math.round(booking.actualAmount * 100) - reserved) / 100, reason: '' }
  refundCreateVisible.value = true
}

async function handleAdvanceBooking(booking: AdminTourBookingRecord) {
  if (!getNextTourBookingStatus(booking)) {
    return
  }

  let cancelled = false
  const remark = await ElMessageBox.prompt(
    `请输入${booking.tourTitle || '旅游线路'}订单业务备注（可留空）`,
    getTourBookingProgressLabel(getNextTourBookingStatus(booking)),
    {
      inputPlaceholder: '可记录团期确认、出发交接或完成说明',
      inputValidator: () => true,
      confirmButtonText: '确认处理',
      cancelButtonText: '取消'
    }
  )
    .then((result) => result.value)
    .catch(() => {
      cancelled = true
      return ''
    })

  if (cancelled) {
    return
  }

  const plan = buildTourBookingStatusUpdatePlan({
    booking,
    activeOrderNo: activeStatusOrderNo.value,
    remark,
    permissionSet: authStore.permissionSet
  })

  if (plan.status !== 'ready') {
    if (plan.status !== 'busy') {
      showPlanMessage(plan)
    }
    return
  }

  activeStatusOrderNo.value = plan.orderNo
  errorMessage.value = ''
  try {
    const payload = await updateAdminTourBookingStatus(plan.payload)
    ElMessage.success(`旅游订单已完成：${getTourBookingProgressLabel(payload.status)}`)
    await loadPage()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游订单业务节点处理失败'
  } finally {
    activeStatusOrderNo.value = ''
  }
}

async function submitRefundCreate() {
  const plan = buildTourRefundCreatePlan({
    activeOrderNo: activeRefundOrderNo.value,
    booking: selectedRefundBooking.value,
    amount: refundCreateForm.value.amount,
    reason: refundCreateForm.value.reason,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeRefundOrderNo.value = plan.orderNo
  errorMessage.value = ''
  try {
    const payload = await createAdminTourBookingRefund({ ...plan.payload, requestKey: refundRequestKey })
    refundReviewForm.value.refundNo = payload.refundNo
    refundCreateVisible.value = false
    refundReviewVisible.value = true
    ElMessage.success(`旅游退款申请已创建：${payload.refundNo}，操作已记录审计`)
    await loadBookingPage()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游退款申请创建失败'
  } finally {
    activeRefundOrderNo.value = ''
  }
}

async function refreshRefund(refundNo: string) {
  try { await queryAdminTourRefund(refundNo); await loadBookingPage() }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : '退款核对失败' }
}

async function submitRefundReview() {
  const plan = buildTourRefundReviewPlan({
    activeRefundNo: activeRefundNo.value,
    refundNo: refundReviewForm.value.refundNo,
    action: refundReviewForm.value.action,
    remark: refundReviewForm.value.remark,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeRefundNo.value = plan.refundNo
  errorMessage.value = ''
  try {
    const payload = await reviewAdminTourRefund(plan.payload)
    refundReviewVisible.value = false
    refundReviewForm.value = { refundNo: '', action: 'approve', remark: '' }
    ElMessage.success(`旅游退款${payload.status === 'succeeded' ? '已到账' : payload.status === 'rejected' ? '已驳回' : '已提交渠道处理'}，操作已记录审计`)
    await loadBookingPage()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游退款审核失败'
  } finally {
    activeRefundNo.value = ''
  }
}

function getBookingLabel(status?: string | null, statusText?: string | null) {
  if (statusText) {
    return statusText
  }

  return (
    {
      pending_payment: '待支付',
      paid: '已支付',
      confirmed: '已成团',
      departed: '已出发',
      completed: '已完成',
      cancelled: '已取消'
    }[status || ''] || status || '--'
  )
}

function getBookingTagType(status?: string | null) {
  return (
    {
      pending_payment: 'warning',
      paid: 'success',
      confirmed: 'warning',
      departed: 'info',
      completed: 'info',
      cancelled: 'info'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info' | 'primary'
}

function getBatchLabel(status?: string | null) {
  return (
    {
      recruiting: '招募中',
      confirmed: '已成团',
      departed: '已出发',
      completed: '已完成'
    }[status || ''] || status || '--'
  )
}

function getBatchTagType(status?: AdminTourBatchStatus) {
  const tagTypeMap: Record<string, 'success' | 'warning' | 'info'> = {
    recruiting: 'success',
    confirmed: 'warning',
    departed: 'info',
    completed: 'info'
  }

  return tagTypeMap[status || ''] || 'info'
}

function getPaymentLabel(status?: AdminTourPaymentStatus, paymentMethod?: string) {
  const paymentStatusMap: Record<string, string> = {
    unpaid: '未支付',
    pending: '支付中',
    success: '已支付'
  }
  const normalizedStatus = status || ''
  const label = paymentStatusMap[normalizedStatus] || normalizedStatus || '--'

  return paymentMethod ? `${label} / ${paymentMethod}` : label
}

function getPaymentTagType(status?: AdminTourPaymentStatus) {
  const paymentTagTypeMap: Record<string, 'success' | 'warning' | 'info'> = {
    unpaid: 'info',
    pending: 'warning',
    success: 'success'
  }

  return paymentTagTypeMap[status || ''] || 'info'
}

async function loadBookingPage() {
  const payload = await fetchAdminTourBookings({
    status: normalizeTourBookingFilter(selectedStatus.value) as AdminTourBookingStatus | undefined,
    tourId: normalizeTourBookingFilter(selectedTourId.value),
    page: pagination.value.current,
    pageSize: pagination.value.pageSize
  })
  const normalizedPayload = normalizeTourBookingsPagePayload(
    {
      tours: [],
      bookings: payload.bookings,
      pagination: payload.pagination
    },
    pagination.value
  )

  bookings.value = normalizedPayload.bookings
  pagination.value = normalizedPayload.pagination
}

async function loadPage() {
  if (evaluateTourBookingsLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const [tourPayload, bookingPayload] = await Promise.all([
      tours.value.length > 0 ? Promise.resolve(tours.value) : fetchAdminTours(),
      fetchAdminTourBookings({
        status: normalizeTourBookingFilter(selectedStatus.value) as AdminTourBookingStatus | undefined,
        tourId: normalizeTourBookingFilter(selectedTourId.value),
        page: pagination.value.current,
        pageSize: pagination.value.pageSize
      })
    ])
    const normalizedPayload = normalizeTourBookingsPagePayload(
      {
        tours: tourPayload,
        bookings: bookingPayload.bookings,
        pagination: bookingPayload.pagination
      },
      pagination.value
    )

    tours.value = normalizedPayload.tours
    bookings.value = normalizedPayload.bookings
    pagination.value = normalizedPayload.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游订单列表加载失败'
  } finally {
    loading.value = false
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadPage()
}

function handlePageChange(page: number) {
  if (evaluateTourBookingsLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  pagination.value.current = page
  loading.value = true
  errorMessage.value = ''

  void loadBookingPage()
    .catch((error) => {
      errorMessage.value = error instanceof Error ? error.message : '旅游订单列表加载失败'
    })
    .finally(() => {
      loading.value = false
    })
}

onMounted(() => {
  void loadPage()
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
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.page__hero h2,
.eyebrow,
.hero-copy {
  margin: 0;
}

.page__hero h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.eyebrow {
  margin-bottom: 8px;
  font-size: var(--dd-pc-support);
  color: var(--dd-link);
}

.hero-copy {
  margin-top: 10px;
  color: var(--dd-text-secondary);
  line-height: 1.6;
}

.booking-dialog {
  --el-dialog-border-radius: var(--dd-radius);
}

.review-form {
  margin-top: 12px;
}

.review-action :deep(.el-radio-button) {
  --el-radio-button-checked-text-color: var(--dd-link);
  --el-radio-button-checked-bg-color: var(--dd-teal-50);
  --el-radio-button-checked-border-color: var(--dd-link);
}

.form-hint {
  margin-left: 10px;
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.page__filters {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.page__filters :deep(.el-select) {
  width: 140px;
  max-width: 100%;
}

.page__filters :deep(.el-button + .el-button) {
  margin-left: 0;
}

.cell-stack {
  display: grid;
  gap: 4px;
}

.cell-stack span {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.pagination {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 1080px) {
  .page__hero {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
