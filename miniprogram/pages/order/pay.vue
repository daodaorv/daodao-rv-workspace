<template>
  <view class="pay-page" :style="navigationStyle">
    <view class="pay-nav" :class="{ 'native-actions': nativeNavigation }">
      <button class="pay-exit" aria-label="返回我的订单" @tap="exitPayment">
        <u-icon name="arrow-left" size="20" color="var(--dd-ink)" />
        <text>退出</text>
      </button>
      <text v-if="!nativeNavigation" class="pay-nav-title">收银台</text>
    </view>
    <view class="hero-card">
      <text class="hero-label">支付剩余时间</text>
      <uni-countdown
        :show-day="false"
        :hour="0"
        :minute="countdownMinutes"
        :second="countdownSeconds"
        color="var(--dd-orange-600)"
        splitor-color="var(--dd-ink)"
        @timeup="onTimeUp"
      />
      <view v-if="paymentReady" class="hero-amount">
        <text class="currency">¥</text>
        <text class="amount">{{ orderAmount.toFixed(2) }}</text>
      </view>
      <text class="hero-order">订单号：{{ orderNo || '--' }}</text>
    </view>

    <view v-if="!paymentReady" class="section-card">
      <text v-if="refreshing">正在核实订单…</text>
      <text v-else-if="pendingSplit">请返回原{{ pendingSplit.paymentMethod === 'wechat' ? '微信' : '支付宝' }}小程序继续支付余款。</text>
      <text v-else>暂时无法确认订单可支付，请重新核实订单。</text>
      <button v-if="!refreshing" @tap="loadPageData">重新加载订单</button>
    </view>
    <view v-else class="section-card">
      <view class="section-title">支付方式</view>

      <view class="payment-row">
        <view class="payment-meta">
          <view class="payment-icon balance">
            <u-icon name="rmb-circle-fill" size="24" color="var(--dd-surface)"></u-icon>
          </view>
          <view class="payment-copy">
            <text class="payment-name">余额支付</text>
            <text class="payment-desc">
              可用余额 ¥{{ userBalance.toFixed(2) }}
            </text>
          </view>
        </view>
        <view class="payment-action">
          <text v-if="useBalance" class="deduction">-¥{{ deductionAmount.toFixed(2) }}</text>
          <switch
            :checked="useBalance"
            color="#FF8A1F"
            style="transform: scale(0.84)"
            :disabled="submitting || refreshing || !!pendingSplit || !canUseBalance"
            @change="toggleBalance"
          />
        </view>
      </view>

      <view
        v-if="nativePayment === 'wechat'"
        class="payment-row selectable"
        :class="{ active: selectedPayment === 'wechat', disabled: isBalanceCovered }"
        @tap="selectPayment('wechat')"
      >
        <view class="payment-meta">
          <view class="payment-icon wechat">
            <u-icon name="weixin-circle-fill" size="24" color="var(--dd-surface)"></u-icon>
          </view>
          <view class="payment-copy">
            <text class="payment-name">微信支付</text>
            <text class="payment-desc">安全支付，到账结果以订单状态为准</text>
          </view>
        </view>
        <u-icon
          v-if="!isBalanceCovered"
          :name="selectedPayment === 'wechat' ? 'checkmark-circle-fill' : 'checkmark-circle'"
          size="24"
          :color="selectedPayment === 'wechat' ? 'var(--dd-orange-600)' : 'var(--dd-text-muted)'"
        />
      </view>

      <view
        v-if="nativePayment === 'alipay'"
        class="payment-row selectable"
        :class="{ active: selectedPayment === 'alipay', disabled: isBalanceCovered }"
        @tap="selectPayment('alipay')"
      >
        <view class="payment-meta">
          <view class="payment-icon alipay">
            <text class="alipay-text">支</text>
          </view>
          <view class="payment-copy">
            <text class="payment-name">支付宝支付</text>
            <text class="payment-desc">安全支付，到账结果以订单状态为准</text>
          </view>
        </view>
        <u-icon
          v-if="!isBalanceCovered"
          :name="selectedPayment === 'alipay' ? 'checkmark-circle-fill' : 'checkmark-circle'"
          size="24"
          :color="selectedPayment === 'alipay' ? 'var(--dd-orange-600)' : 'var(--dd-text-muted)'"
        />
      </view>

      <view
        v-if="allowsBankTransfer"
        class="payment-row selectable"
        :class="{ active: selectedPayment === 'bank_transfer', disabled: isBalanceCovered }"
        @tap="selectPayment('bank_transfer')"
      >
        <view class="payment-meta">
          <view class="payment-icon transfer">
            <u-icon name="file-text-fill" size="24" color="var(--dd-surface)"></u-icon>
          </view>
          <view class="payment-copy">
            <text class="payment-name">线下转账</text>
            <text class="payment-desc">转账后上传凭证，审核通过后进入已支付，待确认</text>
          </view>
        </view>
        <u-icon
          v-if="!isBalanceCovered"
          :name="selectedPayment === 'bank_transfer' ? 'checkmark-circle-fill' : 'checkmark-circle'"
          size="24"
          :color="selectedPayment === 'bank_transfer' ? 'var(--dd-orange-600)' : 'var(--dd-text-muted)'"
        />
      </view>

      <view class="hint-box">
        <text v-if="pendingSplit">余额已扣除，请使用原{{ pendingSplit.paymentMethod === 'wechat' ? '微信' : '支付宝' }}渠道继续支付余款。</text>
        <text v-else>余额可与微信或支付宝组合支付，系统将优先扣除余额。</text>
        <text>线下转账需上传凭证，审核通过后更新订单状态。</text>
      </view>
    </view>

    <view v-if="paymentReady" class="bottom-bar">
      <view class="total-copy">
        <text class="label">本次应付</text>
        <view class="price">
          <text class="currency">¥</text>
          <text class="value">{{ cashAmount }}</text>
        </view>
      </view>
      <button class="pay-btn" :loading="submitting" :disabled="refreshing" @tap="handlePay">
        {{ payButtonText }}
      </button>
    </view>
    <PaymentPasswordPrompt ref="paymentPasswordPrompt" />
  </view>
</template>

<script setup lang="ts">
import { useNavigationBar } from '@/utils/use-navigation-bar'
import { computed, onUnmounted, ref } from 'vue'
import PaymentPasswordPrompt from '../../components/PaymentPasswordPrompt.vue'
const { style: navigationStyle, native: nativeNavigation } = useNavigationBar()

const paymentPasswordPrompt = ref<InstanceType<typeof PaymentPasswordPrompt> | null>(null)
import { onBackPress, onLoad, onShow } from '@dcloudio/uni-app'
import { getNativePaymentProvider, getPaymentAuthCode } from '@/utils/native-payment'
import {
  createCampsitePayment,
  getCampsiteBookingDetail,
  getCampsitePaymentStatus
} from '@/api/campsite'
import {
  createTourPayment,
  getTourBookingDetail,
  getTourPaymentStatus
} from '@/api/tour'
import type { PendingSplitPayment } from '@/types/order'
import { getOrderDetail } from '@/api/order'
import { createPayment, getPaymentStatus, getTransferRecipient, getWalletBalance, type CreatePaymentParams } from '@/api/payment'
import { requireLogin, isLoggedIn, buildRedirectUrl } from '@/utils/auth'
import { logger } from '@/utils/logger'
import { buildTransferPayUrl } from '@/utils/paymentReview'
import { getCampsiteOrderCacheKey } from '@/utils/campsite'
import { getTourOrderCacheKey } from '@/utils/tour'
import { returnToOrderList } from '@/utils/order-list-navigation'
import { remainingCashAmount } from './payment-amount'

type ExternalPaymentMethod = 'wechat' | 'alipay' | 'bank_transfer'
type SelectedPaymentMethod = ExternalPaymentMethod | ''
type PayResultState = 'success' | 'pending'

interface PayResult {
  state: PayResultState
  paymentNo: string
  orderNo: string
  amount: number
  paymentMethod: string
  paidAt?: string | null
}

const orderNo = ref('')
const orderAmount = ref(0)
const orderId = ref('')
const orderType = ref('vehicle')
const vehicleChangePayment = ref(false)
const userBalance = ref(0)
const pageReady = ref(false)
const redirectUrl = ref('/pages/order/pay')
const submitting = ref(false)
let pageDisposed = false
let completionNavigationPending = false

const exitPayment = () => returnToOrderList(true)

// #ifndef MP
onBackPress(({ from }) => {
  if (from === 'navigateBack') return false
  exitPayment()
  return true
})
// #endif

class NativePaymentCancelled extends Error {}

function isNativePaymentCancellation(result: unknown): boolean {
  const { errMsg, errCode, resultCode } = (result ?? {}) as {
    errMsg?: string
    errCode?: number | string
    resultCode?: number | string
  }
  return [errCode, resultCode].some(code => String(code) === '6001' || String(code) === '-2')
    || /\bcancell?ed\b|\bcancel\b|用户取消/.test((errMsg ?? '').toLowerCase())
}

const countdownMinutes = ref(15)
const countdownSeconds = ref(0)
const COUNTDOWN_STORAGE_KEY = 'payment_countdown_'

let cachedRouteParams: Record<string, any> | null = null
const useBalance = ref(false)
const pendingSplit = ref<PendingSplitPayment | null>(null)
let loadVersion = 0
const refreshing = ref(false)
let verifiedId = ''
const transferAllowed = ref(false)
const paymentReady = computed(() => !!orderId.value && !refreshing.value &&
  (!pendingSplit.value || pendingSplit.value.paymentMethod === nativePayment))
const nativePayment = getNativePaymentProvider()
const defaultPayment: SelectedPaymentMethod = nativePayment
const selectedPayment = ref<SelectedPaymentMethod>(defaultPayment)
const isCampsiteOrder = computed(() => orderType.value === 'campsite')
const isTourOrder = computed(() => orderType.value === 'tour')
const transferEnabled = ref(false)
const requiresSinglePayment = computed(() => vehicleChangePayment.value || isCampsiteOrder.value || isTourOrder.value)
const allowsBankTransfer = computed(() => paymentReady.value && transferAllowed.value && !pendingSplit.value && transferEnabled.value && !requiresSinglePayment.value)

const canSplitPayment = computed(() => !requiresSinglePayment.value
  && (selectedPayment.value === 'wechat' || selectedPayment.value === 'alipay'))
const canUseBalance = computed(() => !!pendingSplit.value || (selectedPayment.value !== 'bank_transfer' || !nativePayment) && orderAmount.value > 0
  && (canSplitPayment.value ? userBalance.value > 0 : userBalance.value >= orderAmount.value))

const deductionAmount = computed(() => {
  if (pendingSplit.value) return pendingSplit.value.balanceCents / 100
  if (!useBalance.value || !canUseBalance.value) {
    return 0
  }
  return Math.min(userBalance.value, orderAmount.value)
})

const isBalanceCovered = computed(() => deductionAmount.value >= orderAmount.value && orderAmount.value > 0)

const externalAmount = computed(() => remainingCashAmount(orderAmount.value, deductionAmount.value))
const cashAmount = computed(() => externalAmount.value.toFixed(2))

const payButtonText = computed(() => {
  if (!isBalanceCovered.value && selectedPayment.value === 'bank_transfer') {
    return '去上传凭证'
  }

  return '立即支付'
})

const initCountdown = (currentOrderNo: string, paymentDeadline?: string | null) => {
  const deadline = paymentDeadline ? Date.parse(paymentDeadline) : NaN
  if (Number.isFinite(deadline)) {
    const totalSeconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    countdownMinutes.value = Math.floor(totalSeconds / 60)
    countdownSeconds.value = totalSeconds % 60
    return
  }
  const storageKey = `${COUNTDOWN_STORAGE_KEY}${currentOrderNo}`
  const savedData = uni.getStorageSync(storageKey)

  if (savedData?.startTime) {
    const elapsed = Date.now() - savedData.startTime
    const totalSeconds = 15 * 60 - Math.floor(elapsed / 1000)

    if (totalSeconds > 0) {
      countdownMinutes.value = Math.floor(totalSeconds / 60)
      countdownSeconds.value = totalSeconds % 60
      return
    }

    countdownMinutes.value = 0
    countdownSeconds.value = 0
    onTimeUp()
    return
  }

  uni.setStorageSync(storageKey, {
    startTime: Date.now(),
    orderNo: currentOrderNo
  })
  countdownMinutes.value = 15
  countdownSeconds.value = 0
}

const clearCountdown = (currentOrderNo: string) => {
  uni.removeStorageSync(`${COUNTDOWN_STORAGE_KEY}${currentOrderNo}`)
}

const onTimeUp = () => {
  uni.showModal({
    title: '提示',
    content: '支付超时，请到我的订单查看最新状态。',
    showCancel: false,
    success: () => {
      exitPayment()
    }
  })
}

const toggleBalance = (event: any) => {
  if (submitting.value || !paymentReady.value || pendingSplit.value) return
  const nextValue = Boolean(event.detail.value)

  if (nextValue && !canUseBalance.value) {
    uni.showToast({
      title: '当前余额不足，无法使用余额支付',
      icon: 'none'
    })
    useBalance.value = false
    return
  }

  useBalance.value = nextValue
  if (useBalance.value && isBalanceCovered.value) {
    selectedPayment.value = ''
  } else if (!selectedPayment.value) {
    selectedPayment.value = defaultPayment
  }
}

const selectPayment = (paymentMethod: ExternalPaymentMethod) => {
  if (submitting.value || !paymentReady.value || pendingSplit.value) return
  if (paymentMethod === 'bank_transfer' && !allowsBankTransfer.value) return
  if (isBalanceCovered.value) {
    return
  }
  selectedPayment.value = paymentMethod
  if (!canUseBalance.value) useBalance.value = false
}

const buildRequestPaymentPayload = (paymentMethod: string, paymentParams: Record<string, unknown>) => {
  const provider = paymentMethod === 'wechat' ? 'wxpay' : paymentMethod
  return {
    provider,
    ...paymentParams
  }
}

const toPayResult = (
  state: PayResultState,
  paymentNo: string,
  resolvedOrderNo: string,
  amount: number,
  paymentMethod: string,
  paidAt?: string | null
): PayResult => ({
  state,
  paymentNo,
  orderNo: resolvedOrderNo,
  amount,
  paymentMethod,
  paidAt
})

const queryPaymentStatus = async (paymentNo: string) => {
  if (isCampsiteOrder.value) {
    return getCampsitePaymentStatus(paymentNo)
  }

  if (isTourOrder.value) {
    const response = await getTourPaymentStatus(paymentNo)
    return response.data
  }

  return getPaymentStatus(paymentNo)
}

const doPayment = async (paymentData: CreatePaymentParams): Promise<PayResult> => {
  const version = loadVersion
  const ensureCurrentPayment = () => {
    if (pageDisposed || version !== loadVersion || !paymentReady.value || paymentData.orderId !== orderId.value ||
        paymentData.orderNo !== orderNo.value) throw new Error('订单信息已刷新，请重新确认支付')
  }
  if (paymentData.paymentMethod === 'wechat' || paymentData.paymentMethod === 'alipay') {
    if (paymentData.paymentMethod !== nativePayment) throw new Error('请在对应小程序内使用在线支付')
    paymentData.authCode = await getPaymentAuthCode(paymentData.paymentMethod)
    ensureCurrentPayment()
  }
  const result = isCampsiteOrder.value
    ? await createCampsitePayment(paymentData.orderNo || orderNo.value, {
        paymentMethod: paymentData.paymentMethod,
        amount: paymentData.amount,
        authCode: paymentData.authCode,
        paymentPassword: paymentData.paymentPassword
      })
    : isTourOrder.value
      ? (await createTourPayment(paymentData.orderNo || orderNo.value, {
          paymentMethod: paymentData.paymentMethod as 'balance' | 'wechat' | 'alipay',
          amount: paymentData.amount,
          authCode: paymentData.authCode,
          paymentPassword: paymentData.paymentPassword
        })).data
      : await createPayment(paymentData)
  const response = 'channelPayment' in result ? result.channelPayment : result
  if (paymentData.splitPayment) {
    const wallet = paymentData.splitPayment.find(item => item.method === 'balance')
    const channel = paymentData.splitPayment.find(item => item.method === paymentData.paymentMethod)
    if (!('channelPayment' in result) || !wallet || !channel || result.balanceAmount !== wallet.amount ||
        (paymentData.retryPaymentNo && response.paymentNo !== paymentData.retryPaymentNo) ||
        response.amount !== channel.amount || response.orderNo !== paymentData.orderNo || !response.paymentNo ||
        response.paymentMethod !== channel.method) throw new Error('组合支付凭证与订单不一致，请核对后重试')
  }
  const resolvedOrderNo = response.orderNo || paymentData.orderNo || orderNo.value
  const resolvedPaymentMethod = response.paymentMethod || ('method' in response ? response.method : undefined) || paymentData.paymentMethod
  const resolvedAmount = Number(response.amount ?? paymentData.amount)

  if (response.status === 'success') {
    return toPayResult(
      'success',
      response.paymentNo,
      resolvedOrderNo,
      resolvedAmount,
      resolvedPaymentMethod,
      response.paidAt ?? new Date().toISOString()
    )
  }

  if (!response.paymentParams) {
    throw new Error('支付单已创建，但支付参数缺失，请稍后重试')
  }

  ensureCurrentPayment()
  if (resolvedOrderNo !== orderNo.value || resolvedPaymentMethod !== paymentData.paymentMethod) throw new Error('支付凭证与当前订单不一致')

  const paymentResult = await new Promise((resolve, reject) => {
    uni.requestPayment({
      ...(buildRequestPaymentPayload(
        resolvedPaymentMethod,
        response.paymentParams as Record<string, unknown>
      ) as any),
      success: resolve,
      fail: (error) => reject(isNativePaymentCancellation(error) ? new NativePaymentCancelled() : error)
    })
  })
  if (isNativePaymentCancellation(paymentResult)) throw new NativePaymentCancelled()

  const latestStatus = await queryPaymentStatus(response.paymentNo)
  if (latestStatus.status === 'success') {
    return toPayResult(
      'success',
      latestStatus.paymentNo,
      latestStatus.orderNo,
      Number(latestStatus.amount ?? resolvedAmount),
      latestStatus.paymentMethod || ('method' in latestStatus ? latestStatus.method : undefined) || resolvedPaymentMethod,
      latestStatus.paidAt
    )
  }

  if (latestStatus.status === 'failed' || latestStatus.status === 'cancelled') {
    throw new Error('支付未完成，请稍后重试')
  }

  return toPayResult('pending', latestStatus.paymentNo, latestStatus.orderNo, resolvedAmount, resolvedPaymentMethod)
}

const handlePaymentSuccess = async (result: PayResult) => {
	if (pageDisposed || completionNavigationPending) return
	completionNavigationPending = true
  clearCountdown(result.orderNo)
  uni.showToast({
    title: '支付成功',
    icon: 'success',
    duration: 2000
  })

  setTimeout(() => {
		if (pageDisposed) return
    uni.redirectTo({
      url: `/pages/order/detail?orderNo=${result.orderNo}&orderType=${orderType.value}`
    })
  }, 1800)
}

const handlePaymentPending = async (result: PayResult) => {
	if (pageDisposed || completionNavigationPending) return
	completionNavigationPending = true
  uni.showToast({
    title: '支付单已创建，请到订单详情刷新状态',
    icon: 'none',
    duration: 2200
  })

  setTimeout(() => {
		if (pageDisposed) return
    uni.redirectTo({
      url: `/pages/order/detail?orderNo=${result.orderNo}&orderType=${orderType.value}`
    })
  }, 1800)
}

const loadOrderSummary = async (currentOrderNo: string, version: number) => {
  try {
    const order = isCampsiteOrder.value
      ? await getCampsiteBookingDetail(currentOrderNo)
      : isTourOrder.value
        ? (await getTourBookingDetail(currentOrderNo)).data
        : await getOrderDetail(currentOrderNo)
    if (version !== loadVersion || currentOrderNo !== orderNo.value || pageDisposed) return
    if (!order.id?.trim() || order.orderNo !== currentOrderNo || (verifiedId && order.id !== verifiedId)) throw new Error('订单信息不一致')
    const amountSource = order as {
      bankTransferAllowed?: boolean
      pendingSplitPayment?: PendingSplitPayment | null
      paymentDeadline?: string | null
      status?: string | { code: string }
      paymentReconciliation?: { topUpAmount: number }
      actualAmount?: number
      actualPrice?: number
      totalAmount?: number
      totalPrice?: number
    }
    const status = typeof amountSource.status === 'string' ? amountSource.status : amountSource.status?.code
    if (status === 'pending' && amountSource.paymentDeadline) {
      initCountdown(currentOrderNo, amountSource.paymentDeadline)
    }
    vehicleChangePayment.value = orderType.value === 'vehicle' && ['paid', 'ready'].includes(status ?? '') && Number(amountSource.paymentReconciliation?.topUpAmount ?? 0) > 0
    orderAmount.value = vehicleChangePayment.value ? Number(amountSource.paymentReconciliation?.topUpAmount ?? 0) : Number(
      amountSource.actualAmount ?? amountSource.actualPrice ?? amountSource.totalAmount ?? amountSource.totalPrice ?? 0
    )
    const rental = orderType.value === 'vehicle'
    if ((!vehicleChangePayment.value && status !== (rental ? 'pending' : 'pending_payment')) ||
        !Number.isFinite(orderAmount.value) || orderAmount.value <= 0 ||
        (rental && amountSource.pendingSplitPayment === undefined)) throw new Error('订单暂不可支付')
    const split = orderType.value === 'vehicle' && status === 'pending' ? amountSource.pendingSplitPayment : null
    if (split && (typeof split.paymentNo !== 'string' || !split.paymentNo.trim() || !['wechat', 'alipay'].includes(split.paymentMethod) ||
        ![split.balanceCents, split.channelCents].every(value => Number.isSafeInteger(value) && value > 0) ||
        split.balanceCents + split.channelCents !== Math.round(orderAmount.value * 100))) throw new Error('未决组合支付金额或订单不一致')
    if (pendingSplit.value || split) {
      selectedPayment.value = split?.paymentMethod ?? defaultPayment
      useBalance.value = !!split
    }
    pendingSplit.value = split ?? null
    transferAllowed.value = rental && amountSource.bankTransferAllowed === true && !split
    verifiedId = order.id
    orderId.value = order.id
  } catch (error) {
    if (version !== loadVersion) return
    orderId.value = ''
    pendingSplit.value = null
    logger.error('加载支付订单摘要失败', error)
  }
}

const loadWalletBalance = async (version: number) => {
  try {
    const wallet = await getWalletBalance()
    if (version !== loadVersion) return
    userBalance.value = Number(wallet.balance ?? 0)
  } catch (error) {
    logger.error('加载钱包余额失败', error)
  }
}

const loadPageData = async () => {
  if (!orderNo.value) {
    return
  }

  const version = ++loadVersion
  refreshing.value = true
  orderId.value = ''
  transferAllowed.value = false
  await Promise.all([loadOrderSummary(orderNo.value, version), loadWalletBalance(version), getTransferRecipient().then(recipient => {
    if (version === loadVersion) transferEnabled.value = recipient.enabled
  }).catch(error => { if (version === loadVersion) transferEnabled.value = false; logger.error('加载转账配置失败', error) })])
  if (version !== loadVersion) return
  refreshing.value = false
  if (!allowsBankTransfer.value && selectedPayment.value === 'bank_transfer') selectedPayment.value = defaultPayment
  if (!canUseBalance.value) useBalance.value = false
}

const handlePay = async () => {
  if (!isLoggedIn()) {
    requireLogin(redirectUrl.value)
    return
  }

  if (submitting.value || !paymentReady.value) return

  if (!isBalanceCovered.value && selectedPayment.value === 'bank_transfer') {
    if (!allowsBankTransfer.value) {
      uni.showToast({ title: '转账收款暂不可用，请选择其他支付方式', icon: 'none' })
      return
    }
    if (!orderNo.value) {
      uni.showToast({
        title: '缺少订单编号，请稍后重试',
        icon: 'none'
      })
      return
    }

    uni.navigateTo({
      url: buildTransferPayUrl({
        orderNo: orderNo.value,
        amount: orderAmount.value
      })
    })
    return
  }

  if (!orderId.value) {
    uni.showToast({
      title: '订单信息加载中，请稍后重试',
      icon: 'none'
    })
    return
  }

  if (useBalance.value && !canUseBalance.value) {
    uni.showToast({
      title: '当前余额不足，无法使用余额支付',
      icon: 'none'
    })
    useBalance.value = false
    return
  }

  if (!isBalanceCovered.value && !selectedPayment.value) {
    uni.showToast({
      title: '请选择支付方式',
      icon: 'none'
    })
    return
  }

  const confirmedVersion = loadVersion
  submitting.value = true

  try {
    let paymentPassword = ''
    if (useBalance.value) {
      paymentPassword = (await paymentPasswordPrompt.value?.ask()) ?? ''
      if (!/^\d{6}$/.test(paymentPassword)) { if (paymentPassword) uni.showToast({ title: '请输入6位数字支付密码', icon: 'none' }); return }
    }
    if (pageDisposed || !paymentReady.value || confirmedVersion !== loadVersion) return
    const paymentData: CreatePaymentParams = {
      orderId: orderId.value,
      orderNo: orderNo.value,
      paymentMethod: isBalanceCovered.value ? 'balance' : (selectedPayment.value as ExternalPaymentMethod),
      amount: orderAmount.value,
      retryPaymentNo: pendingSplit.value?.paymentNo,
      paymentPassword: useBalance.value ? paymentPassword : undefined,
      splitPayment: canSplitPayment.value && useBalance.value && !isBalanceCovered.value
        ? [
            { method: 'balance', amount: deductionAmount.value },
            { method: selectedPayment.value as ExternalPaymentMethod, amount: externalAmount.value }
          ]
        : undefined
    }

    uni.showLoading({ title: '支付处理中...' })
    const result = await doPayment(paymentData)
    uni.hideLoading()

    if (result.state === 'success') {
      await handlePaymentSuccess(result)
      return
    }

    await handlePaymentPending(result)
  } catch (error: any) {
    uni.hideLoading()
    if (pageDisposed) return
    if (error instanceof NativePaymentCancelled) {
      exitPayment()
      return
    }
    uni.showToast({
      title: error?.message || '支付失败，请重试',
      icon: 'none'
    })
  } finally {
    submitting.value = false
  }
}

const ensureAuth = (options: Record<string, any>) => {
  redirectUrl.value = buildRedirectUrl('/pages/order/pay', options || {})
  if (isLoggedIn()) {
    return true
  }
  return requireLogin(redirectUrl.value)
}

const getCachedOrder = (currentOrderNo: string) => {
  if (!currentOrderNo) {
    return null
  }

  return (
    uni.getStorageSync(getCampsiteOrderCacheKey(currentOrderNo)) ||
    uni.getStorageSync(getTourOrderCacheKey(currentOrderNo)) ||
    null
  )
}

const setupPayPage = (options: Record<string, any>) => {
  orderNo.value = options.orderNo || ''
  verifiedId = options.orderId || ''
  const cachedOrder = getCachedOrder(orderNo.value)
  orderType.value = options.orderType || cachedOrder?.orderType || 'vehicle'
  if (!allowsBankTransfer.value && selectedPayment.value === 'bank_transfer') {
    selectedPayment.value = defaultPayment
  }
  if (orderNo.value) {
    initCountdown(orderNo.value)
  }
  pageReady.value = true
}

onLoad((options = {}) => {
  cachedRouteParams = options || {}
  pageDisposed = false
  completionNavigationPending = false
  pageReady.value = false

  if (!ensureAuth(cachedRouteParams)) {
    return
  }

  setupPayPage(cachedRouteParams)
  void loadPageData()
})

onShow(() => {
  if (!pageReady.value && cachedRouteParams && isLoggedIn()) {
    setupPayPage(cachedRouteParams)
  }

  if (isLoggedIn()) {
    void loadPageData()
  } else {
    loadVersion++
    orderId.value = ''
    refreshing.value = false
  }
})

onUnmounted(() => {
	pageDisposed = true
})
</script>

<style scoped lang="scss">
.pay-page {
  min-height: 100vh;
  padding: 24rpx 24rpx 180rpx;
  background: $dd-bg;
}

.pay-nav {
  position: sticky;
  top: 0;
  z-index: 5;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  min-height: var(--navigation-row);
  padding: var(--navigation-top) max(16rpx, var(--navigation-right)) 0 max(16rpx, var(--navigation-left));
  margin: -24rpx -24rpx 24rpx;
  background: $dd-surface;
  color: $dd-ink;
}

.native-actions { display: flex; }

.pay-exit {
  color: $dd-teal-700;
  display: flex;
  align-items: center;
  justify-self: start;
  gap: 8rpx;
  margin: 0;
  padding: 0 24rpx;
  min-height: 44px;
  background: transparent;
  font-size: 28rpx;
}

.pay-exit::after {
  border: 0;
}

.pay-nav-title {
  font-size: 32rpx;
  font-weight: 600;
}

.hero-card,
.section-card {
  background: $dd-surface;
  border: 1rpx solid $dd-line;
  border-radius: $dd-radius-lg;
  padding: 32rpx;
  box-shadow: $dd-shadow-card;
}

.hero-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.hero-label,
.hero-order,
.payment-desc,
.hint-box,
.label {
  color: $dd-text-secondary;
  font-size: 24rpx;
}

.hero-amount,
.price {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
}

.hero-amount .currency,
.price .currency {
  font-size: 28rpx;
  color: $dd-orange-600;
}

.hero-amount .amount,
.price .value {
  font-size: $dd-mini-price;
  font-weight: 700;
  color: $dd-orange-600;
}

.section-title {
  margin-bottom: 24rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: $dd-ink;
}

.payment-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx 0;
  border-bottom: 1rpx solid $dd-line;
}

.payment-row:last-of-type {
  border-bottom: none;
}

.payment-row.selectable.disabled {
  opacity: 0.55;
}

.payment-row.selectable.active {
  background: $dd-orange-100;
}

.payment-meta {
  display: flex;
  align-items: center;
  gap: 20rpx;
  flex: 1;
}

.payment-icon {
  width: 72rpx;
  height: 72rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.payment-icon.balance {
  background: $dd-orange-600;
}

.payment-icon.wechat {
  background: $dd-success;
}

.payment-icon.alipay {
  background: $dd-teal-600;
}

.payment-icon.transfer {
  background: $dd-teal-700;
}

.alipay-text {
  color: $dd-surface;
  font-size: 32rpx;
  font-weight: 700;
}

.payment-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.payment-name {
  font-size: 28rpx;
  font-weight: 600;
  color: $dd-ink;
}

.payment-action {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.deduction {
  color: $dd-orange-600;
  font-size: 24rpx;
  font-weight: 600;
}

.hint-box {
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: 18rpx;
  background: $dd-teal-50;
  line-height: 1.6;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 24rpx;
  background: $dd-surface;
  border-top: 1rpx solid $dd-line;
  backdrop-filter: blur(16rpx);
}

.total-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.pay-btn {
  min-width: 240rpx;
  height: 88rpx;
  border-radius: $dd-radius;
  background: $dd-orange-600;
  color: var(--dd-action-primary-text);
  font-size: 30rpx;
  font-weight: 600;
  border: none;
}
.pay-btn:not([disabled]):hover,
.pay-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
