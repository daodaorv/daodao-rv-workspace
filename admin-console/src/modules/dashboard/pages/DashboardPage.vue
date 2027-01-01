<template>
  <div class="dashboard">
    <header class="dashboard__header">
      <h2>运营工作台</h2>
      <el-button type="primary" :loading="loading || ordersLoading" @click="refreshDashboard">刷新</el-button>
    </header>

    <StaffNoticePanel v-if="authStore.profile?.permissions.some(code => noticePermissions.includes(code))" />

    <section class="hero-card" aria-label="运营概览">
      <div class="hero-card__side">
        <article v-for="item in overviewCards" :key="item.title" class="hero-stat">
          <span class="hero-stat__label">{{ item.title }}</span>
          <strong>{{ item.value }}</strong>
          <p>{{ item.description }}</p>
        </article>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section v-if="canViewOrders" class="panel recent-orders">
      <div class="panel__header">
        <h3>最近订单</h3>
        <RouterLink :to="{ name: 'orders' }">查看全部订单</RouterLink>
      </div>
      <el-alert v-if="ordersError" type="error" :closable="false" :title="ordersError" />
      <el-table v-else v-loading="ordersLoading" :data="recentOrders" row-key="id" empty-text="暂无订单数据">
        <el-table-column prop="orderNo" label="订单号" min-width="170" />
        <el-table-column label="车辆" min-width="140">
          <template #default="{ row }">{{ row.vehicleName || row.vehicle?.name || '--' }}</template>
        </el-table-column>
        <el-table-column label="客户" min-width="100">
          <template #default="{ row }">{{ row.contactName || '--' }}</template>
        </el-table-column>
        <el-table-column label="取还时间" min-width="170">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.pickupTime) }}</div>
            <div>{{ formatDateTime(row.returnTime) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="金额" align="right" min-width="100">
          <template #default="{ row }">{{ formatAmount(row.actualAmount) }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="115">
          <template #default="{ row }">
            <el-tag
              round
              class="rental-status"
              :data-status="getOrderStatusCode(row)"
              :type="row.cancellationRequestStatus === 'pending' ? 'warning' : getOrderStatusTagType(row)"
              :class="{ 'rental-status--cancellation': row.cancellationRequestStatus === 'pending' }"
            >
              {{ row.cancellationRequestStatus === 'pending' ? '取消待审核' : getOrderStatusName(row) }}
            </el-tag>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section class="dashboard-grid">
      <article class="panel">
        <div class="panel__header">
          <div>
            <p class="eyebrow">今日待办</p>
            <h3>关键任务面板</h3>
          </div>
        </div>

        <div class="todo-grid">
          <HandoffReviewQueue v-if="handoffServicesEnabled && authStore.hasPermission('handoff.discount.review')" />
          <RouterLink
            v-for="item in todoItems"
            :key="item.key"
            :to="item.to"
            class="todo-card"
            :class="{
              'todo-card--warning': item.emphasis === 'warning',
              'todo-card--success': item.emphasis === 'success'
            }"
          >
            <span class="todo-card__title">{{ item.title }}</span>
            <strong>{{ item.value }}</strong>
            <p>{{ item.helper }}</p>
          </RouterLink>
        </div>
      </article>

      <article class="panel panel--side">
        <div class="panel__header">
          <div>
            <p class="eyebrow">快捷操作</p>
            <h3>常用入口</h3>
          </div>
        </div>

        <div class="shortcut-list">
          <RouterLink v-for="item in quickActions" :key="item.key" :to="item.to" class="shortcut-item">
            <strong>{{ item.title }}</strong>
            <span>{{ item.helper }}</span>
          </RouterLink>
        </div>
      </article>

      <article class="panel">
        <div class="panel__header">
          <div>
            <p class="eyebrow">风险提醒</p>
            <h3>需要优先处理的事项</h3>
          </div>
        </div>

        <div class="risk-list">
          <RouterLink
            v-for="item in riskItems"
            :key="item.key"
            :to="item.to"
            class="risk-item"
            :class="{
              'risk-item--warning': item.level === 'warning'
            }"
          >
            <strong>{{ item.title }}</strong>
            <p>{{ item.description }}</p>
          </RouterLink>
        </div>
      </article>

      <article class="panel panel--wide">
        <div class="panel__header">
          <div>
            <p class="eyebrow">最近记录</p>
            <h3>最近更新的订单现场节点</h3>
          </div>
        </div>

        <div v-if="recentTasks.length === 0" class="empty-state">
          当前没有待协同订单现场节点，订单生成新的取车或还车节点后会直接出现在这里。
        </div>

        <div v-for="task in recentTaskDisplays" :key="task.rowKey" class="task-row">
          <div>
            <strong>{{ task.title }}</strong>
            <p>{{ task.subtitle }}</p>
          </div>
          <div class="task-row__side">
            <span>{{ task.storeName }}</span>
            <span>{{ task.assigneeName || '待分配' }}</span>
            <el-tag>{{ task.statusName }}</el-tag>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup lang="ts">
import HandoffReviewQueue from '../../value-fees/pages/HandoffReviewQueue.vue'
import {handoffServicesEnabled} from '@/config/business-features'
import StaffNoticePanel from './StaffNoticePanel.vue'
import { ElAlert, ElButton, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { fetchAdminWorkbench } from '@/api/fulfillment'
import { fetchOrders } from '@/api/order'
import type { OrderRecord } from '@/api/types/orders'
import { normalizeOrderListPayload } from '@/modules/orders/order-list-page-logic'
import { formatAmount, formatDateTime, getOrderStatusCode, getOrderStatusName, getOrderStatusTagType } from '@/modules/orders/order-utils'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'
import { useAuthStore } from '@/stores/auth'
import { canAccessRoute } from '@/router/permission'
import {
  createAdminWorkbenchQuickActions,
  createAdminWorkbenchRiskItems,
  createAdminWorkbenchTaskDisplay,
  createAdminWorkbenchTodoItems,
  createEmptyAdminWorkbenchSummary,
  evaluateAdminWorkbenchLoad,
  normalizeAdminWorkbenchPayload
} from '../workbench-page-logic'

const noticePermissions = ['rental.handoff.operate', 'hosting.parking.intake', 'fulfillment.dispatch']
const authStore = useAuthStore()
const router = useRouter()
const canViewOrders = computed(() => canAccessRoute(router.resolve({ name: 'orders' }), authStore.permissionSet))
const recentOrders = ref<OrderRecord[]>([])
const ordersError = ref('')
const ordersLoading = ref(false)
const loading = ref(false)
const errorMessage = ref('')
const recentTasks = ref<FulfillmentTaskRecord[]>([])
const summary = ref(createEmptyAdminWorkbenchSummary())

const overviewCards = computed(() => [
  {
    title: '履约总任务',
    value: summary.value.total,
    description: `已完成 ${summary.value.completed}`
  },
  {
    title: '待接单任务',
    value: summary.value.pending,
    description: `待分配 ${summary.value.unassigned}`
  },
  {
    title: '执行中任务',
    value: summary.value.accepted + summary.value.inProgress,
    description: `已接单 ${summary.value.accepted} / 处理中 ${summary.value.inProgress}`
  },
  {
    title: '资金待审核',
    value: summary.value.pendingPaymentReviews + summary.value.pendingWalletWithdrawals,
    description: `支付审核 ${summary.value.pendingPaymentReviews} / 提现审核 ${summary.value.pendingWalletWithdrawals}`
  }
])

const quickActions = computed(() => createAdminWorkbenchQuickActions())
const todoItems = computed(() => createAdminWorkbenchTodoItems(summary.value))
const riskItems = computed(() => createAdminWorkbenchRiskItems(summary.value))
const recentTaskDisplays = computed(() => recentTasks.value.map(createAdminWorkbenchTaskDisplay))

async function loadWorkbench() {
  const loadPlan = evaluateAdminWorkbenchLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchAdminWorkbench()
    const normalizedPayload = normalizeAdminWorkbenchPayload(payload)
    summary.value = normalizedPayload.summary
    recentTasks.value = normalizedPayload.recentTasks
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '运营工作台加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function loadRecentOrders() {
  if (!canViewOrders.value || ordersLoading.value) return

  ordersLoading.value = true
  ordersError.value = ''
  try {
    recentOrders.value = normalizeOrderListPayload(await fetchOrders({ page: 1, pageSize: 5 }))
  } catch (error) {
    ordersError.value = error instanceof Error ? error.message : '最近订单加载失败'
  } finally {
    ordersLoading.value = false
  }
}

function refreshDashboard() {
  void loadWorkbench()
  void loadRecentOrders()
}

onMounted(refreshDashboard)
</script>

<style scoped>
.dashboard {
  display: grid;
  gap: 20px;
}

.dashboard__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dashboard__header h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.panel,
.hero-stat,
.todo-card,
.shortcut-item,
.risk-item {
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.hero-card__side {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.hero-stat {
  min-width: 0;
  padding: 16px;
  box-shadow: var(--dd-shadow-card);
}

.hero-stat__label,
.todo-card__title {
  display: block;
  margin-bottom: 10px;
  color: var(--dd-text-secondary);
}

.hero-stat strong,
.todo-card strong {
  display: block;
  font-size: var(--dd-pc-kpi);
  line-height: var(--dd-leading-title);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.hero-stat p,
.todo-card p,
.shortcut-item span,
.risk-item p,
.task-row p {
  margin: 0;
  line-height: 1.6;
  color: var(--dd-text-secondary);
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: var(--dd-pc-support);
  color: var(--dd-text-secondary);
}

.panel h3 {
  margin: 0;
  font-size: var(--dd-pc-section);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(300px, 0.7fr);
  gap: 20px;
  align-items: start;
}

.panel {
  min-width: 0;
  padding: 16px;
}

.recent-orders {
  box-shadow: var(--dd-shadow-card);
}

.recent-orders :deep(.el-table) {
  min-width: 0;
  --el-table-header-bg-color: var(--dd-teal-50);
  --el-table-text-color: var(--dd-ink);
}

.recent-orders :deep(th) {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.panel--wide {
  grid-column: 1 / -1;
}

.panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.todo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.todo-card,
.shortcut-item,
.risk-item {
  display: grid;
  gap: 8px;
  padding: 16px;
  color: inherit;
  text-decoration: none;
}

.todo-card--warning,
.risk-item--warning {
  border-color: var(--dd-warning-soft);
  background: var(--dd-warning-soft);
}

.todo-card--success {
  border-color: var(--dd-success-soft);
  background: var(--dd-success-soft);
}

.shortcut-list,
.risk-list {
  display: grid;
  gap: 12px;
}

.task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 16px;
  margin-top: 16px;
  border-top: 1px solid var(--dd-line);
}

.task-row__side {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.empty-state {
  color: var(--dd-text-secondary);
}

@media (max-width: 1200px) {
  .dashboard-grid {
    grid-template-columns: 1fr;
  }

  .hero-card__side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .todo-grid {
    grid-template-columns: 1fr;
  }

  .panel__header,
  .task-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .task-row__side {
    justify-content: flex-start;
  }
}
@media (max-width: 480px) {
  .hero-card__side {
    grid-template-columns: 1fr;
  }
}
</style>
