<template>
  <div class="page">
    <section class="hero-card">
      <div>
        <p class="eyebrow">订单详情</p>
        <h2>{{ detail?.orderNo || orderIdOrOrderNo }}</h2>
        <p class="hero-copy">订单、支付摘要和转账凭证都来自同一个真实后端详情接口。</p>
      </div>

      <div class="hero-actions">
        <el-button @click="goBack">返回列表</el-button>
        <el-button v-if="detail && canCancelOrder(detail)" type="warning" :loading="busy" @click="handleCancel">
          取消订单
        </el-button>
        <el-button v-if="detail && canDeleteOrder(detail)" type="danger" :loading="busy" @click="handleDelete">
          删除订单
        </el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-card v-loading="loading">
      <template v-if="detail">
        <div class="summary-row">
          <el-tag :type="getOrderStatusTagType(detail)">
            {{ getOrderStatusName(detail) }}
          </el-tag>
          <strong>{{ detail.vehicleName || detail.vehicle?.name || '--' }}</strong>
          <span>{{ formatAmount(detail.actualAmount) }}</span>
        </div>

        <el-descriptions :column="2" border>
          <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatDateTime(detail.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="取车门店">
            {{ detail.pickupStoreName || detail.pickupStore?.name || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="还车门店">
            {{ detail.returnStoreName || detail.returnStore?.name || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="取车时间">{{ formatDateTime(detail.pickupTime) }}</el-descriptions-item>
          <el-descriptions-item label="还车时间">{{ formatDateTime(detail.returnTime) }}</el-descriptions-item>
          <el-descriptions-item label="联系人">{{ detail.contactName || '--' }}</el-descriptions-item>
          <el-descriptions-item label="联系电话">{{ detail.contactPhone || '--' }}</el-descriptions-item>
          <el-descriptions-item label="租金">{{ formatAmount(detail.rentalFee) }}</el-descriptions-item>
          <el-descriptions-item label="保险">{{ formatAmount(detail.insuranceFee) }}</el-descriptions-item>
          <el-descriptions-item label="服务费">{{ formatAmount(detail.serviceFee) }}</el-descriptions-item>
          <el-descriptions-item label="押金">{{ formatAmount(detail.depositAmount) }}</el-descriptions-item>
          <el-descriptions-item label="订单总额">{{ formatAmount(detail.totalAmount) }}</el-descriptions-item>
          <el-descriptions-item label="实付金额">{{ formatAmount(detail.actualAmount) }}</el-descriptions-item>
          <el-descriptions-item label="车辆品牌">
            {{ detail.vehicle?.brand || detail.vehicleBrand || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="车辆型号">
            {{ detail.vehicle?.model || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="车辆规格" :span="2">
            {{ detail.vehicle?.specifications?.seats || '--' }} 座 /
            {{ detail.vehicle?.specifications?.fuelType || '--' }} /
            {{ detail.vehicle?.specifications?.transmission || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">
            {{ detail.remarks || '无' }}
          </el-descriptions-item>
        </el-descriptions>

        <section class="detail-section">
          <div class="section-header">
            <h3>支付摘要</h3>
            <el-tag :type="getPaymentStatusTagType(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted)">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-tag>
          </div>

          <el-descriptions :column="2" border>
            <el-descriptions-item label="支付方式">
              {{ getPaymentMethodName(detail.paymentSummary?.paymentMethod, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付单号">
              {{ detail.paymentSummary?.paymentNo || '--' }}
            </el-descriptions-item>
            <el-descriptions-item label="支付状态">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付金额">
              {{ detail.paymentSummary ? formatAmount(detail.paymentSummary.amount) : formatAmount(detail.actualAmount) }}
            </el-descriptions-item>
          <el-descriptions-item label="支付时间">
              {{ formatDateTime(detail.paymentSummary?.paidAt || detail.latestTransferProofSubmittedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="凭证数量">
              {{ detail.transferProofCount || detail.paymentSummary?.proofCount || 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="审核结果">
              {{ getProofReviewStatusName(detail) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核时间">
              {{ formatDateTime(detail.paymentSummary?.reviewedAt || detail.latestTransferProofReviewedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核备注" :span="2">
              {{ detail.paymentSummary?.reviewRemark || detail.latestTransferProofReviewRemark || '无' }}
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>转账凭证</h3>
            <span class="section-copy">仅当用户走线下转账时才会出现凭证。</span>
          </div>

          <div v-if="detail.transferProofs?.length" class="proof-grid">
            <article v-for="proof in detail.transferProofs" :key="proof.id" class="proof-card">
              <div class="proof-meta">
                <span>{{ formatDateTime(proof.createdAt) }}</span>
                <span>{{ proof.remark || '无备注' }}</span>
                <span>{{ getSingleProofReviewStatusName(proof.reviewStatus) }}</span>
              </div>
              <div class="proof-images">
                <a
                  v-for="image in proof.imageUrls"
                  :key="image"
                  class="proof-image"
                  :href="image"
                  target="_blank"
                  rel="noreferrer"
                >
                  <img :src="image" alt="transfer proof" />
                </a>
              </div>
            </article>
          </div>
          <el-empty v-else description="当前订单暂无转账凭证" />
        </section>
      </template>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElCard,
  ElDescriptions,
  ElDescriptionsItem,
  ElEmpty,
  ElMessage,
  ElMessageBox,
  ElTag
} from 'element-plus'
import { cancelOrder, deleteOrder, fetchOrderDetail } from '@/api/order'
import type { OrderRecord } from '@/api/types'
import {
  buildOrderDetailActionPlan,
  buildOrderDetailRouteChangePlan,
  evaluateOrderDetailLoad,
  normalizeOrderDetailPayload,
  normalizeOrderDetailTarget
} from '../order-detail-page-logic'
import {
  canCancelOrder,
  canDeleteOrder,
  formatAmount,
  formatDateTime,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

const route = useRoute()
const router = useRouter()

const detail = ref<OrderRecord | null>(null)
const loading = ref(false)
const busy = ref(false)
const errorMessage = ref('')

const orderDetailTarget = computed(() =>
  normalizeOrderDetailTarget(route.params.orderIdOrOrderNo as string | string[] | undefined)
)
const orderIdOrOrderNo = computed(() =>
  orderDetailTarget.value.status === 'ready' ? orderDetailTarget.value.target : ''
)
let detailLoadSequence = 0

function getPaymentMethodName(paymentMethod?: string, transferProofSubmitted?: boolean) {
  if (!paymentMethod && transferProofSubmitted) {
    return '线下转账'
  }

  return (
    {
      bank_transfer: '线下转账',
      balance: '余额支付',
      wechat: '微信支付',
      alipay: '支付宝支付'
    }[paymentMethod || ''] || '--'
  )
}

function getPaymentStatusName(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: '待审核',
        success: '审核通过',
        failed: '审核驳回',
        cancelled: '已取消'
      }[paymentStatus || ''] || '待审核'
    )
  }

  if (!paymentStatus && transferProofSubmitted) {
    return '已提交凭证'
  }

  return (
    {
      pending: '待支付 / 待回查',
      success: '支付成功',
      failed: '支付失败',
      cancelled: '支付取消'
    }[paymentStatus || ''] || '暂无支付记录'
  )
}

function getPaymentStatusTagType(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: 'warning',
        success: 'success',
        failed: 'danger',
        cancelled: 'info'
      }[paymentStatus || ''] || 'warning'
    ) as 'success' | 'warning' | 'danger' | 'info'
  }

  if (!paymentStatus && transferProofSubmitted) {
    return 'warning'
  }

  return (
    {
      pending: 'warning',
      success: 'success',
      failed: 'danger',
      cancelled: 'info'
    }[paymentStatus || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function paymentMethodIsBankTransfer(
  paymentStatus?: string,
  transferProofSubmitted?: boolean,
  paymentMethod?: string
) {
  return paymentMethod === 'bank_transfer' || (!paymentStatus && transferProofSubmitted)
}

function getProofReviewStatusName(order: OrderRecord) {
  const reviewStatus = order.latestTransferProofReviewStatus || order.paymentSummary?.reviewStatus
  return getSingleProofReviewStatusName(reviewStatus)
}

function getSingleProofReviewStatusName(reviewStatus?: string | null) {
  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回'
    }[reviewStatus || ''] || '--'
  )
}

async function loadDetail(options: { force?: boolean } = {}) {
  const loadPlan = evaluateOrderDetailLoad({ loading: loading.value })
  if (loadPlan.status === 'busy' && !options.force) {
    return
  }

  const loadSequence = ++detailLoadSequence
  const targetPlan = orderDetailTarget.value
  if (targetPlan.status !== 'ready') {
    detail.value = null
    errorMessage.value = targetPlan.message
    loading.value = false
    return
  }

  if (!orderIdOrOrderNo.value) {
    detail.value = null
    loading.value = false
    errorMessage.value = '缺少订单标识'
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchOrderDetail(targetPlan.target)
    const nextDetail = normalizeOrderDetailPayload(payload)
    if (loadSequence !== detailLoadSequence) {
      return
    }

    if (!nextDetail) {
      detail.value = null
      errorMessage.value = '订单详情数据异常'
      return
    }

    detail.value = nextDetail
  } catch (error) {
    if (loadSequence !== detailLoadSequence) {
      return
    }

    detail.value = null
    errorMessage.value = error instanceof Error ? error.message : '订单详情加载失败'
  } finally {
    if (loadSequence === detailLoadSequence) {
      loading.value = false
    }
  }
}

function goBack() {
  router.push({ name: 'orders' })
}

async function handleCancel() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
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
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busy.value = true
  try {
    await cancelOrder(actionPlan.orderId, 'admin-console detail cancel')
    ElMessage.success('订单已取消')
    await loadDetail()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '取消订单失败'
  } finally {
    busy.value = false
  }
}

async function handleDelete() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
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
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busy.value = true
  try {
    await deleteOrder(actionPlan.orderId)
    ElMessage.success('订单已删除')
    goBack()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '删除订单失败'
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  void loadDetail()
})

watch(
  () => route.params.orderIdOrOrderNo as string | string[] | undefined,
  (nextTarget, previousTarget) => {
    const routeChangePlan = buildOrderDetailRouteChangePlan({
      previousTarget,
      nextTarget
    })

    if (routeChangePlan.status === 'unchanged') {
      return
    }

    void loadDetail({ force: true })
  }
)
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-card h2,
.hero-copy {
  margin: 0;
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.summary-row {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.summary-row strong {
  font-size: 20px;
}

.summary-row span {
  color: rgba(22, 33, 47, 0.72);
}

.detail-section {
  margin-top: 28px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-header h3,
.section-copy {
  margin: 0;
}

.section-copy {
  color: rgba(22, 33, 47, 0.64);
  font-size: 13px;
}

.proof-grid {
  display: grid;
  gap: 16px;
}

.proof-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.72);
}

.proof-meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 12px;
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.proof-images {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.proof-image {
  width: 148px;
  height: 108px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--dd-line);
  background: #f4f6fb;
}

.proof-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
