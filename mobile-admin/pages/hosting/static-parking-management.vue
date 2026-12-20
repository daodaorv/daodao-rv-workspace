<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="tabs">
      <button class="action" :class="{ 'tab-active': tab === item.key }" v-for="item in visibleTabs" :key="item.key" size="mini" :disabled="busy" @tap="switchTab(item.key)">{{ item.label }}</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" size="mini" :disabled="busy" @tap="refresh">刷新{{ tabLabel }}</button>
    <view v-if="tab === 'plans'" class="card">
      <view class="section-title">停放起步价</view>
      <view>{{ pricingSummary }}</view>
      <view class="support">可叠加增值服务</view>
    </view>
    <template v-if="draft">
      <view class="card">
        <button class="action" size="mini" :disabled="busy" @tap="draft = null">返回列表</button>
        <template v-if="draft.mode === 'delivery'">
          <input v-model="draft.ownerName" maxlength="40" placeholder="车主姓名" />
          <input v-model="draft.contactPhone" type="number" maxlength="11" placeholder="联系电话" />
          <input v-model="draft.licensePlate" maxlength="15" placeholder="车牌号码" />
          <input v-model="draft.vehicleName" maxlength="80" placeholder="车辆品牌及名称" />
          <picker :range="eligibleStores" range-key="name" @change="draft.storeId = eligibleStores[Number($event.detail.value)].id"><view>{{ eligibleStores.find(store => store.id === draft.storeId)?.name || '选择交付门店' }}</view></picker>
          <button class="action action-primary" :loading="busy" :disabled="busy" @tap="saveDelivery">保存交付信息</button>
        </template>
        <template v-if="draft.mode === 'plan'">
          <input v-model="draft.name" maxlength="80" placeholder="套餐名称" />
          <picker :disabled="!!draft.id" :range="parkingOptions" range-key="label" @change="draft.parkingType = parkingOptions[Number($event.detail.value)].value"><view>场地：{{ parkingName(draft.parkingType) }}</view></picker>
          <picker :disabled="!!draft.id" :range="vehicleOptions" range-key="label" @change="draft.vehicleType = vehicleOptions[Number($event.detail.value)].value"><view>车型：{{ getVehicleTypeLabel(draft.vehicleType) }}</view></picker>
          <picker :disabled="!!draft.id" :range="['1个月', '3个月', '12个月']" @change="draft.months = [1, 3, 12][Number($event.detail.value)]"><view>周期：{{ draft.months }} 个月</view></picker>
          <input v-model="draft.amount" type="digit" placeholder="套餐价（元）" />
          <textarea v-model="draft.benefits" maxlength="2200" placeholder="套餐服务，每行一项" />
          <view>上架销售 <switch :checked="draft.active" @change="draft.active = $event.detail.value" /></view>
          <button class="action action-primary" :loading="busy" :disabled="busy" @tap="savePlan">保存套餐</button>
        </template>
      </view>
    </template>
    <template v-else>
      <picker v-if="tab === 'applications'" :range="filters" range-key="label" @change="filter = filters[Number($event.detail.value)].key"><view>{{ filters.find(item => item.key === filter)?.label }}</view></picker>
      <button class="action" v-if="tab === 'plans'" size="mini" :disabled="busy" @tap="editPlan()">新增套餐</button>
      <view v-if="loaded && !visibleRows.length && !error">暂无{{ tabLabel }}</view>
      <view v-for="row in visibleRows" :key="row.id" class="card">
        <template v-if="tab === 'applications'">
          <view class="section-title">{{ row.applicationNo }}</view>
          <view><text class="status-pill">{{ statusNames[row.status] || '状态待核查' }}</text></view>
          <view>{{ row.licensePlate || '待补车牌' }} · {{ row.vehicleName || '待补车型' }} · {{ row.store?.name || '待补门店' }}</view>
          <view>{{ row.ownerName || '待补车主' }} {{ row.contactPhone || '' }}</view>
          <view>{{ row.plan.name }} · {{ money(row.totalFee) }} · {{ row.paymentStatus === 'REFUNDED' ? '已退款' : row.paymentStatus === 'PAID' ? '已支付' : '未支付' }}</view>
          <button class="action" v-if="!row.vehicle && row.paymentStatus === 'UNPAID' && ['PENDING_REVIEW', 'APPROVED'].includes(row.status)" size="mini" :disabled="busy" @tap="editDelivery(row)">交付资料</button>
          <template v-if="row.status === 'PENDING_REVIEW'">
            <button class="action" :class="{ 'action-primary': visibleRows.find(item => item.status === 'PENDING_REVIEW')?.id === row.id }" size="mini" :disabled="busy" @tap="review(row, 'APPROVED')">通过</button>
            <button class="action" size="mini" :disabled="busy" @tap="review(row, 'REJECTED')">驳回</button>
          </template>
        </template>
        <template v-if="tab === 'plans'">
          <view class="section-title">{{ row.name }} · {{ row.active ? '已上架' : '已下架' }}</view>
          <view>{{ parkingName(row.parkingType) }} · {{ getVehicleTypeLabel(row.vehicleType) }} · {{ row.months }} 个月 · {{ money(row.packageFee) }}</view>
          <button class="action" size="mini" :disabled="busy" @tap="editPlan(row)">编辑套餐</button>
        </template>
        <template v-if="tab === 'stores'">
          <view class="section-title">{{ row.name }} · {{ row.status === 'active' ? '营业中' : '已停用' }}</view>
          <view>{{ row.address }}</view>
          <view>支持露天 <switch :disabled="busy" :checked="row.staticParkingOutdoor" @change="row.staticParkingOutdoor = $event.detail.value" /></view>
          <view>支持室内 <switch :disabled="busy" :checked="row.staticParkingIndoor" @change="row.staticParkingIndoor = $event.detail.value" /></view>
          <button class="action" :class="{ 'action-primary': visibleRows[0]?.id === row.id }" size="mini" :disabled="busy" @tap="saveStore(row)">保存场地配置</button>
        </template>
        <template v-if="tab === 'refunds'">
          <view class="section-title">{{ row.refundNo }} · {{ row.businessType === 'static_parking_renewal' ? '续费退款' : '托管退款' }}</view>
          <view>{{ money(row.amount) }} · {{ refundStatuses[row.status] || '状态待核查' }}</view>
          <view>{{ row.reason || '未填写退款原因' }}</view>
          <template v-if="row.status === 'PENDING_REVIEW'">
            <input v-model="remarks[row.id]" maxlength="200" placeholder="审核备注（选填）" />
            <input v-model="confirmationTexts[row.id]" maxlength="20" placeholder="输入确认通过退款审核或确认驳回退款审核" />
            <button class="action" :class="{ 'action-primary': visibleRows.find(item => item.status === 'PENDING_REVIEW')?.id === row.id }" size="mini" :disabled="busy" @tap="reviewRefund(row, 'APPROVED')">批准退款</button>
            <button class="action" size="mini" :disabled="busy" @tap="reviewRefund(row, 'REJECTED')">驳回退款</button>
          </template>
        </template>
      </view>
    </template>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { VEHICLE_TYPE_OPTIONS, getVehicleTypeLabel } from '../../utils/vehicle-types.mjs'
import { STATIC_PARKING_PRICE_FALLBACK, formatStaticParkingStartingPrice } from '../../utils/static-parking-pricing.mjs'

const base = '/ops/v1/hosting/static-parking'
const tabs = [{ key: 'applications', label: '申请' }, { key: 'plans', label: '套餐' }, { key: 'stores', label: '门店' }, { key: 'refunds', label: '退款' }]
const parkingOptions = [{ value: 'outdoor', label: '露天' }, { value: 'indoor', label: '室内' }]
const vehicleOptions = [...VEHICLE_TYPE_OPTIONS]
const statusNames = { PENDING_REVIEW: '待审核', APPROVED: '待入场', ACTIVE: '托管中', REJECTED: '已驳回', COMPLETED: '已完成', CANCELLED: '已取消', REFUNDED: '已退款' }
const refundStatuses = { PENDING_REVIEW: '待审核', APPROVED: '已通过', REJECTED: '已驳回', PROCESSING: '退款处理中', SUCCEEDED: '退款成功', FAILED: '退款失败', ABNORMAL: '退款异常', CLOSED: '已关闭' }
const filters = [{ key: '', label: '全部申请' }, ...Object.entries(statusNames).map(([key, label]) => ({ key, label }))]
const tab = ref('applications'), filter = ref(''), rows = ref([]), planRows = ref([]), draft = ref(null)
const stores = ref([]), remarks = ref({}), confirmationTexts = ref({})
const busy = ref(false), loaded = ref(false), error = ref('')
let loadGeneration = 0
const { identity } = useStaffIdentity()
const visibleTabs = computed(() => tabs.filter(item => item.key !== 'refunds' || identity.value?.permissions.includes('finance.refunds.review')))
const tabLabel = computed(() => tabs.find(item => item.key === tab.value)?.label)
const visibleRows = computed(() => tab.value === 'applications' && filter.value ? rows.value.filter(row => row.status === filter.value) : rows.value)
const pricingSummary = computed(() => tab.value === 'plans' ? formatStaticParkingStartingPrice(planRows.value) : STATIC_PARKING_PRICE_FALLBACK)
const eligibleStores = computed(() => stores.value.filter(store => store.status === 'active' && (draft.value?.parkingType === 'indoor' ? store.staticParkingIndoor : store.staticParkingOutdoor)))
const parkingName = type => type === 'indoor' ? '室内' : '露天'
const money = cents => (Number(cents) / 100).toFixed(2) + ' 元'
const rowPath = row => base + '/' + encodeURIComponent(row.id)

async function run(action) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try { await action() }
  catch (cause) { error.value = cause.message || '办理失败，请重试' }
  finally { busy.value = false }
}
async function load() {
  const requestId = ++loadGeneration
  const targetTab = tab.value
  loaded.value = false
  if (targetTab !== 'plans') {
    rows.value = []
  }
  try {
    const result = await request(`${base}/${targetTab}`)
    if (requestId !== loadGeneration || tab.value !== targetTab) {
      return
    }
    const list = Array.isArray(result) ? result : []
    rows.value = list
    if (targetTab === 'plans') {
      planRows.value = list
    }
    loaded.value = true
  } catch (cause) {
    if (requestId !== loadGeneration) {
      return
    }
    rows.value = []
    if (targetTab === 'plans') {
      planRows.value = []
    }
    throw cause
  }
}
async function refreshAfterSave(message) {
  draft.value = null
  try {
    await load()
    uni.showToast({ title: message, icon: 'success' })
  } catch {
    error.value = `${message}，列表刷新失败，请点击刷新查看结果`
  }
}
function refresh() { return run(async () => { draft.value = null; await load() }) }
function switchTab(next) {
  if (tab.value !== next) {
    rows.value = []
    loaded.value = false
  }
  tab.value = next
  return refresh()
}
function confirm(content) {
  return new Promise(resolve => uni.showModal({ title: '请确认', content, success: result => resolve(result.confirm), fail: () => resolve(false) }))
}
function editDelivery(row) {
  return run(async () => {
    stores.value = await request(base + '/stores')
    draft.value = { mode: 'delivery', id: row.id, expectedUpdatedAt: row.updatedAt, parkingType: row.parkingType || row.plan.parkingType, storeId: row.storeId, ownerName: row.ownerName || '', contactPhone: row.contactPhone || '', licensePlate: row.licensePlate || '', vehicleName: row.vehicleName || '' }
  })
}
function saveDelivery() {
  return run(async () => {
    const { id, expectedUpdatedAt, storeId, ownerName, contactPhone, licensePlate, vehicleName } = draft.value
    if (!eligibleStores.value.some(store => store.id === storeId) || !ownerName.trim() || !/^1[3-9]\d{9}$/.test(contactPhone) || licensePlate.trim().length < 5 || !vehicleName.trim()) throw new Error('请完整填写车主、电话、车辆和交付门店')
    await request(rowPath({ id }) + '/delivery', { method: 'PUT', data: { expectedUpdatedAt, storeId, ownerName, contactPhone, licensePlate, vehicleName } })
    await refreshAfterSave('交付资料已保存')
  })
}
function review(row, decision) {
  return run(async () => {
    if (!await confirm(decision === 'APPROVED' ? '确认通过这笔静态停放申请？' : '确认驳回这笔静态停放申请？')) return
    await request(rowPath(row) + '/review', { method: 'POST', data: { decision, expectedUpdatedAt: row.updatedAt } })
    await refreshAfterSave('申请已审核')
  })
}
function editPlan(row) {
  draft.value = { mode: 'plan', id: row?.id, name: row?.name || '', parkingType: row?.parkingType || 'outdoor', vehicleType: row?.vehicleType || '', months: row?.months || 1, amount: row ? (row.packageFee / 100).toFixed(2) : '', active: row?.active ?? true, benefits: (row?.benefits || []).join('\n') }
}
function savePlan() {
  return run(async () => {
    const { id, name, parkingType, vehicleType, months, amount, active, benefits } = draft.value
    const packageFee = Math.round(Number(amount) * 100)
    if (!name.trim() || !vehicleType || !/^\d+(\.\d{1,2})?$/.test(amount) || packageFee < 1 || packageFee > 100000000) throw new Error('请填写套餐名称、车型及有效价格')
    await request(base + '/plans', { method: 'POST', data: { id, name, parkingType, vehicleType, months, packageFee, active, benefits: benefits.split('\n').map(item => item.trim()).filter(Boolean) } })
    await refreshAfterSave('套餐已保存')
  })
}
function saveStore(row) {
  return run(async () => {
    if (!await confirm(`确认保存${row.name}的停车场地配置？`)) return
    await request(`${base}/stores/${encodeURIComponent(row.id)}`, { method: 'PUT', data: { staticParkingOutdoor: row.staticParkingOutdoor, staticParkingIndoor: row.staticParkingIndoor } })
    await refreshAfterSave('场地配置已保存')
  })
}
function reviewRefund(row, decision) {
  return run(async () => {
    const secondConfirmText = confirmationTexts.value[row.id]?.trim()
    const expectedText = decision === 'APPROVED' ? '确认通过退款审核' : '确认驳回退款审核'
    if (secondConfirmText !== expectedText) throw new Error(`请输入「${expectedText}」后提交`)
    if (!await confirm(decision === 'APPROVED' ? `确认批准 ${money(row.amount)} 的原路退款？` : '确认驳回这笔退款申请？')) return
    await request(`${base}/refunds/${encodeURIComponent(row.refundNo)}/review`, { method: 'PATCH', data: { decision, remark: remarks.value[row.id] || '', secondConfirmText } })
    delete remarks.value[row.id]
    delete confirmationTexts.value[row.id]
    await refreshAfterSave('退款审核已提交')
  })
}
onShow(refresh)
</script>

<style scoped>
.direction-b-screen .action.tab-active:not([disabled]) {
  background: var(--dd-teal-100);
  border-color: var(--dd-nav);
  font-weight: 700;
}
.tabs { display: flex; flex-wrap: wrap; gap: 12rpx; margin-bottom: 20rpx; }
textarea { box-sizing: border-box; width: 100%; height: 150rpx; }
.error { margin: 16rpx 0; color: var(--dd-danger); }
</style>
<style scoped src="../../styles/operations-direction-b.css"></style>
