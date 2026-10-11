<template>
  <view class="page">
    <view class="hero-card">
      <view>
        <text class="hero-kicker">现场执行</text>
        <text class="hero-title">订单现场记录</text>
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

    <view v-if="!loading && taskList.length === 0" class="notice-card">
      <text class="notice-title">暂无现场记录</text>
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
        <text class="task-copy">车辆：{{ row.display.vehicleName }} · {{ row.display.vehicleTypeLabel }}</text>
        <text class="task-copy">门店：{{ row.display.storeName }}</text>
        <text class="task-copy">联系人：{{ row.display.contactText }}</text>
        <text class="task-copy">截止时间：{{ row.display.dueAtText }}</text>
      </view>

      <view class="task-actions">
        <button class="ghost-btn" size="mini" @click="showElectronicContracts(row.task)">合同状态</button>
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
        <VehicleAcceptanceDraft v-if="unifiedAcceptanceEnabled && ['pickup', 'return'].includes(row.task.taskType)" :task-id="row.task.id" />
        <text class="detail-copy">订单状态：{{ row.display.orderStatusName }}</text>
        <text class="detail-copy">取车时间：{{ row.display.pickupTimeText }}</text>
        <text class="detail-copy">还车时间：{{ row.display.returnTimeText }}</text>
        <text class="detail-copy">订单备注：{{ row.display.remarks }}</text>
        <text class="detail-copy">任务备注：{{ row.display.note }}</text>
        <text class="detail-copy">更新时间：{{ row.display.updatedAtText }}</text>
        <view v-for="item in row.display.specificationRows" :key="item.label" class="detail-copy">{{ item.label }}：{{ item.value }}</view>

        <view v-if="canSubmitStructuredResult(row.task)" class="completion-form">
          <text class="detail-title">现场完成结果</text>
          <textarea
            class="form-textarea"
            :value="getCompletionDraft(row.task).summary"
            placeholder="请填写现场处理结果，例如交车验车、还车验车、整备范围或维修项目"
            @input="updateCompletionDraft(row.task, 'summary', $event.detail.value)"
          />
          <textarea
            class="form-textarea"
            :value="getCompletionDraft(row.task).inspectionNote"
            placeholder="验车单记录，例如外观、内饰、油电水、随车设备和整备结论"
            @input="updateCompletionDraft(row.task, 'inspectionNote', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).assetIds"
            placeholder="已上传媒体资产编号，多个用英文逗号分隔"
            @input="updateCompletionDraft(row.task, 'assetIds', $event.detail.value)"
          />
          <view class="tool-row">
            <button class="ghost-btn tool-btn" size="mini" :disabled="isBusy(row.task)" @click.stop="handleCapturePhoto(row.task)">
              拍照上传
            </button>
            <button class="ghost-btn tool-btn" size="mini" :disabled="isBusy(row.task)" @click.stop="handleScanCode(row.task)">
              扫码填入
            </button>
            <button class="ghost-btn tool-btn" size="mini" :disabled="isBusy(row.task)" @click.stop="handleCollectLocation(row.task)">
              读取定位
            </button>
          </view>
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).vin"
            placeholder="关联 VIN，可选"
            @input="updateCompletionDraft(row.task, 'vin', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).signatureSigner"
            placeholder="签名人姓名，可选"
            @input="updateCompletionDraft(row.task, 'signatureSigner', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).signatureAssetId"
            placeholder="签名凭证资产编号，可选"
            @input="updateCompletionDraft(row.task, 'signatureAssetId', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).locationAddress"
            placeholder="定位地址或现场位置，可选"
            @input="updateCompletionDraft(row.task, 'locationAddress', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).latitude"
            placeholder="纬度，可选"
            @input="updateCompletionDraft(row.task, 'latitude', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).longitude"
            placeholder="经度，可选"
            @input="updateCompletionDraft(row.task, 'longitude', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).scanCode"
            placeholder="扫码结果，可选"
            @input="updateCompletionDraft(row.task, 'scanCode', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).scanSource"
            placeholder="扫码来源，例如 vehicle_vin，可选"
            @input="updateCompletionDraft(row.task, 'scanSource', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).offlineDraftId"
            placeholder="离线草稿编号，可选"
            @input="updateCompletionDraft(row.task, 'offlineDraftId', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).offlineSavedAt"
            placeholder="离线草稿保存时间，可选"
            @input="updateCompletionDraft(row.task, 'offlineSavedAt', $event.detail.value)"
          />
          <view class="tool-row">
            <button class="ghost-btn tool-btn" size="mini" :disabled="isBusy(row.task)" @click.stop="handleSaveOfflineDraft(row.task)">
              保存草稿
            </button>
            <button class="ghost-btn tool-btn" size="mini" :disabled="isBusy(row.task)" @click.stop="handleLoadOfflineDraft(row.task)">
              读取草稿
            </button>
          </view>
          <textarea
            class="form-textarea"
            :value="getCompletionDraft(row.task).exceptionDescription"
            placeholder="异常说明，可选"
            @input="updateCompletionDraft(row.task, 'exceptionDescription', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).exceptionSeverity"
            placeholder="异常等级，例如 normal，可选"
            @input="updateCompletionDraft(row.task, 'exceptionSeverity', $event.detail.value)"
          />
          <input
            class="form-input"
            :value="getCompletionDraft(row.task).exceptionPhotos"
            placeholder="异常照片 URL，可选，多个用逗号分隔"
            @input="updateCompletionDraft(row.task, 'exceptionPhotos', $event.detail.value)"
          />
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import VehicleAcceptanceDraft from '../../components/VehicleAcceptanceDraft.vue'
const unifiedAcceptanceEnabled = import.meta.env?.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
import { computed, ref } from 'vue'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { API_BASE_URL, get } from '@/utils/request'

async function showElectronicContracts(task) {
  try {
    const response = await get(`/ops/v1/tasks/${encodeURIComponent(task.id)}/electronic-contracts`)
    const records = response.data || []
    const labels = { draft: '准备中', sending: '发起中', uncertain: '待核实', pending: '待签署', signed: '已签待保全', preserved: '已保全', refused: '已拒签', voided: '已作废' }
    uni.showModal({ title: '合同状态', content: records.length ? records.map(item => `${item.title}：${labels[item.status] || '待核实'}`).join('\n') : '该订单暂无电子合同。合同签署不代表现场交接完成。', showCancel: false })
  } catch { uni.showToast({ title: '无法读取合同状态', icon: 'none' }) }
}
import {
  fetchOpsTasks,
  getTaskStatusCode,
  getTaskStatusName,
  getTaskTypeName,
  updateFulfillmentTaskStatus
} from '@/utils/api'
import { clearSession, getAccessToken, getSession } from '@/utils/session'
import { ensureArray } from '@/utils/array-guard.mjs'
import { createOnsiteTooling } from '@/utils/onsite-tooling.mjs'
import {
  TASK_STATUS_CHIPS,
  canCompleteTask,
  createTaskCardRows,
  createTaskEmptyStateText,
  createTaskPageFlow,
  getNextTaskStatusCode,
  getTaskAdvanceLabel,
  canSubmitStructuredCompletionResult,
  isTaskBusy,
  isTaskExpanded,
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
const completionDrafts = ref({})
const onsiteTooling = createOnsiteTooling({
  uniApi: uni,
  apiBaseUrl: API_BASE_URL,
  getAccessToken,
  now: () => new Date().toISOString()
})

const statusChips = computed(() => ensureArray(TASK_STATUS_CHIPS, 'tasks.statusChips'))
const taskList = computed(() => ensureArray(tasks.value, 'tasks.taskList'))

const activeStatusName = computed(() => {
  return statusChips.value.find((item) => item.code === activeStatus.value)?.name || '全部'
})
const heroSubtitle = computed(() => {
  const baseText = `${activeStatusName.value} / 现场记录共 ${totalCount.value} 项`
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

function canSubmitStructuredResult(task) {
  return canSubmitStructuredCompletionResult(task)
}

function isExpanded(task) {
  return isTaskExpanded(expandedTaskId.value, task)
}

function isBusy(task) {
  return isTaskBusy(busyTaskId.value, task)
}

function getTaskId(task) {
  return typeof task?.id === 'string' ? task.id.trim() : ''
}

function getCompletionDraft(task) {
  const taskId = getTaskId(task)
  return taskId ? completionDrafts.value[taskId] || {} : {}
}

function updateCompletionDraft(task, field, value) {
  const taskId = getTaskId(task)
  if (!taskId) {
    return
  }

  completionDrafts.value = {
    ...completionDrafts.value,
    [taskId]: {
      ...getCompletionDraft(task),
      [field]: value
    }
  }
}

function replaceCompletionDraft(task, nextDraft) {
  const taskId = getTaskId(task)
  if (!taskId || !nextDraft || typeof nextDraft !== 'object') {
    return
  }

  completionDrafts.value = {
    ...completionDrafts.value,
    [taskId]: {
      ...getCompletionDraft(task),
      ...nextDraft
    }
  }
}

async function runCompletionTool(task, action, successTitle, fallbackTitle) {
  try {
    const nextDraft = await action(task, getCompletionDraft(task))
    replaceCompletionDraft(task, nextDraft)
    uni.showToast({
      title: successTitle,
      icon: 'success'
    })
    return {
      kind: 'success',
      draft: nextDraft
    }
  } catch (error) {
    uni.showToast({
      title: error?.message || fallbackTitle,
      icon: 'none'
    })
    return {
      kind: 'error',
      error
    }
  }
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
  now: () => new Date().toISOString()
})

const loadPage = pageFlow.loadPage
const selectStatus = pageFlow.selectStatus
const toggleExpand = pageFlow.toggleExpand

async function handleRefresh() {
  await loadPage()
}

const handleAdvance = pageFlow.handleAdvance

function handleCapturePhoto(task) {
  return runCompletionTool(
    task,
    onsiteTooling.captureEvidencePhoto,
    '照片已上传',
    '照片上传失败'
  )
}

function handleScanCode(task) {
  return runCompletionTool(
    task,
    onsiteTooling.scanVehicleCode,
    '扫码已填入',
    '扫码失败'
  )
}

function handleCollectLocation(task) {
  return runCompletionTool(
    task,
    onsiteTooling.collectCurrentLocation,
    '定位已填入',
    '定位失败'
  )
}

function handleSaveOfflineDraft(task) {
  return runCompletionTool(
    task,
    onsiteTooling.saveOfflineDraft,
    '草稿已保存',
    '草稿保存失败'
  )
}

async function handleLoadOfflineDraft(task) {
  const nextDraft = await onsiteTooling.loadOfflineDraft(task)
  if (!Object.keys(nextDraft).length) {
    uni.showToast({
      title: '暂无离线草稿',
      icon: 'none'
    })
    return {
      kind: 'empty'
    }
  }

  replaceCompletionDraft(task, nextDraft)
  uni.showToast({
    title: '草稿已读取',
    icon: 'success'
  })
  return {
    kind: 'success',
    draft: nextDraft
  }
}

async function handleComplete(task) {
  const result = await pageFlow.handleComplete(task, getCompletionDraft(task))
  if (result.kind === 'success') {
    await onsiteTooling.clearOfflineDraft(task)
  }
  return result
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
.notice-card,
.task-card {
  background: #ffffff;
  border-radius: 16rpx;
  box-shadow: 0 12rpx 40rpx rgba(15, 23, 42, 0.06);
}

.hero-card {
  display: flex;
  align-items: flex-start;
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
  flex: 0 0 96rpx;
  min-width: 96rpx;
  min-height: 72rpx;
  padding: 0 20rpx;
  border-radius: 16rpx;
  background: #eaf2ff;
  color: #185abc;
  border: none;
  white-space: nowrap;
}

.status-row {
  white-space: nowrap;
  margin-bottom: 20rpx;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 72rpx;
  padding: 0 28rpx;
  margin-right: 16rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #475569;
  font-size: 24rpx;
}

.status-chip--active {
  background: #185abc;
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
  border-radius: 12rpx;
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

.tool-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.ghost-btn,
.primary-btn,
.success-btn {
  min-height: 72rpx;
  padding: 0 28rpx;
  border-radius: 16rpx;
  border: none;
  font-size: 24rpx;
}

.ghost-btn {
  background: #eaf2ff;
  color: #185abc;
}

.primary-btn {
  background: #168a4a;
  color: #ffffff;
}

.success-btn {
  background: rgba(22, 101, 52, 0.12);
  color: #166534;
}

.tool-btn {
  margin: 0;
}

.detail-panel {
  margin-top: 24rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid #eef2f7;
}

.detail-title {
  font-size: 26rpx;
  font-weight: 600;
  color: #0f172a;
}

.completion-form {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 18rpx;
  padding: 18rpx;
  border-radius: 18rpx;
  background: #f8fafc;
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
</style>
