<template>
  <view class="page">
    <view class="notice">这是已确认的页面结构，生产开关保持关闭，不能当成现网已开放办理。</view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="allowed && enabled">
      <view v-if="editing" class="card">
        <view class="title">上传代交接订单</view>
        <input v-model.trim="form.externalOrderNo" class="field" placeholder="合作商自家订单号（必填）" maxlength="120" />
        <input v-model.trim="vehicleKeyword" class="field" placeholder="按车辆名称或车牌查找" confirm-type="search" @confirm="load(1)" />
        <picker :range="vehicleOptions" range-key="label" @change="selectVehicle">
          <view class="field">{{ selectedVehicle?.label || '选择本合作方已入库车辆（必填）' }}</view>
        </picker>
        <picker mode="date" :value="form.startDay" @change="form.startDay = $event.detail.value"><view class="field">起租日 {{ form.startDay || '请选择' }}</view></picker>
        <picker mode="time" :value="form.startTime" @change="form.startTime = $event.detail.value"><view class="field">交车时间 {{ form.startTime || '请选择' }}</view></picker>
        <picker mode="date" :value="form.endDay" :start="form.startDay" @change="form.endDay = $event.detail.value"><view class="field">还车日 {{ form.endDay || '请选择' }}</view></picker>
        <picker mode="time" :value="form.endTime" @change="form.endTime = $event.detail.value"><view class="field">还车时间 {{ form.endTime || '请选择' }}</view></picker>
        <checkbox-group class="options" @change="form.services = $event.detail.value">
          <label><checkbox value="handover" :checked="form.services.includes('handover')" />取还</label>
          <label><checkbox value="parking" :checked="form.services.includes('parking')" />停车</label>
        </checkbox-group>
        <input v-model.trim="form.contactName" class="field" maxlength="60" placeholder="联系人（选填）" />
        <input v-model.trim="form.contactPhone" class="field" type="number" maxlength="11" placeholder="联系电话（选填）" />
        <textarea v-model.trim="form.remark" class="field remarks" maxlength="1000" placeholder="备注（选填）" />
        <button class="primary" :disabled="submitting" @tap="submit">提交代交接</button>
        <button @tap="editing = false">取消</button>
      </view>
      <view v-else-if="detail" class="card">
        <view class="title">代交接详情</view>
        <view>外部订单号 {{ detail.externalOrderNo }}</view>
        <view>服务单号 {{ detail.serviceNo }}</view>
        <view>{{ detail.vehicleName }} · {{ detail.licensePlate }}</view>
        <view>{{ time(detail.expectedStartAt) }} 至 {{ time(detail.expectedEndAt) }}</view>
        <view>{{ serviceNames(detail) }} · {{ state(detail) }}</view>
        <view v-if="detail.services.includes('handover') && detail.frozenRates">冻结取还单价 {{ yuan(detail.frozenRates.handoverPairCents) }}／组</view>
        <view v-if="detail.services.includes('parking') && detail.frozenRates">冻结停车单价 {{ yuan(detail.frozenRates.parkingDayCents) }}／天</view>
        <view v-if="detail.handoverAmountCents !== null">取还费 {{ yuan(detail.handoverAmountCents) }}</view>
        <view v-if="detail.parking?.amountCents != null">停车费 {{ yuan(detail.parking.amountCents) }}</view>
        <view>如需修改，请联系平台处理服务单。</view>
        <button @tap="detail = undefined">返回我的代交接</button>
      </view>
      <template v-else>
        <view class="title">我的代交接与结算摘要</view>
        <button class="primary" @tap="editing = true">再上传一单</button>
        <view v-if="!loading && !items.length" class="card">暂无代交接</view>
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
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { partnerHandoverApi, type PartnerHandover } from '@/api/cooperation'
import { getCurrentUser, isLoggedIn, requireLogin } from '@/utils/auth'
import { createCooperationSubmission } from '@/utils/cooperation-request'

const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const allowed = ref(false)
const editing = ref(false)
const detail = ref<PartnerHandover>()
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
const items = ref<PartnerHandover[]>([])
type List = Awaited<ReturnType<typeof partnerHandoverApi.list>>['data']
const vehicles = ref<List['vehicles']>([])
const rental = ref<List['rental']>([])
const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const vehicleKeyword = ref('')
const blankForm = () => ({ externalOrderNo: '', vehicleId: '', startDay: '', startTime: '', endDay: '', endTime: '', services: [] as string[], contactName: '', contactPhone: '', remark: '' })
const form = ref(blankForm())
const vehicleOptions = computed(() => vehicles.value.map(vehicle => ({ ...vehicle, label: `${vehicle.name} · ${vehicle.licensePlate}` })))
const selectedVehicle = computed(() => vehicleOptions.value.find(vehicle => vehicle.id === form.value.vehicleId))
const prepareSubmission = createCooperationSubmission()
let accountId: string | null = null

function currentAccountId() {
  return isLoggedIn() ? getCurrentUser()?.id ?? null : null
}

function selectVehicle(event: { detail: { value: number | string } }) {
  form.value.vehicleId = vehicleOptions.value[Number(event.detail.value)]?.id ?? ''
}

function serviceNames(item: PartnerHandover) {
  return item.services.map(service => service === 'parking' ? '停车' : '取还').join('、')
}

function state(item: PartnerHandover) {
  const statuses: Record<string, string> = { pending: '待确认', confirmed: '待交接', awaiting_storage: '已回收', completed: '已入库', rejected: '已驳回', withdrawn: '已撤回' }
  if (item.status !== 'in_progress') return statuses[item.status] ?? '待核对'
  if (item.tasks.some(task => task.taskType === 'cooperation_return' && task.status === 'completed')) return '已回收'
  if (!item.tasks.some(task => task.taskType === 'cooperation_pickup' && task.status === 'completed')) return item.services.includes('handover') ? '待交接' : '在场停车'
  const now = Date.now()
  if (item.expectedEndAt && Date.parse(item.expectedEndAt) <= now) return '待回收'
  return item.expectedStartAt && Date.parse(item.expectedStartAt) > now ? '已交车' : '租期中'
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
  if (!enabled || !actor || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await partnerHandoverApi.list(nextPage, vehicleKeyword.value)
    if (actor !== currentAccountId()) return
    vehicles.value = data.vehicles
    if (!selectedVehicle.value) form.value.vehicleId = ''
    rental.value = commissionEnabled ? data.rental : []
    items.value = nextPage === 1 ? data.items : [...items.value, ...data.items]
    page.value = data.page
    pageSize.value = data.pageSize
    total.value = data.total
    allowed.value = true
  } catch (cause) {
    if (actor !== currentAccountId()) return
    error.value = cause instanceof Error ? cause.message : '读取代交接失败，请重试'
    if (nextPage === 1) allowed.value = false
  } finally {
    if (actor === accountId) loading.value = false
  }
}

async function submit() {
  const actor = currentAccountId()
  if (!allowed.value || !actor || actor !== accountId) return
  const { startDay, startTime, endDay, endTime, ...payload } = form.value
  const expectedStartAt = `${startDay}T${startTime}:00+08:00`
  const expectedEndAt = `${endDay}T${endTime}:00+08:00`
  if (!payload.externalOrderNo || !selectedVehicle.value || !startDay || !endDay || !startTime || !endTime || !payload.services.length) {
    error.value = '请填写外部订单号、车辆、起租和还车时间，并选择服务项目'
    return
  }
  if (expectedEndAt < expectedStartAt) { error.value = '还车时间不能早于起租时间'; return }
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    await partnerHandoverApi.create(prepareSubmission({ ...payload, services: [...payload.services].sort(), expectedStartAt, expectedEndAt }))
    if (actor !== currentAccountId()) return
    form.value = blankForm()
    vehicleKeyword.value = ''
    editing.value = false
    await load(1)
  } catch (cause) {
    if (actor === currentAccountId()) error.value = cause instanceof Error ? cause.message : '提交失败，请重试'
  } finally {
    if (actor === accountId) submitting.value = false
  }
}

onShow(() => {
  if (!enabled) return
  const actor = currentAccountId()
  if (actor !== accountId) {
    accountId = actor
    allowed.value = false
    editing.value = false
    detail.value = undefined
    form.value = blankForm()
    error.value = ''
    vehicleKeyword.value = ''
    loading.value = false
    submitting.value = false
    items.value = []
    vehicles.value = []
    rental.value = []
    total.value = 0
  }
  if (!actor) { requireLogin('/pages/profile-sub/cooperation-services'); return }
  void load(1)
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 28rpx; background: #fff8f0; color: #2d2d2d; }
.title { font-size: 34rpx; font-weight: 700; margin-bottom: 20rpx; color: #055e6b; }
.notice, .card { background: #fff; border-radius: 16rpx; padding: 24rpx; margin-bottom: 24rpx; line-height: 1.7; }
.field { min-height: 76rpx; border-bottom: 1rpx solid #ddd; line-height: 76rpx; }
.options { display: flex; gap: 24rpx; padding: 20rpx 0; }
.remarks { width: 100%; }
button { margin: 18rpx 0; }
.primary { background: #ff8a1f; color: #2d2d2d; }
.error { color: #c93535; margin-bottom: 18rpx; }
</style>
