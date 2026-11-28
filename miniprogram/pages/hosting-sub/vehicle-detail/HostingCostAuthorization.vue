<template>
  <view class="section">
    <text>托管成本扣款授权</text><view v-if="error">{{ error }}</view
    ><button :disabled="busy" size="mini" @tap="load">刷新</button>
    <view v-for="grant in grants" :key="grant.id" class="charge"
      ><text>{{ grant.costType }} {{ grant.label }}</text
      ><text>累计额度 ¥{{ grant.amount / 100 }}，剩余 ¥{{ grant.remainingAmount / 100 }}</text
      ><text>到期 {{ grant.expiryLabel }}</text
      ><button v-if="grant.active" size="mini" :disabled="busy" @tap="revoke(grant.id)">
        撤销授权
      </button></view
    >
    <view class="charge"
      ><text>为本车设置授权。有效期内，平台财务可按实际成本单从本人余额多次扣款，合计不超过授权额度。</text>
      <input v-model.trim="costType" maxlength="80" placeholder="费用类型，如维修" /><input
        v-model="limit"
        type="digit"
        placeholder="累计授权额度（元）"
      />
      <picker mode="date" :value="expiry" @change="changeDate"
        ><view>有效期至 {{ expiry || '选择日期' }} 当日结束</view></picker
      >
      <input v-model="password" password maxlength="6" type="number" placeholder="本人六位支付密码" /><button
        :disabled="busy"
        @tap="authorize"
      >
        确认授权
      </button>
    </view>
    <text>本车收款单</text><view v-if="!charges.length && !busy">暂无收款单</view
    ><view v-for="c in charges" :key="c.id" class="charge"
      ><text>{{ c.chargeNo }} {{ c.costType }} ¥{{ c.amount }}</text
      ><text>{{ c.reason }} {{ c.status === 'paid' ? '已扣款' : '待收款' }}</text></view
    >
  </view>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { get, post } from '@/utils/request'
const props = defineProps<{ vehicleId: string }>()
type Grant = {
  id: string
  costType: string
  amount: number
  remainingAmount: number
  revokedAt: string | null
  expiresAt: string
}
type Charge = {
  id: string
  vehicleId: string
  chargeNo: string
  costType: string
  reason: string
  amount: number
  status: string
}
const grants = ref<(Grant & { label: string; expiryLabel: string; active: boolean })[]>([]),
  charges = ref<Charge[]>([]),
  costType = ref(''),
  limit = ref(''),
  expiry = ref(''),
  password = ref(''),
  busy = ref(false),
  error = ref('')
let version = 0,
  previousRequest = '',
  previousParameters = ''
const path = () => '/v1/hosting/vehicles/' + encodeURIComponent(props.vehicleId) + '/cost-authorizations'
function changeDate(event: { detail: { value: string } }) {
  expiry.value = event.detail.value
}
async function load() {
  const id = props.vehicleId,
    current = ++version
  if (!id) return
  busy.value = true
  error.value = ''
  try {
    const [authorization, bills] = await Promise.all([
      get<{ items: Grant[] }>(path()),
      get<{ items: Charge[] }>('/v1/hosting/cost-charges')
    ])
    if (version !== current) return
    grants.value = authorization.data.items.map((g) => {
      const expires = new Date(g.expiresAt),
        label = g.revokedAt
          ? '已撤销'
          : expires.getTime() <= Date.now()
            ? '已过期'
            : g.remainingAmount <= 0
              ? '额度已用完'
              : '有效'
      return { ...g, label, expiryLabel: expires.toLocaleString(), active: label === '有效' }
    })
    charges.value = bills.data.items.filter((c) => c.vehicleId === id)
  } catch (e) {
    if (current === version) error.value = e instanceof Error ? e.message : '读取托管授权失败'
  } finally {
    if (current === version) busy.value = false
  }
}
async function authorize() {
  if (busy.value) return
  const amountCents = Math.round(Number(limit.value) * 100),
    expires = new Date(expiry.value + 'T23:59:59')
  if (
    !/^\d+(\.\d{1,2})?$/.test(limit.value) ||
    !costType.value ||
    !Number.isSafeInteger(amountCents) ||
    amountCents <= 0 ||
    amountCents > 2147483647 ||
    !(expires.getTime() > Date.now()) ||
    !/^\d{6}$/.test(password.value)
  ) {
    error.value = '请核对费用类型、额度、有效期和六位支付密码'
    return
  }
  busy.value = true
  error.value = ''
  const parameters = { costType: costType.value, amountCents, expiresAt: expires.toISOString() },
    fingerprint = JSON.stringify([props.vehicleId, parameters])
  if (fingerprint !== previousParameters) {
    previousRequest =
      Date.now().toString(36) +
      '-' +
      Math.random().toString(36).slice(2) +
      '-' +
      Math.random().toString(36).slice(2)
    previousParameters = fingerprint
  }
  try {
    await post(path(), { ...parameters, requestId: previousRequest, paymentPassword: password.value })
    previousParameters = ''
    costType.value = ''
    limit.value = ''
    expiry.value = ''
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '授权失败'
  } finally {
    password.value = ''
    busy.value = false
  }
}
async function revoke(id: string) {
  if (busy.value) return
  busy.value = true
  try {
    await post(path() + '/' + encodeURIComponent(id) + '/revoke', {})
    await load()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '撤销失败'
  } finally {
    busy.value = false
  }
}
watch(
  () => props.vehicleId,
  () => {
    grants.value = []
    charges.value = []
    password.value = ''
    previousParameters = ''
    load()
  },
  { immediate: true }
)
</script>
<style scoped>
.section,
.charge {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding: 20rpx;
  background: #fff;
}
.charge {
  border-top: 1px solid #ddd;
}
</style>
