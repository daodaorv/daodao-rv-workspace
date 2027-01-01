<template>
  <view class="screen direction-b-screen operation-screen">
    <view v-if="!access.read" class="card">{{ error || '正在核验销售订单权限' }}</view>
    <SalesOrderSetup v-else-if="access.manage && setup !== null" :access="access" :order-id="setup" @cancel="setup = null; activeForm = nextStatus ? 'status' : ''" @saved="setupSaved" />
    <template v-else>
      <view class="card">
        <input v-model="keyword" placeholder="输入销售订单号" confirm-type="search" @confirm="load(1)" />
        <view class="operation-actions">
          <picker :range="businessOptions" :value="businessIndex" range-key="label" :disabled="busy" @change="setBusiness"><view>{{ businessOptions[businessIndex].label }} ▾</view></picker>
          <picker :range="statusOptions" range-key="label" @change="setStatus"><view>{{ statusLabel(statusFilter) }} ▾</view></picker>
          <button class="action" size="mini" :class="{ 'action-primary': !detail || !activeForm }" :disabled="busy" @tap="load(1)">查询</button>
          <button class="action" v-if="access.manage" size="mini" :disabled="busy" @tap="setup = ''">新建销售订单</button>
        </view>
      </view>
      <view v-if="error" class="error">{{ error }}</view>
      <view v-if="!busy && !error && !items.length" class="card support">暂无销售订单</view>
      <view v-for="row in items" :key="row.id" class="card">
        <view class="section-title">{{ row.orderNo }}</view>
        <view class="operation-actions">
          <text>{{ businessLabel(row.businessType) }}</text>
          <text class="status-pill">{{ statusLabel(row.status) }}</text>
        </view>
        <view>订单金额 {{ money(row.totalAmountCents) }}</view>
        <button class="action" size="mini" :disabled="busy" @tap="toggle(row.id)">{{ detail?.id === row.id ? '收起详情' : '查看详情' }}</button>
        <view v-if="detail?.id === row.id" class="detail">
          <view>{{ saleModeLabel(detail.saleMode) }} · {{ detail.vehicleId ? '已关联车辆' : '未关联车辆' }}</view>
          <view>实收 {{ money(detail.paidAmountCents) }} · 已退款 {{ money(detail.refundedAmountCents) }}</view>
          <view class="operation-actions">
            <button class="action" v-if="access.manage && detail.status === 'draft'" size="mini" :disabled="busy" @tap="choose('pending_payment')">转待支付</button>
            <button class="action" v-if="access.manage && ['draft', 'pending_payment'].includes(detail.status) && detail.paidAmountCents === 0" size="mini" :disabled="busy" @tap="choose('cancelled')">取消订单</button>
            <button class="action" v-if="access.manage && detail.vehicleId && ['draft','pending_payment','paid'].includes(detail.status)" size="mini" :disabled="busy" @tap="reserve">锁定车辆</button>
            <button class="action" v-if="access.manage && detail.saleMode === 'preorder' && !detail.vehicleId && ['draft','pending_payment','paid'].includes(detail.status)" size="mini" :disabled="busy" @tap="setup = detail.id">关联预售实车</button>
          </view>
          <view v-if="access.manage && nextStatus" class="status-form">
            <view>{{ nextStatus === 'cancelled' ? '取消订单' : '转待支付' }}</view>
            <textarea v-model="reason" maxlength="300" placeholder="填写办理原因" />
            <view class="operation-actions">
              <button class="action" size="mini" :disabled="busy" @tap="nextStatus = ''; clearPrimary('status')">返回</button>
              <button class="action" size="mini" :class="{ 'action-primary': activeForm === 'status' }" :disabled="busy || !reason.trim()" @tap="saveStatus">确认办理</button>
            </view>
          </view>
          <view v-if="reservation">车辆已锁定，有效期至 {{ formatTime(reservation.expiresAt) }}</view>
          <SalesOrderReceipts v-if="access.payment || access.refund || access.events" :access="access" :key="[detail.id, access.payment, access.refund, access.events].join()" :order="detail" :primary="activeForm === 'receipts'" @activate="activeForm = 'receipts'" @close="clearPrimary('receipts')" @saved="receiptSaved" />
          <SalesOrderFulfillment v-if="access.manage || access.complete" :key="[detail.id, access.manage, access.complete].join()" :access="access" :order="detail" :primary="activeForm === 'fulfillment'" @activate="activeForm = 'fulfillment'" @close="clearPrimary('fulfillment')" @saved="receiptSaved" />
        </view>
      </view>
      <button class="action" v-if="items.length < total" :disabled="busy" @tap="load(page + 1)">加载更多订单</button>
    </template>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { salesPermissions } from '../../utils/sales-access.mjs'
import { onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import SalesOrderSetup from '../../components/SalesOrderSetup.vue'
import SalesOrderReceipts from '../../components/SalesOrderReceipts.vue'
import SalesOrderFulfillment from '../../components/SalesOrderFulfillment.vue'

const base = '/ops/v1/sales-orders'
const statusOptions = Object.entries({ '': '全部状态', draft: '草稿', pending_payment: '待支付', paid: '已支付', delivered: '已交付', completed: '已完成', cancelled: '已取消', refunded: '已退款' }).map(([value, label]) => ({ value, label }))
const statusLabel = value => statusOptions.find(item => item.value === value)?.label || '待核查'
const saleModeLabel = value => ({ stock: '现车交易', preorder: '车型预售' })[value] || '销售方式待核查'
const businessOptions = Object.entries({ '': '全部业务线', new_vehicle_sale: '新车销售', used_vehicle_sale: '二手车销售', consignment_sale: '寄售成交' }).map(([value, label]) => ({ value, label }))
const businessLabel = value => businessOptions.find(item => item.value && item.value === value)?.label || '销售类型待核查'
const businessIndex = ref(0)
const money = cents => `¥${(Number(cents) / 100).toFixed(2)}`
function formatTime(value) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '待核查'
}

const items = ref([])
const total = ref(0)
const page = ref(1)
const keyword = ref('')
const searched = ref('')
const statusFilter = ref('')
const busy = ref(false)
const error = ref('')
const detail = ref(null)
const nextStatus = ref('')
const activeForm = ref('')
const reason = ref('')
const reservation = ref(null)
const setup = ref(null)
const { identity, identityError, loadIdentity } = useStaffIdentity({ loadOnShow: false })
const access = ref(salesPermissions(null))

function receiptSaved(order) {
  if (detail.value?.id !== order.id) return
  detail.value = order
  items.value = items.value.map(row => row.id === order.id ? order : row)
  nextStatus.value = ''
  activeForm.value = ''
}

function setupSaved(order) {
  if (!access.value.manage) return
  const creating = setup.value === ''
  setup.value = null
  if (creating) {
    keyword.value = order.orderNo
    searched.value = order.orderNo
    statusFilter.value = ''
    businessIndex.value = 0
  }
  detail.value = order
  nextStatus.value = ''
  activeForm.value = ''
  reservation.value = null
  uni.showToast({ title: creating ? '销售订单已创建' : '交付车辆已关联', icon: 'success' })
  return run(() => readPage(1))
}

let actorRevision = 0
function currentActorCheck() {
  const actor = getSessionAccountId(), revision = actorRevision
  return () => !!actor && revision === actorRevision && actor === getSessionAccountId()
}
async function run(task) {
  if (access.value.checking || !access.value.read || busy.value || !requireSession()) return
  const current = currentActorCheck()
  busy.value = true
  error.value = ''
  try {
    await task(current)
  } catch (cause) {
    if (!current()) return
    if ([401, 403].includes(cause.statusCode)) {
      access.value = salesPermissions(null); setup.value = null; detail.value = null; items.value = []; total.value = 0
      activeForm.value = ''
    }
    error.value = cause.message || '操作失败，请重试'
  } finally {
    if (current()) busy.value = false
  }
}

async function readPage(nextPage) {
  if (access.value.checking || !access.value.read) return
  const current = currentActorCheck()
  const data = { page: nextPage, pageSize: 20, keyword: searched.value }
  const businessType = businessOptions[businessIndex.value].value
  if (businessType) data.businessType = businessType
  if (statusFilter.value) data.status = statusFilter.value
  const result = await request(base, { data })
  if (!current()) return
  items.value = nextPage === 1 ? result.items : [...items.value, ...result.items]
  total.value = result.total
  page.value = result.page
}

function load(nextPage) {
  return run(async () => {
    if (nextPage === 1) {
      items.value = []
      total.value = 0
      detail.value = null
      activeForm.value = ''
      searched.value = keyword.value.trim()
    }
    await readPage(nextPage)
  })
}

function setBusiness(event) {
  if (busy.value) return
  businessIndex.value = Number(event.detail.value)
  return load(1)
}

function setStatus(event) {
  if (busy.value) return
  statusFilter.value = statusOptions[Number(event.detail.value)].value
  load(1)
}

function toggle(id) {
  return run(async current => {
    const previousId = detail.value?.id
    detail.value = null
    nextStatus.value = ''
    activeForm.value = ''
    reservation.value = null
    if (id !== previousId) {
      const order = await request(`${base}/${encodeURIComponent(id)}`)
      if (current()) detail.value = order
    }
  })
}

function clearPrimary(form) {
  if (activeForm.value === form) activeForm.value = ''
}

function choose(value) {
  if (!access.value.manage) return
  activeForm.value = 'status'
  nextStatus.value = value
  reason.value = ''
}

function saveStatus() {
  if (!access.value.manage) return
  return run(async current => {
    if (!detail.value || !nextStatus.value || !reason.value.trim()) return
    const { id, updatedAt } = detail.value
    const order = await request(`${base}/${encodeURIComponent(id)}/status`, { method: 'POST', data: { status: nextStatus.value, message: reason.value.trim(), expectedUpdatedAt: updatedAt } })
    if (!current() || detail.value?.id !== id) return
    detail.value = order
    nextStatus.value = ''
    activeForm.value = ''
    reservation.value = null
    uni.showToast({ title: '状态已更新', icon: 'success' })
    await readPage(1)
  })
}

function reserve() {
  if (!access.value.manage) return
  return run(async current => {
    if (!detail.value?.vehicleId) return
    const id = detail.value.id
    const accepted = await new Promise(resolve => uni.showModal({ title: '确认锁定车辆', content: `为销售订单 ${detail.value.orderNo} 锁定车辆？`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (access.value.checking || !access.value.manage || !accepted || !current() || detail.value?.id !== id) return
    const lock = await request(`${base}/${encodeURIComponent(id)}/reserve`, { method: 'POST', data: {} })
    if (current() && detail.value?.id === id) reservation.value = lock
  })
}

let visibleActor = ''
let foregroundVersion = 0
onUnload(() => { actorRevision++; foregroundVersion++ })
onShow(async () => {
  const version = ++foregroundVersion
  const actor = getSessionAccountId()
  const changed = actor !== visibleActor
  visibleActor = actor
  if (changed || !actor) {
    actorRevision++; busy.value = false
    access.value = salesPermissions(null)
    items.value = []; total.value = 0; page.value = 1; detail.value = null; setup.value = null
    nextStatus.value = ''; activeForm.value = ''; reason.value = ''; reservation.value = null
    searched.value = ''; keyword.value = ''; statusFilter.value = ''; businessIndex.value = 0
  }
  if (!requireSession() || !actor) return
  // 同一员工从文件选择器返回时保留表单，核验期间暂停请求。
  access.value.checking = loadIdentity()
  const loaded = await access.value.checking
  if (version !== foregroundVersion || actor !== getSessionAccountId()) return
  access.value = salesPermissions(loaded && identity.value?.accountId === actor ? identity.value : null)
  if (!access.value.manage) { setup.value = null; nextStatus.value = ''; reason.value = ''; reservation.value = null }
  if (!access.value.read) {
    actorRevision++; busy.value = false; detail.value = null; items.value = []; total.value = 0; activeForm.value = ''
    error.value = identityError.value || '当前账号没有平台销售订单查看权限，请使用已授权的总部工作台'
    return
  }
  error.value = ''
  const id = detail.value?.id
  if (!id) return load(1)
  // 从微信文件选择器返回时保留同一订单的组件，只刷新权限与办理状态。
  try {
    const latest = await request(`${base}/${encodeURIComponent(id)}`)
    if (version !== foregroundVersion || actor !== getSessionAccountId() || detail.value?.id !== id) return
    if (detail.value.updatedAt !== latest.updatedAt) {
      detail.value = null
      nextStatus.value = ''; activeForm.value = ''; reason.value = ''; reservation.value = null
      return load(1)
    }
    detail.value = latest
    items.value = items.value.map(row => row.id === id ? latest : row)
  } catch (cause) {
    if (version !== foregroundVersion || actor !== getSessionAccountId() || detail.value?.id !== id) return
    access.value = salesPermissions(null)
    items.value = []; total.value = 0; detail.value = null; setup.value = null
    reservation.value = null; nextStatus.value = ''; activeForm.value = ''; reason.value = ''
    error.value = cause.message || '销售订单核验失败，请重新查询'
  }
})
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.detail,
.status-form {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}
</style>
