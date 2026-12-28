<template>
  <view v-if="items.length || error" class="cost-panel">
    <view class="cost-heading">
      <text>托管成本单</text>
      <button size="mini" :disabled="busy" @tap="load">刷新</button>
    </view>
    <text v-if="error" class="cost-error">{{ error }}</text>
    <view v-for="item in items" :key="item.id" class="cost-item">
      <text>{{ item.vehicleName }} · {{ item.plateNumber }}</text>
      <text>{{ item.costType }} · {{ money(item.amount) }} 元</text>
      <text>原因：{{ item.reason }}</text>
      <text v-if="item.status === 'paid'">{{ serviceLabel(item.serviceStatus) }}</text>
      <text v-if="item.serviceNote">服务进展：{{ item.serviceNote }}</text>
      <button v-if="item.status === 'pending'" size="mini" :disabled="busy" @tap="select(item)">确认并支付</button>
      <view v-if="selected?.id === item.id && item.status === 'pending'" class="cost-item">
        <radio-group @change="changeMethod">
          <label><radio value="balance" :checked="method === 'balance'" />余额支付</label>
          <label v-if="nativeProvider">
            <radio :value="nativeProvider" :checked="method === nativeProvider" />{{ nativeProvider === 'wechat' ? '微信支付' : '支付宝支付' }}
          </label>
        </radio-group>
        <input v-if="method === 'balance'" v-model="password" password type="number" maxlength="6" placeholder="请输入6位数字支付密码" />
        <view class="cost-heading">
          <button size="mini" class="confirm-btn" :disabled="busy" @tap="pay(item)">确认支付 {{ money(item.amount) }} 元</button>
          <button size="mini" :disabled="busy" @tap="dismiss">取消</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { get, post } from '@/utils/request'
import { getNativePaymentProvider, getPaymentAuthCode } from '@/utils/native-payment'

type Charge = {
  id: string
  vehicleName: string
  plateNumber: string
  costType: string
  amount: number
  reason: string
  status: string
  serviceStatus: string
  serviceNote: string | null
}
type Method = 'balance' | 'wechat' | 'alipay'

const props = defineProps<{ vehicleId: string }>()
const path = '/v1/hosting/cost-charges'
const nativeProvider = getNativePaymentProvider()
const items = ref<Charge[]>([])
const selected = ref<Charge | null>(null)
const method = ref<Method>('balance')
const password = ref('')
const error = ref('')
const busy = ref(false)
let requestVersion = 0

const money = (amount: number) => amount.toFixed(2)
function serviceLabel(status: string) {
  return ({ pending: '已支付，待安排', arranged: '已安排服务', completed: '服务已完成' } as Record<string, string>)[status] || '已支付'
}

async function load() {
  const version = ++requestVersion
  error.value = ''
  try {
    const result = await get<{ items: Charge[] }>(path, { vehicleId: props.vehicleId })
    if (version === requestVersion) items.value = result.data.items
  } catch (cause) {
    if (version === requestVersion) error.value = cause instanceof Error ? cause.message : '成本单加载失败'
  }
}

function select(item: Charge) {
  selected.value = item
  method.value = 'balance'
  password.value = ''
  error.value = ''
}

function dismiss() {
  selected.value = null
  password.value = ''
}

function changeMethod(event: { detail: { value: string } }) {
  const next = event.detail.value
  if (next === 'balance' || next === nativeProvider) method.value = next as Method
  password.value = ''
}

async function pay(item: Charge) {
  if (busy.value || selected.value?.id !== item.id) return
  const paymentMethod = method.value
  const paymentPassword = password.value
  if (paymentMethod === 'balance' && !/^\d{6}$/.test(paymentPassword)) {
    error.value = '请输入6位数字支付密码'
    return
  }
  busy.value = true
  error.value = ''
  password.value = ''
  try {
    const body = paymentMethod === 'balance'
      ? { method: paymentMethod, paymentPassword }
      : { method: paymentMethod, authCode: await getPaymentAuthCode(paymentMethod) }
    const { data } = await post<{ charge?: Charge; paymentParams?: Record<string, string>; paymentStatus?: string }>(`${path}/${encodeURIComponent(item.id)}/pay`, body)
    if (!data.charge && data.paymentStatus !== 'success') {
      if (!data.paymentParams) throw new Error('支付参数缺失，请重试原支付单')
      const paymentOptions = {
        provider: paymentMethod === 'wechat' ? 'wxpay' : 'alipay',
        ...data.paymentParams
      }
      await new Promise<void>((resolve, reject) => uni.requestPayment({
        ...paymentOptions,
        success: () => resolve(),
        fail: () => reject(new Error('支付未完成，可重试原支付单'))
      } as UniApp.RequestPaymentOptions))
      uni.showToast({ title: '支付已发起，请刷新确认到账', icon: 'none' })
    } else {
      uni.showToast({ title: '支付成功', icon: 'success' })
    }
    dismiss()
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '支付失败'
  } finally {
    busy.value = false
  }
}

watch(() => props.vehicleId, () => {
  items.value = []
  dismiss()
  void load()
}, { immediate: true })
</script>

<style scoped>
.cost-panel {
  margin: 20rpx 0;
  padding: 24rpx;
  background: var(--dd-surface);
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
}

.cost-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.cost-item {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 16rpx;
  padding: 16rpx;
  background: var(--dd-teal-50);
  border-radius: var(--dd-radius);
}

.cost-panel button {
  margin: 0;
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
}

.cost-panel button::after {
  border: none;
}

.cost-panel .confirm-btn {
  min-height: 88rpx;
  background: var(--dd-action-primary);
  border-color: transparent;
  color: var(--dd-action-primary-text);
}
.cost-panel .confirm-btn:not([disabled]):hover,
.cost-panel .confirm-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.cost-panel button[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}

.cost-error {
  color: var(--dd-danger);
}
</style>
