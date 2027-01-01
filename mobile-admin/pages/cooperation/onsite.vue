<template>
  <view class="screen direction-b-screen service-order-screen cooperation-screen">
    <view v-if="!enabled">合作商服务办理暂未开放</view>
    <template v-if="enabled">
      <view v-if="error" class="error">{{ error }}</view>
      <view v-if="selected" class="card">
        <view class="title">{{ stages[stage(selected)] }}</view>
        <view>{{ selected.serviceNo }} · {{ selected.externalOrderNo || '合作商订单号待核对' }}</view>
        <view>{{ selected.licensePlate }} · {{ selected.partnerName }} · {{ serviceNames(selected) }}</view>
        <view>执行门店：{{ selected.storeName }}</view>
        <view>租赁日期：{{ date(selected.expectedStartAt) }} 至 {{ date(selected.expectedEndAt) }}</view>
        <view>租客：{{ selected.contactName }} · {{ selected.contactPhone }}</view>
        <view v-if="vehicleHandling(selected)">{{ vehicleHandling(selected) }}</view>
        <view v-if="selected.parking">实际入场 {{ time(selected.parking.enteredAt) }}</view>
        <view v-if="selected.parking?.exitedAt">实际离场 {{ time(selected.parking.exitedAt) }}</view>
        <button v-if="nextAction(selected)" class="action action-primary primary" :disabled="busy" @tap="submit(selected, nextAction(selected))">{{ actions[nextAction(selected)] }}</button>
        <button v-if="parkingAction(selected)" :disabled="busy" @tap="submit(selected, parkingAction(selected))">{{ actions[parkingAction(selected)] }}</button>
        <view v-for="task in selected.tasks" :key="task.id">
          <view>{{ taskNames[task.action] }} · {{ statuses[task.acceptanceStatus || task.status] || '待签署' }}</view>
          <VehicleAcceptanceDraft :key="actor + task.id" :taskId="task.id" :directionBHandoff="true" @refreshed="refreshItem(selected.id)" />
        </view>
        <view v-if="selected.status === 'pending_intake' && selected.disposition === 'intake_to_store'">
          <view>请在车辆库补齐档案，保存后同时完成服务单。</view>
          <button class="action action-primary primary" :disabled="busy" @tap="openVehicleIntake(selected)">填写车辆入库资料</button>
        </view>
        <view v-if="selected.status === 'pending_partner_handover'">
          <view>车辆暂存在门店，实际交给合作商后确认。</view>
          <button class="action action-primary primary" :disabled="busy" @tap="handBackVehicle(selected)">确认已交接给合作商</button>
        </view>
        <button class="action service-order-secondary" size="mini" @tap="refreshItem(selected.id)">刷新签署及履约状态</button>
        <button class="action service-order-secondary" size="mini" @tap="backToList()">返回待办列表</button>
      </view>
      <template v-else-if="showReconciliation">
        <view class="title">本店分账查看</view>
        <view>订单完成后入账，退款按比例冲减。正式导出请使用电脑端结算总表。</view>
        <button @tap="showReconciliation = false">返回待办列表</button>
        <view v-for="row in reconciliation.orders" :key="row.id" class="card">
          <view>{{ row.orderNo }} · {{ row.vehicleName }} · {{ row.posted ? '已入账' : '待入账' }}</view>
          <view>可分润基数 {{ yuan(row.basisCents) }}</view>
          <view>门店服务费 {{ yuan(row.storeFeeCents) }}</view>
          <view v-if="row.remainingShareCents != null">门店剩余分润 {{ yuan(row.remainingShareCents) }}</view>
        </view>
        <view v-for="row in reconciliation.services" :key="row.id" class="card">
          <view>{{ row.serviceNo }} · {{ row.vehicleName }}</view>
          <view v-if="row.handoverAmountCents != null">取还费 {{ yuan(row.handoverAmountCents) }}</view>
          <view v-if="row.parking?.amountCents != null">停车费 {{ yuan(row.parking.amountCents) }}</view>
        </view>
        <button v-if="reconciliation.hasMore" :disabled="busy" @tap="loadReconciliation(reconciliation.page + 1)">加载更多</button>
      </template>
      <template v-else>
        <view class="title">合作商服务待办</view>
        <view class="filters">
          <button v-for="filter in filters" :key="filter.code" size="mini" :class="{ primary: filter.code === activeFilter }" :disabled="busy" @tap="changeFilter(filter.code)">{{ filter.label }}</button>
        </view>
        <button v-if="commissionEnabled" size="mini" :disabled="busy" @tap="loadReconciliation(1)">查看本店分账</button>
        <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="list(1)">刷新服务单</button>
        <view v-if="loaded && !items.length && !error">暂无该节点待办</view>
        <view v-for="item in items" :key="item.id" class="card">
          <view>{{ item.serviceNo }} · {{ stages[stage(item)] }}</view>
          <view>{{ item.externalOrderNo || '合作商订单号待核对' }}</view>
          <view>{{ item.licensePlate }} · {{ item.partnerName }} · {{ serviceNames(item) }}</view>
          <view>{{ date(item.expectedStartAt) }} 至 {{ date(item.expectedEndAt) }}</view>
          <view v-if="vehicleHandling(item)">{{ vehicleHandling(item) }}</view>
          <button v-if="item.status === 'pending_intake'" size="mini" :disabled="busy" @tap="openVehicleIntake(item)">填写车辆入库资料</button>
          <button v-else size="mini" :disabled="busy" @tap="selectedId = item.id">{{ item.status === 'completed' ? '查看记录' : '进入办理' }}</button>
        </view>
        <button v-if="hasMore" :disabled="busy" @tap="list(page + 1)">加载更多</button>
      </template>
    </template>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'

const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const stages = { pending: '待执行', in_progress: '执行中', pending_partner_handover: '待交接给合作商', completed: '已完成' }
const filters = Object.entries(stages).map(([code, label]) => ({ code, label }))
const activeFilter = ref('pending')
const selectedId = ref('')
const selected = computed(() => items.value.find(item => item.id === selectedId.value))
const showReconciliation = ref(false)
const reconciliation = ref({ orders: [], services: [], hasMore: false, page: 0 })
const base = '/ops/v1/cooperation/parking-services'
const statuses = {
  confirmed: '待现场执行', in_progress: '履约中', completed: '已完成',
  draft: '验收草稿', awaiting_signatures: '待双方签署', disputed: '异议待处理',
}
const actions = { entry: '确认车辆实际入场', exit: '确认车辆实际离场', pickup: '开始验车交车', return: '开始回收验车' }
const taskNames = {
  cooperation_intake: '入场接收', cooperation_exit: '离场交付',
  cooperation_pickup: '取车交付', cooperation_return: '还车接收',
}
const actor = ref('')
const items = ref([])
const busy = ref(false)
const loaded = ref(false)
const error = ref('')
const page = ref(0)
const hasMore = ref(false)
let revision = 0

function currentSession() {
  const accountId = actor.value
  const version = revision
  return () => !!accountId && accountId === getSessionAccountId() && revision === version
}

function clearList() {
  items.value = []
  selectedId.value = ''
  showReconciliation.value = false
  reconciliation.value = { orders: [], services: [], hasMore: false, page: 0 }
  hasMore.value = false
  loaded.value = false
  page.value = 0
}

function time(value) {
  if (!value) return '待核对'
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ')
}

function nextAction(item) {
  if (item.serviceMode === 'parking') {
    if (item.status === 'confirmed' && !item.parking) return 'entry'
    if (item.status === 'in_progress' && item.parking && !item.parking.exitedAt) return 'exit'
  }
  if (item.serviceMode === 'handover_pair' || item.serviceMode === 'combined') {
    if (item.status === 'confirmed' && !item.tasks.length) return 'pickup'
    if (item.status === 'in_progress' && item.tasks.some(t => t.action === 'cooperation_pickup' && t.status === 'completed')
      && !item.tasks.some(t => t.action === 'cooperation_return')
      && (item.serviceMode !== 'combined' || item.parking)) return 'return'
  }
  return ''
}

function stage(item) {
  if (item.status === 'confirmed') return 'pending'
  if (item.status === 'pending_intake') return 'in_progress'
  return item.status
}

function vehicleHandling(item) {
  if (item.disposition === 'intake_to_store') return '库外车 · 直接入库'
  if (item.disposition === 'return_to_partner') return '库外车 · 返回合作商'
  return item.vehicleCase === 'in_library' ? '库内车' : ''
}

function date(value) {
  return value ? time(value).slice(0, 10) : '待核对'
}

function serviceNames(item) {
  return item.services.map(service => service === 'parking' ? '停车' : '取还').filter((service, index, all) => all.indexOf(service) === index).join('、')
}

function parkingAction(item) {
  if (item.serviceMode !== 'combined' || item.status !== 'in_progress') return ''
  if (!item.parking && item.tasks.some(task => task.action === 'cooperation_pickup')) return 'entry'
  if (item.parking && !item.parking.exitedAt && item.tasks.some(task => task.action === 'cooperation_return')) return 'exit'
  return ''
}

function changeFilter(filter) {
  activeFilter.value = filter
  items.value = []
  page.value = 0
  hasMore.value = false
  loaded.value = false
  return list(1)
}

function yuan(cents) {
  return (cents / 100).toFixed(2) + ' 元'
}

async function loadReconciliation(nextPage) {
  if (busy.value || !enabled || !commissionEnabled || !requireSession()) return
  const current = currentSession()
  busy.value = true
  error.value = ''
  showReconciliation.value = true
  try {
    const data = await request('/ops/v1/cooperation/store-reconciliation', { data: { page: nextPage } })
    if (current()) reconciliation.value = { ...data,
      orders: nextPage === 1 ? data.orders : [...reconciliation.value.orders, ...data.orders],
      services: nextPage === 1 ? data.services : [...reconciliation.value.services, ...data.services]
    }
  } catch (cause) {
    if (current()) error.value = cause.message
  } finally {
    if (current()) busy.value = false
  }
}

function backToList() {
  const filter = selected.value ? stage(selected.value) : activeFilter.value
  selectedId.value = ''
  return changeFilter(filter)
}

function openVehicleIntake(item) {
  if (!enabled) return
  uni.navigateTo({ url: '/pages/vehicles/acceptance?scene=cooperation_service&sourceId=' + encodeURIComponent(item.id) + '&storeId=' + encodeURIComponent(item.storeId || '') + '&licensePlate=' + encodeURIComponent(item.licensePlate || '') })
}

async function handBackVehicle(item) {
  if (busy.value || !enabled || !requireSession()) return
  const current = currentSession()
  if (!current()) return
  busy.value = true
  error.value = ''
  try {
    const approved = await new Promise(resolve => uni.showModal({
      title: '确认交接给合作商', content: '请确认车辆已实际交给合作商。',
      success: result => resolve(result.confirm), fail: () => resolve(false)
    }))
    if (!approved || !current()) return
    const saved = await request(base + '/' + encodeURIComponent(item.id) + '/partner-handover', {
      method: 'POST', data: { expectedVersion: item.version, confirmedPhysicalHandover: true }
    })
    if (current()) replace(saved)
  } catch (cause) {
    if (current()) {
      if ([401, 403].includes(cause.statusCode)) clearList()
      else await refreshItem(item.id)
      error.value = cause.message
    }
  } finally {
    if (current()) busy.value = false
  }
}

async function list(nextPage) {
  if (!enabled || busy.value || !requireSession()) return
  const current = currentSession()
  if (!current()) return
  busy.value = true
  error.value = ''
  try {
    const result = await request(base, { data: { page: nextPage, stage: activeFilter.value, partnerApplication: 'true' } })
    if (!current()) return
    const indexed = new Map((nextPage === 1 ? [] : items.value).map(row => [row.id, row]))
    for (const row of result.items) indexed.set(row.id, row)
    items.value = [...indexed.values()]
    page.value = result.page
    hasMore.value = result.page * result.pageSize < result.total
    loaded.value = true
  } catch (cause) {
    if (!current()) return
    error.value = cause.message
    if ([401, 403].includes(cause.statusCode)) clearList()
  } finally {
    if (current()) busy.value = false
  }
}

function replace(saved) {
  items.value = items.value.map(row => row.id === saved.id && row.version <= saved.version ? saved : row)
}

async function refreshItem(id) {
  const current = currentSession()
  if (!current()) return
  try {
    const item = await request(base + '/' + encodeURIComponent(id))
    if (current()) replace(item)
  } catch (cause) {
    if (current()) {
      error.value = cause.message
      if ([401, 403].includes(cause.statusCode)) clearList()
    }
  }
}

async function submit(item, action) {
  if (!action || busy.value || !requireSession()) return
  const current = currentSession()
  if (!current()) return
  busy.value = true
  const movement = action === 'entry' || action === 'exit'
  try {
    const approved = await new Promise(resolve => uni.showModal({
      title: actions[action], content: movement ? '请核对车牌并确认车辆此刻实际进出场。系统将记录当前时间。' : '请核对车辆，并确认被授权的签署人已到场。',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!approved || !current()) return
    error.value = ''
    const key = 'cooperation:' + actor.value + ':' + item.id + ':' + action + ':' + item.version
    const requestId = uni.getStorageSync(key) || newOperationRequestId()
    uni.setStorageSync(key, requestId)
    const saved = await request(base + '/' + encodeURIComponent(item.id) + (movement ? '/movements' : '/handover-actions'), {
      method: 'POST', data: { action, expectedVersion: item.version, requestId,
        ...(movement ? { confirmedPhysicalMovement: true } : { confirmedOnSite: true }) },
    })
    uni.removeStorageSync(key)
    if (current()) replace(saved)
  } catch (cause) {
    if (!current()) return
    error.value = cause.message
    if ([401, 403].includes(cause.statusCode)) clearList()
    else await refreshItem(item.id)
  } finally {
    if (current()) busy.value = false
  }
}
onShow(() => {
  if (!enabled) return
  const current = getSessionAccountId()
  if (actor.value !== current) {
    revision++
    actor.value = current
    busy.value = false
    error.value = ''
    clearList()
  }
  if (selectedId.value) return refreshItem(selectedId.value)
  return list(1)
})
onUnload(() => { revision++ })
</script>

<style scoped src="../../styles/service-work-orders-direction-b.css"></style>
<style scoped>
.cooperation-screen { background: #fff8f0; color: #2d2d2d; }
.title { margin: 12px 0; font-weight: 700; color: #055e6b; }
.card { line-height: 1.7; }
.primary { background: #ff8a1f; color: #2d2d2d; }
.primary:not([disabled]):hover,
.primary:not([disabled]):active,
.primary.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
.error { color: #c93535; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
