<template>
  <view class="screen direction-b-screen handoff-screen">
    <image class="direction-b-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action" :disabled="busy || refreshing" @tap="load">重试</button>
    <view v-if="handoff && !verified" class="card">{{ refreshing ? '正在核验交接记录' : '交接暂不可办理，重试成功后可继续填写。' }}</view>
    <view v-if="handoff" v-show="verified" class="card">
      <view class="title">{{ handoff.action === 'pickup' ? '交车' : '收车' }}</view>
      <view class="handoff-meta">
        <text>{{ handoff.taskNo }}</text>
        <text class="status-pill" :class="handoffStatusClass">{{ status }}</text>
      </view>
      <view v-if="handoff.disputeReason" class="error">争议说明：{{ handoff.disputeReason }}</view>
      <button v-if="handoff.editable && handoff.taskStatus === 'pending'" class="action action-primary" :disabled="busy" @tap="start">开始办理</button>
      <view v-if="handoff.completion">
        <view>办理结果：已完成</view>
        <view>实际办理人：{{ handoff.completion.operatorName || '暂无记录' }}</view>
        <view>完成时间：{{ formatTime(handoff.completion.completedAt) }}</view>
        <button class="action" @tap="returnToWorkbench">返回工作台</button>
      </view>
      <button v-if="handoff.action === 'return' && handoff.canReportIncident" class="action" @tap="openIncident(handoff.orderId)">上报异常</button>
      <button v-if="handoff.orderId" class="action" @tap="openOrder">查看订单</button>
    </view>
    <view v-show="verified"><VehicleAcceptanceDraft v-if="handoff && handoff.taskStatus !== 'pending'" :key="actor + handoff.taskId" :taskId="handoff.taskId" :orderId="handoff.orderId" :autoOpen="true" :directionBHandoff="true" @refreshed="applyAcceptanceProgress" /></view>
    <view v-show="verified" v-if="handoff?.action === 'return'" class="card">
      <view class="section-title">故障与事故进度</view>
      <view v-if="incidentError" class="error">{{ incidentError }}</view>
      <button v-if="incidentError" class="action" @tap="loadIncidents">重试</button>
      <view v-else-if="incidents && !incidents.length">暂无异常记录</view>
      <view v-for="incident in incidents || []" :key="incident.id">
        {{ incidentTypes[incident.reportType] || '异常' }} · {{ incident.reportNo }} · {{ incidentStatuses[incident.status] || '状态待核查' }}
      </view>
    </view>
    <view v-show="verified" v-if="handoff?.pickupChecks" class="card">
      <view class="section-title">交车条件</view>
      <view>库存：{{ handoff.pickupChecks.inventoryReady ? '已确认' : '待取车门店确认' }}</view>
      <view>租金：{{ handoff.pickupChecks.rentalReady ? '已到账' : '待支付或核查' }}</view>
      <view v-for="guarantee in handoff.pickupChecks.guarantees" :key="guarantee.type">
        {{ guarantee.type === 'rental_deposit' ? '车辆保证金' : '违章保证金' }}：{{ guarantee.configured ? (guarantee.ready ? '已满足' : '待足额支付') : '待核查订单配置' }}
      </view>
      <view>验车：{{ handoff.record ? status : '待录入验收资料' }}</view>
    </view>
    <view v-show="verified" v-if="handoff?.action === 'pickup'" class="card">
      <view class="section-title">租赁合同</view>
      <view v-if="contractError" class="error">{{ contractError }}</view>
      <view v-if="contractsLoaded && !contract">暂无有效合同</view>
      <view v-if="contract">{{ contract.title }} · {{ contractLabels[contract.status] || '状态待核查' }}</view>
      <button class="action" :disabled="contractBusy" @tap="loadContracts">刷新合同</button>
      <button v-if="canSendContract" class="action" :disabled="contractBusy" @tap="sendContract">发起租赁合同</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { incidentTypes, incidentStatuses } from '../../utils/incident-labels.js'

const actor = ref('')
const verified = ref(false), refreshing = ref(false)
let readVersion = 0, contractVersion = 0
const handoff = ref(null)
const incidents = ref(null)
const incidentError = ref('')
const error = ref('')
const busy = ref(false)
const contract = ref(null)
const contractsLoaded = ref(false)
const contractBusy = ref(false)
const contractError = ref('')
const contractLabels = {
  draft: '待发起', sending: '发起中', uncertain: '待核查', pending: '等待客户签署',
  signed: '已签署', preserved: '已归档', refused: '已拒签', voided: '已作废', superseded: '已被替代',
}
const canSendContract = computed(() => contractsLoaded.value && !contractError.value && handoff.value?.orderStatus === 'ready' &&
  ['pending', 'accepted', 'in_progress'].includes(handoff.value.taskStatus) &&
  (!contract.value || ['draft', 'voided', 'superseded'].includes(contract.value.status)))
const labels = { draft: '验收待确认', awaiting_signatures: '等待签署', completed: '已完成', disputed: '有争议' }
const status = computed(() => {
  const recordStatus = handoff.value?.record?.status
  if (recordStatus) return labels[recordStatus] || '验收状态待核查'
  if (!handoff.value?.editable) return '当前不可办理'
  return handoff.value.taskStatus === 'in_progress' ? '办理中' : '待办理'
})
const handoffStatusClass = computed(() => {
  const recordStatus = handoff.value?.record?.status
  if (recordStatus === 'disputed') return 'status-danger'
  if (recordStatus === 'completed') return 'status-success'
  if (handoff.value?.taskStatus === 'pending') return 'status-pending'
  return ''
})
let taskId = ''

function openIncident(id) {
  uni.navigateTo({ url: '/pages/orders/incident?orderId=' + encodeURIComponent(id) })
}

function clearRecord() {
  contractVersion++; contractBusy.value = false
  handoff.value = null; incidents.value = null; contract.value = null; contractsLoaded.value = false
  incidentError.value = ''; contractError.value = ''
}
async function load() {
  const version = ++readVersion
  const owner = getSessionAccountId()
  const current = () => version === readVersion && owner === getSessionAccountId()
  verified.value = false
  refreshing.value = false
  if (!requireSession() || !owner) { clearRecord(); return }
  if (!taskId) { clearRecord(); error.value = '缺少交接记录编号'; return }
  error.value = ''
  refreshing.value = true
  try {
    const latest = await request(`/ops/v1/tasks/${taskId}/acceptance`)
    if (!current()) return
    handoff.value = latest
    verified.value = true
    if (latest.action === 'pickup') await loadContracts()
    if (latest.action === 'return') await loadIncidents()
  } catch (cause) {
    if (!current()) return
    if (cause.statusCode && cause.statusCode < 500) clearRecord()
    error.value = cause.statusCode === 503 ? '车辆交接服务暂不可用，请稍后重试' : cause.message || '交接记录加载失败，请重试'
  } finally {
    if (current()) refreshing.value = false
  }
}
async function loadIncidents() {
  const version = readVersion
  const orderId = handoff.value?.orderId
  if (!orderId) return
  incidentError.value = ''
  incidents.value = null
  try {
    const order = await request('/ops/v1/rental-orders/' + encodeURIComponent(orderId))
    if (version === readVersion && handoff.value?.orderId === orderId) incidents.value = order.incidentReports ?? []
  } catch (cause) {
    if (version === readVersion) incidentError.value = cause.message
  }
}

function applyAcceptanceProgress(data) {
  if (handoff.value?.taskId === data.taskId) handoff.value = data
}

async function loadContracts() {
  if (!verified.value || !taskId || contractBusy.value) return
  const version = ++contractVersion
  contractBusy.value = true
  contractError.value = ''
  try {
    const rows = await request(`/ops/v1/tasks/${taskId}/electronic-contracts`)
    if (version !== contractVersion) return
    contract.value = rows[0] ?? null
    contractsLoaded.value = true
  } catch (cause) {
    if (version === contractVersion) contractError.value = cause.message
  } finally {
    if (version === contractVersion) contractBusy.value = false
  }
}

async function sendContract() {
  if (!verified.value || contractBusy.value || !canSendContract.value) return
  const version = ++contractVersion
  contractBusy.value = true
  try {
    const result = await request(`/ops/v1/tasks/${taskId}/electronic-contracts`, { method: 'POST', data: { send: true } })
    if (version === contractVersion) contract.value = result
  } catch (cause) {
    if (version === contractVersion) contractError.value = cause.message
  } finally {
    if (version === contractVersion) contractBusy.value = false
  }
}

async function start() {
  if (!verified.value || busy.value || !handoff.value?.editable) return
  busy.value = true
  error.value = ''
  try {
    await request(`/ops/v1/tasks/${taskId}/status`, { method: 'PUT', data: { status: 'in_progress' } })
    await load()
  } catch (cause) {
    error.value = cause.message
  } finally {
    busy.value = false
  }
}

function formatTime(value) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return '暂无记录'
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}

function returnToWorkbench() {
  uni.switchTab({ url: '/pages/workbench/index' })
}

function openOrder() {
  uni.redirectTo({ url: '/pages/orders/detail?id=' + encodeURIComponent(handoff.value.orderId) })
}

onUnload(() => { readVersion++; contractVersion++; verified.value = false })
onLoad(options => {
  taskId = typeof options?.id === 'string' ? encodeURIComponent(options.id) : ''
})

onShow(() => {
  const current = getSessionAccountId()
  if (actor.value !== current) {
    actor.value = current
    clearRecord()
  }
  return load()
})
</script>

<style scoped>
.handoff-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 12rpx;
  color: var(--dd-nav);
}
.handoff-screen .action { margin-top: 12rpx; }
.handoff-screen > .action { margin-bottom: 24rpx; }
</style>
