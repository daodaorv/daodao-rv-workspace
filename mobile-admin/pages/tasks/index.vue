<template>
  <view class="page">
    <view class="hero-card">
      <view>
        <text class="hero-kicker">任务履约</text>
        <text class="hero-title">任务中心</text>
        <text class="hero-subtitle">{{ heroSubtitle }}</text>
      </view>
      <button class="refresh-btn" size="mini" :disabled="loading || refreshing" @click="handleRefresh">
        {{ loading || refreshing ? '刷新中...' : '刷新' }}
      </button>
    </view>

    <scroll-view class="status-row" scroll-x enable-flex>
      <view
        v-for="status in statusChips"
        :key="status.code"
        class="status-chip"
        :class="{ 'status-chip--active': status.code === activeStatus }"
        @click="selectStatus(status.code)"
      >
        {{ status.name }}
      </view>
    </scroll-view>

    <view v-if="errorText" class="notice-card notice-card--error">
      <text class="notice-title">加载失败</text>
      <text class="notice-copy">{{ errorText }}</text>
    </view>

    <view v-if="taskActionDrafts.length" class="notice-card notice-card--draft">
      <text class="notice-title">有未提交现场草稿</text>
      <text class="notice-copy">
        弱网失败时已保留 completionResult、照片、VIN、签名、合同等现场数据；手动重试会重新调用 /api/ops/v1/tasks 状态接口，不会端侧假装完成。
      </text>
      <view v-for="draft in taskActionDrafts" :key="draft.key" class="draft-row">
        <text class="notice-copy">任务：{{ draft.taskNo || draft.taskId }} / 目标：{{ getTaskStatusName(draft.nextStatus) }}</text>
        <text class="notice-copy">现场字段：{{ formatDraftEvidence(draft) }}</text>
        <button class="primary-btn task-action" size="mini" :disabled="busyTaskId === draft.taskId" @click="handleRetryDraft(draft)">
          {{ busyTaskId === draft.taskId ? '重试中...' : '手动重试' }}
        </button>
      </view>
    </view>

    <view v-if="!loading && taskList.length === 0" class="notice-card">
      <text class="notice-title">暂无任务</text>
      <text class="notice-copy">{{ emptyStateText }}</text>
    </view>

    <view v-for="row in taskRows" :key="row.rowKey" class="task-card">
      <view class="task-top">
        <view class="task-main">
          <text class="task-title">{{ getTaskTypeName(row.task) }}</text>
          <text class="task-copy">{{ row.display.taskNo }} / {{ row.display.orderNo }}</text>
        </view>
        <text class="status-badge" :class="`status-badge--${getTaskStatusCode(row.task) || 'unknown'}`">
          {{ getTaskStatusName(row.task) }}
        </text>
      </view>

      <view class="task-meta">
        <text class="task-copy">车辆：{{ row.display.vehicleName }}</text>
        <text class="task-copy">门店：{{ row.display.storeName }}</text>
        <text class="task-copy">联系人：{{ row.display.contactText }}</text>
        <text class="task-copy">截止时间：{{ row.display.dueAtText }}</text>
      </view>

      <view class="task-actions">
        <button class="ghost-btn" size="mini" @click="toggleExpand(row.task)">
          {{ isExpanded(row.task) ? '收起详情' : '查看详情' }}
        </button>
        <button
          v-if="getNextStatusCode(row.task)"
          class="primary-btn"
          size="mini"
          :disabled="isBusy(row.task)"
          @click="handleAdvance(row.task)"
        >
          {{ getAdvanceLabel(row.task) }}
        </button>
        <button
          v-if="canComplete(row.task)"
          class="success-btn"
          size="mini"
          :disabled="isBusy(row.task)"
          @click="handleComplete(row.task)"
        >
          完成任务
        </button>
      </view>

      <view v-if="isExpanded(row.task)" class="detail-panel">
        <text class="detail-copy">订单状态：{{ row.display.orderStatusName }}</text>
        <text class="detail-copy">取车时间：{{ row.display.pickupTimeText }}</text>
        <text class="detail-copy">还车时间：{{ row.display.returnTimeText }}</text>
        <text class="detail-copy">订单备注：{{ row.display.remarks }}</text>
        <text class="detail-copy">任务备注：{{ row.display.note }}</text>
        <text class="detail-copy">更新时间：{{ row.display.updatedAtText }}</text>
      </view>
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
  getTaskTypeName,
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
  TASK_STATUS_CHIPS,
  buildTaskQueryParams,
  canCompleteTask,
  createTaskCardRows,
  createTaskEmptyStateText,
  createTaskPageFlow,
  getNextTaskStatusCode,
  getTaskAdvanceLabel,
  isTaskBusy,
  isTaskExpanded,
  resolveExpandedTaskId
} from '@/utils/task-page-logic.mjs'

const tasks = ref([])
const activeStatus = ref('all')
const expandedTaskId = ref('')
const busyTaskId = ref('')
const errorText = ref('')
const loading = ref(false)
const refreshing = ref(false)
const totalCount = ref(0)
const lastUpdatedAt = ref('')
const taskActionDrafts = ref([])

const statusChips = computed(() => ensureArray(TASK_STATUS_CHIPS, 'tasks.statusChips'))
const taskList = computed(() => ensureArray(tasks.value, 'tasks.taskList'))

const activeStatusName = computed(() => {
  return statusChips.value.find((item) => item.code === activeStatus.value)?.name || '全部'
})
const heroSubtitle = computed(() => {
  const baseText = `${activeStatusName.value} / 共 ${totalCount.value} 项`
  return lastUpdatedAt.value ? `${baseText} / 更新于 ${lastUpdatedAt.value}` : baseText
})

const emptyStateText = computed(() => {
  return createTaskEmptyStateText(activeStatus.value, activeStatusName.value)
})
const taskRows = computed(() => ensureArray(createTaskCardRows(taskList.value), 'tasks.taskRows'))

function getNextStatusCode(task) {
  return getNextTaskStatusCode(task)
}

function getAdvanceLabel(task) {
  return getTaskAdvanceLabel(task)
}

function canComplete(task) {
  return canCompleteTask(task)
}

function isExpanded(task) {
  return isTaskExpanded(expandedTaskId.value, task)
}

function isBusy(task) {
  return isTaskBusy(busyTaskId.value, task)
}


function refreshTaskActionDrafts() {
  taskActionDrafts.value = filterTaskActionDraftsBySource(listTaskActionDrafts(), 'tasks')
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
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false)
    })
  })
}

const pageFlow = createTaskPageFlow({
  state: {
    tasks,
    activeStatus,
    expandedTaskId,
    busyTaskId,
    errorText,
    loading,
    refreshing,
    totalCount,
    lastUpdatedAt
  },
  getSession,
  fetchOpsTasks,
  updateFulfillmentTaskStatus,
  confirmAction,
  showToast: (options) => uni.showToast(options),
  reLaunch: (options) => uni.reLaunch(options),
  stopPullDownRefresh: () => uni.stopPullDownRefresh(),
  clearSession,
  delay: (callback, timeout) => setTimeout(callback, timeout),
  now: () => new Date().toISOString(),
  listTaskActionDrafts: () => filterTaskActionDraftsBySource(listTaskActionDrafts(), 'tasks'),
  saveTaskActionDraft: (draft) => {
    const savedDraft = saveTaskActionDraft(draft)
    refreshTaskActionDrafts()
    return savedDraft
  },
  removeTaskActionDraft: (draftKey) => {
    const remainingDrafts = removeTaskActionDraft(draftKey)
    taskActionDrafts.value = filterTaskActionDraftsBySource(remainingDrafts, 'tasks')
    return remainingDrafts
  }
})

const loadPage = pageFlow.loadPage
const selectStatus = pageFlow.selectStatus
const toggleExpand = pageFlow.toggleExpand

async function handleRefresh() {
  await loadPage()
}

const handleAdvance = pageFlow.handleAdvance
const handleComplete = pageFlow.handleComplete
async function handleRetryDraft(draft) {
  const result = await pageFlow.retryTaskActionDraft(draft)
  refreshTaskActionDrafts()
  return result
}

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
.notice-card,
.task-card {
  background: #ffffff;
  border-radius: 24rpx;
  box-shadow: 0 12rpx 40rpx rgba(15, 23, 42, 0.06);
}

.hero-card {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
  padding: 32rpx;
  margin-bottom: 24rpx;
}

.hero-kicker,
.hero-subtitle,
.task-copy,
.detail-copy,
.notice-copy {
  font-size: 24rpx;
  color: #64748b;
}

.hero-kicker,
.hero-title {
  display: block;
}

.hero-kicker {
  margin-bottom: 8rpx;
}

.hero-title {
  font-size: 38rpx;
  font-weight: 700;
  color: #1f2937;
}

.hero-subtitle {
  margin-top: 8rpx;
}

.refresh-btn {
  height: 64rpx;
  border-radius: 999rpx;
  background: #eef2ff;
  color: #4338ca;
  border: none;
}

.status-row {
  white-space: nowrap;
  margin-bottom: 20rpx;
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
  background: linear-gradient(135deg, #60a5fa, #2563eb);
  color: #ffffff;
}

.notice-card {
  padding: 28rpx;
  margin-bottom: 20rpx;
}

.notice-card--error {
  border: 2rpx solid rgba(239, 68, 68, 0.14);
}

.notice-title {
  display: block;
  margin-bottom: 12rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2937;
}

.task-card {
  padding: 28rpx;
  margin-bottom: 20rpx;
}

.task-top,
.task-actions {
  display: flex;
  align-items: center;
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
  font-weight: 600;
  color: #1f2937;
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

.task-meta,
.detail-panel {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 18rpx;
}

.task-actions {
  margin-top: 20rpx;
  justify-content: flex-start;
  flex-wrap: wrap;
}

.ghost-btn,
.primary-btn,
.success-btn {
  height: 64rpx;
  padding: 0 28rpx;
  border-radius: 999rpx;
  border: none;
  font-size: 24rpx;
}

.ghost-btn {
  background: #eef2ff;
  color: #4338ca;
}

.primary-btn {
  background: linear-gradient(135deg, #34d399, #10b981);
  color: #ffffff;
}

.success-btn {
  background: rgba(22, 101, 52, 0.12);
  color: #166534;
}

.detail-panel {
  margin-top: 24rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid #eef2f7;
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
