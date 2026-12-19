<template>
  <view class="page">
    <CooperationPhoneGuide v-if="needsPhone" description="合作方账号须使用真实手机号。请先为当前账号绑定手机号，再联系叨叨房车平台完成合作方账号授权。" />
    <template v-else>
    <view class="notice">请在电脑端或移动管理端发起合作商服务申请。</view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="allowed && enabled">
      <view v-if="detail" class="card">
        <view class="title">合作商服务详情</view>
        <view>合作商订单号 {{ detail.externalOrderNo }}</view>
        <view>服务单号 {{ detail.serviceNo }}</view>
        <view>{{ detail.vehicleName }} · {{ detail.licensePlate }}</view>
        <view>{{ time(detail.expectedStartAt) }} 至 {{ time(detail.expectedEndAt) }}</view>
        <view>{{ serviceNames(detail) }} · {{ state(detail) }}</view>
        <view v-if="detail.services.includes('handover') && detail.frozenRates">冻结取还单价 {{ yuan(detail.frozenRates.handoverPairCents) }}／组</view>
        <view v-if="detail.services.includes('parking') && detail.frozenRates">冻结停车单价 {{ yuan(detail.frozenRates.parkingDayCents) }}／天</view>
        <view v-if="detail.handoverAmountCents !== null">取还费 {{ yuan(detail.handoverAmountCents) }}</view>
        <view v-if="detail.parking?.amountCents != null">停车费 {{ yuan(detail.parking.amountCents) }}</view>
        <view>如需修改，请联系平台处理服务单。</view>
        <button @tap="detail = undefined">返回结算摘要</button>
      </view>
      <template v-else>
        <view class="title">合作商服务结算摘要</view>
        <view v-if="!loading && !items.length" class="card">暂无合作商服务记录</view>
        <view v-for="item in items" :key="item.id" class="card">
          <view>{{ item.externalOrderNo }} · {{ state(item) }}</view>
          <view>{{ item.vehicleName }} · {{ item.licensePlate }}</view>
          <view>{{ time(item.expectedStartAt) }} 至 {{ time(item.expectedEndAt) }}</view>
          <view>{{ serviceNames(item) }}</view>
          <view v-if="item.handoverAmountCents === null && item.services.includes('handover') && item.frozenRates">冻结取还单价 {{ yuan(item.frozenRates.handoverPairCents) }}／组</view>
          <view v-if="item.handoverAmountCents !== null">取还费 {{ yuan(item.handoverAmountCents) }}</view>
          <view v-if="item.parking?.amountCents == null && item.services.includes('parking') && item.frozenRates">冻结停车单价 {{ yuan(item.frozenRates.parkingDayCents) }}／天</view>
          <view v-if="item.parking?.amountCents != null">停车费 {{ yuan(item.parking.amountCents) }}</view>
          <button size="mini" @tap="detail = item">查看详情</button>
        </view>
        <button v-if="page * pageSize < total" :disabled="loading" @tap="load(page + 1)">加载更多</button>
        <view v-if="commissionEnabled && rental.length" class="card">
          <view class="title">平台租赁结算</view>
          <view v-for="row in rental" :key="row.id">
            {{ row.orderNo }} · {{ rentalRole(row.partyRole) }} · {{ yuan(row.amountCents - row.adjustmentCents) }} · {{ row.posted ? (row.settledAt ? '已打款' : '已入账') : '待入账' }}
          </view>
        </view>
      </template>
    </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import CooperationPhoneGuide from '@/components/CooperationPhoneGuide.vue'
import { useUserStore } from '@/stores/user'
import { cooperationPhoneRequired, hasMainlandMobile } from '@/utils/business-phone'
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { partnerHandoverApi, type PartnerHandover } from '@/api/cooperation'
import { getCurrentUser, isLoggedIn, requireLogin } from '@/utils/auth'

const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const user = useUserStore()
const needsPhone = ref(false)
const allowed = ref(false)
const detail = ref<PartnerHandover>()
const loading = ref(false)
const error = ref('')
const items = ref<PartnerHandover[]>([])
type List = Awaited<ReturnType<typeof partnerHandoverApi.list>>['data']
const rental = ref<List['rental']>([])
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
let accountId: string | null = null

function currentAccountId() {
  return isLoggedIn() ? getCurrentUser()?.id ?? null : null
}

function serviceNames(item: PartnerHandover) {
  return item.services.map(service => service === 'parking' ? '停车' : '取还').join('、')
}

function state(item: PartnerHandover) {
  const statuses: Record<string, string> = {
    pending: '待执行',
    confirmed: '待执行',
    in_progress: '执行中',
    pending_intake: '执行中',
    pending_partner_handover: '待交接给合作商',
    completed: '已完成',
    rejected: '已驳回',
    withdrawn: '已撤回'
  }
  return statuses[item.status] ?? '待核对'
}

function rentalRole(role: string) {
  const labels: Record<string, string> = { vehicle_source: '合作商分润', vehicle_source_floor: '按天底价', distributor: '渠道分润', store: '履约分润', operator: '经营分润' }
  return labels[role] ?? '平台租赁分润'
}

function time(value: string | null) {
  return value ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '待核对'
}

function yuan(cents: number) {
  return (cents / 100).toFixed(2) + ' 元'
}

async function load(nextPage: number) {
  const actor = accountId
  if (!enabled || !actor || needsPhone.value || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await partnerHandoverApi.list(nextPage)
    if (actor !== currentAccountId()) return
    rental.value = commissionEnabled ? data.rental : []
    items.value = nextPage === 1 ? data.items : [...items.value, ...data.items]
    page.value = data.page
    pageSize.value = data.pageSize
    total.value = data.total
    allowed.value = true
  } catch (cause) {
    if (actor !== currentAccountId()) return
    if (cause instanceof Error && cause.message === cooperationPhoneRequired) {
      needsPhone.value = true
      allowed.value = false
      detail.value = undefined
      return
    }
    error.value = cause instanceof Error ? cause.message : '读取结算摘要失败，请重试'
    if (nextPage === 1) allowed.value = false
  } finally {
    if (actor === accountId) loading.value = false
  }
}

onShow(() => {
  user.syncUserInfoFromStorage()
  needsPhone.value = enabled && isLoggedIn() && !hasMainlandMobile(user.userInfo?.phone)
  if (!enabled) return
  const actor = currentAccountId()
  if (actor !== accountId) {
    accountId = actor
    allowed.value = false
    detail.value = undefined
    error.value = ''
    loading.value = false
    items.value = []
    rental.value = []
    total.value = 0
  }
  if (!actor) { requireLogin('/pages/profile-sub/cooperation-services'); return }
  if (!needsPhone.value) void load(1)
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 28rpx; background: var(--dd-bg); color: var(--dd-ink); }
.title { font-size: 34rpx; font-weight: 700; margin-bottom: 20rpx; color: var(--dd-nav); }
.notice, .card { background: var(--dd-surface); border-radius: 16rpx; padding: 24rpx; margin-bottom: 24rpx; line-height: 1.7; }
button { margin: 18rpx 0; color: var(--dd-nav); background: var(--dd-surface); border: 1px solid var(--dd-nav); border-radius: var(--dd-radius); }
.error { color: var(--dd-danger); margin-bottom: 18rpx; }
</style>
