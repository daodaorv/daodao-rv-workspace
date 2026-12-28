<template>
  <view class="income-page">
    <view class="summary-card">
      <text class="summary-title">{{ copy.summaryTitle }}</text>
      <view class="summary-amount">
        <text class="amount-prefix">¥</text>
        <text class="amount-value">{{ formatAmount(summary.totalIncome) }}</text>
      </view>
      <text class="summary-tip">{{ copy.summaryTip }}</text>

      <view class="summary-grid">
        <view class="summary-item">
          <text class="summary-label">{{ copy.availableBalanceLabel }}</text>
          <text class="summary-value">¥{{ formatAmount(summary.availableBalance) }}</text>
        </view>
        <view class="summary-item">
          <text class="summary-label">{{ copy.frozenBalanceLabel }}</text>
          <text class="summary-value">¥{{ formatAmount(summary.frozenBalance) }}</text>
        </view>
        <view class="summary-item">
          <text class="summary-label">{{ copy.todayPendingLabel }}</text>
          <text class="summary-value">¥{{ formatAmount(summary.todayPending) }}</text>
        </view>
        <view class="summary-item">
          <text class="summary-label">{{ copy.monthEstimateLabel }}</text>
          <text class="summary-value">¥{{ formatAmount(summary.monthEstimate) }}</text>
        </view>
      </view>

      <view class="summary-actions">
        <button class="action-btn withdraw-btn" :disabled="withdrawDisabled" @tap="openWithdrawDialog">
          {{ withdrawButtonText }}
        </button>
        <button class="action-btn ghost-btn" :loading="pageLoading" @tap="loadIncomePage">{{ copy.refresh }}</button>
      </view>
    </view>

    <view class="tabs">
      <view class="tab" :class="{ active: activeTab === 'income' }" @tap="activeTab = 'income'">{{ copy.incomeTab }}</view>
      <view class="tab" :class="{ active: activeTab === 'withdraw' }" @tap="activeTab = 'withdraw'">{{ copy.withdrawTab }}</view>
    </view>

    <view v-if="pageLoading" class="state-card">
      <u-loading-icon mode="circle" size="24"></u-loading-icon>
      <text class="state-text">{{ copy.loading }}</text>
    </view>

    <view v-else-if="activeTab === 'income'" class="panel">
      <view v-if="incomeRecords.length === 0" class="state-card">
        <u-icon name="coupon" size="64" color="var(--dd-text-muted)"></u-icon>
        <text class="state-text">{{ copy.emptyIncome }}</text>
      </view>

      <view v-else class="list">
        <view v-for="item in incomeRecords" :key="item.id" class="record-card">
          <view class="record-header">
            <view>
              <text class="record-title">{{ item.vehicleName || copy.defaultVehicleName }}</text>
              <text class="record-subtitle">{{ copy.orderNoPrefix }} {{ item.orderNo }}</text>
            </view>
          <text class="status-tag">{{ isPosted(item) ? '已入账' : '待入账' }}</text>
          </view>

          <view class="record-grid">
            <view class="record-row">
              <text class="record-label">{{ copy.periodLabel }}</text>
              <text class="record-value">{{ item.period || '--' }}</text>
            </view>
            <view class="record-row">
              <text class="record-label">{{ copy.orderAmountLabel }}</text>
              <text class="record-value">¥{{ formatAmount(item.orderAmount) }}</text>
            </view>
            <view class="record-row">
              <text class="record-label">{{ copy.incomeAmountLabel }}</text>
              <text class="record-highlight">+¥{{ formatAmount(item.amount) }}</text>
            </view>
          </view>

          <text v-if="item.revenueSharePercent != null" class="record-footer">订单快照锁定比例 {{ item.revenueSharePercent }}%</text>
          <text v-if="isPosted(item)" class="record-footer">{{ item.settleDate }} 入账</text>
          <text v-else class="record-footer">订单完成后入账，当前未入账</text>
          <button size="mini" @tap="selectedIncome = item">查看收益详情</button>
        </view>
      </view>

      <text class="panel-tip">{{ paginationText }}</text>
    </view>

    <view v-else class="panel">
      <view v-if="withdrawRecords.length === 0" class="state-card">
        <image class="empty-state-icon" src="/static/icons/wallet.png" mode="aspectFit" />
        <text class="state-text">{{ copy.emptyWithdraw }}</text>
      </view>

      <view v-else class="list">
        <view v-for="item in withdrawRecords" :key="item.id" class="record-card">
          <view class="record-header">
            <view>
              <text class="record-title">{{ getAccountTypeLabel(item.accountType) }}{{ copy.withdrawSuffix }}</text>
              <text class="record-subtitle">{{ formatDateTime(item.date || item.createdAt) }}</text>
            </view>
            <text class="status-tag" :class="`status-${item.status}`">{{ item.statusText || item.status }}</text>
          </view>

          <view class="record-grid">
            <view class="record-row">
              <text class="record-label">{{ copy.withdrawAmountLabel }}</text>
              <text class="record-highlight negative">-¥{{ formatAmount(item.amount) }}</text>
            </view>
            <view class="record-row">
              <text class="record-label">{{ copy.accountInfoLabel }}</text>
              <text class="record-value">{{ item.accountInfo || copy.accountPending }}</text>
            </view>
            <view class="record-row">
              <text class="record-label">{{ copy.withdrawNoLabel }}</text>
              <text class="record-value">{{ item.withdrawalNo || '--' }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <u-popup :show="!!selectedIncome" mode="center" :closeable="true" @close="selectedIncome = undefined">
      <view v-if="selectedIncome" class="dialog">
        <text class="dialog-title">托管收益详情</text>
        <view class="record-grid">
          <text>订单号 {{ selectedIncome.orderNo }}</text>
          <text>车辆 {{ selectedIncome.vehicleName || copy.defaultVehicleName }}</text>
          <text>经营周期 {{ selectedIncome.period || '待核对' }}</text>
          <text>订单金额 ¥{{ formatAmount(selectedIncome.orderAmount) }}</text>
          <text v-if="selectedIncome.contractNo">托管合同 {{ selectedIncome.contractNo }}</text>
          <text v-if="selectedIncome.distributableAmount != null">订单可分配金额 ¥{{ formatAmount(selectedIncome.distributableAmount) }}</text>
          <text v-if="selectedIncome.grossOwnerAmount != null">车主原始分润 ¥{{ formatAmount(selectedIncome.grossOwnerAmount) }}</text>
          <text v-if="selectedIncome.refundAdjustment">退款冲减 ¥{{ formatAmount(selectedIncome.refundAdjustment) }}</text>
          <text>车主应得收益 ¥{{ formatAmount(selectedIncome.amount) }}</text>
          <text v-if="selectedIncome.revenueSharePercent != null">订单快照锁定比例 {{ selectedIncome.revenueSharePercent }}%</text>
          <text>{{ isPosted(selectedIncome) ? '已入账 · ' + selectedIncome.settleDate : '订单完成后入账，当前未入账' }}</text>
        </view>
      </view>
    </u-popup>

    <u-popup :show="showWithdrawPopup" mode="center" :closeable="true" @close="closeWithdrawDialog">
      <view class="dialog">
        <text class="dialog-title">{{ copy.dialogTitle }}</text>
        <view class="dialog-box">
          <text class="dialog-line">{{ dialogBalanceText }}</text>
          <text class="dialog-tip">{{ dialogTipText }}</text>
        </view>

        <view class="method-grid">
          <view
            v-for="option in accountTypeOptions"
            :key="option.value"
            class="method-item"
            :class="{ active: withdrawForm.method === option.value }"
            @tap="withdrawForm.method = option.value"
          >
            <text>{{ option.label }}</text>
          </view>
        </view>

        <input v-model="withdrawForm.amount" class="dialog-input" type="digit" :placeholder="copy.amountPlaceholder" />
        <input v-model="withdrawForm.accountName" class="dialog-input" :placeholder="copy.accountNamePlaceholder" />
        <input v-model="withdrawForm.account" class="dialog-input" :placeholder="copy.accountPlaceholder" />

        <text class="dialog-tip final-tip">{{ methodTipText }}</text>

        <view class="summary-actions">
          <button class="action-btn cancel-btn" @tap="closeWithdrawDialog">{{ copy.cancel }}</button>
          <button class="action-btn submit-btn" :loading="submittingWithdrawal" @tap="submitWithdraw">{{ copy.submit }}</button>
        </view>
      </view>
    </u-popup>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { getIncomeDetail, withdrawIncome } from '@/api/hosting'
import { BUSINESS } from '@/constants/business'
import type {
  HostingIncomeDetailPagination,
  HostingIncomeDetailPayload,
  HostingIncomeRecord,
  HostingIncomeSummary,
  HostingWithdrawForm,
  HostingWithdrawRecord
} from '@/types/hosting'
import { validateHostingWithdrawForm } from '@/utils/hosting'

type WithdrawMethod = HostingWithdrawForm['method']

const copy = {
  summaryTitle: '托管收益总览',
  summaryTip: '按已完成订单查看车主锁定收入。入账状态以收益明细为准。',
  availableBalanceLabel: '可提现余额',
  frozenBalanceLabel: '冻结中',
  todayPendingLabel: '今日待结算',
  monthEstimateLabel: '本月预计收益',
  refresh: '刷新数据',
  incomeTab: '收益明细',
  withdrawTab: '提现记录',
  loading: '正在同步托管收益数据...',
  emptyIncome: '暂时没有收益明细',
  emptyWithdraw: '暂时没有提现记录',
  defaultVehicleName: '托管车辆',
  orderNoPrefix: '订单号',
  periodLabel: '经营周期',
  orderAmountLabel: '订单金额',
  incomeAmountLabel: '结算收益',
  withdrawSuffix: '提现',
  withdrawAmountLabel: '提现金额',
  accountInfoLabel: '收款账号',
  withdrawNoLabel: '提现单号',
  accountPending: '等待管理端审核处理',
  dialogTitle: '提交托管提现申请',
  amountPlaceholder: '请输入提现金额',
  accountNamePlaceholder: '请输入收款人姓名',
  accountPlaceholder: '请输入收款账号 / 手机号 / 银行卡号',
  cancel: '取消',
  submit: '确认提现'
}

const detailState = ref<HostingIncomeDetailPayload>({
  summary: {
    totalIncome: 0,
    todayPending: 0,
    monthEstimate: 0,
    availableBalance: 0,
    frozenBalance: 0
  },
  incomeRecords: [],
  withdrawRecords: [],
  pagination: {
    current: 1,
    pageSize: 20,
    total: 0,
    pages: 0
  }
})

const selectedIncome = ref<HostingIncomeRecord>()
const pageLoading = ref(false)
const submittingWithdrawal = ref(false)
const showWithdrawPopup = ref(false)
const activeTab = ref<'income' | 'withdraw'>('income')
const openWithdrawAfterLoad = ref(false)

const withdrawForm = ref<HostingWithdrawForm>({
  amount: '',
  method: 'wechat',
  account: '',
  accountName: ''
})

const accountTypeOptions: Array<{ value: WithdrawMethod; label: string }> = [
  { value: 'wechat', label: '微信' },
  { value: 'alipay', label: '支付宝' },
  { value: 'bank', label: '银行卡' }
]

const summary = computed<HostingIncomeSummary>(() => detailState.value.summary)
const incomeRecords = computed<HostingIncomeRecord[]>(() => detailState.value.incomeRecords)
const withdrawRecords = computed<HostingWithdrawRecord[]>(() => detailState.value.withdrawRecords)
const pagination = computed<HostingIncomeDetailPagination>(() => detailState.value.pagination)
const withdrawDisabled = computed(() => summary.value.availableBalance < BUSINESS.MIN_WITHDRAW_AMOUNT)
const withdrawButtonText = computed(() =>
  withdrawDisabled.value ? '满' + BUSINESS.MIN_WITHDRAW_AMOUNT + '元可提现' : '申请提现'
)
const paginationText = computed(
  () => '共 ' + pagination.value.total + ' 条，当前展示 ' + incomeRecords.value.length + ' 条'
)
const dialogBalanceText = computed(
  () => '可提现余额：¥' + formatAmount(summary.value.availableBalance)
)
const dialogTipText = computed(
  () => '最低提现 ' + BUSINESS.MIN_WITHDRAW_AMOUNT + ' 元，提交后进入钱包提现审核链路。'
)
const methodTipText = computed(
  () => '当前提现方式：' + getAccountTypeLabel(withdrawForm.value.method) + '。审核通过后由后台完成打款，驳回会自动退回余额。'
)

function isPosted(item: HostingIncomeRecord) {
  return Boolean(item.settleDate) && ['completed', 'settled'].includes(item.status)
}

function formatAmount(value: number) {
  return Number(value || 0).toFixed(2)
}

function formatDateTime(value?: string) {
  if (!value) {
    return '--'
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  const pad = (item: number) => String(item).padStart(2, '0')
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
}

function showToast(title: string) {
  uni.showToast({
    title,
    icon: 'none'
  })
}

function getAccountTypeLabel(type: string) {
  return accountTypeOptions.find((item) => item.value === type)?.label ?? '其他方式'
}

function resetWithdrawForm() {
  withdrawForm.value = {
    amount: '',
    method: 'wechat',
    account: '',
    accountName: ''
  }
}

function closeWithdrawDialog() {
  showWithdrawPopup.value = false
  resetWithdrawForm()
}

function openWithdrawDialog() {
  if (withdrawDisabled.value) {
    showToast('可提现余额满' + BUSINESS.MIN_WITHDRAW_AMOUNT + '元后可申请提现')
    return
  }

  showWithdrawPopup.value = true
}

async function loadIncomePage() {
  pageLoading.value = true

  try {
    detailState.value = await getIncomeDetail({
      page: 1,
      pageSize: 20
    })

    if (openWithdrawAfterLoad.value) {
      openWithdrawAfterLoad.value = false
      openWithdrawDialog()
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : '托管收益数据加载失败')
  } finally {
    pageLoading.value = false
    uni.stopPullDownRefresh()
  }
}

async function submitWithdraw() {
  const validationMessage = validateHostingWithdrawForm({
    amount: withdrawForm.value.amount,
    availableBalance: summary.value.availableBalance,
    minAmount: BUSINESS.MIN_WITHDRAW_AMOUNT,
    account: withdrawForm.value.account,
    accountName: withdrawForm.value.accountName
  })

  if (validationMessage) {
    showToast(validationMessage)
    return
  }

  submittingWithdrawal.value = true

  try {
    const paymentPassword = await new Promise<string>(resolve => uni.showModal({ title: '输入支付密码', editable: true, placeholderText: '请输入6位数字支付密码', success: result => resolve(result.confirm ? String(result.content || '').trim() : '') }))
    if (!/^\d{6}$/.test(paymentPassword)) { if (paymentPassword) showToast('请输入6位数字支付密码'); return }
    await withdrawIncome({
      amount: Number(withdrawForm.value.amount),
      method: withdrawForm.value.method,
      account: withdrawForm.value.account,
      accountName: withdrawForm.value.accountName,
      paymentPassword
    })

    uni.showToast({
      title: '提现申请已提交',
      icon: 'success'
    })

    activeTab.value = 'withdraw'
    closeWithdrawDialog()
    await loadIncomePage()
  } catch (error) {
    showToast(error instanceof Error ? error.message : '提现申请提交失败')
  } finally {
    submittingWithdrawal.value = false
  }
}

onLoad((options) => {
  if (options?.action === 'withdraw') {
    activeTab.value = 'withdraw'
    openWithdrawAfterLoad.value = true
  }
})

onShow(() => {
  void loadIncomePage()
})

onPullDownRefresh(() => {
  void loadIncomePage()
})
</script>

<style scoped lang="scss">
.income-page {
  min-height: 100vh;
  background: var(--dd-bg);
  padding: 20rpx 24rpx 48rpx;
}

.summary-card {
  margin-bottom: 24rpx;
  padding: 36rpx 32rpx;
  border-radius: 28rpx;
  background: var(--dd-nav);
  color: var(--dd-surface);
  box-shadow: var(--dd-shadow-card);
}

.summary-title,
.dialog-title {
  font-size: 32rpx;
  font-weight: 700;
}

.summary-amount {
  display: flex;
  align-items: baseline;
  margin-top: 20rpx;
}

.amount-prefix {
  font-size: 40rpx;
  font-weight: 600;
}

.amount-value {
  margin-left: 8rpx;
  font-size: 80rpx;
  font-weight: 700;
}

.summary-tip,
.summary-label,
.state-text,
.record-subtitle,
.record-label,
.record-footer,
.panel-tip,
.dialog-tip {
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.9);
}

.summary-tip {
  display: block;
  margin-top: 12rpx;
  line-height: 1.5;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
  margin-top: 24rpx;
}

.summary-item {
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.14);
}

.summary-value {
  display: block;
  margin-top: 8rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.summary-actions,
.record-header,
.record-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}

.summary-actions {
  margin-top: 24rpx;
}

.tabs {
  display: flex;
  margin-bottom: 16rpx;
  overflow: hidden;
  border-radius: 20rpx;
  background: var(--dd-surface);
}

.tab {
  flex: 1;
  padding: 22rpx 0;
  text-align: center;
  color: var(--dd-text-muted);
  font-size: 28rpx;

  &.active {
    color: var(--dd-orange-600);
    font-weight: 700;
    border-bottom: 4rpx solid var(--dd-orange-600);
  }
}

.panel,
.state-card,
.record-card,
.dialog {
  border-radius: 24rpx;
  background: var(--dd-surface);
}

.panel {
  padding: 20rpx;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 320rpx;
  gap: 16rpx;
}

.empty-state-icon {
  width: 96rpx;
  height: 96rpx;
  display: block;
}

.state-text,
.panel-tip,
.record-subtitle,
.record-label,
.record-footer,
.record-value,
.dialog-tip {
  color: var(--dd-text-muted);
}

.list {
  display: grid;
  gap: 16rpx;
}

.record-card {
  padding: 24rpx;
  background: var(--dd-surface);
  box-shadow: inset 0 0 0 2rpx var(--dd-line-soft);
}

.record-title {
  display: block;
  font-size: 30rpx;
  font-weight: 700;
  color: var(--dd-ink);
}

.status-tag {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(255, 159, 41, 0.12);
  color: var(--dd-orange-600);
  font-size: 22rpx;

  &.status-approved,
  &.status-success {
    background: rgba(82, 196, 26, 0.12);
    color: var(--dd-success);
  }

  &.status-rejected,
  &.status-failed {
    background: rgba(255, 77, 79, 0.12);
    color: var(--dd-danger);
  }
}

.record-grid {
  display: grid;
  gap: 14rpx;
  margin-top: 20rpx;
}

.record-value {
  text-align: right;
}

.record-highlight {
  color: var(--dd-orange-600);
  font-size: 30rpx;
  font-weight: 700;

  &.negative {
    color: var(--dd-danger);
  }
}

.record-footer,
.panel-tip {
  display: block;
  margin-top: 18rpx;
}

.dialog {
  width: 620rpx;
  padding: 40rpx 28rpx 28rpx;
}

.dialog-box {
  margin-top: 20rpx;
  padding: 20rpx;
  border-radius: 16rpx;
  background: var(--dd-bg);
}

.dialog-line {
  display: block;
  color: var(--dd-ink);
  font-size: 28rpx;
  font-weight: 600;
}

.method-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 20rpx;
}

.method-item {
  padding: 18rpx 0;
  text-align: center;
  border-radius: 16rpx;
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
  font-size: 26rpx;

  &.active {
    background: rgba(255, 159, 41, 0.12);
    color: var(--dd-orange-600);
    font-weight: 700;
  }
}

.dialog-input {
  width: 100%;
  margin-top: 16rpx;
  padding: 20rpx;
  border-radius: 16rpx;
  background: var(--dd-bg);
  font-size: 28rpx;
}

.final-tip {
  display: block;
  margin-top: 20rpx;
}

.action-btn {
  flex: 1;
  border: none;
  border-radius: var(--dd-radius);
  font-size: 28rpx;
  min-height: 88rpx;
}

.withdraw-btn,
.submit-btn {
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
}
.withdraw-btn:not([disabled]):hover,
.withdraw-btn:not([disabled]):active,
.submit-btn:not([disabled]):hover,
.submit-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.withdraw-btn[disabled] {
  background: var(--dd-teal-100);
  color: var(--dd-text-secondary);
}

.ghost-btn,
.cancel-btn {
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-nav);
  color: var(--dd-nav);
}
</style>
