<template>
  <view class="screen cooperation-screen">
    <view class="card notice">这是已确认的页面结构，生产开关保持关闭，不能当成现网已开放办理。</view>
    <template v-if="enabled">
      <view v-if="error" class="error">{{ error }}</view>
      <view v-if="selected" class="card">
        <view class="title">{{ stages[stage(selected)] }}</view>
        <view>{{ selected.serviceNo }} · {{ selected.externalOrderNo || selected.platformOrderNo || '订单号待核对' }}</view>
        <view>{{ selected.licensePlate }} · {{ selected.partnerName }} · {{ serviceNames(selected) }}</view>
        <view>{{ time(selected.expectedStartAt) }} 至 {{ time(selected.expectedEndAt) }}</view>
        <view v-if="selected.parking">实际入场 {{ time(selected.parking.enteredAt) }}</view>
        <view v-if="selected.parking?.exitedAt">实际离场 {{ time(selected.parking.exitedAt) }}</view>
        <button v-if="nextAction(selected)" class="primary" :disabled="busy" @tap="submit(selected, nextAction(selected))">{{ actions[nextAction(selected)] }}</button>
        <button v-if="parkingAction(selected)" :disabled="busy" @tap="submit(selected, parkingAction(selected))">{{ actions[parkingAction(selected)] }}</button>
        <view v-for="task in visibleTasks(selected)" :key="task.id">
          <view>{{ taskNames[task.action] }} · {{ statuses[task.acceptanceStatus || task.status] || '待签署' }}</view>
          <VehicleAcceptanceDraft :key="actor + task.id" :task-id="task.id" @refreshed="refreshItem(selected.id)" />
        </view>
        <view v-if="stage(selected) === 'storage'">
          <view>核对车辆已回到车辆库并结束代交接在场后，选择车辆接下来怎么用。</view>
          <radio-group @change="disposition = $event.detail.value">
            <label><radio value="relist" :checked="disposition === 'relist'" />再上架</label>
            <label><radio value="standby" :checked="disposition === 'standby'" />待命</label>
          </radio-group>
          <button class="primary" :disabled="busy || !disposition" @tap="storeVehicle(selected)">确认入库</button>
        </view>
        <button size="mini" @tap="refreshItem(selected.id)">刷新签署及履约状态</button>
        <button size="mini" @tap="selectedId = ''; disposition = ''">返回待办列表</button>
      </view>
      <template v-else-if="showReconciliation">
        <view class="title">本店分账查看</view>
        <view>订单完成后入账，退款按比例冲减。正式导出请使用电脑端结算总表。</view>
        <button @tap="showReconciliation = false">返回交接任务</button>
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
        <view class="title">服务商交接</view>
        <view class="filters">
          <button v-for="filter in filters" :key="filter.code" size="mini" :class="{ primary: filter.code === activeFilter }" :disabled="busy" @tap="changeFilter(filter.code)">{{ filter.label }}</button>
        </view>
        <button v-if="commissionEnabled" size="mini" :disabled="busy" @tap="loadReconciliation(1)">查看本店分账</button>
        <button size="mini" :disabled="busy" @tap="list(1)">刷新服务单</button>
        <view v-if="loaded && !items.length && !error">暂无该节点待办</view>
        <view v-for="item in items" :key="item.id" class="card">
          <view>{{ item.serviceNo }} · {{ stage(item) === 'return' && Date.parse(item.expectedEndAt) > Date.now() ? '租期中' : stages[stage(item)] }}</view>
          <view>{{ item.externalOrderNo || item.platformOrderNo || '订单号待核对' }}</view>
          <view>{{ item.licensePlate }} · {{ item.partnerName }} · {{ serviceNames(item) }}</view>
          <view>{{ time(item.expectedStartAt) }} 至 {{ time(item.expectedEndAt) }}</view>
          <button size="mini" :disabled="busy" @tap="selectedId = item.id">{{ item.status === 'completed' ? '查看记录' : '进入办理' }}</button>
        </view>
        <button v-if="hasMore" :disabled="busy" @tap="list(page + 1)">加载更多</button>
      </template>
    </template>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'

const enabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const filters = [
  { code: 'pickup', label: '待交车' }, { code: 'return', label: '待回收' },
  { code: 'storage', label: '待入库' }, { code: 'completed', label: '已完成' }
]
const stages = { pickup: '验车交车', return: '回收验车', storage: '入库、再上架或待命', completed: '已完成' }
const activeFilter = ref('pickup')
let linkedServiceId = ''
const selectedId = ref('')
const disposition = ref('')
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
  disposition.value = ''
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
  if (item.status === 'completed') return 'completed'
  if (item.status === 'awaiting_storage') return 'storage'
  if (item.tasks.some(task => ['cooperation_pickup', 'cooperation_intake'].includes(task.action) && task.status === 'completed')) return 'return'
  return 'pickup'
}

function serviceNames(item) {
  return item.services.map(service => service === 'parking' ? '停车' : '取还').filter((service, index, all) => all.indexOf(service) === index).join('、')
}

function visibleTasks(item) {
  const currentStage = stage(item)
  if (currentStage === 'pickup') return item.tasks.filter(task => ['cooperation_pickup', 'cooperation_intake'].includes(task.action))
  if (currentStage === 'return') return item.tasks.filter(task => ['cooperation_return', 'cooperation_exit'].includes(task.action))
  return item.tasks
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

async function storeVehicle(item) {
  if (!disposition.value || busy.value || !enabled || !requireSession()) return
  const current = currentSession()
  busy.value = true
  error.value = ''
  const selection = disposition.value
  try {
    const approved = await new Promise(resolve => uni.showModal({
      title: '确认入库', content: '请确认该车已回到车辆库，现场记录已核对。',
      success: result => resolve(result.confirm), fail: () => resolve(false)
    }))
    if (!approved || !current()) return
    const saved = await request(base + '/' + encodeURIComponent(item.id) + '/storage', {
      method: 'POST', data: { expectedVersion: item.version, disposition: selection, confirmedInStorage: true }
    })
    if (!current()) return
    replace(saved)
    selectedId.value = ''
    disposition.value = ''
    items.value = items.value.filter(row => stage(row) === activeFilter.value)
    if (selection === 'relist') {
      uni.navigateTo({
        url: '/pages/vehicles/calendar?vehicleId=' + encodeURIComponent(saved.vehicleId),
        fail: () => uni.showToast({ title: '已再上架，请到车辆使用日历查看档期', icon: 'none' })
      })
    }
  } catch (cause) {
    if (current()) error.value = cause.message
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
    const result = await request(base, { data: { page: nextPage, stage: activeFilter.value } })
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
    if (current()) {
      const old = items.value.find(row => row.id === id)
      replace(item)
      if (old && stage(old) === 'pickup' && stage(item) === 'return') {
        selectedId.value = ''
        disposition.value = ''
        await changeFilter('return')
      } else if (stage(item) === 'completed' && activeFilter.value !== 'completed') {
        selectedId.value = ''
        items.value = items.value.filter(row => stage(row) === activeFilter.value)
        await list(1)
      }
    }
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
async function openLinkedService(id) {
  if (!requireSession(id)) return
  const current = currentSession()
  try {
    const item = await request(base + '/' + encodeURIComponent(id))
    if (!current()) return
    await changeFilter(stage(item))
    if (!current()) return
    if (!items.value.some(row => row.id === id)) items.value.unshift(item)
    selectedId.value = id
  } catch (cause) {
    if (current()) error.value = cause.message
  }
}

onLoad(options => {
  if (typeof options?.serviceId === 'string' && /^[a-z\d_-]{1,120}$/i.test(options.serviceId)) {
    linkedServiceId = options.serviceId
  }
})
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
  if (linkedServiceId) {
    const id = linkedServiceId
    linkedServiceId = ''
    return openLinkedService(id)
  }
  if (selectedId.value) return refreshItem(selectedId.value)
  return list(1)
})
onUnload(() => { revision++ })
</script>

<style scoped>
.cooperation-screen { background: #fff8f0; color: #2d2d2d; }
.title { margin: 12px 0; font-weight: 700; color: #055e6b; }
.notice, .card { line-height: 1.7; }
.primary { background: #ff8a1f; color: #2d2d2d; }
.error { color: #c93535; }
.filters { display: flex; flex-wrap: wrap; gap: 8px; }
radio-group { display: flex; gap: 16px; margin: 10px 0; }
</style>
