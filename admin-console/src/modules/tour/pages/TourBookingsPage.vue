<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">旅游订单</p>
        <h2>旅游订单工作台</h2>
        <p class="hero-copy">直连真实后端旅游订单接口，供 PC 管理端查看团期报名、联系人和支付状态。</p>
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
import { fetchAdminTourBookings, fetchAdminTours } from '@/api/tour'
import type {
  AdminTourBatchStatus,
  AdminTourBookingRecord,
  AdminTourBookingStatus,
  AdminTourPaymentStatus,
  AdminTourRecord
} from '@/api/types'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import {
  evaluateTourBookingsLoad,
  normalizeTourBookingFilter,
  normalizeTourBookingsPagePayload
} from '@/modules/tour/tour-bookings-page-logic'

const bookingStatuses: Array<{ value: AdminTourBookingStatus; label: string }> = [
  { value: 'pending_payment', label: '待支付' },
  { value: 'paid', label: '已支付' },
  { value: 'cancelled', label: '已取消' }
]

const tours = ref<AdminTourRecord[]>([])
const bookings = ref<AdminTourBookingRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const selectedStatus = ref<AdminTourBookingStatus | ''>('pending_payment')
const selectedTourId = ref('')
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
