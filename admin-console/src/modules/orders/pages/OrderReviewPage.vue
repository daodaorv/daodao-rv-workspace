<template>
  <div class="page">
    <section class="page__summary">
      <div>
        <p class="eyebrow">支付审核</p>
        <h2>支付审核工作台</h2>
      </div>
      <p>
        线下转账只在这里完成资金审核；审核通过后订单进入已支付，需在订单详情完成订单确认，后续取车交付记录由系统自动衔接。
      </p>
    </section>

    <EnterpriseProofReview v-if="headquarters && authStore.permissionSet.has('payment.review')" :actions="enterpriseProofActions" />
    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table :scrollbar-tabindex="0" v-loading="loading" :data="reviewOrders" border empty-text="暂无待跟进支付订单">
      <el-table-column prop="orderNo" label="订单号" min-width="180" />
      <el-table-column label="订单状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getOrderStatusTagType(row)">
            {{ getOrderStatusName(row) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="支付方式" min-width="120">
        <template #default="{ row }">
          {{ getPaymentMethodName(row) }}
        </template>
      </el-table-column>
      <el-table-column label="支付状态" min-width="150">
        <template #default="{ row }">
          <el-tag :type="getPaymentStatusTagType(row)">
            {{ getPaymentStatusName(row) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="审核结果" min-width="140">
        <template #default="{ row }">
          <el-tag :type="getProofReviewTagType(row)">
            {{ getProofReviewStatusName(row) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="金额" align="right" min-width="120">
        <template #default="{ row }">
          {{ formatAmount(row.paymentSummary?.amount ?? row.actualAmount) }}
        </template>
      </el-table-column>
      <el-table-column label="凭证" min-width="140">
        <template #default="{ row }">
          {{ row.transferProofCount || row.paymentSummary?.proofCount || 0 }} 张
          <el-button v-if="row.transferProofCount || row.paymentSummary?.proofCount" link type="primary" @click="openProofs(row)">查看凭证</el-button>
        </template>
      </el-table-column>
      <el-table-column label="最新凭证时间" min-width="170">
        <template #default="{ row }">
          {{ formatDateTime(row.latestTransferProofSubmittedAt || row.paymentSummary?.latestProofAt || undefined) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="180">
        <template #default="{ row }">
          <el-button
            v-if="canReviewOrder(row)"
            link
            type="success"
            :loading="isOrderReviewActionBusy(actionReviewKey, row) && actionType === 'approve'"
            @click="handleReview(row, 'approve')"
          >
            审核通过
          </el-button>
          <el-button
            v-if="canReviewOrder(row)"
            link
            type="danger"
            :loading="isOrderReviewActionBusy(actionReviewKey, row) && actionType === 'reject'"
            @click="handleReview(row, 'reject')"
          >
            驳回
          </el-button>
          <el-button link type="primary" @click="openDetail(row)">查看详情</el-button>
          <el-button link type="primary" @click="loadOrders">刷新</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-dialog v-model="proofDialogVisible" title="转账凭证资料" width="min(720px, 94vw)" destroy-on-close>
      <div v-loading="proofLoading">
        <el-alert v-if="proofError" type="error" :closable="false" :title="proofError" />
        <template v-else-if="proofDetail?.transferProofs?.length">
          <section v-for="proof in proofDetail.transferProofs" :key="proof.id" class="proof-card">
            <p>提交时间：{{ formatDateTime(proof.createdAt) }}</p>
            <p>用户备注：{{ proof.remark || '无' }}</p>
            <p>审核状态：{{ proof.reviewStatus === 'approved' ? '已通过' : proof.reviewStatus === 'rejected' ? '已驳回' : '待审核' }}</p>
            <p v-if="proof.reviewRemark">审核备注：{{ proof.reviewRemark }}</p>
            <div class="proof-images">
              <PrivateProofImage v-for="assetId in proof.assetIds || []" :key="assetId" :asset-id="assetId" />
            </div>
          </section>
        </template>
        <el-empty v-else-if="!proofLoading" description="当前订单暂无转账凭证" />
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElAlert, ElButton, ElDialog, ElEmpty, ElMessage, ElMessageBox, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { fetchOrderDetail, fetchOrders, reviewTransferProof } from '@/api/order'
import type { OrderRecord } from '@/api/types/orders'
import PrivateProofImage from '../components/PrivateProofImage.vue'
import EnterpriseProofReview from '../../enterprise/pages/EnterpriseProofReview.vue'
import { fetchEnterpriseTransferProofs, readEnterpriseTransferProof, reviewEnterpriseTransferProof } from '@/api/enterprise'
import { fetchWorkspace } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'
import { buildReviewFollowUp } from '../review-follow-up'
import {
  buildOrderReviewActionPlan,
  canReviewTransferProofOrder,
  evaluateOrderReviewLoad,
  getOrderReviewRowKey,
  isOrderReviewActionBusy,
  normalizeOrderReviewListPayload
} from '../order-review-page-logic'
import {
  formatAmount,
  formatDateTime,
  getOrderStatusCode,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

const router = useRouter()

const orders = ref<OrderRecord[]>([])
const loading = ref(false)
const errorMessage = ref('')
const actionReviewKey = ref('')
const actionType = ref<'approve' | 'reject' | ''>('')
const proofDialogVisible = ref(false)
const proofLoading = ref(false)
const proofError = ref('')
const proofDetail = ref<OrderRecord | null>(null)

async function openProofs(order: OrderRecord) {
  proofDialogVisible.value = true
  proofLoading.value = true
  proofError.value = ''
  proofDetail.value = null
  try {
    proofDetail.value = await fetchOrderDetail(order.orderNo)
  } catch (error) {
    proofError.value = error instanceof Error ? error.message : '凭证资料加载失败'
  } finally {
    proofLoading.value = false
  }
}

const reviewOrders = computed(() =>
  orders.value.filter((order) => {
    const orderStatus = getOrderStatusCode(order)
    return (
      ['pending', 'paid', 'confirmed'].includes(orderStatus) ||
      Boolean(order.paymentSummary) ||
      Boolean(order.transferProofSubmitted)
    )
  })
)

function getPaymentMethodName(order: OrderRecord) {
  if (!order.paymentSummary?.paymentMethod && order.transferProofSubmitted) {
    return '线下转账'
  }

  return (
    {
      bank_transfer: '线下转账',
      balance: '余额支付',
      wechat: '微信支付',
      alipay: '支付宝支付'
    }[order.paymentSummary?.paymentMethod || ''] || '--'
  )
}

function getPaymentStatusName(order: OrderRecord) {
  if (order.paymentSummary?.paymentMethod === 'bank_transfer') {
    return (
      {
        pending: '待审核',
        success: '审核通过',
        failed: '审核驳回',
        cancelled: '已取消'
      }[order.paymentSummary?.paymentStatus || ''] || '待审核'
    )
  }

  if (!order.paymentSummary?.paymentStatus && order.transferProofSubmitted) {
    return '已提交凭证'
  }

  return (
    {
      pending: '待支付 / 待回查',
      success: '支付成功',
      failed: '支付失败',
      cancelled: '支付取消'
    }[order.paymentSummary?.paymentStatus || ''] || '暂无支付记录'
  )
}

function getPaymentStatusTagType(order: OrderRecord) {
  if (order.paymentSummary?.paymentMethod === 'bank_transfer') {
    return (
      {
        pending: 'warning',
        success: 'success',
        failed: 'danger',
        cancelled: 'info'
      }[order.paymentSummary?.paymentStatus || ''] || 'warning'
    ) as 'success' | 'warning' | 'danger' | 'info'
  }

  if (!order.paymentSummary?.paymentStatus && order.transferProofSubmitted) {
    return 'warning'
  }

  return (
    {
      pending: 'warning',
      success: 'success',
      failed: 'danger',
      cancelled: 'info'
    }[order.paymentSummary?.paymentStatus || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function getProofReviewStatusName(order: OrderRecord) {
  const reviewStatus = order.latestTransferProofReviewStatus || order.paymentSummary?.reviewStatus

  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回'
    }[reviewStatus || ''] || (order.transferProofSubmitted ? '待审核' : '--')
  )
}

function getProofReviewTagType(order: OrderRecord) {
  const reviewStatus = order.latestTransferProofReviewStatus || order.paymentSummary?.reviewStatus

  return (
    {
      pending: 'warning',
      approved: 'success',
      rejected: 'danger'
    }[reviewStatus || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function canReviewOrder(order: OrderRecord) {
  return canReviewTransferProofOrder(order)
}

async function loadOrders() {
  const loadPlan = evaluateOrderReviewLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchOrders({
      page: 1,
      pageSize: 50
    })

    orders.value = normalizeOrderReviewListPayload(payload)
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '支付审核数据加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function openDetail(order: OrderRecord) {
  const orderNo = typeof order.orderNo === 'string' ? order.orderNo.trim() : ''
  const orderIdOrOrderNo = orderNo || getOrderReviewRowKey(order)

  if (!orderIdOrOrderNo) {
    errorMessage.value = '缺少订单标识'
    return 'invalid'
  }

  router.push({
    name: 'order-detail',
    params: {
      orderIdOrOrderNo
    }
  })
}

async function handleReview(order: OrderRecord, action: 'approve' | 'reject') {
  const actionPlan = buildOrderReviewActionPlan({
    activeReviewKey: actionReviewKey.value,
    order,
    action
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid' || actionPlan.status === 'not_reviewable') {
    errorMessage.value = actionPlan.message
    return actionPlan.status
  }

  actionReviewKey.value = actionPlan.rowKey
  actionType.value = actionPlan.action
  errorMessage.value = ''

  let remark = ''

  if (action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认通过订单 ${actionPlan.orderNo} 的转账凭证审核吗？`,
      '审核通过',
      { type: 'warning' }
    ).catch(() => false)

    if (!confirmed) {
      actionReviewKey.value = ''
      actionType.value = ''
      return 'cancelled'
    }
  } else {
    const promptResult = await ElMessageBox.prompt(
      `请填写订单 ${actionPlan.orderNo} 的驳回原因`,
      '驳回凭证',
      {
        inputPlaceholder: '例如：到账金额不匹配',
        inputPattern: /\S+/,
        inputErrorMessage: '请填写驳回原因'
      }
    ).catch(() => null)

    if (!promptResult) {
      actionReviewKey.value = ''
      actionType.value = ''
      return 'cancelled'
    }

    remark = promptResult.value.trim()
  }

  try {
    const result = await reviewTransferProof({
      orderNo: actionPlan.orderNo,
      action: actionPlan.action,
      remark: remark || undefined
    })
    const followUp = buildReviewFollowUp(result)

    if (followUp) {
      ElMessage.success(followUp.message)
      await router.push(followUp.route)
      return
    }
    ElMessage.success(actionPlan.action === 'approve' ? '凭证审核已通过，待订单确认' : '凭证已驳回')
    await loadOrders()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '支付审核操作失败'
    return 'error'
  } finally {
    actionReviewKey.value = ''
    actionType.value = ''
  }
}

const authStore = useAuthStore()
const headquarters = ref(false)
const enterpriseProofActions = { list: fetchEnterpriseTransferProofs, image: readEnterpriseTransferProof, review: reviewEnterpriseTransferProof }

onMounted(() => {
  if (authStore.permissionSet.has('payment.review')) {
    void fetchWorkspace().then(workspace => { headquarters.value = workspace.scope === 'headquarters' }).catch(() => { headquarters.value = false })
  }
  void loadOrders()
})
</script>

<style scoped>
.page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.page__summary {
  display: grid;
  gap: 8px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.page__summary h2,
.page__summary p {
  margin: 0;
}

.eyebrow {
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.page__summary h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.page__summary > p {
  color: var(--dd-text-secondary);
}

.page :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  width: 100%;
  min-width: 0;
  border-radius: var(--dd-radius);
}

.page :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}

.page :deep(.el-table__body-wrapper .el-scrollbar__wrap:focus-visible) {
  outline: 2px solid var(--dd-accent);
  outline-offset: -2px;
}

.proof-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.proof-card + .proof-card {
  margin-top: 12px;
}
.proof-card p { margin: 4px 0; overflow-wrap: anywhere; }
.proof-images { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 12px; margin-top: 12px; }
</style>
