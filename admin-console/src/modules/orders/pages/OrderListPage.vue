<template>
  <section class="order-workbench">
    <header class="page-title">
      <div>
        <h2>租赁订单处理台</h2>
      </div>
      <div class="toolbar">
        <div class="toolbar-field keyword-input">
          <label for="order-keyword">搜索订单</label>
          <el-input
            id="order-keyword"
            v-model="keyword"
            clearable
            placeholder="订单号、车辆、联系人"
            @keyup.enter="submitSearch"
            @clear="submitSearch"
          />
        </div>
        <div class="toolbar-field rental-source-filter">
          <label for="order-rental-source">订单来源</label>
          <el-select id="order-rental-source" v-model="rentalSource" clearable placeholder="全部租赁订单" @change="loadOrders({ resetPage: true })">
            <el-option label="普通租赁" value="ordinary" />
            <el-option label="特惠租车" value="special-offer" />
            <el-option label="特惠还车异常" value="special-offer-return-exception" />
          </el-select>
        </div>
        <div class="toolbar-field">
          <span id="order-archive-status">归档状态</span>
          <el-radio-group class="archive-status-control" v-model="archiveStatus" aria-labelledby="order-archive-status">
            <el-radio-button
              v-for="option in archiveStatusOptions"
              :key="option.value"
              :value="option.value"
            >
              {{ option.label }}
            </el-radio-button>
          </el-radio-group>
        </div>
        <el-button type="primary" :loading="loading" @click="submitSearch">查询</el-button>
      </div>
    </header>

    <nav class="status-tabs" aria-label="订单状态">
      <button
        v-for="tab in statusTabs"
        :key="tab.key"
        type="button"
        class="status-tab"
        :class="{ 'status-tab--active': activeStatus === tab.key }"
        :title="tab.helper"
        :aria-pressed="activeStatus === tab.key"
        @click="changeStatus(tab.key)"
      >
        <span>{{ tab.label }}</span>
        <strong>{{ statusCounts[tab.key] }}</strong>
      </button>
    </nav>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="table-panel">
      <div class="table-panel__head">
        <div>
          <strong>{{ activeTab?.label || '全部订单' }}</strong>
          <span>{{ activeTab?.helper }}</span>
        </div>
        <el-button v-if="activeStatus === 'aftersale'" type="primary" plain @click="openAftersale">
          打开售后订单
        </el-button>
      </div>

      <el-table v-loading="loading" :data="orders" row-key="id" empty-text="暂无订单数据">
        <el-table-column label="订单信息" min-width="190">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ row.orderNo }}</strong>
              <span>{{ row.contactName || '--' }} {{ row.contactPhone || '' }}</span>
              <small>{{ formatDateTime(row.createdAt) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="车辆与门店" min-width="224">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ row.vehicleName || row.vehicle?.name || '--' }}</strong>
              <span>取车门店：{{ row.pickupStoreName || row.pickupStore?.name || '--' }}</span>
              <small>预计取车：{{ formatDateTime(row.pickupTime) }}</small>
              <span>还车门店：{{ row.returnStoreName || row.returnStore?.name || '--' }}</span>
              <small>预计还车：{{ formatDateTime(row.returnTime) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="款项" align="right" min-width="134">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ formatAmount(row.actualAmount) }}</strong>
              <span>{{ formatPaymentText(row) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="当前状态" min-width="150">
          <template #default="{ row }">
            <div class="cell-stack">
              <el-tag
                round
                class="rental-status"
                :data-status="getOrderStatusCode(row)"
                :type="row.cancellationRequestStatus === 'pending' ? 'warning' : getOrderStatusTagType(row)"
                :class="{ 'rental-status--cancellation': row.cancellationRequestStatus === 'pending' }"
              >
                {{ row.cancellationRequestStatus === 'pending' ? '取消待审核' : getOrderStatusName(row) }}
              </el-tag>
              <el-tag round v-if="row.archivedAt" type="info" effect="plain">已归档</el-tag>
              <span>{{ row.isSpecialOffer || row.specialOfferId ? '特惠租车' : '普通租赁' }}</span>
              <el-tag round v-if="row.specialOfferWrongReturn" type="warning" effect="plain">错还门店</el-tag>
              <el-tag round v-else-if="row.specialOfferReturnSettlement?.reason === 'overdue'" type="warning" effect="plain">逾期重算</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column v-if="archiveStatus !== 'active'" label="归档信息" min-width="260">
          <template #default="{ row }">
            <div v-if="row.archivedAt" class="cell-stack archive-meta">
              <span><strong>归档时间</strong> {{ formatDateTime(row.archivedAt) }}</span>
              <span><strong>归档原因</strong> {{ row.archiveReason || '--' }}</span>
              <span><strong>归档人</strong> {{ row.archivedById || '--' }}</span>
            </div>
            <span v-else>未归档</span>
          </template>
        </el-table-column>
        <el-table-column label="下一步处理" min-width="280">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ row.cancellationRequestStatus === 'pending' ? '审核取消申请' : getOrderPrimaryActionLabel(row) }}</strong>
              <span>{{ row.cancellationRequestStatus === 'pending' ? '审核期间暂停取车交付' : getOrderNextStepText(row) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="260">
          <template #default="{ row }">
            <div class="actions">
              <el-button v-if="!row.archivedAt" link type="primary" @click="openPrimaryAction(row)">
                {{ row.cancellationRequestStatus === 'pending' ? '审核取消' : getOrderPrimaryActionLabel(row) }}
              </el-button>
              <el-button link @click="openDetail(row)">详情</el-button>
              <el-button
                v-if="canCancelOrder(row) && row.cancellationRequestStatus !== 'pending'"
                link
                type="warning"
                :loading="isOrderActionBusy(row)"
                @click="handleCancel(row)"
              >
                取消
              </el-button>
              <el-tooltip v-if="canArchiveOrder(row)" content="归档订单" placement="top" :trigger-keys="[]">
                <el-button
                  class="archive-action-button"
                  link
                  type="warning"
                  :loading="isOrderActionBusy(row)"
                  @click="handleArchive(row)"
                >
                  <el-icon><FolderOpened /></el-icon>
                  <span>归档</span>
                </el-button>
              </el-tooltip>
              <el-tooltip v-if="canUnarchiveOrder(row)" content="恢复订单" placement="top" :trigger-keys="[]">
                <el-button
                  class="archive-action-button"
                  link
                  type="primary"
                  :loading="isOrderActionBusy(row)"
                  @click="handleUnarchive(row)"
                >
                  <el-icon><RefreshLeft /></el-icon>
                  <span>恢复</span>
                </el-button>
              </el-tooltip>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div v-if="pagination.total > 0" class="pagination">
        <el-pagination
          background
          layout="total, sizes, prev, pager, next"
          :current-page="pagination.current"
          :page-size="pagination.pageSize"
          :page-sizes="[20, 50, 100]"
          :total="pagination.total"
          @current-change="handlePageChange"
          @size-change="handlePageSizeChange"
        />
      </div>
    </section>

    <section class="operations-overview" aria-label="运营待办概览">
      <button
        v-for="item in operationsOverview"
        :key="item.key"
        type="button"
        class="overview-card"
        :class="`overview-card--${item.severity}`"
        @click="changeStatus(item.targetStatus)"
      >
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}</strong>
        <small>{{ item.helper }}</small>
      </button>
    </section>

    <section v-if="riskQueue.length" class="risk-panel">
      <div class="risk-panel__head">
        <div>
          <p class="eyebrow">优先处理</p>
          <h3>逾期、收款和售后风险</h3>
        </div>
        <span>按逾期和待审核优先级排序</span>
      </div>
      <div class="risk-list">
        <button
          v-for="item in riskQueue"
          :key="`${item.orderNo}-${item.title}`"
          type="button"
          class="risk-item"
          :class="`risk-item--${item.severity}`"
          @click="openRiskItem(item)"
        >
          <strong>{{ item.title }}</strong>
          <span>{{ item.orderNo }}</span>
          <small>{{ item.helper }}</small>
          <em>{{ formatDateTime(item.dueAt) }}</em>
        </button>
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
  ElTooltip
} from 'element-plus'
import { FolderOpened, RefreshLeft } from '@element-plus/icons-vue'
import { archiveOrder, cancelOrder, fetchOrders, unarchiveOrder } from '@/api/order'
import type { OrderArchiveStatus, OrderRecord, RentalOrderSource } from '@/api/types/orders'
import {
  ORDER_ARCHIVE_STATUS_OPTIONS,
  buildOrderDetailNavigationPlan,
  buildOrderFulfillmentNavigationPlan,
  buildOrderListActionPlan,
  buildOrderListRequestQuery,
  createOrderListLoadTracker,
  getOrderNextStepText,
  getOrderListPaymentStatusText,
  getOrderPrimaryActionLabel,
  normalizeOrderArchiveStatus,
  normalizeOrderListPagination,
  normalizeOrderListPayload,
  normalizeOrderListSummary,
  ORDER_WORK_STATUS_TABS,
  type OrderListPaginationState,
  type OrderListSummaryState,
  type OrderRiskQueueItem,
  type OrderWorkStatusKey
} from '../order-list-page-logic'
import {
  buildOrderArchiveReasonPlan,
  canArchiveOrder,
  canCancelOrder,
  canUnarchiveOrder,
  formatAmount,
  formatDateTime,
  getOrderStatusCode,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

const router = useRouter()

const orders = ref<OrderRecord[]>([])
const activeStatus = ref<OrderWorkStatusKey>('all')
const archiveStatus = ref<OrderArchiveStatus>('active')
const rentalSource = ref<RentalOrderSource | ''>('')
const keyword = ref('')
const loading = ref(false)
const busyOrderId = ref('')
const errorMessage = ref('')
const pagination = ref<OrderListPaginationState>({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const summary = ref<OrderListSummaryState>(normalizeOrderListSummary(null))

const statusTabs = ORDER_WORK_STATUS_TABS
const archiveStatusOptions = ORDER_ARCHIVE_STATUS_OPTIONS
const listLoadTracker = createOrderListLoadTracker()
const activeTab = computed(() => statusTabs.find((tab) => tab.key === activeStatus.value))
const statusCounts = computed(() => summary.value.statusCounts)
const operationsOverview = computed(() => summary.value.operationsOverview)
const riskQueue = computed(() => summary.value.riskQueue)

async function loadOrders(options: { resetPage?: boolean } = {}) {
  const requestId = listLoadTracker.begin()
  const requestQuery = buildOrderListRequestQuery({
    activeStatus: activeStatus.value,
    archiveStatus: archiveStatus.value,
    keyword: keyword.value,
    page: pagination.value.current,
    pageSize: pagination.value.pageSize,
    resetPage: options.resetPage
  })
  const requestPagination = {
    ...pagination.value,
    current: requestQuery.page ?? pagination.value.current
  }
  if (options.resetPage) {
    pagination.value.current = requestPagination.current
  }
  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchOrders({ ...requestQuery, rentalSource: rentalSource.value || undefined })
    const nextOrders = normalizeOrderListPayload(payload)
    const nextSummary = normalizeOrderListSummary(payload.summary)
    const nextPagination = normalizeOrderListPagination(payload.pagination, requestPagination, nextOrders.length)
    if (!listLoadTracker.isLatest(requestId)) {
      return
    }

    if (
      nextPagination.total > 0 &&
      nextPagination.pages > 0 &&
      nextPagination.current > nextPagination.pages
    ) {
      pagination.value = {
        ...nextPagination,
        current: nextPagination.pages
      }
      void loadOrders()
      return
    }

    orders.value = nextOrders
    summary.value = nextSummary
    pagination.value = nextPagination
  } catch (error) {
    if (!listLoadTracker.isLatest(requestId)) {
      return
    }
    errorMessage.value = error instanceof Error ? error.message : '订单列表加载失败'
  } finally {
    if (listLoadTracker.isLatest(requestId)) {
      loading.value = false
    }
  }
}

function submitSearch() {
  void loadOrders({ resetPage: true })
}

async function changeStatus(status: OrderWorkStatusKey) {
  activeStatus.value = status
  pagination.value.current = 1
  await loadOrders()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadOrders()
}

function handlePageSizeChange(pageSize: number) {
  pagination.value.current = 1
  pagination.value.pageSize = pageSize
  void loadOrders()
}

function openAftersale() {
  router.push({ name: 'admin-aftersale' })
}

async function openRiskItem(item: OrderRiskQueueItem) {
  if (item.targetStatus === 'aftersale') {
    router.push({ name: 'admin-aftersale', query: { orderNo: item.orderNo } })
    return
  }

  keyword.value = item.orderNo
  await changeStatus(item.targetStatus)
}

function openDetail(order: OrderRecord) {
  const navigationPlan = buildOrderDetailNavigationPlan(order)
  if (navigationPlan.status !== 'ready') {
    ElMessage.warning(navigationPlan.message)
    return
  }

  router.push(navigationPlan.route)
}

function openPrimaryAction(order: OrderRecord) {
  if (order.cancellationRequestStatus === 'pending') {
    openDetail(order)
    return
  }
  const status = typeof order.status === 'string' ? order.status : order.status?.code || ''
  if (status === 'pending' && order.paymentSummary?.reviewStatus === 'pending') {
    router.push({ name: 'orders-review', query: { orderNo: order.orderNo } })
    return
  }

  const navigationPlan = buildOrderFulfillmentNavigationPlan(order)
  if (navigationPlan.status !== 'ready') {
    ElMessage.warning(navigationPlan.message)
    return
  }

  router.push(navigationPlan.route)
}

function isOrderActionBusy(order: OrderRecord) {
  const orderId = typeof order.id === 'string' ? order.id.trim() : ''
  return Boolean(orderId && busyOrderId.value === orderId)
}

function formatPaymentText(order: OrderRecord) {
  return getOrderListPaymentStatusText(order.paymentSummary) || `总额 ${formatAmount(order.totalAmount)}`
}

async function handleCancel(order: OrderRecord) {
  const actionPlan = buildOrderListActionPlan({
    busyOrderId: busyOrderId.value,
    order,
    action: 'cancel'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认取消订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '确认取消并处理退款',
    { type: 'warning', confirmButtonText: '确认取消', cancelButtonText: '暂不处理' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busyOrderId.value = actionPlan.orderId
  try {
    await cancelOrder(actionPlan.orderId, '管理端取消租赁订单')
    ElMessage.success('订单已取消，请在详情查看退款进度')
    await loadOrders()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '取消订单失败'
  } finally {
    busyOrderId.value = ''
  }
}

async function handleArchive(order: OrderRecord) {
  const actionPlan = buildOrderListActionPlan({
    busyOrderId: busyOrderId.value,
    order,
    action: 'archive'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const promptResult = await ElMessageBox.prompt(
    `请填写订单 ${actionPlan.orderNo || actionPlan.orderId} 的归档原因`,
    '归档订单',
    {
      type: 'warning',
      inputType: 'textarea',
      inputPlaceholder: '例如：订单已闭环，转入历史记录',
      inputPattern: /\S+/,
      inputErrorMessage: '请填写归档原因',
      inputValidator: (value) => {
        const reasonPlan = buildOrderArchiveReasonPlan(value)
        return reasonPlan.status === 'ready' || reasonPlan.message
      }
    }
  ).catch(() => null)

  if (!promptResult) {
    return
  }

  const reasonPlan = buildOrderArchiveReasonPlan(promptResult.value)
  if (reasonPlan.status !== 'ready') {
    ElMessage.warning(reasonPlan.message)
    return
  }

  busyOrderId.value = actionPlan.orderId
  try {
    await archiveOrder({ id: actionPlan.orderId, reason: reasonPlan.reason })
    ElMessage.success('订单已归档')
    await loadOrders()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '归档订单失败'
  } finally {
    busyOrderId.value = ''
  }
}

async function handleUnarchive(order: OrderRecord) {
  const actionPlan = buildOrderListActionPlan({
    busyOrderId: busyOrderId.value,
    order,
    action: 'unarchive'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认恢复订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '恢复订单',
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busyOrderId.value = actionPlan.orderId
  try {
    await unarchiveOrder(actionPlan.orderId)
    ElMessage.success('订单已恢复')
    await loadOrders()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '恢复订单失败'
  } finally {
    busyOrderId.value = ''
  }
}

watch(archiveStatus, (value) => {
  const normalized = normalizeOrderArchiveStatus(value)
  if (archiveStatus.value !== normalized) {
    archiveStatus.value = normalized
    return
  }
  pagination.value.current = 1
  void loadOrders()
})

onMounted(() => {
  void loadOrders()
})
</script>

<style scoped>
.order-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.page-title,
.table-panel {
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.page-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
}

.page-title h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.toolbar {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  flex-wrap: wrap;
}

.archive-status-control {
  row-gap: var(--dd-space-1);
}

.toolbar-field {
  display: grid;
  gap: 4px;
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.keyword-input {
  width: 260px;
  max-width: 100%;
}

.rental-source-filter {
  width: 156px;
}

.table-panel {
  min-width: 0;
}

.status-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  border-bottom: 1px solid var(--dd-line);
}

.operations-overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr));
  gap: 8px;
}

.status-tab {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 12px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--dd-ink);
  text-align: left;
  cursor: pointer;
}

.overview-card,
.risk-item {
  display: grid;
  gap: 5px;
  border: 1px solid var(--dd-line);
  background: var(--dd-surface);
  color: var(--dd-ink);
  text-align: left;
  cursor: pointer;
}

.overview-card {
  min-height: 104px;
  padding: 14px;
  border-radius: var(--dd-radius);
}

.status-tab strong {
  font-size: var(--dd-pc-support);
  font-variant-numeric: tabular-nums;
}

.overview-card strong {
  font-size: 26px;
}

.overview-card--warning {
  border-color: var(--dd-warning-soft);
  background: var(--dd-warning-soft);
}

.overview-card--danger {
  border-color: var(--dd-danger-soft);
  background: var(--dd-danger-soft);
}

.risk-panel {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.risk-panel__head {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
}

.risk-panel__head h3 {
  margin: 0;
}

.risk-panel__head span {
  color: var(--dd-text-secondary);
  font-size: 13px;
}

.risk-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.risk-item {
  padding: 12px;
  border-radius: var(--dd-radius);
}

.overview-card small,
.risk-item span,
.risk-item small,
.risk-item em,
.table-panel__head span,
.cell-stack span,
.cell-stack small {
  color: var(--dd-text-secondary);
}

.risk-item em {
  font-style: normal;
}

.risk-item--warning {
  border-color: var(--dd-warning-soft);
}

.risk-item--danger {
  border-color: var(--dd-danger-soft);
  background: var(--dd-danger-soft);
}

.status-tab--active {
  border-color: var(--dd-teal-700);
  background: var(--dd-teal-100);
  color: var(--dd-nav);
}

.table-panel {
  overflow: hidden;
  box-shadow: var(--dd-shadow-card);
}

.table-panel :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-teal-50);
  --el-table-text-color: var(--dd-ink);
  font-size: var(--dd-pc-body);
}

.table-panel :deep(th) {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.table-panel :deep(.el-tag) {
  justify-self: start;
}

.table-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--dd-line);
}

.pagination {
  display: flex;
  justify-content: flex-end;
  overflow-x: auto;
  padding: 14px 16px;
  border-top: 1px solid var(--dd-line);
}

.table-panel__head div,
.cell-stack {
  display: grid;
  gap: 4px;
}

.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.archive-meta strong {
  margin-right: 4px;
  color: var(--dd-ink);
  font-size: var(--dd-pc-support);
}

.archive-action-button {
  min-width: 68px;
  justify-content: center;
}

@media (max-width: 1280px) {
  .risk-list {
    grid-template-columns: 1fr;
  }
}
</style>
