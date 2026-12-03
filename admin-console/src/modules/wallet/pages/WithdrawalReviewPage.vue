<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">钱包提现</p>
        <h2>钱包提现审核</h2>
      </div>

      <div class="toolbar">
        <el-select v-model="statusFilter" placeholder="筛选状态" clearable @change="handleFilterChange">
          <el-option label="待审核" value="pending" />
          <el-option label="已通过" value="approved" />
          <el-option label="已驳回" value="rejected" />
        </el-select>
        <el-button @click="loadWithdrawals">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="withdrawals" border empty-text="暂无提现申请">
      <el-table-column prop="withdrawalNo" label="提现单号" min-width="180" />
      <el-table-column label="申请人" min-width="180">
        <template #default="{ row }">
          <div class="applicant">
            <strong>{{ row.applicant?.nickname || '--' }}</strong>
            <span>{{ row.applicant?.phone || '--' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="提现金额" min-width="120" align="right">
        <template #default="{ row }">
          {{ formatAmount(row.amount) }}
        </template>
      </el-table-column>
      <el-table-column label="收款方式" min-width="120">
        <template #default="{ row }">
          {{ getAccountTypeLabel(row.accountType) }}
        </template>
      </el-table-column>
      <el-table-column prop="accountInfo" label="收款账号" min-width="220" />
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag :type="getStatusTagType(row.status)">
            {{ getStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="申请时间" min-width="170">
        <template #default="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="审核备注" min-width="220">
        <template #default="{ row }">
          {{ row.reviewRemark || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="180" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'pending'"
            link
            type="success"
            :disabled="!canReviewWithdrawalAction"
            :loading="activeWithdrawalId === row.id && activeAction === 'approve'"
            @click="handleReview(row, 'approve')"
          >
            审核通过
          </el-button>
          <el-button
            v-if="row.status === 'pending'"
            link
            type="danger"
            :disabled="!canReviewWithdrawalAction"
            :loading="activeWithdrawalId === row.id && activeAction === 'reject'"
            @click="handleReview(row, 'reject')"
          >
            驳回
          </el-button>
          <el-button
            v-if="row.status === 'approved' && row.accountType === 'wechat' && !row.transfer"
            link
            type="primary"
            :disabled="!canReviewWithdrawalAction"
            :loading="activeWithdrawalId === row.id && activeAction === ''"
            @click="handleTransfer(row)"
          >
            提交微信转账
          </el-button>
          <el-button
            v-else-if="row.status === 'approved' && row.accountType === 'wechat' && row.transfer && ['PROCESSING', 'SUBMITTING'].includes(row.transfer.status)"
            link
            type="warning"
            disabled
          >
            转账处理中
          </el-button>
          <span v-else class="action-placeholder">{{ row.transfer ? `转账：${row.transfer.status}` : '已处理' }}</span>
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
import { computed, onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { fetchWalletWithdrawals, reviewWalletWithdrawal, submitWalletTransfer } from '@/api/wallet'
import type { WalletWithdrawalRecord, WalletWithdrawalStatus } from '@/api/types/finance'
import { useAuthStore } from '@/stores/auth'
import {
  buildWalletWithdrawalReviewPlan,
  evaluateWalletWithdrawalLoad,
  normalizeWalletWithdrawalListPayload,
  normalizeWalletWithdrawalStatusFilter,
  WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT,
  WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
} from '../withdrawal-review-page-logic'

const withdrawals = ref<WalletWithdrawalRecord[]>([])
const authStore = useAuthStore()
const loading = ref(false)
const errorMessage = ref('')
const statusFilter = ref<WalletWithdrawalStatus | ''>('pending')
const activeWithdrawalId = ref('')
const activeAction = ref<'approve' | 'reject' | ''>('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const canReviewWithdrawalAction = computed(() => authStore.hasPermission('wallet.withdrawals.review'))

function formatAmount(amount: number) {
  return `¥${amount.toFixed(2)}`
}

function formatDateTime(value?: string | null) {
  if (!value) {
    return '--'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')

  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`
}

function getAccountTypeLabel(type: WalletWithdrawalRecord['accountType']) {
  return (
    {
      wechat: '微信',
      alipay: '支付宝',
      bank: '银行卡'
    }[type] || type
  )
}

function getStatusLabel(status: WalletWithdrawalStatus) {
  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回',
      paid: '已出款',
      transfer_failed: '转账失败'
    }[status] || '--'
  )
}

function getStatusTagType(status: WalletWithdrawalStatus) {
  return (
    {
      pending: 'warning',
      approved: 'success',
      rejected: 'danger',
      paid: 'success',
      transfer_failed: 'danger'
    }[status] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

async function loadWithdrawals() {
  const loadPlan = evaluateWalletWithdrawalLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchWalletWithdrawals({
      status: normalizeWalletWithdrawalStatusFilter(statusFilter.value) as WalletWithdrawalStatus | undefined,
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const nextState = normalizeWalletWithdrawalListPayload(payload, pagination.value)

    withdrawals.value = nextState.withdrawals
    pagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '提现审核数据加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadWithdrawals()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadWithdrawals()
}

async function handleReview(withdrawal: WalletWithdrawalRecord, action: 'approve' | 'reject') {
  const expectedSecondConfirmText =
    action === 'approve'
      ? WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
      : WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
  const actionPlan = buildWalletWithdrawalReviewPlan({
    activeWithdrawalId: activeWithdrawalId.value,
    activeAction: activeAction.value,
    withdrawal,
    action,
    secondConfirmText: expectedSecondConfirmText,
    permissionSet: authStore.permissionSet
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'forbidden' || actionPlan.status === 'invalid' || actionPlan.status === 'not_reviewable') {
    errorMessage.value = actionPlan.message
    if (actionPlan.status === 'forbidden') {
      ElMessage.warning(actionPlan.message)
    }
    return actionPlan.status
  }

  let remark = ''
  let confirmed = false

  if (actionPlan.action === 'approve') {
    try {
      await ElMessageBox.confirm(
        `确认已完成提现 ${actionPlan.withdrawalNo} 打款，并通过审核吗？`,
        '提现审核通过',
        {
          type: 'warning',
          customClass: 'withdrawal-review-confirm',
          confirmButtonText: '确认通过',
          cancelButtonText: '取消'
        }
      )
      confirmed = true
    } catch {
      return 'cancelled'
    }
  } else {
    const promptResult = await ElMessageBox.prompt(
      `请填写提现 ${actionPlan.withdrawalNo} 的驳回原因，用户会看到这条审核备注。`,
      '驳回提现申请',
      {
        inputPlaceholder: '例如：收款账号不匹配',
        inputPattern: /\S+/,
        inputErrorMessage: '请填写驳回原因',
        customClass: 'withdrawal-review-confirm',
        confirmButtonClass: 'withdrawal-review-reject',
        confirmButtonText: '确认驳回',
        cancelButtonText: '取消'
      }
    ).catch(() => null)

    if (!promptResult) {
      return 'cancelled'
    }

    remark = promptResult.value.trim()
    confirmed = true
  }

  const finalPlan = buildWalletWithdrawalReviewPlan({
    activeWithdrawalId: activeWithdrawalId.value,
    activeAction: activeAction.value,
    withdrawal,
    action,
    secondConfirmText: confirmed ? expectedSecondConfirmText : '',
    permissionSet: authStore.permissionSet
  })

  if (finalPlan.status !== 'ready') {
    errorMessage.value = finalPlan.status === 'invalid' ? finalPlan.message : '提现审核二次确认未完成'
    return finalPlan.status
  }

  activeWithdrawalId.value = finalPlan.withdrawalId
  activeAction.value = finalPlan.action
  errorMessage.value = ''

  try {
    const payload = await reviewWalletWithdrawal({
      id: finalPlan.withdrawalId,
      action: finalPlan.action,
      remark: remark || undefined,
      secondConfirmText: finalPlan.secondConfirmText
    })

    ElMessage.success(
      finalPlan.action === 'approve'
        ? `提现 ${payload.withdrawalNo} 已审核通过`
        : `提现 ${payload.withdrawalNo} 已驳回${payload.restoredAmount ? `，退回 ¥${payload.restoredAmount.toFixed(2)}` : ''}`
    )
    await loadWithdrawals()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '提现审核失败'
    return 'error'
  } finally {
    activeWithdrawalId.value = ''
    activeAction.value = ''
  }
}

async function handleTransfer(withdrawal: WalletWithdrawalRecord) {
  if (!canReviewWithdrawalAction.value || activeWithdrawalId.value) return
  try {
    await ElMessageBox.confirm(
      `确认向提现单 ${withdrawal.withdrawalNo} 提交微信商家转账吗？实际出款将受服务端转账开关、场景和限额控制。`,
      '提交微信转账',
      { type: 'warning', customClass: 'withdrawal-review-confirm', confirmButtonText: '确认提交', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  activeWithdrawalId.value = withdrawal.id
  activeAction.value = ''
  errorMessage.value = ''
  try {
    const payload = await submitWalletTransfer(withdrawal.id)
    ElMessage.success(`提现 ${payload.transferNo} 已提交，当前状态：${payload.status}`)
    await loadWithdrawals()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '微信转账提交失败'
  } finally {
    activeWithdrawalId.value = ''
    activeAction.value = ''
  }
}

onMounted(() => {
  void loadWithdrawals()
})
</script>

<style scoped>
.page {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  color: var(--dd-ink);
  background: var(--dd-bg);
}

.page__hero {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.page__hero h2,
.eyebrow {
  margin: 0;
}

.page__hero h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.eyebrow {
  margin-bottom: 4px;
  font-size: var(--dd-pc-support);
  color: var(--dd-nav);
}

.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.applicant {
  display: grid;
  gap: 4px;
}

.applicant strong {
  font-size: 14px;
}

.applicant span,
.action-placeholder {
  color: var(--dd-text-secondary);
}

.pagination {
  display: flex;
  justify-content: flex-end;
}
.page :deep(.el-table) {
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
  border-radius: var(--dd-radius);
}

.page :deep(.el-table th) {
  font-size: var(--dd-pc-support);
}

.toolbar :deep(.el-select) {
  width: min(160px, 100%);
}

.toolbar :deep(.el-button) {
  margin-left: 0;
}

:global(.withdrawal-review-confirm.el-message-box) {
  --el-messagebox-title-color: var(--dd-ink);
  --el-messagebox-content-color: var(--dd-text-secondary);
  --el-messagebox-border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
  border-color: var(--dd-line);
}

:global(.withdrawal-review-reject.el-button) {
  --el-button-text-color: var(--dd-danger);
  --el-button-border-color: var(--dd-danger);
  --el-button-bg-color: var(--dd-surface);
  --el-button-hover-text-color: var(--dd-danger);
  --el-button-hover-border-color: var(--dd-danger);
  --el-button-hover-bg-color: var(--dd-danger-soft);
  --el-button-active-text-color: var(--dd-danger);
  --el-button-active-border-color: var(--dd-danger);
  --el-button-active-bg-color: var(--dd-danger-soft);
}
</style>
