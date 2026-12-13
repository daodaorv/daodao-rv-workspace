<template>
  <view class="screen direction-b-screen operation-screen">
    <HostingCostOperations v-if="costOnly || costView" :binding="costView?.binding" :mode="costOnly ? 'both' : 'services'" :show-back="!costOnly" @close="costView = null" />
    <HostingBindingEditor v-else-if="editor" :binding="editor.binding" @close="editor = null" @saved="afterBindingSaved" />
    <template v-else>
    <view class="toolbar">
      <button class="action" :class="{ 'tab-active': tab === 'assets' }" size="mini" :disabled="busy" @tap="switchTab('assets')">托管资产</button>
      <button class="action" :class="{ 'tab-active': tab === 'income' }" size="mini" :disabled="busy" @tap="switchTab('income')">收益台账</button>
      <button class="action" size="mini" :disabled="busy" @tap="costView = {}">待安排的成本服务</button>
    </view>
    <view v-if="tab === 'assets'" class="card">
      <button class="action" :class="{ 'action-primary': !payoutDraft }" size="mini" :disabled="busy" @tap="openBindingEditor(null)">新建托管绑定</button>
      <input v-model="keyword" maxlength="80" placeholder="车牌、车辆、车主或合同号" confirm-type="search" @confirm="load(1)" />
      <picker :range="assetFilters" range-key="label" @change="status = assetFilters[Number($event.detail.value)].value"><view>绑定状态：{{ assetFilters.find(item => item.value === status)?.label }}</view></picker>
    </view>
    <view v-else class="card">
      <view v-if="vehicle.id">车辆：{{ vehicle.name }} <button class="action" size="mini" :disabled="busy" @tap="clearVehicle">查看全部车辆</button></view>
      <picker mode="date" @change="startDate = $event.detail.value"><view>开始日期：{{ startDate || '不限' }}</view></picker>
      <picker mode="date" @change="endDate = $event.detail.value"><view>结束日期：{{ endDate || '不限' }}</view></picker>
      <button class="action" size="mini" :disabled="busy" @tap="clearDates">清除日期</button>
    </view>
    <button class="action" size="mini" :loading="busy" :disabled="busy" @tap="load(1)">查询</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="summary && tab === 'assets'" class="card">
      <view class="section-title">托管资产 {{ summary.totalBindingCount }} 辆 · 有效绑定 {{ summary.activeBindingCount }} 辆</view>
      <view>风险车辆 {{ summary.assetRiskCount }} 辆 · 合同临期 {{ summary.contractExpiringSoonCount }} 份</view>
      <view v-for="risk in summary.assetRiskRecords" :key="risk.bindingId + risk.riskType">{{ risk.plateNumber || risk.vehicleName }} · {{ risk.message }}</view>
    </view>
    <view v-if="summary && tab === 'income'" class="card">
      <view class="section-title">累计收益 {{ money(summary.totalIncome) }}</view>
      <view>今日待结 {{ money(summary.todayPending) }} · 本月预估 {{ money(summary.monthEstimate) }}</view>
    </view>
    <view v-for="row in rows" :key="row.id" class="card">
      <template v-if="tab === 'assets'">
        <view class="section-title">{{ row.plateNumber || row.vehicle.licensePlate || '车牌待完善' }} · {{ row.vehicle.name }}</view>
        <view>{{ row.vehicle.storeName }} · {{ bindingNames[row.status] || '状态待核查' }}</view>
        <view v-if="row.status === 'paused'">已有订单仍按原协议结算</view>
        <view>车主：{{ row.account.nickname || '未设置昵称' }}</view>
        <view>合同：{{ row.contractNo || '待完善' }} · {{ contractNames[row.contractStatus] || '状态待核查' }}</view>
        <view>到期：{{ date(row.contractEndDate) }} · 维保：{{ date(row.nextMaintenanceAt) }}</view>
        <view>保险：{{ row.insuranceStatus || '待核查' }} · 累计收益 {{ money(row.incomeSummary.totalIncome) }}</view>
        <view v-if="['active', 'paused'].includes(row.status)">收益付款：{{ row.incomePayoutPaused ? '已暂停' : '正常' }}</view>
        <button class="action" size="mini" :disabled="busy" @tap="openIncome(row)">查看该车收益</button>
        <button class="action" size="mini" :disabled="busy" @tap="openBindingEditor(row)">编辑绑定</button>
        <button class="action" v-if="row.status === 'active' || row.status === 'paused'" size="mini" :disabled="busy" @tap="openCostBinding(row)">绑定详情 · 开成本单</button>
        <button class="action" v-if="['active', 'paused'].includes(row.status)" size="mini" :disabled="busy" @tap="payoutDraft = { row, reason: '', mode: 'payout' }">{{ row.incomePayoutPaused ? '恢复收益付款' : '暂停收益付款' }}</button>
        <button class="action" v-if="['active', 'paused', 'pending'].includes(row.status)" size="mini" :disabled="busy" @tap="payoutDraft = { row, reason: '', mode: 'availability' }">{{ row.status === 'active' ? '下架' : '上架' }}</button>
        <button class="action" v-if="row.status !== 'terminated'" size="mini" :disabled="busy" @tap="payoutDraft = { row, reason: '', mode: 'terminate' }">终止托管</button>
        <view v-if="payoutDraft?.row.id === row.id">
          <view v-if="payoutDraft.mode === 'terminate'">终止后，托管合同结束，收益付款暂停。</view>
          <view v-if="payoutDraft.mode === 'availability' && row.status === 'active'">下架后不接新租赁，已有订单仍按原协议结算。</view>
          <textarea v-model="payoutDraft.reason" maxlength="500" placeholder="填写变更原因" />
          <button class="action action-primary" size="mini" :disabled="busy || !payoutDraft.reason.trim()" @tap="saveBindingAction">{{ payoutDraft.mode === 'terminate' ? '确认终止' : '确认变更' }}</button>
          <button class="action" size="mini" :disabled="busy" @tap="payoutDraft = null">取消</button>
        </view>
      </template>
      <template v-else>
        <view class="section-title">{{ row.orderNo }} · {{ row.statusText }}</view>
        <view class="section-title">{{ row.plateNumber || '车牌待完善' }} · {{ row.vehicleName }}</view>
        <view v-if="row.ownerNames?.length">车主：{{ row.ownerNames.join('、') }}</view>
        <view>{{ row.period }}</view>
        <view>订单金额 {{ money(row.orderAmount) }} · 实收 {{ money(row.amount) }}</view>
        <button class="action" size="mini" :disabled="busy" @tap="loadSettlementReview(row.id)">核对收益结算</button>
        <view v-if="settlementReview?.id === row.id">
          <view v-if="settlementReview.ownerName && (settlementReview.posted || settlementReview.ownerShareAmount != null)">{{ settlementReview.posted ? '入账车主' : '合同快照车主' }}：{{ settlementReview.ownerName }}</view>
          <view v-if="settlementReview.posted">已入账 {{ money(settlementReview.posted.amount) }}</view>
          <template v-else>
            <view>参加分成的订单费用 {{ money(settlementReview.rentalFeeBase) }}</view>
            <template v-if="settlementReview.ownerShareAmount != null">
              <view>合同快照分成比例：{{ settlementReview.registeredSharePercent == null ? '待核查' : `${settlementReview.registeredSharePercent}%` }}</view>
              <view>车主应得：{{ money(settlementReview.ownerShareAmount) }}</view>
            </template>
            <view v-else>待核实合同快照及车主分成金额</view>
            <view v-for="reason in settlementReview.blockers" :key="reason">{{ reason }}</view>
            <button class="action action-primary" v-if="settlementReview.canSettle === true && settlementReview.ownerShareAmount != null && !settlementReview.blockers.length" :disabled="busy" @tap="postIncome">登记车主收益入账</button>
          </template>
        </view>
      </template>
    </view>
    <view v-if="loaded && !rows.length">{{ tab === 'assets' ? '暂无托管绑定' : '暂无收益记录' }}</view>
    <view v-if="pagination.pages > 1" class="toolbar">
      <button class="action" size="mini" :disabled="busy || pagination.current <= 1" @tap="load(pagination.current - 1)">上一页</button>
      <text>第 {{ pagination.current }} / {{ pagination.pages }} 页</text>
      <button class="action" size="mini" :disabled="busy || pagination.current >= pagination.pages" @tap="load(pagination.current + 1)">下一页</button>
    </view>
    </template>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import HostingBindingEditor from '../../components/HostingBindingEditor.vue'
import HostingCostOperations from '../../components/HostingCostOperations.vue'

const base = '/ops/v1/hosting'
const bindingNames = { active: '生效', paused: '已下架，不接新租赁', terminated: '已终止', pending: '待生效' }
const contractNames = { active: '生效', draft: '草稿', paused: '暂停', terminated: '已终止', expired: '已到期' }
const assetFilters = [{ value: '', label: '全部' }, ...Object.entries(bindingNames).map(([value, label]) => ({ value, label }))]
const tab = ref('assets'), status = ref(''), keyword = ref(''), vehicle = ref({})
const startDate = ref(''), endDate = ref('')
const rows = ref([]), summary = ref(null), pagination = ref({})
const loaded = ref(false), busy = ref(false), error = ref('')
const payoutDraft = ref(null)
const editor = ref(null)
const costOnly = ref(false), costView = ref(null)
const settlementReview = ref(null)
let pageOpen = true
const money = value => Number(value || 0).toFixed(2) + ' 元'
const date = value => value ? value.slice(0, 10) : '待完善'
function openBindingEditor(binding) { payoutDraft.value = null; editor.value = { binding } }
function openCostBinding(row) {
  costView.value = { binding: { id: row.id, plateNumber: row.plateNumber, vehicle: { name: row.vehicle.name, store: { name: row.vehicle.storeName } } } }
}
function afterBindingSaved() {
  editor.value = null
  uni.showToast({ title: '托管绑定已保存', icon: 'success' })
  return load(1)
}

async function load(page) {
  if (busy.value || !requireSession()) return
  error.value = ''
  if (tab.value === 'income' && startDate.value && endDate.value && startDate.value > endDate.value) {
    error.value = '结束日期应晚于或等于开始日期'
    return
  }
  busy.value = true
  loaded.value = false
  payoutDraft.value = null
  settlementReview.value = null
  rows.value = []
  summary.value = null
  pagination.value = {}
  try {
    const assets = tab.value === 'assets'
    const filters = assets ? { keyword: keyword.value.trim(), status: status.value } : { vehicleId: vehicle.value.id, startDate: startDate.value, endDate: endDate.value }
    const query = Object.entries({ page, pageSize: 20, ...filters }).filter(([, value]) => value).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')
    const result = await request(`${base}/${assets ? 'vehicle-bindings' : 'income-ledger'}?${query}`)
    rows.value = assets ? result.bindings : result.incomeRecords
    summary.value = assets ? result.assetOperationSummary : result.summary
    pagination.value = result.pagination
    loaded.value = true
  } catch (cause) {
    error.value = cause.message || '查询失败，请重试'
  } finally {
    busy.value = false
  }
}
async function saveBindingAction() {
  if (busy.value || !requireSession() || !payoutDraft.value) return
  const { row, reason, mode } = payoutDraft.value
  if (!reason.trim()) return
  busy.value = true
  error.value = ''
  try {
    if (mode === 'availability') {
      const next = row.status === 'active' ? 'paused' : 'active'
      const result = await request(`${base}/vehicle-bindings/${encodeURIComponent(row.id)}`, {
        method: 'PATCH', data: { status: next, reason: reason.trim(), expectedUpdatedAt: row.updatedAt }
      })
      Object.assign(row, result)
      payoutDraft.value = null
      uni.showToast({ title: next === 'paused' ? '已下架，不接新租赁' : '托管车辆已上架', icon: 'success' })
      return
    }
    const terminating = mode === 'terminate'
    const result = await request(`${base}/bindings/${encodeURIComponent(row.id)}/${terminating ? 'terminate' : 'income-payout-pause'}`, {
      method: 'POST', data: { ...(!terminating ? { paused: !row.incomePayoutPaused } : {}), reason: reason.trim(), expectedUpdatedAt: row.updatedAt }
    })
    row.incomePayoutPaused = result.incomePayoutPaused
    row.updatedAt = result.updatedAt
    if (terminating) {
      row.status = result.status
      row.contractStatus = result.contractStatus
    }
    payoutDraft.value = null
    uni.showToast({ title: terminating ? '托管已终止' : '收益付款状态已更新', icon: 'success' })
  } catch (cause) {
    error.value = cause.message || '保存失败，请重试'
  } finally {
    busy.value = false
  }
}
function switchTab(next) { payoutDraft.value = null; tab.value = next; return load(1) }
function openIncome(row) { vehicle.value = { id: row.vehicleId, name: row.vehicle.name }; return switchTab('income') }
function clearVehicle() { vehicle.value = {}; return load(1) }
function clearDates() { startDate.value = endDate.value = ''; return load(1) }
async function loadSettlementReview(id) {
  if (busy.value || !requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true
  error.value = ''
  settlementReview.value = null
  try {
    const detail = await request(`${base}/income-ledger/${encodeURIComponent(id)}/settlement-review`)
    if (pageOpen && actor && actor === getSessionAccountId()) settlementReview.value = { ...detail, id, actor }
  } catch (cause) {
    error.value = cause.message || '收益结算核对失败'
  } finally {
    busy.value = false
  }
}
async function postIncome() {
  const review = settlementReview.value
  if (!pageOpen || busy.value || !review?.actor || review.actor !== getSessionAccountId() || review.posted || review.canSettle !== true || review.ownerShareAmount == null || review.blockers.length) return
  const stillCurrent = () => pageOpen && settlementReview.value === review && review.actor === getSessionAccountId()
  busy.value = true; error.value = ''
  let refresh = false
  try {
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认向车主钱包入账', content: `订单 ${review.orderNo}，车主 ${review.ownerName || '待核查'}，入账 ${money(review.ownerShareAmount)}。`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || !stillCurrent()) return
    refresh = true
    await request(`${base}/income-ledger/${encodeURIComponent(review.id)}/settle`, { method: 'POST' })
    if (stillCurrent()) uni.showToast({ title: '车主收益已入账', icon: 'success' })
  } catch (cause) {
    refresh = false; settlementReview.value = null
    if (pageOpen && review.actor === getSessionAccountId()) error.value = cause.message || '未能确认是否入账，请重新核对流水'
  } finally { busy.value = false }
  if (refresh && stillCurrent()) return loadSettlementReview(review.id)
}
onLoad(query => { costOnly.value = query?.mode === 'costs' })
onShow(() => { if (!costOnly.value && !costView.value) void load(1) })
onUnload(() => { pageOpen = false; settlementReview.value = null })
</script>

<style scoped>
.direction-b-screen .action.tab-active:not([disabled]) {
  background: var(--dd-teal-100);
  border-color: var(--dd-nav);
  font-weight: 700;
}
.toolbar { display: flex; flex-wrap: wrap; gap: 12rpx; align-items: center; }
textarea { box-sizing: border-box; width: 100%; height: 150rpx; }
.error { color: var(--dd-danger); margin: 12rpx 0; }
</style>
<style scoped src="../../styles/operations-direction-b.css"></style>
