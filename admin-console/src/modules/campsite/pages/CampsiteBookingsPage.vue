<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">营地预订</p>
        <h2>营地预订工作台</h2>
        <p class="hero-copy">直连真实后端营地预订接口，先把 PC 端最小监控页打通，支撑 P2 营地闭环联调。</p>
      </div>

      <div class="page__filters">
        <el-select v-model="selectedStatus" clearable placeholder="预订状态" @change="handleFilterChange">
          <el-option label="全部状态" value="" />
          <el-option
            v-for="status in bookingStatuses"
            :key="status.value"
            :label="status.label"
            :value="status.value"
          />
        </el-select>
        <el-select v-model="selectedCampsiteId" clearable placeholder="营地" @change="handleFilterChange">
          <el-option label="全部营地" value="" />
          <el-option
            v-for="campsite in campsites"
            :key="campsite.id"
            :label="campsite.name"
            :value="campsite.id"
          />
        </el-select>
        <el-button :loading="loading" @click="loadPage">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="bookings" border empty-text="暂无营地预订数据">
      <el-table-column prop="orderNo" label="预订单号" min-width="180" />
      <el-table-column label="营地 / 营位" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.campsiteName }}</strong>
            <span>{{ row.siteTypeName }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="入住时间" min-width="220">
        <template #default="{ row }">
          <div class="cell-stack">
            <span>{{ formatDateTime(row.checkInDate) }}</span>
            <span>{{ formatDateTime(row.checkOutDate) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="联系人" min-width="170">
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
      <el-table-column label="支付" min-width="140">
        <template #default="{ row }">
          <div class="cell-stack">
            <el-tag :type="getPaymentTagType(row.paymentStatus)">
              {{ getPaymentLabel(row.paymentStatus, row.paymentMethod) }}
            </el-tag>
            <span>{{ formatAmount(row.totalAmount) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getBookingTagType(row.status)">
            {{ getBookingLabel(row.status, row.statusText) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="创建时间" min-width="180">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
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
import {
  ElAlert,
  ElButton,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { onMounted, ref } from 'vue'
import { fetchAdminCampsiteBookings, fetchAdminCampsites } from '@/api/campsite'
import type {
  AdminCampsiteBookingRecord,
  AdminCampsiteBookingStatus,
  AdminCampsitePaymentStatus,
  AdminCampsiteRecord
} from '@/api/types'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import {
  evaluateCampsiteBookingsLoad,
  normalizeCampsiteBookingFilter,
  normalizeCampsiteBookingsPagePayload
} from '../campsite-bookings-page-logic'

const bookingStatuses: Array<{ value: AdminCampsiteBookingStatus; label: string }> = [
  { value: 'pending_payment', label: '待支付' },
  { value: 'paid', label: '已支付' },
  { value: 'cancelled', label: '已取消' }
]

const campsites = ref<AdminCampsiteRecord[]>([])
const bookings = ref<AdminCampsiteBookingRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const selectedStatus = ref<AdminCampsiteBookingStatus | ''>('pending_payment')
const selectedCampsiteId = ref('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})

function getBookingLabel(status?: string | null, statusText?: string | null) {
  if (statusText) {
    return statusText
  }

  return (
    {
      pending_payment: '待支付',
      paid: '已支付',
      cancelled: '已取消'
    }[status || ''] || status || '--'
  )
}

function getBookingTagType(status?: string | null) {
  return (
    {
      pending_payment: 'warning',
      paid: 'success',
      cancelled: 'info'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info' | 'primary'
}

function getPaymentLabel(status?: AdminCampsitePaymentStatus, paymentMethod?: string) {
  const paymentStatusMap: Record<string, string> = {
    unpaid: '未支付',
    pending: '支付中',
    success: '已支付'
  }
  const normalizedStatus = status || ''
  const label = paymentStatusMap[normalizedStatus] || normalizedStatus || '--'

  return paymentMethod ? `${label} / ${paymentMethod}` : label
}

function getPaymentTagType(status?: AdminCampsitePaymentStatus) {
  const paymentTagTypeMap: Record<string, 'success' | 'warning' | 'info'> = {
    unpaid: 'info',
    pending: 'warning',
    success: 'success'
  }

  return paymentTagTypeMap[status || ''] || 'info'
}

async function loadBookings() {
  const loadPlan = evaluateCampsiteBookingsLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  const payload = await fetchAdminCampsiteBookings({
    status: normalizeCampsiteBookingFilter(selectedStatus.value) as AdminCampsiteBookingStatus | undefined,
    campsiteId: normalizeCampsiteBookingFilter(selectedCampsiteId.value),
    page: pagination.value.current,
    pageSize: pagination.value.pageSize
  })
  const state = normalizeCampsiteBookingsPagePayload({
    campsites: campsites.value,
    bookings: payload.bookings,
    pagination: payload.pagination
  }, pagination.value)

  bookings.value = state.bookings
  pagination.value = state.pagination
  return 'loaded'
}

async function loadPage() {
  const loadPlan = evaluateCampsiteBookingsLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const [campsitePayload, bookingPayload] = await Promise.all([
      campsites.value.length > 0 ? Promise.resolve(campsites.value) : fetchAdminCampsites(),
      fetchAdminCampsiteBookings({
        status: normalizeCampsiteBookingFilter(selectedStatus.value) as AdminCampsiteBookingStatus | undefined,
        campsiteId: normalizeCampsiteBookingFilter(selectedCampsiteId.value),
        page: pagination.value.current,
        pageSize: pagination.value.pageSize
      })
    ])
    const state = normalizeCampsiteBookingsPagePayload({
      campsites: campsitePayload,
      bookings: bookingPayload.bookings,
      pagination: bookingPayload.pagination
    }, pagination.value)

    campsites.value = state.campsites
    bookings.value = state.bookings
    pagination.value = state.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地预订列表加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadPage()
}

function handlePageChange(page: number) {
  const loadPlan = evaluateCampsiteBookingsLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  pagination.value.current = page
  loading.value = true
  errorMessage.value = ''

  void loadBookings()
    .catch((error) => {
      errorMessage.value = error instanceof Error ? error.message : '营地预订列表加载失败'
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
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero h2,
.eyebrow,
.hero-copy {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.page__filters {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.cell-stack {
  display: grid;
  gap: 4px;
}

.cell-stack span {
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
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
