<template>
  <view class="wallet-page">
    <view class="balance-card">
      <text class="balance-label">可用余额(元)</text>
      <view class="balance-amount">
        <text class="amount-symbol">¥</text>
        <text class="amount-value">{{ walletInfo.balance.toFixed(2) }}</text>
      </view>

      <view class="balance-stats">
        <view class="stat-item">
          <text class="stat-label">冻结中</text>
          <text class="stat-value">¥{{ walletInfo.frozenAmount.toFixed(2) }}</text>
        </view>
        <view class="stat-item">
          <text class="stat-label">累计收入</text>
          <text class="stat-value">¥{{ walletInfo.totalIncome.toFixed(2) }}</text>
        </view>
        <view class="stat-item">
          <text class="stat-label">累计支出</text>
          <text class="stat-value">¥{{ walletInfo.totalExpense.toFixed(2) }}</text>
        </view>
      </view>
      <view class="funding-breakdown">
        <view><text>充值本金</text><text>¥{{ walletInfo.principalBalance.toFixed(2) }}</text></view>
        <view><text>充值奖励</text><text>¥{{ walletInfo.bonusBalance.toFixed(2) }}</text></view>
        <view><text>可提现分润</text><text>¥{{ walletInfo.withdrawableCommission.toFixed(2) }}</text></view>
      </view>

      <view class="balance-actions">
        <button class="action-btn primary" @tap="handleRecharge">充值</button>
        <button class="action-btn withdraw-action" :loading="submittingWithdrawal" @tap="showWithdrawDialog">申请提现</button>
        <button class="action-btn" @tap="applyRechargeRefund">充值退款</button>
      </view>

      <text class="balance-tip">余额可用于订单支付、营地预订等场景。</text>
      <button v-if="pendingWithdrawalNo" class="transfer-confirm-btn" :loading="confirmingTransfer" @tap="confirmWechatTransfer">
        查询并确认微信收款
      </button>
    </view>

    <button v-if="paymentPasswordConfigured === false" class="payment-password-reminder" @tap="openPaymentPasswordSettings">
      尚未设置支付密码，去设置
    </button>

    <view class="quick-links">
      <view class="link-item" @tap="goToCoupons">
        <view class="link-icon coupons">
          <image class="vi-icon" src="/static/icons/coupon.png" mode="aspectFit" />
        </view>
        <view class="link-info">
          <text class="link-title">我的优惠券</text>
          <text class="link-desc">钱包和下单场景都可继续使用</text>
        </view>
        <u-icon name="arrow-right" size="16" color="#999"></u-icon>
      </view>
    </view>

    <view class="recharge-section">
      <view class="section-header"><view><text class="title">充值记录</text><text class="section-tip">本金退款与奖励回收状态</text></view></view>
      <view v-if="recharges.length === 0" class="empty-state"><text class="empty-text">暂无充值记录</text></view>
      <view v-for="item in recharges" :key="item.paymentNo" class="recharge-item">
        <view><text class="type-text">充值 ¥{{ item.amount.toFixed(2) }}</text><text class="type-desc">本金 ¥{{ item.principalAmount.toFixed(2) }} · 奖励 ¥{{ item.bonusAmount.toFixed(2) }}</text><text class="type-desc">可退款本金 ¥{{ item.refundablePrincipal.toFixed(2) }} · 已消费本金 ¥{{ item.consumedPrincipal.toFixed(2) }}</text></view>
        <button v-if="item.status === 'success' && !item.refundStatus && item.refundablePrincipal > 0" class="mini-refund-btn" @tap="applyRechargeRefundFor(item.paymentNo)">申请退款</button>
        <text v-else class="type-desc">{{ item.refundStatus ? `退款状态：${item.refundStatus}` : item.status === 'success' ? '无可退款本金' : '待支付' }}</text>
      </view>
    </view>

    <view class="transactions-section">
      <view class="section-header">
        <view><text class="title">订单交易</text><text class="section-tip">房车订单的支付与退款</text></view>
        <text class="refresh-link" @tap="loadOrderTransactions()">刷新</text>
      </view>
      <view v-if="orderTransactionsError" class="empty-state"><text class="empty-text">订单交易加载失败，请刷新重试</text></view>
      <view v-else-if="orderTransactions.length === 0" class="empty-state">
        <text class="empty-text">{{ orderTransactionsLoading ? '正在加载订单交易' : '暂无订单交易' }}</text>
      </view>
      <view v-for="item in orderTransactions" :key="item.id" class="transaction-item">
        <view class="transaction-main">
          <view class="transaction-copy">
            <text class="type-text">{{ item.kind === 'refund' ? '订单退款' : '订单支付' }} · {{ getOrderTransactionMethod(item.method) }}</text>
            <text class="type-desc">{{ item.orderNo }}</text>
          </view>
          <view class="transaction-side">
            <text class="transaction-amount">¥{{ item.amount.toFixed(2) }}</text>
            <text class="transaction-balance">{{ getOrderTransactionStatus(item) }}</text>
          </view>
        </view>
        <view class="transaction-footer"><text>{{ formatWalletDateTime(item.occurredAt) }}</text></view>
      </view>
      <button v-if="orderTransactionsCursor" class="mini-refund-btn" :loading="orderTransactionsLoading" @tap="loadOrderTransactions(orderTransactionsCursor)">查看更多</button>
    </view>

    <view class="transactions-section">
      <view class="section-header">
        <view>
          <text class="title">余额流水</text>
          <text class="section-tip">最近 20 条真实钱包流水</text>
        </view>
        <text class="refresh-link" @tap="loadWalletPage">刷新</text>
      </view>

      <view v-if="pageLoading" class="loading-state">
        <u-loading-icon mode="circle" size="24"></u-loading-icon>
        <text class="loading-text">正在加载钱包数据...</text>
      </view>

      <view v-else-if="transactions.length === 0" class="empty-state">
        <u-icon name="list" size="72" color="#DDD"></u-icon>
        <text class="empty-text">暂无交易流水</text>
      </view>

      <view v-else class="transaction-list">
        <view v-for="item in transactions" :key="item.id" class="transaction-item">
          <view class="transaction-main">
            <view class="transaction-type">
              <u-icon
                :name="getWalletTransactionIcon(item)"
                size="20"
                :color="getWalletTransactionColor(item.type)"
              ></u-icon>
              <view class="transaction-copy">
                <text class="type-text">{{ getWalletTransactionDescription(item) }}</text>
                <text class="type-desc">{{ getWalletTransactionStatusText(item.status) }}</text>
              </view>
            </view>

            <view class="transaction-side">
              <text class="transaction-amount" :class="{ income: item.type === 'INCOME' }">
                {{ getWalletTransactionAmountPrefix(item.type) }}¥{{ item.amount.toFixed(2) }}
              </text>
              <text class="transaction-balance">余额 ¥{{ item.balance.toFixed(2) }}</text>
            </view>
          </view>

          <view class="transaction-footer">
            <text>{{ formatWalletDateTime(item.createdAt) }}</text>
            <text>{{ item.source }}</text>
          </view>
        </view>
      </view>
    </view>

    <u-popup :show="showWithdrawPopup" @close="closeWithdrawDialog" mode="center" :closeable="true">
      <view class="dialog">
        <text class="dialog-title">提交提现申请</text>

        <view class="withdraw-info">
          <text class="info-text">可提现分润：¥{{ walletInfo.withdrawableCommission.toFixed(2) }}</text>
          <text class="info-tip">单次最低提现 {{ minWithdrawAmount }} 元，审核通过后请以实际到账为准</text>
        </view>

        <view class="account-type-group">
          <view
            v-for="option in accountTypeOptions"
            :key="option.value"
            class="account-type-option"
            :class="{ selected: selectedAccountType === option.value }"
            @tap="selectedAccountType = option.value"
          >
            <text>{{ option.label }}</text>
          </view>
        </view>

        <input
          class="custom-input"
          v-model.number="withdrawAmount"
          name="digit"
          placeholder="请输入提现金额"
        />
        <input
          class="custom-input"
          v-model.trim="withdrawAccountInfo"
          placeholder="请输入收款账号/手机号/银行卡号"
        />

        <text class="dialog-tip">
          当前选择：{{ getWalletAccountTypeLabel(selectedAccountType) }}。提交后会进入 PC 管理端审核，若被驳回将自动退回余额。
        </text>

        <view class="dialog-actions">
          <button class="cancel-btn" @tap="closeWithdrawDialog">取消</button>
          <button class="confirm-btn" :loading="submittingWithdrawal" @tap="confirmWithdraw">确认提现</button>
        </view>
      </view>
    </u-popup>
    <PaymentPasswordPrompt ref="paymentPasswordPrompt" />
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import PaymentPasswordPrompt from '../../components/PaymentPasswordPrompt.vue'
const paymentPasswordPrompt = ref<InstanceType<typeof PaymentPasswordPrompt> | null>(null)
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { BUSINESS } from '@/constants/business'
import { bindWechatIdentity, getPaymentPasswordStatus } from '@/api/auth'
import { openPaymentPasswordSettings, showPaymentPasswordSetup } from '@/utils/payment-password'
import {
  getWalletRechargeStatus,
  getWalletSummary,
  getWalletTransactions,
  getWalletOrderTransactions,
  withdrawWallet,
  getWalletTransfer,
  requestWechatMerchantTransfer,
  getWalletRecharges,
  rechargeWallet,
  previewWalletRechargeRefund,
  requestWalletRechargeRefund,
  type OrderTransaction,
  type WalletSummary,
  type WalletTransaction,
  type WalletWithdrawalAccountType
} from '@/api/wallet'
import { getOrderTransactionMethod, getOrderTransactionStatus } from '@/utils/order-transaction-display'
import {
  formatWalletDateTime,
  getWalletAccountTypeLabel,
  getWalletTransactionAmountPrefix,
  getWalletTransactionColor,
  getWalletTransactionDescription,
  getWalletTransactionIcon,
  getWalletTransactionStatusText,
  validateWalletWithdrawal
} from '@/utils/wallet'

const walletInfo = ref<WalletSummary>({
  balance: 0,
  principalBalance: 0,
  bonusBalance: 0,
  commissionBalance: 0,
  withdrawableCommission: 0,
  frozenAmount: 0,
  totalIncome: 0,
  totalExpense: 0
})
const transactions = ref<WalletTransaction[]>([])
const orderTransactions = ref<OrderTransaction[]>([])
const orderTransactionsCursor = ref<string | null>(null)
const orderTransactionsLoading = ref(false)
const orderTransactionsError = ref(false)
const recharges = ref<Awaited<ReturnType<typeof getWalletRecharges>>['items']>([])
const pageLoading = ref(false)
const submittingWithdrawal = ref(false)
const showWithdrawPopup = ref(false)
const withdrawAmount = ref<number | null>(null)
const withdrawAccountInfo = ref('')
const selectedAccountType = ref<WalletWithdrawalAccountType>('wechat')
const pendingWithdrawalNo = ref('')
const confirmingTransfer = ref(false)

const minWithdrawAmount = BUSINESS.MIN_WITHDRAW_AMOUNT
const accountTypeOptions: Array<{ value: WalletWithdrawalAccountType; label: string }> = [
  { value: 'wechat', label: '微信' },
  { value: 'alipay', label: '支付宝' },
  { value: 'bank', label: '银行卡' }
]

function showToast(title: string) {
  uni.showToast({
    title,
    icon: 'none'
  })
}

function resetWithdrawForm() {
  withdrawAmount.value = null
  withdrawAccountInfo.value = ''
  selectedAccountType.value = 'wechat'
}

async function loadWalletPage() {
  pageLoading.value = true
  const orderTransactionsRequest = loadOrderTransactions()

  try {
    const [summary, transactionPayload, rechargePayload] = await Promise.all([
      getWalletSummary(),
      getWalletTransactions({
        page: 1,
        pageSize: 20
      }),
      getWalletRecharges({ page: 1, pageSize: 20 })
    ])

    walletInfo.value = summary
    transactions.value = Array.isArray(transactionPayload.list) ? transactionPayload.list : []
    recharges.value = Array.isArray(rechargePayload.items) ? rechargePayload.items : []
  } catch (error) {
    showToast(error instanceof Error ? error.message : '钱包数据加载失败')
  } finally {
    await orderTransactionsRequest
    pageLoading.value = false
    uni.stopPullDownRefresh()
  }
}

async function loadOrderTransactions(cursor?: string | null) {
  if (orderTransactionsLoading.value) return
  orderTransactionsLoading.value = true
  orderTransactionsError.value = false
  try {
    const payload = await getWalletOrderTransactions(cursor ?? undefined)
    orderTransactions.value = cursor ? [...orderTransactions.value, ...payload.list] : payload.list
    orderTransactionsCursor.value = payload.nextCursor
  } catch {
    orderTransactionsError.value = true
  } finally {
    orderTransactionsLoading.value = false
  }
}

const paymentPasswordConfigured = ref<boolean | null>(null)
let passwordStatusRequest: Promise<boolean | null> | undefined
let openingRecharge = false

function refreshPaymentPasswordStatus() {
  passwordStatusRequest ??= getPaymentPasswordStatus()
    .catch(() => null)
    .then(configured => (paymentPasswordConfigured.value = configured))
    .finally(() => { passwordStatusRequest = undefined })
  return passwordStatusRequest
}

async function handleRecharge() {
  if (openingRecharge) return
  openingRecharge = true
  const configured = await refreshPaymentPasswordStatus()
  if (configured === false && !(await showPaymentPasswordSetup(true))) {
    openingRecharge = false
    return
  }
  uni.showModal({
    title: '余额充值',
    editable: true,
    placeholderText: '请输入充值金额（元）',
    complete: () => { openingRecharge = false },
    success: async (res) => {
      if (!res.confirm || !res.content) return
      const amount = Number(res.content)
      if (!Number.isFinite(amount) || amount < 1 || amount > 50000) {
        showToast('充值金额需在 1~50000 元之间')
        return
      }

      try {
        uni.showLoading({ title: '充值中...' })
        const authCode = await new Promise<string>((resolve, reject) => {
          uni.login({ provider: 'weixin', success: (result: any) => result.code ? resolve(result.code) : reject(new Error('获取支付授权失败')), fail: () => reject(new Error('获取支付授权失败，请重试')) })
        })
        const idempotencyKey = `wallet-recharge-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
        const payment = await rechargeWallet({ amount, paymentMethod: 'wechat', authCode, idempotencyKey })
        if (payment.paymentParams) {
          await new Promise<void>((resolve, reject) => {
            uni.requestPayment({ ...(payment.paymentParams as any), success: () => resolve(), fail: (error: any) => reject(new Error(error?.errMsg || '充值支付未完成')) })
          })
        }
        if (payment.paymentNo) {
          for (let attempt = 0; attempt < 6; attempt += 1) {
            const status = await getWalletRechargeStatus(payment.paymentNo)
            if (status.status === 'success') break
            await new Promise((resolve) => setTimeout(resolve, 1000))
          }
        }
        uni.hideLoading()
        uni.showToast({ title: '充值支付已提交', icon: 'success' })
        await loadWalletPage()
      } catch (error) {
        uni.hideLoading()
        showToast(error instanceof Error ? error.message : '充值失败')
      }
    }
  })
}

async function applyRechargeRefundFor(paymentNo: string) {
  await submitRechargeRefund(paymentNo)
}

async function applyRechargeRefund() {
  const input = await new Promise<string | null>((resolve) => {
    uni.showModal({ title: '充值退款', editable: true, placeholderText: '请输入原充值支付单号', success: (result) => resolve(result.confirm ? (result.content || '').trim() : null), fail: () => resolve(null) })
  })
  if (!input) return
  await submitRechargeRefund(input)
}

async function submitRechargeRefund(input: string) {
  try {
    uni.showLoading({ title: '核算退款金额...' })
    const preview = await previewWalletRechargeRefund(input)
    uni.hideLoading()
    if (preview.blockedReason && preview.channelRefundAmount <= 0 && preview.bonusToReclaim <= 0) {
      showToast(preview.blockedReason)
      return
    }
    const confirmed = await new Promise<boolean>((resolve) => {
      uni.showModal({ title: '确认充值退款', content: `原路退款本金 ¥${preview.channelRefundAmount.toFixed(2)}，回收充值奖励 ¥${preview.bonusToReclaim.toFixed(2)}。已消费金额不重复退款。`, success: (result) => resolve(result.confirm), fail: () => resolve(false) })
    })
    if (!confirmed) return
    const paymentPassword = await askPaymentPassword()
    if (!paymentPassword) return
    uni.showLoading({ title: '提交退款申请...' })
    await requestWalletRechargeRefund(input, '用户申请充值退款', paymentPassword)
    uni.hideLoading()
    showToast('充值退款申请已提交，等待审核')
    await loadWalletPage()
  } catch (error) {
    uni.hideLoading()
    showToast(error instanceof Error ? error.message : '充值退款申请失败')
  }
}

function askPaymentPassword() {
  return paymentPasswordPrompt.value?.ask() ?? Promise.resolve(null)
}

function showWithdrawDialog() {
  if (pageLoading.value) {
    showToast('钱包数据加载中，请稍后再试')
    return
  }
  if (walletInfo.value.withdrawableCommission < minWithdrawAmount) {
    showToast(walletInfo.value.withdrawableCommission > 0
      ? `可提现分润未达到单次最低提现金额 ${minWithdrawAmount} 元`
      : '暂无可提现分润，充值余额可用于支付')
    return
  }
  showWithdrawPopup.value = true
}

function closeWithdrawDialog() {
  showWithdrawPopup.value = false
  resetWithdrawForm()
}

async function confirmWithdraw() {
  if (submittingWithdrawal.value) return
  const validationMessage = validateWalletWithdrawal({
    amount: withdrawAmount.value,
    balance: walletInfo.value.withdrawableCommission,
    minAmount: minWithdrawAmount,
    accountInfo: withdrawAccountInfo.value
  })

  if (validationMessage) {
    showToast(validationMessage)
    return
  }

  submittingWithdrawal.value = true

  try {
    if (selectedAccountType.value === 'wechat') {
      const loginResult = await new Promise<{ code?: string }>((resolve, reject) => uni.login({ provider: 'weixin', success: resolve, fail: reject }))
      if (!loginResult.code) throw new Error('微信身份授权失败，请重试')
      await bindWechatIdentity(loginResult.code)
    }
    const paymentPassword = await askPaymentPassword()
    if (!paymentPassword) return
    const result = await withdrawWallet({
      amount: Number(withdrawAmount.value),
      accountType: selectedAccountType.value,
      accountInfo: withdrawAccountInfo.value.trim(),
      paymentPassword
    })

    pendingWithdrawalNo.value = result.withdrawalNo

    uni.showToast({
      title: '提现申请已提交',
      icon: 'success'
    })
    closeWithdrawDialog()
    await loadWalletPage()
  } catch (error) {
    showToast(error instanceof Error ? error.message : '提现申请失败')
  } finally {
    submittingWithdrawal.value = false
  }
}

async function confirmWechatTransfer() {
  if (!pendingWithdrawalNo.value || confirmingTransfer.value) return
  confirmingTransfer.value = true
  try {
    const transfer = await getWalletTransfer(pendingWithdrawalNo.value)
    if (transfer.status === 'SUCCESS') {
      showToast('微信转账已完成')
      pendingWithdrawalNo.value = ''
      await loadWalletPage()
      return
    }
    if (!transfer.packageInfo) {
      showToast(`当前状态：${transfer.status}，请稍后再试`)
      return
    }
    await requestWechatMerchantTransfer({ packageInfo: transfer.packageInfo, appId: transfer.appId, mchId: transfer.mchId })
    showToast('已完成微信收款确认，请稍后刷新状态')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '微信收款确认失败')
  } finally {
    confirmingTransfer.value = false
  }
}

function goToCoupons() {
  uni.navigateTo({
    url: '/pages/profile-sub/coupons'
  })
}

onShow(() => {
  void loadWalletPage()
  void refreshPaymentPasswordStatus()
})

onPullDownRefresh(() => {
  void loadWalletPage()
})
</script>

<style lang="scss" scoped>
.payment-password-reminder {
  margin: $uni-spacing-md;
  background: $dd-warning-soft;
  color: $dd-warning;
  font-size: $uni-font-size-sm;
}

.wallet-page {
  min-height: 100vh;
  color: $dd-ink;
  padding-top: 1rpx;
  background-color: $uni-bg-color;
  padding-bottom: $uni-spacing-xl;
}

.balance-card {
  margin: $uni-spacing-md $uni-spacing-md 0;
  padding: 48rpx $uni-spacing-lg;
  border-radius: $uni-radius-lg;
  background: $dd-surface;
  border: 1px solid $dd-line;
  box-shadow: $dd-shadow-card;

  .balance-label {
    display: block;
    font-size: 28rpx;
    color: $dd-text-secondary;
    margin-bottom: $uni-spacing-md;
  }

  .balance-amount {
    display: flex;
    align-items: baseline;
    margin-bottom: $uni-spacing-lg;
    color: $dd-orange-700;
    font-variant-numeric: tabular-nums;

    .amount-symbol {
      font-size: 40rpx;
      font-weight: 600;
    }

    .amount-value {
      margin-left: $uni-spacing-xs;
      font-size: $dd-mini-price;
      font-weight: 700;
    }
  }

  .balance-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: $uni-spacing-sm;
    margin-bottom: $uni-spacing-lg;
  }

  .stat-item {
    padding: $uni-spacing-sm;
    border-radius: $uni-radius-sm;
    background: $dd-bg;
    overflow-wrap: anywhere;
  }

  .stat-label,
  .stat-value {
    display: block;
  }

  .stat-label {
    font-size: 22rpx;
    color: $dd-text-secondary;
    margin-bottom: 8rpx;
  }

  .stat-value {
    font-size: 28rpx;
    font-weight: 600;
  }

  .balance-actions {
    display: flex;
    gap: $uni-spacing-md;
    margin-bottom: $uni-spacing-sm;

    .action-btn {
      flex: 1;
      min-width: 0;
      min-height: 88rpx;
      padding: 0 8rpx;
      border-radius: $dd-radius;
      font-size: 28rpx;
      border: 1px solid $dd-teal-700;
      background: $dd-surface;
      color: $dd-teal-700;

      &.primary {
        border-color: $dd-orange-600;
        background: $dd-orange-600;
        color: var(--dd-action-primary-text);
		&:not([disabled]):hover,
		&:not([disabled]):active {
			color: var(--dd-action-primary-interactive-text);
			background: var(--dd-orange-700);
		}
	}
    }
  }

  .balance-tip {
    display: block;
    font-size: 24rpx;
    line-height: 1.5;
    color: $dd-text-secondary;
  }
}

.quick-links,
.transactions-section,
.recharge-section {
  margin: $uni-spacing-md;
  padding: $uni-spacing-md;
  border-radius: $uni-radius-md;
  background-color: $dd-surface;
  border: 1px solid $dd-line;
}

.recharge-item { display:flex; align-items:center; justify-content:space-between; gap:$uni-spacing-md; padding:$uni-spacing-md 0; border-bottom:2rpx solid $uni-border-color-light; }
.recharge-item:last-child { border-bottom:none; }
.mini-refund-btn,
.transfer-confirm-btn {
  margin: $uni-spacing-sm 0 0;
  padding: 0 $uni-spacing-sm;
  border: 1px solid $dd-teal-700;
  border-radius: $dd-radius;
  color: $dd-teal-700;
  background: $dd-surface;
  font-size: $dd-mini-support;
}

.recharge-item .mini-refund-btn {
  flex-shrink: 0;
  margin: 0;
}

.quick-links {
  padding: 0 $uni-spacing-md;

  .link-item {
    display: flex;
    align-items: center;
    padding: $uni-spacing-lg 0;
  }

  .link-icon {
    width: 72rpx;
    height: 72rpx;
    border-radius: $uni-radius-md;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-right: $uni-spacing-md;

    &.coupons {
      background: $dd-teal-100;
    }
  }

  .link-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: $uni-spacing-xs;
  }

  .link-title {
    font-size: 30rpx;
    font-weight: 500;
    color: $uni-text-color;
  }

  .link-desc {
    font-size: 24rpx;
    color: $uni-text-color-secondary;
  }
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $uni-spacing-md;
  margin-bottom: $uni-spacing-md;

  .title {
    display: block;
    font-size: 32rpx;
    font-weight: 600;
    color: $uni-text-color;
  }

  .section-tip {
    font-size: 24rpx;
    color: $uni-text-color-secondary;
  }
}

.loading-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $uni-spacing-sm;
  padding: 80rpx 0;
}

.loading-text,
.empty-text {
  font-size: 28rpx;
  color: $uni-text-color-placeholder;
}

.transaction-list {
  display: grid;
  gap: $uni-spacing-sm;
}

.transaction-item {
  padding: $uni-spacing-md 0;
  border-bottom: 2rpx solid $uni-border-color-light;

  &:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }
}

.transaction-main {
  display: flex;
  justify-content: space-between;
  gap: $uni-spacing-md;
}

.transaction-type {
  flex: 1;
  display: flex;
  align-items: flex-start;
  gap: $uni-spacing-sm;
}

.transaction-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.type-text {
  font-size: 30rpx;
  color: $uni-text-color;
}

.type-desc,
.transaction-footer {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.transaction-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8rpx;
}

.transaction-amount {
  font-size: 32rpx;
  font-weight: 600;
  color: $dd-danger;

  &.income {
    color: $dd-success;
  }
}

.transaction-balance {
  font-size: 24rpx;
  color: $uni-text-color-secondary;
}

.transaction-footer {
  display: flex;
  justify-content: space-between;
  margin-top: $uni-spacing-sm;
}

.dialog {
  box-sizing: border-box;
  width: 660rpx;
  max-width: calc(100vw - 48rpx);
  max-height: 80vh;
  overflow-y: auto;
  padding: 48rpx $uni-spacing-lg $uni-spacing-lg;
  border-radius: $uni-radius-lg;
  background-color: $dd-surface;
  border: 1px solid $dd-line;
}

.dialog-title {
  display: block;
  margin-bottom: 36rpx;
  text-align: center;
  font-size: 36rpx;
  font-weight: 600;
  color: $uni-text-color;
}

.withdraw-info {
  margin-bottom: $uni-spacing-md;
  padding: $uni-spacing-md;
  border-radius: $uni-radius-sm;
  background-color: $uni-bg-color;
}

.info-text,
.info-tip {
  display: block;
}

.info-text {
  font-size: 28rpx;
  color: $uni-text-color;
  margin-bottom: $uni-spacing-xs;
}

.info-tip,
.dialog-tip {
  font-size: 24rpx;
  line-height: 1.5;
  color: $uni-text-color-secondary;
}

.account-type-group {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $uni-spacing-sm;
  margin-bottom: $uni-spacing-md;
}

.account-type-option {
  padding: $uni-spacing-md;
  text-align: center;
  border: 2rpx solid $uni-border-color-light;
  border-radius: $uni-radius-sm;
  font-size: 28rpx;
  color: $uni-text-color-secondary;

  &.selected {
    border-color: $uni-color-primary;
    background-color: $dd-orange-100;
    color: $dd-ink;
    font-weight: 600;
  }
}

.custom-input {
  box-sizing: border-box;
  width: 100%;
  height: 88rpx;
  margin-bottom: $uni-spacing-md;
  padding: $uni-spacing-md;
  border: 2rpx solid $uni-border-color-light;
  border-radius: $uni-radius-sm;
  font-size: 28rpx;
}

.dialog-tip {
  display: block;
  margin-bottom: 36rpx;
}

.dialog-actions {
  display: flex;
  gap: $uni-spacing-md;

  button {
    flex: 1;
    min-height: 88rpx;
    padding: 0 $uni-spacing-sm;
    border-radius: $uni-radius-btn;
    font-size: 30rpx;
  }

  .cancel-btn {
    border: 1px solid $dd-teal-700;
    background: $dd-surface;
    color: $dd-teal-700;
  }

  .confirm-btn {
    border: 1px solid $dd-orange-600;
    background: $dd-orange-600;
    color: var(--dd-action-primary-text);
  }
  .confirm-btn:not([disabled]):hover,
  .confirm-btn:not([disabled]):active {
    color: var(--dd-action-primary-interactive-text);
    background: var(--dd-orange-700);
  }
}

.funding-breakdown {
  display: grid;
  gap: $uni-spacing-xs;
  margin-bottom: $uni-spacing-lg;
  font-size: $dd-mini-support;

  view {
    display: flex;
    justify-content: space-between;
    gap: $uni-spacing-sm;
  }
}

.refresh-link {
  color: $dd-teal-700;
  font-size: $dd-mini-support;
}

.action-btn::after,
.mini-refund-btn::after,
.transfer-confirm-btn::after,
.dialog-actions button::after {
  border: 0;
}


.vi-icon { width: 44rpx; height: 44rpx; flex-shrink: 0; }
</style>
