<template>
  <view class="screen direction-b-screen order-detail-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action" @tap="load">重试</button>
    <view v-if="order">
      <view class="order-heading">
        <view class="title">{{ order.orderNo }}</view>
        <view class="status-pill">{{ order.statusName }}</view>
      </view>
      <view class="card" v-if="workflow">
        <view class="support">当前办理节点</view>
        <view class="section-title">{{ workflow.title }}</view>
        <view v-if="workflow.task">{{ workflow.task.taskType === 'pickup' ? order.pickupStore.name : order.returnStore.name }} · {{ formatTime(workflow.task.taskType === 'pickup' ? order.pickupTime : order.returnTime) }}</view>
        <button v-if="workflow.task?.canOpen" class="action action-primary" @tap="openHandoff(workflow.task.id)">{{ handoffAction(workflow.task) }}</button>
        <view v-else-if="workflow.task" class="support">请由对应门店办理</view>
        <view class="handoff-timeline" aria-label="履约时间线">
          <text v-for="(node, index) in timeline" :key="node" :class="{ reached: index <= workflow.index }">{{ node }}</text>
        </view>
      </view>
      <view v-if="workflow?.task?.taskType === 'pickup' && order.pickupChecks" class="card">
        <view class="section-title">交车条件</view>
        <view>库存确认 · {{ order.pickupChecks.inventoryReady ? '已确认' : '待确认' }}</view>
        <view>租金到账 · {{ order.pickupChecks.rentalReady ? '已到账' : '待核对' }}</view>
        <view v-for="item in order.pickupChecks.guarantees" :key="item.type">{{ item.type === 'rental_deposit' ? '车辆保证金' : '违章保证金' }} · {{ item.configured ? (item.ready ? '已满足' : '待足额支付') : '配置待核实' }}</view>
        <view>租赁合同 · {{ contractStatuses[order.pickupChecks.contractStatus] || (order.pickupChecks.contractStatus ? '状态待核查' : '尚未发起') }}</view>
      </view>
      <view v-if="workflow?.task?.taskType === 'return'" class="card">
        <view class="section-title">还车准备</view>
        <view>交车单 · {{ workflow.pickupSigned ? '已双签' : '待核实交车记录' }}</view>
        <view>当前交付车辆 · {{ order.vehicle.name }} · {{ order.vehicle.licensePlate || '车牌待核实' }}</view>
        <view>还车门店权限 · {{ workflow.task.canOpen ? '本店可办理' : '请由还车门店办理' }}</view>
      </view>
      <view v-if="order.handoffs?.length" class="card">
        <view class="section-title">交接记录</view>
        <view v-for="handoff in order.handoffs" :key="handoff.id" :id="`handoff-${handoff.id}`" class="handoff-card">
          <view>{{ handoff.taskType === 'pickup' ? '交车' : '还车' }}验收单 · {{ handoff.statusName }}<text v-if="handoff.acceptance"> · 版本 {{ handoff.acceptance.version }}</text></view>
          <button v-if="handoff.canOpen && handoff.status !== 'cancelled'" class="action" @tap="openHandoff(handoff.id)">{{ handoffAction(handoff) }}</button><text v-else-if="!handoff.canOpen">请由对应门店办理</text>
        </view>
      </view>
      <view class="card">
        <view class="section-title">订单与车辆</view>
        <image v-if="order.vehicle.image" :src="order.vehicle.image" mode="aspectFit" class="order-vehicle-image" />
        <view v-if="order.vehicle.vin">车架号：{{ order.vehicle.vin }}</view>
        <view v-if="order.renterNameMasked">承租人：{{ order.renterNameMasked }}</view>
        <view v-if="order.amounts && order.amounts.rentalCents != null">租金 ¥{{ (order.amounts.rentalCents / 100).toFixed(2) }}</view>
        <view v-if="order.amounts">订单应付 ¥{{ (order.amounts.payableCents / 100).toFixed(2) }} · 增值服务 ¥{{ (order.amounts.serviceFeeCents / 100).toFixed(2) }} · 订单净实收 ¥{{ (order.amounts.netPaidCents / 100).toFixed(2) }}</view>
        <view>{{ order.vehicle.name }} · {{ order.vehicle.licensePlate || '车牌待登记' }}</view>
        <view>车辆状态：{{ vehicleStatuses[order.vehicle.status] || '状态待核查' }}</view>
        <view v-if="order.canRegisterVehiclePlate">
          <input v-model="plateDraft" maxlength="20" placeholder="请输入当前交付车辆的车牌号" :disabled="plateBusy" />
          <button class="action" :disabled="plateBusy" @tap="registerPlate">补录车牌</button>
        </view>
        <view v-if="plateError" class="error">{{ plateError }}</view>
        <view>取车门店：{{ order.pickupStore.name }} · {{ formatTime(order.pickupTime) }}</view>
        <view>还车门店：{{ order.returnStore.name }} · {{ formatTime(order.returnTime) }}</view>
        <view>客户手机号：{{ order.contactPhoneMasked || '暂无' }}</view>
        <button v-if="order.canCallCustomer" class="action" :disabled="callBusy" @tap="callCustomer">联系客户</button>
        <view v-if="callError" class="error">{{ callError }}</view>
      </view>
      <view v-if="order.canReviewInventory" class="card">
        <view class="section-title">库存确认</view>
        <input v-model="inventoryReason" maxlength="300" placeholder="填写原因，驳回时必填" />
        <button class="action action-primary" :disabled="inventoryBusy" @tap="reviewInventory('approve')">确认有库存</button>
        <button class="action action-danger" :disabled="inventoryBusy" @tap="reviewInventory('reject')">驳回库存确认</button>
        <view v-if="inventoryMessage">{{ inventoryMessage }}</view>
      </view>
      <view v-if="order.canChangeDeliveryVehicle" class="card">
        <view class="section-title">{{ order.status === 'in_use' ? '租期中换车' : '交车前换车' }}</view>
        <button class="action" :disabled="swapBusy" @tap="loadCandidates">查询可选车辆</button>
        <picker v-if="candidates.length" :range="candidates" range-key="label" :disabled="swapBusy" @change="chooseVehicle">
          <view>{{ selectedVehicle?.label || '请选择车辆' }}</view>
        </picker>
        <input v-if="selectedVehicle" v-model="swapReason" maxlength="300" placeholder="请输入换车原因" />
        <button v-if="selectedVehicle && order.status === 'in_use'" class="action action-primary" :disabled="swapBusy" @tap="confirmVehicle">确认实际换车交接</button>
        <button v-else-if="selectedVehicle" class="action" :disabled="swapBusy" @tap="quoteVehicle">计算差价</button>
        <view v-if="quote">
          <view>原应付 ¥{{ quote.oldAmount }} · 新应付 ¥{{ quote.newAmount }}</view>
          <view>待补 ¥{{ quote.topUpAmount }} · 待退 ¥{{ quote.refundAmount }}</view>
          <button class="action action-primary" :disabled="swapBusy" @tap="confirmVehicle">确认换车</button>
        </view>
        <view v-if="swapMessage">{{ swapMessage }}</view>
      </view>
      <view v-if="order.additionalCharges" class="card">
        <view class="section-title">附加费用</view>
        <view v-if="order.canCreateDeliveryCharge">
          <button class="action" :disabled="chargeBusy" @tap="loadChargeOptions">选择费用项目</button>
          <picker v-if="chargeOptions.length" :range="chargeOptions" range-key="label" :disabled="chargeBusy" @change="selectChargeOption">
            <view>{{ selectedCharge?.label || '请选择收费项目' }}</view>
          </picker>
          <view v-if="selectedCharge">
            <input v-if="selectedCharge.pricingUnit !== 'per_order'" v-model="chargeQuantity" type="number" placeholder="请输入数量" />
            <view>预计费用：¥{{ (selectedCharge.amountCents * (Number(chargeQuantity) || 0) / 100).toFixed(2) }}</view>
            <button class="action action-primary" :disabled="chargeBusy" @tap="createDeliveryCharge">提交给客户确认</button>
          </view>
        </view>
        <view v-if="chargeError" class="error">{{ chargeError }}</view>
        <view v-if="!order.additionalCharges.length">暂无附加费用</view>
        <view v-for="charge in order.additionalCharges" :key="charge.id">
          <view>{{ charge.reason }}</view>
          <view>¥{{ (charge.amount / 100).toFixed(2) }} · {{ chargeStatuses[charge.status] || '状态待核查' }}</view>
          <button v-if="charge.canCancel" class="action action-danger" :disabled="chargeBusy" @tap="cancelCharge(charge)">撤销费用</button>
        </view>
      </view>
      <view v-if="order.refundSummary" class="card">
        <view class="section-title">退款进度</view>
        <view v-if="order.refundSummary.latestStatus">
          <view>最近一笔：{{ refundStatuses[order.refundSummary.latestStatus] || '状态待核查' }}</view>
          <view>退款总额：¥{{ order.refundSummary.totalAmount.toFixed(2) }}</view>
          <view>已退：¥{{ order.refundSummary.succeededAmount.toFixed(2) }}</view>
          <view>处理中：¥{{ order.refundSummary.processingAmount.toFixed(2) }}</view>
        </view>
        <view v-else>暂无退款记录</view>
      </view>
      <view v-if="order.renewals" class="card">
        <view class="section-title">续租申请</view>
        <view v-if="!order.renewals.length">暂无续租申请</view>
        <view v-for="renewal in order.renewals" :key="renewal.id">
          <view>{{ renewal.extensionNo }} · {{ renewalStatuses[renewal.status] || '状态待核查' }}</view>
          <view>还车时间：{{ formatTime(renewal.originalReturnTime) }} → {{ formatTime(renewal.newReturnTime) }}</view>
          <view>续租 {{ renewal.requestedDays }} 天 · ¥{{ renewal.totalAmount.toFixed(2) }}</view>
          <template v-if="order.canReviewRenewals && ['pending', 'submitted'].includes(renewal.status)">
            <button class="action" :disabled="renewalBusy" @tap="reviewRenewal(renewal.id, 'approve')">通过</button>
            <button class="action action-danger" :disabled="renewalBusy" @tap="reviewRenewal(renewal.id, 'reject')">驳回</button>
          </template>
        </view>
        <view v-if="renewalError" class="error">{{ renewalError }}</view>
      </view>
      <view class="card">
        <view class="section-title">故障与事故进度</view>
        <button v-if="order.canReportIncident" class="action" @tap="openIncident(order.id)">上报异常</button>
        <view v-if="!order.incidentReports?.length">暂无异常记录</view>
        <view v-for="incident in order.incidentReports" :id="'incident-' + incident.id" :key="incident.id">
          <view>{{ incidentTypes[incident.reportType] || '异常' }} · {{ incident.reportNo }}</view>
          <view>{{ incidentStatuses[incident.status] || '状态待核查' }}</view>
          <template v-if="order.canManageIncidentResolutions">
            <view v-for="resolution in incident.resolutions" :key="resolution.id">
              <view>{{ resolution.resolutionNo }} · {{ resolutionStatuses[resolution.status] || '状态待核查' }}</view>
              <view>确认责任金额：¥{{ (resolution.approvedClaimAmount || resolution.claimAmount).toFixed(2) }}</view>
              <view>保证金抵扣金额：¥{{ resolution.deductGuaranteeAmount.toFixed(2) }}{{ resolution.hasIssuedTopUp ? ' · 已发起补款' : '' }}</view>
              <view v-if="resolution.requiresPcSettlement">该方案含赔付，请在 PC 管理端处理</view>
              <template v-else-if="!resolution.hasIssuedTopUp && ['draft', 'confirmed'].includes(resolution.status)">
                <button v-if="resolution.status === 'draft'" class="action" :disabled="resolutionBusy" @tap="updateResolution(resolution.id, 'confirmed')">确认金额</button>
                <button v-else class="action" :disabled="resolutionBusy" @tap="updateResolution(resolution.id, 'settled')">执行结算</button>
                <button class="action action-danger" :disabled="resolutionBusy" @tap="updateResolution(resolution.id, 'cancelled')">取消方案</button>
              </template>
              <button v-if="canInitiateIncidentAgreement(incident, resolution)" class="action" :disabled="resolutionBusy" @tap="initiateIncidentAgreement(incident, resolution)">发起异常协议</button>
            </view>
            <IncidentResolutionForm v-if="!incident.resolutions?.some(item => item.status !== 'cancelled')" :incident-id="incident.id" @saved="load" />
          </template>
        </view>
        <view v-if="resolutionError" class="error">{{ resolutionError }}</view>
      </view>

    </view>
  </view>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { incidentTypes, incidentStatuses } from '../../utils/incident-labels.js'
import IncidentResolutionForm from '../../components/IncidentResolutionForm.vue'

const chargeBusy = ref(false)
const chargeError = ref('')
const chargeOptions = ref([])
const selectedCharge = ref(null)
const chargeQuantity = ref('1')
import { chargeStatuses } from '../../utils/rental-charge-status.mjs'
const vehicleStatuses = {
  available: '可租',
  locked: '锁定待交付',
  in_use: '订单使用中',
  maintenance: '维修维保',
  cleaning: '整备清洁',
  offline: '暂停下线',
  retired: '正式退役',
  rented: '订单使用中',
  inactive: '暂停下线',
  pending: '待启用'
}
const refundStatuses = { pending: '待处理', approved: '已审核', processing: '退款处理中', succeeded: '退款成功', failed: '退款失败', rejected: '已驳回', cancelled: '已取消' }
const timeline = ['订单确认', '交车验收', '租赁使用', '还车验收', '结算归档']
const contractStatuses = { draft: '待发起', sending: '发起中', uncertain: '待核查', pending: '等待客户签署', signed: '已签署', preserved: '已归档', refused: '已拒签', voided: '已作废', superseded: '已被替代' }
const workflow = ref(null)
function handoffAction(task) {
  if (task.status === 'completed') return task.acceptance?.status === 'completed' ? '查看已签验收单' : '查看交接记录'
  if (task.acceptance?.status === 'disputed') return '处理签署异议'
  if (task.acceptance?.status === 'awaiting_signatures') return '查看并办理签署'
  if (task.acceptance?.status === 'draft' || task.status === 'in_progress') return '继续办理验收'
  return task.taskType === 'pickup' ? '办理交车' : '办理还车'
}
function orderWorkflow(detail) {
  const records = detail.handoffs || []
  if (['cancelled', 'refunded'].includes(detail.status)) return { title: detail.statusName, index: -1 }
  if (detail.status === 'completed') return { title: '结算归档', index: 4 }
  const open = records.filter(task => ['pending', 'accepted', 'in_progress'].includes(task.status))
  const task = open.find(task => task.taskType === (detail.status === 'in_use' ? 'return' : 'pickup'))
  if (task) return { title: task.taskType === 'pickup' ? '交车验收' : '还车验收', index: task.taskType === 'pickup' ? 1 : 3, task,
    pickupSigned: records.some(prior => prior.taskType === 'pickup' && prior.acceptance?.status === 'completed') }
  return detail.status === 'in_use' ? { title: '租赁使用', index: 2 } : { title: detail.statusName, index: 0 }
}
const order = ref(null)
const plateDraft = ref('')
const plateError = ref('')
const plateBusy = ref(false)
const resolutionBusy = ref(false)
const resolutionError = ref('')
const resolutionStatuses = { draft: '待确认', confirmed: '已确认', settled: '已结算', cancelled: '已取消' }

function canInitiateIncidentAgreement(incident, resolution) {
  return !!order.value?.canManageIncidentResolutions && ['in_use', 'suspended'].includes(order.value.status)
    && !!incident.followUpTaskId && incident.canHandleFollowUpTask
    && incident.resolutions[0]?.id === resolution.id
    && resolution.status === 'confirmed' && !resolution.agreementSignedAt && !resolution.hasIssuedTopUp
}

async function initiateIncidentAgreement(incident, resolution) {
  if (resolutionBusy.value || !canInitiateIncidentAgreement(incident, resolution)) return
  resolutionBusy.value = true
  resolutionError.value = ''
  const version = refreshVersion
  try {
    const confirmed = await new Promise(resolve => uni.showModal({
      title: '发起异常协议',
      content: '确认向客户发起异常协议签署？',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirmed || !isCurrentDetail(version)) return
    await request(`/ops/v1/tasks/${encodeURIComponent(incident.followUpTaskId)}/incident-agreement`, {
      method: 'POST', data: { send: true }, showPermissionAndNotFoundMessages: true,
    })
    if (isCurrentDetail(version)) await load()
  } catch (cause) {
    if (isCurrentDetail(version)) resolutionError.value = cause.message
  } finally {
    resolutionBusy.value = false
  }
}

async function updateResolution(id, status) {
  if (resolutionBusy.value) return
  resolutionBusy.value = true
  resolutionError.value = ''
  try {
    const title = { confirmed: '确认金额', settled: '执行结算', cancelled: '取消方案' }[status]
    const version = refreshVersion
    const confirmation = await new Promise(resolve => uni.showModal({
      title, content: status === 'settled' ? '系统将按已确认的金额执行保证金抵扣，余额不足时按现有规则生成补款。' : `确认${title}？`,
      success: resolve, fail: () => resolve({ confirm: false }),
    }))
    if (!confirmation.confirm || !isCurrentDetail(version)) return
    await request(`/ops/v1/orders/incidents/resolutions/${encodeURIComponent(id)}/status`, { method: 'PATCH', data: { status } })
    await load()
  } catch (cause) {
    resolutionError.value = cause.message
  } finally {
    resolutionBusy.value = false
  }
}
const renewalBusy = ref(false)
const renewalError = ref('')
const renewalStatuses = { pending: '待审核', submitted: '待审核', pending_payment: '待客户付款', rejected: '已驳回', paid: '已支付', completed: '已完成', expired: '已超时', cancelled: '已取消' }

async function reviewRenewal(id, action) {
  if (renewalBusy.value) return
  renewalBusy.value = true
  renewalError.value = ''
  try {
    const approved = action === 'approve'
    const version = refreshVersion
    const confirmation = await new Promise(resolve => uni.showModal({
      title: approved ? '通过续租' : '驳回续租',
      content: approved ? '系统将按当前租金重算。客户需在通过后30分钟内付款。' : '确认驳回该续租申请？',
      success: resolve, fail: () => resolve({ confirm: false }),
    }))
    if (!confirmation.confirm || !isCurrentDetail(version)) return
    await request(`/ops/v1/orders/renewals/${encodeURIComponent(id)}/review`, { method: 'POST', data: { action } })
    await load()
  } catch (cause) {
    renewalError.value = cause.message
  } finally {
    renewalBusy.value = false
  }
}
const callBusy = ref(false)
const callError = ref('')

async function callCustomer() {
  if (callBusy.value || !order.value?.canCallCustomer) return
  callBusy.value = true
  callError.value = ''
  const version = refreshVersion
  try {
    const { phone } = await request('/ops/v1/rental-orders/' + encodeURIComponent(order.value.id) + '/customer-contact')
    if (!isCurrentDetail(version)) return
    uni.makePhoneCall({ phoneNumber: phone })
  } catch (cause) {
    if (!isCurrentDetail(version)) return
    callError.value = cause.message || '暂时无法联系客户'
  } finally {
    callBusy.value = false
  }
}
const inventoryReason = ref('')
const inventoryBusy = ref(false)
const inventoryMessage = ref('')
const candidates = ref([])
const selectedVehicle = ref(null)
const swapReason = ref('')
const quote = ref(null)
const swapBusy = ref(false)
const swapMessage = ref('')
const swapPath = () => '/ops/v1/orders/' + encodeURIComponent(orderId) + '/fulfillment-vehicle'
const error = ref('')
let orderId = ''
let taskId = ''
let incidentId = ''
let refreshVersion = 0
let accountId = ''

function clearOrder() {
  order.value = null
  plateDraft.value = ''
  inventoryReason.value = ''
  selectedVehicle.value = null
  candidates.value = []
  swapReason.value = ''
  quote.value = null
  selectedCharge.value = null
  chargeOptions.value = []
  chargeQuantity.value = '1'
  for (const message of [plateError, inventoryMessage, swapMessage, chargeError, renewalError, resolutionError, callError]) {
    message.value = ''
  }
}

function isCurrentDetail(version) {
  return version === refreshVersion && accountId === getSessionAccountId() && !!order.value
}

function formatTime(value) {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return '时间待确认'
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
}

function openHandoff(id) {
  uni.navigateTo({ url: '/pages/orders/handoff?id=' + encodeURIComponent(id) })
}

function openIncident(id) {
  uni.navigateTo({ url: '/pages/orders/incident?orderId=' + encodeURIComponent(id) })
}

async function load() {
  const version = ++refreshVersion
  const currentAccount = getSessionAccountId()
  if (accountId !== currentAccount) clearOrder()
  accountId = currentAccount
  if (!requireSession()) {
    clearOrder()
    return
  }
  if (!orderId) {
    error.value = '缺少订单编号'
    return
  }
  error.value = ''
  try {
    const refreshed = await request('/ops/v1/rental-orders/' + encodeURIComponent(orderId))
    if (version !== refreshVersion || currentAccount !== getSessionAccountId()) return
    if (order.value?.vehicle.id !== refreshed.vehicle.id || !refreshed.canRegisterVehiclePlate) {
      plateDraft.value = ''
      plateError.value = ''
    }
    workflow.value = orderWorkflow(refreshed)
    order.value = refreshed
    let selector = ''
    if (taskId && workflow.value.task?.id !== taskId && refreshed.handoffs.some(handoff => handoff.id === taskId)) selector = '#handoff-' + taskId
    else if (incidentId && refreshed.incidentReports?.some(incident => incident.id === incidentId)) selector = '#incident-' + incidentId
    if (selector) {
      await nextTick()
      if (isCurrentDetail(version)) uni.pageScrollTo({ selector })
    }
  } catch (cause) {
    if (version !== refreshVersion) return
    clearOrder()
    error.value = cause.message
  }
}

async function registerPlate() {
  const target = order.value
  if (!target?.canRegisterVehiclePlate || plateBusy.value) return
  const licensePlate = plateDraft.value.trim().toUpperCase()
  if (!licensePlate) {
    plateError.value = '请填写当前交付车辆的车牌号'
    return
  }
  plateBusy.value = true
  plateError.value = ''
  const version = refreshVersion
  try {
    const result = await request('/ops/v1/rental-orders/' + encodeURIComponent(target.id) + '/vehicle-license-plate', {
      method: 'PATCH', data: { vehicleId: target.vehicle.id, licensePlate },
    })
    if (!isCurrentDetail(version)) return
    if (order.value?.vehicle.id === result.vehicleId) {
      order.value.vehicle.licensePlate = result.licensePlate
      order.value.canRegisterVehiclePlate = false
      plateDraft.value = ''
    }
    uni.showToast({ title: '车牌已登记', icon: 'success' })
  } catch (cause) {
    if (!isCurrentDetail(version)) return
    if (cause.statusCode === 409 || cause.statusCode === 403 || cause.statusCode === 404) await load()
    plateError.value = cause.message
  } finally {
    plateBusy.value = false
  }
}

async function reviewInventory(action) {
  if (inventoryBusy.value || !order.value?.canReviewInventory) return
  const reason = inventoryReason.value.trim()
  if (action === 'reject' && !reason) {
    inventoryMessage.value = '请填写驳回原因'
    return
  }
  inventoryBusy.value = true
  inventoryMessage.value = ''
  try {
    const version = refreshVersion
    const confirm = await new Promise(resolve => uni.showModal({
      title: action === 'approve' ? '确认车辆库存' : '驳回库存确认',
      content: action === 'approve' ? '确认后订单将按支付状态继续流转。' : '驳回后订单将按现有规则取消。',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirm || !isCurrentDetail(version)) return
    await request('/ops/v1/orders/' + encodeURIComponent(orderId) + '/decision', { method: 'POST', data: { action, ...(reason ? { reason } : {}) } })
    await load()
    uni.showToast({ title: '库存审核已提交', icon: 'success' })
  } catch (cause) {
    inventoryMessage.value = cause.message
  } finally {
    inventoryBusy.value = false
  }
}

function selectChargeOption(event) {
  selectedCharge.value = chargeOptions.value[Number(event.detail.value)] ?? null
  chargeQuantity.value = '1'
}

async function loadChargeOptions() {
  if (chargeBusy.value || !order.value?.canCreateDeliveryCharge) return
  chargeBusy.value = true
  selectedCharge.value = null
  chargeOptions.value = []
  chargeError.value = ''
  const version = refreshVersion
  try {
    const rows = await request(`/ops/v1/orders/${encodeURIComponent(orderId)}/additional-charge-options`)
    if (!isCurrentDetail(version)) return
    chargeOptions.value = rows.map(item => ({ ...item, label: `${item.name} · 单份 ¥${(item.amountCents / 100).toFixed(2)}` }))
    if (!rows.length) chargeError.value = '当前订单暂无可追加的费用项目'
  } catch (cause) {
    if (!isCurrentDetail(version)) return
    chargeError.value = cause.message
  } finally {
    chargeBusy.value = false
  }
}

async function createDeliveryCharge() {
  const option = selectedCharge.value
  if (chargeBusy.value || !option || !order.value?.canCreateDeliveryCharge) return
  const quantity = Number(chargeQuantity.value)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > (option.maxQuantity ?? 100) || (option.pricingUnit === 'per_order' && quantity !== 1)) {
    chargeError.value = '请输入有效的费用数量'
    return
  }
  chargeBusy.value = true
  chargeError.value = ''
  try {
    const version = refreshVersion
    const confirmed = await new Promise(resolve => uni.showModal({
      title: '新增交车附加费用', content: `提交${option.name}，数量 ${quantity}，请客户在30分钟内确认并支付。`,
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirmed || !isCurrentDetail(version)) return
    await request(`/ops/v1/orders/${encodeURIComponent(orderId)}/delivery-additional-charges`, {
      method: 'POST', data: { feeId: option.feeId, version: option.version, quantity },
    })
    selectedCharge.value = null
    chargeOptions.value = []
    await load()
    uni.showToast({ title: '已提交客户确认', icon: 'success' })
  } catch (cause) {
    chargeError.value = cause.message
  } finally {
    chargeBusy.value = false
  }
}

async function cancelCharge(charge) {
  if (chargeBusy.value || !charge.canCancel) return
  chargeBusy.value = true
  chargeError.value = ''
  try {
    const version = refreshVersion
    const confirmed = await new Promise(resolve => uni.showModal({
      title: '撤销附加费用', content: '撤销后客户无法继续支付该费用。',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirmed || !isCurrentDetail(version)) return
    await request(`/ops/v1/orders/${encodeURIComponent(orderId)}/additional-charges/${encodeURIComponent(charge.id)}/cancel`, { method: 'POST', data: {} })
    await load()
  } catch (cause) {
    chargeError.value = cause.message
  } finally {
    chargeBusy.value = false
  }
}

function chooseVehicle(event) {
  selectedVehicle.value = candidates.value[Number(event.detail.value)] ?? null
  quote.value = null
}

async function loadCandidates() {
  if (swapBusy.value) return
  swapBusy.value = true
  quote.value = null
  selectedVehicle.value = null
  swapMessage.value = ''
  const version = refreshVersion
  try {
    const rows = await request(swapPath() + '/candidates')
    if (!isCurrentDetail(version)) return
    candidates.value = rows.map(vehicle => ({ ...vehicle, label: `${vehicle.name} · ${vehicle.licensePlate || '车牌待登记'}` }))
    if (!rows.length) swapMessage.value = '暂无可选车辆'
  } catch (cause) {
    if (!isCurrentDetail(version)) return
    swapMessage.value = cause.message
  } finally {
    swapBusy.value = false
  }
}

async function quoteVehicle() {
  if (swapBusy.value || !selectedVehicle.value) return
  swapBusy.value = true
  quote.value = null
  swapMessage.value = ''
  const version = refreshVersion
  try {
    const vehicleId = selectedVehicle.value.id
    const result = await request(swapPath() + '/quote', { method: 'POST', data: { vehicleId } })
    if (isCurrentDetail(version) && selectedVehicle.value?.id === vehicleId) quote.value = result
  } catch (cause) {
    if (!isCurrentDetail(version)) return
    swapMessage.value = cause.message
  } finally {
    swapBusy.value = false
  }
}

async function confirmVehicle() {
  const duringRental = order.value?.status === 'in_use'
  if (swapBusy.value || (!duringRental && !quote.value) || !selectedVehicle.value) return
  const reason = swapReason.value.trim()
  if (!reason) {
    swapMessage.value = '请填写换车原因'
    return
  }
  swapBusy.value = true
  swapMessage.value = ''
  try {
    const version = refreshVersion
    const confirm = await new Promise(resolve => uni.showModal({
      title: '确认更换交付车辆', content: duringRental ? '按当前实际交接时间切换车辆分润。' : '按当前报价提交换车。',
      success: result => resolve(result.confirm), fail: () => resolve(false),
    }))
    if (!confirm || !isCurrentDetail(version)) return
    if (duringRental) {
      await request('/ops/v1/orders/' + encodeURIComponent(orderId) + '/in-use-vehicle', { method: 'PUT', data: { vehicleId: selectedVehicle.value.id, previousVehicleId: order.value.vehicle.id, reason } })
    } else await request(swapPath(), { method: 'PUT', data: { vehicleId: selectedVehicle.value.id, quoteVersion: quote.value.quoteVersion, reason } })
    selectedVehicle.value = null
    candidates.value = []
    swapReason.value = ''
    await load()
    uni.showToast({ title: '换车已确认', icon: 'success' })
  } catch (cause) {
    swapMessage.value = cause.message
  } finally {
    quote.value = null
    swapBusy.value = false
  }
}

onLoad(options => {
  orderId = typeof options?.id === 'string' ? options.id : ''
  taskId = typeof options?.taskId === 'string' && /^[a-z0-9_-]+$/i.test(options.taskId) ? options.taskId : ''
  incidentId = typeof options?.incidentId === 'string' && /^[a-z0-9_-]{1,120}$/i.test(options.incidentId) ? options.incidentId : ''
})

onShow(load)
onUnload(() => {
  refreshVersion++
  clearOrder()
})
</script>

<style scoped>
.handoff-timeline { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 20rpx; }
.handoff-timeline text { border-top: 4rpx solid #d8d5d0; padding-top: 6rpx; font-size: 24rpx; }
.handoff-timeline .reached { border-color: var(--dd-nav); color: var(--dd-nav); }
.order-vehicle-image { width: 100%; height: 220rpx; }
.order-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx 20rpx;
  margin-bottom: 24rpx;
}
.handoff-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}
.order-heading .title {
  margin: 0;
  overflow-wrap: anywhere;
}
.order-detail-screen .action {
  display: inline-flex;
  max-width: 100%;
  margin: 12rpx 12rpx 0 0;
  vertical-align: middle;
}
.order-detail-screen .handoff-card .action {
  margin: 0;
}
.order-detail-screen .action:not(.action-primary):not([disabled]) {
  border-color: currentColor;
}
.order-detail-screen .action-danger:not([disabled]) {
  color: var(--dd-danger);
}
.order-detail-screen input,
.order-detail-screen picker {
  box-sizing: border-box;
  min-height: 96rpx;
  margin: 12rpx 0;
  padding: 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-bg);
}
</style>
