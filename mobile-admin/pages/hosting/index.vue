<template>
  <view class="page">
    <view class="hero-card">
      <view class="hero-copy">
        <text class="hero-kicker">托管现场</text>
        <text class="hero-title">托管现场记录</text>
        <text class="hero-subtitle">
          当前处理自有车托管现场核验记录；普通租赁取还车统一进入租赁履约任务。
        </text>
        <text v-if="lastUpdatedAt" class="hero-subtitle">更新于 {{ lastUpdatedAt }}</text>
      </view>
      <button class="refresh-btn" size="mini" :disabled="loading || refreshing" @click="handleRefresh">
        {{ loading || refreshing ? '刷新中...' : '刷新' }}
      </button>
    </view>

    <view class="quick-actions">
      <button class="ghost-btn" size="mini" @click="goToTasks">租赁执行</button>
      <button class="ghost-btn" size="mini" @click="goToWorkbench">工作台</button>
      <button class="ghost-btn" size="mini" @click="goToStaticParking">静态停放托管</button>
      <button class="ghost-btn" size="mini" @click="goToCostCharges">成本收款</button>
    </view>


    <view class="card-grid">
      <view v-for="card in cards" :key="card.label" class="card">
        <text class="card-label">{{ card.label }}</text>
        <text class="card-value">{{ card.value }}</text>
        <text class="card-tip">{{ card.tip }}</text>
      </view>
    </view>

    <view class="panel">
      <text class="section-title">当前范围</text>
      <text v-for="item in scopeItems" :key="item" class="panel-copy">{{ item }}</text>
    </view>

    <view class="panel">
      <text class="section-title">现场检查清单</text>
      <view v-for="item in checklistItems" :key="item.label" class="check-item">
        <text class="check-label">{{ item.label }}</text>
        <text class="panel-copy">{{ item.copy }}</text>
      </view>
    </view>

    <scroll-view class="status-row" scroll-x enable-flex>
      <view
        v-for="view in viewChips"
        :key="view.code"
        class="status-chip"
        :class="{ 'status-chip--active': view.code === activeView }"
        @click="selectView(view.code)"
      >
        {{ view.name }}
      </view>
    </scroll-view>

    <view v-if="errorText" class="notice-card notice-card--error">
      <text class="notice-title">加载失败</text>
      <text class="notice-copy">{{ errorText }}</text>
    </view>

    <view v-if="!loading && visibleTaskList.length === 0" class="notice-card">
      <text class="notice-title">暂无托管任务</text>
      <text class="notice-copy">{{ emptyStateText }}</text>
    </view>

    <view v-for="item in visibleTaskCards" :key="item.display.taskId || item.display.taskNo" class="task-card">
      <view class="task-top">
        <view class="task-main">
          <text class="task-title">{{ item.display.scopeLabel }}</text>
          <text class="task-copy">{{ item.display.taskTypeName }} / {{ item.display.taskNo }}</text>
        </view>
        <text class="status-badge" :class="`status-badge--${getTaskStatusCode(item.task) || 'unknown'}`">
          {{ getTaskStatusName(item.task) }}
        </text>
      </view>

      <view class="task-meta">
        <text class="task-copy">申请单：{{ item.display.applicationNo }}</text>
        <text class="task-copy">订单：{{ item.display.orderNo }}</text>
        <text class="task-copy">车辆：{{ item.display.vehicleName }}</text>
        <text class="task-copy">门店：{{ item.display.storeName }}</text>
        <text class="task-copy">联系人：{{ item.display.contactText }}</text>
        <text class="task-copy">截止时间：{{ item.display.dueAtText }}</text>
        <text class="task-copy">更新时间：{{ item.display.updatedAtText }}</text>
      </view>

      <view v-if="item.display.checklist.length > 0" class="inline-checklist">
        <text class="section-title section-title--small">核验清单</text>
        <view v-for="check in item.display.checklist" :key="check.code" class="check-item">
          <text class="check-label">{{ check.label }}{{ check.required ? '（必填）' : '（提示）' }}</text>
          <text v-if="check.copy" class="panel-copy">{{ check.copy }}</text>
        </view>
      </view>

      <view v-if="canCompleteHostingTask(item.task)" class="asset-intake-form">
        <text class="section-title section-title--small">正式采集</text>
        <button class="ghost-btn" size="mini" @click="loadVehicleCandidates(item.task)">
          {{ vehicleCandidates[item.task.id] ? '刷新可选车辆' : '加载可选车辆' }}
        </button>
        <picker
          v-if="vehicleCandidates[item.task.id]?.length"
          mode="selector"
          :range="vehicleCandidates[item.task.id]"
          range-key="label"
          @change="selectVehicleCandidate(item.task, $event.detail.value)"
        >
          <view class="form-input">{{ selectedVehicleLabel(item.task) || '请选择车辆' }}</view>
        </picker>
        <text v-else class="panel-copy">请先加载并选择本任务门店的托管车辆</text>
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).licensePlate"
          disabled
          placeholder="选择车辆后自动带出车牌"
        />
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).signerName"
          placeholder="请输入签字人姓名"
          @input="updateAssetIntakeDraft(item.task, 'signerName', $event.detail.value)"
        />
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).signatureAssetId"
          placeholder="请输入电子签字凭证资产编号"
          @input="updateAssetIntakeDraft(item.task, 'signatureAssetId', $event.detail.value)"
        />
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).contractArchiveNo"
          placeholder="请输入合同归档号"
          @input="updateAssetIntakeDraft(item.task, 'contractArchiveNo', $event.detail.value)"
        />
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).contractFileAssetId"
          placeholder="请输入合同归档文件资产编号"
          @input="updateAssetIntakeDraft(item.task, 'contractFileAssetId', $event.detail.value)"
        />
        <label class="form-switch-row">
          <text>合同已确认归档</text>
          <switch :checked="getAssetIntakeDraft(item.task).contractConfirmed" @change="updateAssetIntakeDraft(item.task, 'contractConfirmed', $event.detail.value)" />
        </label>
        <input
          class="form-input"
          :value="getAssetIntakeDraft(item.task).inventoryLocation"
          placeholder="请输入入库库位"
          @input="updateAssetIntakeDraft(item.task, 'inventoryLocation', $event.detail.value)"
        />
        <label class="form-switch-row">
          <text>车辆已正式入库</text>
          <switch :checked="getAssetIntakeDraft(item.task).vehicleEntryConfirmed" @change="updateAssetIntakeDraft(item.task, 'vehicleEntryConfirmed', $event.detail.value)" />
        </label>
        <textarea
          class="form-textarea"
          :value="getAssetIntakeDraft(item.task).note"
          placeholder="补充现场说明，可选"
          @input="updateAssetIntakeDraft(item.task, 'note', $event.detail.value)"
        />
      </view>

      <button
        v-if="canCompleteHostingTask(item.task)"
        class="primary-btn task-action"
        size="mini"
        :disabled="isHostingTaskActionBusy(item.task)"
        @click="handleCompleteVerification(item.task, getAssetIntakeDraft(item.task))"
      >
        {{ isHostingTaskActionBusy(item.task) ? '提交中...' : '完成核验' }}
      </button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow, onLoad } from '@dcloudio/uni-app'
import {
  fetchHostingTaskVehicles,
  fetchOpsTasks,
  getTaskStatusCode,
  getTaskStatusName,
  updateFulfillmentTaskStatus
} from '@/utils/api'
import { clearSession, getSession } from '@/utils/session'
import { ensureArray } from '@/utils/array-guard.mjs'
import {
  canCompleteHostingTask,
  createHostingCards,
  createHostingEmptyStateText,
  createHostingAssetIntakeDraft,
  filterHostingTasksByView,
  HOSTING_CHECKLIST_ITEMS,
  HOSTING_SCOPE_ITEMS,
  HOSTING_VIEW_CHIPS,
  normalizeHostingVehicleCandidates,
  selectHostingVehicleCandidate
} from '@/utils/hosting-logic.mjs'
import {
  createHostingPageFlow,
  createHostingTaskCardDisplay,
  isHostingTaskBusy as isHostingTaskBusyById
} from '@/utils/hosting-page-logic.mjs'

const allHostingTasks = ref([])
const summary = ref({
  total: 0,
  open: 0,
  inProgress: 0,
  completed: 0
})
const activeView = ref('all')
const loading = ref(false)
const refreshing = ref(false)
const errorText = ref('')
const lastUpdatedAt = ref('')
const activeTaskId = ref('')
const assetIntakeDrafts = ref({})
const vehicleCandidates = ref({})
onLoad((options) => { if (options?.mode === 'static-parking') goToStaticParking() })

const scopeItems = computed(() => ensureArray(HOSTING_SCOPE_ITEMS, 'hosting.scopeItems'))
const checklistItems = computed(() => ensureArray(HOSTING_CHECKLIST_ITEMS, 'hosting.checklistItems'))
const viewChips = computed(() => ensureArray(HOSTING_VIEW_CHIPS, 'hosting.viewChips'))

const cards = computed(() => ensureArray(createHostingCards(summary.value), 'hosting.cards'))
const activeViewName = computed(() => {
  return viewChips.value.find((item) => item.code === activeView.value)?.name || '全部'
})
const visibleTasks = computed(() => ensureArray(filterHostingTasksByView(allHostingTasks.value, activeView.value), 'hosting.visibleTasks'))
const visibleTaskList = computed(() => ensureArray(visibleTasks.value, 'hosting.visibleTaskList'))
const visibleTaskCards = computed(() => {
  return ensureArray(visibleTaskList.value, 'hosting.visibleTaskList').map((task) => ({
    task,
    display: createHostingTaskCardDisplay(task)
  }))
})
const emptyStateText = computed(() => createHostingEmptyStateText(activeView.value, activeViewName.value))

function isHostingTaskActionBusy(task) {
  return isHostingTaskBusyById(activeTaskId.value, task)
}

function getHostingTaskId(task) {
  return typeof task?.id === 'string' ? task.id.trim() : ''
}

function getAssetIntakeDraft(task) {
  const taskId = getHostingTaskId(task)
  const currentDraft = taskId ? assetIntakeDrafts.value[taskId] : undefined
  return createHostingAssetIntakeDraft(task, currentDraft)
}

function updateAssetIntakeDraft(task, field, value) {
  const taskId = getHostingTaskId(task)
  if (!taskId) {
    return
  }

  assetIntakeDrafts.value = {
    ...assetIntakeDrafts.value,
    [taskId]: {
      ...getAssetIntakeDraft(task),
      [field]: value
    }
  }
}

function selectedVehicleLabel(task) {
  const vehicleId = getAssetIntakeDraft(task).vehicleId
  return vehicleCandidates.value[getHostingTaskId(task)]?.find((item) => item.id === vehicleId)?.label || ''
}

async function loadVehicleCandidates(task) {
  const taskId = getHostingTaskId(task)
  if (!taskId) return
  try {
    const payload = await fetchHostingTaskVehicles(taskId)
    const candidates = normalizeHostingVehicleCandidates(payload)
    vehicleCandidates.value = { ...vehicleCandidates.value, [taskId]: candidates }
    if (!candidates.some((item) => item.id === getAssetIntakeDraft(task).vehicleId)) {
      updateAssetIntakeDraft(task, 'vehicleId', '')
    }
    if (!candidates.length) uni.showToast({ title: '当前门店暂无可选托管车辆', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error?.message || '可选车辆加载失败', icon: 'none' })
  }
}

function selectVehicleCandidate(task, value) {
  const taskId = getHostingTaskId(task)
  const nextDraft = selectHostingVehicleCandidate(
    getAssetIntakeDraft(task),
    vehicleCandidates.value[taskId],
    Number(value)
  )
  if (nextDraft) assetIntakeDrafts.value = { ...assetIntakeDrafts.value, [taskId]: nextDraft }
}

function confirmAction(title, content) {
  return new Promise((resolve) => {
    uni.showModal({
      title,
      content,
      success(result) {
        resolve(Boolean(result.confirm))
      },
      fail() {
        resolve(false)
      }
    })
  })
}

const pageFlow = createHostingPageFlow({
  state: {
    allHostingTasks,
    summary,
    activeView,
    loading,
    refreshing,
    errorText,
    lastUpdatedAt,
    activeTaskId,
    assetIntakeDrafts
  },
  getSession,
  clearSession,
  fetchOpsTasks,
  updateFulfillmentTaskStatus,
  confirmAction,
  showToast: (options) => uni.showToast(options),
  reLaunch: (options) => uni.reLaunch(options),
  stopPullDownRefresh: () => uni.stopPullDownRefresh(),
  switchTab: (options) => uni.switchTab(options),
  delay: (callback, timeout) => setTimeout(callback, timeout),
  now: Date.now
})

const loadPage = pageFlow.loadPage
const selectView = pageFlow.selectView
const handleRefresh = pageFlow.handleRefresh
const handleCompleteVerification = pageFlow.handleCompleteVerification
const goToTasks = pageFlow.goToTasks
const goToWorkbench = pageFlow.goToWorkbench
function goToStaticParking() {
  uni.navigateTo({ url: '/pages/hosting/static-parking' })
}
function goToCostCharges() {
  uni.navigateTo({ url: '/pages/hosting/cost-charges' })
}

onShow(() => {
  void loadPage()
})

onPullDownRefresh(() => {
  void loadPage({ pullDown: true })
})
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  padding: 24rpx;
  background: #f6f7fb;
}

.hero-card,
.panel,
.notice-card,
.task-card,
.card {
  background: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 12rpx 40rpx rgba(15, 23, 42, 0.06);
}

.hero-card {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
  padding: 32rpx;
  background: linear-gradient(135deg, #143d2d 0%, #1d6f50 100%);
  color: #f8fafc;
}

.hero-kicker,
.hero-title,
.hero-subtitle,
.card-label,
.card-value,
.card-tip,
.section-title,
.panel-copy,
.notice-title,
.notice-copy,
.check-label,
.task-title,
.task-copy {
  display: block;
}

.hero-kicker {
  font-size: 22rpx;
  letter-spacing: 0.18em;
  opacity: 0.78;
}

.hero-title {
  margin-top: 10rpx;
  font-size: 44rpx;
  font-weight: 700;
}

.hero-subtitle {
  margin-top: 10rpx;
  font-size: 24rpx;
  color: rgba(248, 250, 252, 0.88);
}

.refresh-btn,
.ghost-btn,
.primary-btn {
  height: 64rpx;
  border-radius: 999rpx;
  border: none;
  font-size: 24rpx;
}

.refresh-btn {
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
}

.quick-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}

.static-parking-panel {
  margin-top: 20rpx;
  padding: 28rpx;
  background: #fff7ed;
  border-radius: 24rpx;
}
.parking-record { margin-top: 16rpx; padding: 16rpx; background: #f8fafc; border-radius: 12rpx; }
.record-actions { display:flex; gap:12rpx; margin-top: 10rpx; }
.parking-prices { display:flex; gap:16rpx; margin:20rpx 0; }
.price-item { flex:1; padding:20rpx; background:#fff; border-radius:16rpx; }
.price-name { display:block; color:#9a3412; font-size:24rpx; }
.price-value { display:block; margin-top:8rpx; color:#c2410c; font-size:28rpx; font-weight:700; }

.ghost-btn {
  background: #eef2ff;
  color: #4338ca;
}

.primary-btn {
  margin-top: 24rpx;
  background: #1d6f50;
  color: #ffffff;
}

.task-action {
  width: 100%;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16rpx;
  margin-top: 20rpx;
}

.card {
  padding: 24rpx;
}

.card-label,
.card-tip,
.panel-copy,
.notice-copy,
.task-copy {
  color: #64748b;
  font-size: 24rpx;
}

.card-value {
  margin-top: 10rpx;
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.card-tip {
  margin-top: 10rpx;
}

.panel,
.notice-card,
.task-card {
  padding: 28rpx;
  margin-top: 20rpx;
}

.section-title,
.notice-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #0f172a;
}

.section-title--small {
  font-size: 26rpx;
}

.panel-copy {
  margin-top: 12rpx;
}

.check-item {
  margin-top: 18rpx;
}

.inline-checklist {
  margin-top: 20rpx;
  padding: 20rpx;
  border-radius: 18rpx;
  background: #f8fafc;
}

.asset-intake-form {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-top: 20rpx;
  padding: 20rpx;
  border-radius: 18rpx;
  background: #f0fdf4;
}

.form-input,
.form-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 18rpx 20rpx;
  border-radius: 14rpx;
  background: #ffffff;
  color: #0f172a;
  font-size: 24rpx;
}

.form-textarea {
  min-height: 120rpx;
}

.form-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  color: #166534;
  font-size: 24rpx;
}

.check-label {
  font-size: 26rpx;
  font-weight: 600;
  color: #1f2937;
}

.status-row {
  white-space: nowrap;
  margin-top: 20rpx;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 64rpx;
  padding: 0 28rpx;
  margin-right: 16rpx;
  border-radius: 999rpx;
  background: #ffffff;
  color: #475569;
  font-size: 24rpx;
}

.status-chip--active {
  background: linear-gradient(135deg, #16a34a, #15803d);
  color: #ffffff;
}

.notice-card--error {
  border: 2rpx solid rgba(239, 68, 68, 0.14);
}

.task-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.task-main {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.task-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #0f172a;
}

.task-meta {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 18rpx;
}

.status-badge {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
}

.status-badge--pending {
  background: rgba(251, 146, 60, 0.14);
  color: #ea580c;
}

.status-badge--accepted,
.status-badge--in_progress {
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
}

.status-badge--completed {
  background: rgba(59, 130, 246, 0.12);
  color: #2563eb;
}

.status-badge--cancelled,
.status-badge--unknown {
  background: rgba(148, 163, 184, 0.14);
  color: #64748b;
}
</style>
