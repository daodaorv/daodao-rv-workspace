<template>
  <view class="page">
    <view class="hero-card">
      <view class="hero-copy">
        <text class="hero-kicker">托管履约</text>
        <text class="hero-title">托管现场任务</text>
        <text class="hero-subtitle">
          当前处理托管自用取还车任务，以及自有车托管现场核验任务。
        </text>
        <text v-if="lastUpdatedAt" class="hero-subtitle">更新于 {{ lastUpdatedAt }}</text>
      </view>
      <button class="refresh-btn" size="mini" :disabled="loading || refreshing" @click="handleRefresh">
        {{ loading || refreshing ? '刷新中...' : '刷新' }}
      </button>
    </view>

    <view class="quick-actions">
      <button class="ghost-btn" size="mini" @click="goToTasks">任务中心</button>
      <button class="ghost-btn" size="mini" @click="goToWorkbench">工作台</button>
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

    <view v-if="taskActionDrafts.length" class="notice-card notice-card--draft">
      <text class="notice-title">有未提交托管核验草稿</text>
      <text class="notice-copy">
        弱网失败时已保留 completionResult、照片、VIN、签名、合同、入库结果等现场数据；手动重试会重新调用 /api/ops/v1/tasks 状态接口，不会端侧假装完成。
      </text>
      <view v-for="draft in taskActionDrafts" :key="draft.key" class="draft-row">
        <text class="notice-copy">任务：{{ draft.taskNo || draft.taskId }} / 目标：{{ getTaskStatusName(draft.nextStatus) }}</text>
        <text class="notice-copy">现场字段：{{ formatDraftEvidence(draft) }}</text>
        <button class="primary-btn task-action" size="mini" :disabled="activeTaskId === draft.taskId" @click="handleRetryDraft(draft)">
          {{ activeTaskId === draft.taskId ? '重试中...' : '手动重试' }}
        </button>
      </view>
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

      <button
        v-if="canCompleteHostingTask(item.task)"
        class="primary-btn task-action"
        size="mini"
        :disabled="isHostingTaskActionBusy(item.task)"
        @click="handleCompleteVerification(item.task)"
      >
        {{ isHostingTaskActionBusy(item.task) ? '提交中...' : '完成核验' }}
      </button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import {
  fetchOpsTasks,
  getTaskStatusCode,
  getTaskStatusName,
  updateFulfillmentTaskStatus
} from '@/utils/api'
import { clearSession, getSession } from '@/utils/session'
import {
  listTaskActionDrafts,
  removeTaskActionDraft,
  saveTaskActionDraft
} from '@/utils/task-action-drafts'
import { filterTaskActionDraftsBySource } from '@/utils/task-action-drafts.mjs'
import { ensureArray } from '@/utils/array-guard.mjs'
import {
  canCompleteHostingTask,
  createHostingCards,
  createHostingEmptyStateText,
  filterHostingTasksByView,
  HOSTING_CHECKLIST_ITEMS,
  HOSTING_SCOPE_ITEMS,
  HOSTING_VIEW_CHIPS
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
const taskActionDrafts = ref([])
const activeTaskId = ref('')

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


function refreshTaskActionDrafts() {
  taskActionDrafts.value = filterTaskActionDraftsBySource(listTaskActionDrafts(), 'hosting')
}

function formatDraftEvidence(draft) {
  const evidence = draft?.evidence || {}
  const fieldLabels = []

  if (evidence.completionResult) fieldLabels.push('completionResult')
  if (Array.isArray(evidence.photos) && evidence.photos.length > 0) fieldLabels.push(`照片${evidence.photos.length}张`)
  if (evidence.VIN) fieldLabels.push('VIN')
  if (evidence.signature) fieldLabels.push('签名')
  if (evidence.contract) fieldLabels.push('合同')
  if (evidence.entryResult) fieldLabels.push('入库结果')

  return fieldLabels.length ? fieldLabels.join('、') : '仅保留状态和备注'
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
    activeTaskId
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
  now: () => new Date().toISOString(),
  listTaskActionDrafts: () => filterTaskActionDraftsBySource(listTaskActionDrafts(), 'hosting'),
  saveTaskActionDraft: (draft) => {
    const savedDraft = saveTaskActionDraft(draft)
    refreshTaskActionDrafts()
    return savedDraft
  },
  removeTaskActionDraft: (draftKey) => {
    const remainingDrafts = removeTaskActionDraft(draftKey)
    taskActionDrafts.value = filterTaskActionDraftsBySource(remainingDrafts, 'hosting')
    return remainingDrafts
  }
})

const loadPage = pageFlow.loadPage
const selectView = pageFlow.selectView
const handleRefresh = pageFlow.handleRefresh
const handleCompleteVerification = pageFlow.handleCompleteVerification
async function handleRetryDraft(draft) {
  const result = await pageFlow.retryTaskActionDraft(draft)
  refreshTaskActionDrafts()
  return result
}
const goToTasks = pageFlow.goToTasks
const goToWorkbench = pageFlow.goToWorkbench

onShow(() => {
  refreshTaskActionDrafts()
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

.panel-copy {
  margin-top: 12rpx;
}

.check-item {
  margin-top: 18rpx;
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
.notice-card--draft {
  background: #fffbeb;
  border-color: #fde68a;
}

.draft-row {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding-top: 16rpx;
}

</style>
