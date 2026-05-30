<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">订单管理</p>
        <h2>租赁订单流转</h2>
        <p class="hero-copy">普通租赁订单按支付确认、订单确认、取车交付、还车回收等业务节点自动衔接；托管自用订单回托管中心闭环处理。</p>
      </div>

      <div class="page__filters">
        <el-select v-model="selectedStatus" clearable placeholder="筛选状态" @change="loadOrders">
          <el-option label="全部状态" value="" />
          <el-option
            v-for="status in statuses"
            :key="status.code"
            :label="status.name"
            :value="status.code"
          />
        </el-select>
        <el-button :loading="loading" @click="loadOrders">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="orders" border empty-text="暂无订单数据">
      <el-table-column prop="orderNo" label="订单号" min-width="180" />
      <el-table-column label="车辆 / 门店" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.vehicleName || row.vehicle?.name || '--' }}</strong>
            <span>{{ row.pickupStoreName || row.pickupStore?.name || '--' }} → {{ row.returnStoreName || row.returnStore?.name || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="行程时间" min-width="220">
        <template #default="{ row }">
          <div class="cell-stack">
            <span>{{ formatDateTime(row.pickupTime) }}</span>
            <span>{{ formatDateTime(row.returnTime) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="金额" min-width="120">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ formatAmount(row.actualAmount) }}</strong>
            <span>总额 {{ formatAmount(row.totalAmount) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="保险 / 附加服务" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ formatOrderBookingExtras(row).insuranceLabel }}</strong>
            <span>{{ formatOrderBookingExtras(row).servicesLabel }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getOrderStatusTagType(row)">
            {{ getOrderStatusName(row) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="300" fixed="right">
        <template #default="{ row }">
          <div class="actions">
            <el-button link type="primary" @click="openFulfillment(row)">
              {{ row.hostingSelfUseRequest ? '前往托管中心' : '查看流转' }}
            </el-button>
            <el-button link @click="openDetail(row)">
              查看详情
            </el-button>
            <el-tag
              v-if="row.hostingSelfUseRequest"
              size="small"
              type="warning"
              effect="plain"
            >
              托管自用
            </el-tag>
            <el-tag
              v-else
              size="small"
              type="success"
              effect="plain"
            >
              普通租赁
            </el-tag>
            <el-button
              v-if="canCancelOrder(row)"
              link
              type="warning"
              :loading="isOrderActionBusy(row)"
              @click="handleCancel(row)"
            >
              取消
            </el-button>
            <el-button
              v-if="canDeleteOrder(row)"
              link
              type="danger"
              :loading="isOrderActionBusy(row)"
              @click="handleDelete(row)"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup lang="ts">
import { ElAlert, ElButton, ElMessage, ElMessageBox, ElOption, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { cancelOrder, deleteOrder, fetchOrders, fetchOrderStatuses } from '@/api/order'
import type { OrderRecord, OrderStatusItem } from '@/api/types'
import {
  buildOrderDetailNavigationPlan,
  buildOrderFulfillmentNavigationPlan,
  buildOrderListActionPlan,
  evaluateOrderListLoad,
  formatOrderBookingExtras,
  isOrderListActionBusy,
  normalizeOrderListPayload
} from '../order-list-page-logic'
import {
  canCancelOrder,
  canDeleteOrder,
  formatAmount,
  formatDateTime,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

const router = useRouter()

const orders = ref<OrderRecord[]>([])
const statuses = ref<OrderStatusItem[]>([])
const selectedStatus = ref('')
const loading = ref(false)
const busyOrderId = ref('')
const errorMessage = ref('')

async function loadOrders() {
  const loadPlan = evaluateOrderListLoad({ loading: loading.value })
  if (loadPlan.status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const [ordersPayload, statusPayload] = await Promise.all([
      fetchOrders({
        status: selectedStatus.value || undefined,
        page: 1,
        pageSize: 50
      }),
      fetchOrderStatuses()
    ])

    orders.value = normalizeOrderListPayload(ordersPayload)
    statuses.value = statusPayload
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '订单列表加载失败'
  } finally {
    loading.value = false
  }
}

function openDetail(order: OrderRecord) {
  const navigationPlan = buildOrderDetailNavigationPlan(order)
  if (navigationPlan.status !== 'ready') {
    ElMessage.warning(navigationPlan.message)
    return
  }

  router.push(navigationPlan.route)
}

function openFulfillment(order: OrderRecord) {
  const navigationPlan = buildOrderFulfillmentNavigationPlan(order)
  if (navigationPlan.status !== 'ready') {
    ElMessage.warning(navigationPlan.message)
    return
  }

  router.push(navigationPlan.route)
}

function isOrderActionBusy(order: OrderRecord) {
  return isOrderListActionBusy(busyOrderId.value, order)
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
    '取消订单',
    {
      type: 'warning'
    }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busyOrderId.value = actionPlan.orderId
  try {
    await cancelOrder(actionPlan.orderId, 'admin-console cancel')
    ElMessage.success('订单已取消')
    await loadOrders()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '取消订单失败'
  } finally {
    busyOrderId.value = ''
  }
}

async function handleDelete(order: OrderRecord) {
  const actionPlan = buildOrderListActionPlan({
    busyOrderId: busyOrderId.value,
    order,
    action: 'delete'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认删除订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '删除订单',
    {
      type: 'warning'
    }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busyOrderId.value = actionPlan.orderId
  try {
    await deleteOrder(actionPlan.orderId)
    ElMessage.success('订单已删除')
    await loadOrders()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '删除订单失败'
  } finally {
    busyOrderId.value = ''
  }
}

onMounted(() => {
  void loadOrders()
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
}

.cell-stack {
  display: grid;
  gap: 4px;
}

.cell-stack span {
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
</style>
