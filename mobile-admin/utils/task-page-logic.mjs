import {
  getOrderStatusName,
  getTaskStatusCode,
  getTaskStatusName,
  getTaskTypeName,
  normalizeOpsTaskPayload
} from './api-logic.mjs'
import { normalizeSession } from './session-core.mjs'
import {
  buildAdvanceTaskAction,
  buildCompleteTaskAction,
  performTaskAction
} from './task-action-logic.mjs'
import {
  TASK_ACTION_DRAFT_RETRY_SUCCESS_MESSAGE,
  TASK_ACTION_DRAFT_SAVED_MESSAGE,
  buildTaskActionDraft,
  getTaskActionDraftKeyFromDraft,
  getTaskActionDraftTaskId,
  normalizeTaskActionDraft
} from './task-action-drafts.mjs'

const STATUS_FLOW = {
  pending: 'accepted',
  accepted: 'in_progress',
  in_progress: ''
}

export const TASK_STATUS_CHIPS = [
  { code: 'all', name: '全部' },
  { code: 'pending', name: '待接单' },
  { code: 'accepted', name: '已接单' },
  { code: 'in_progress', name: '处理中' },
  { code: 'completed', name: '已完成' }
]

const TASK_STATUS_CODES = new Set(TASK_STATUS_CHIPS.map((item) => item.code))

function normalizeDisplayString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function fallbackDisplay(value) {
  return normalizeDisplayString(value) || '--'
}

function getTaskId(task) {
  return normalizeDisplayString(task?.id)
}

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function normalizeTaskStatusCode(statusCode) {
  const normalized = typeof statusCode === 'string' ? statusCode.trim() : ''
  return TASK_STATUS_CODES.has(normalized) ? normalized : 'all'
}

export function formatTaskPageTime(value) {
  if (!value) {
    return '--'
  }

  return String(value).replace('T', ' ').replace('Z', '').slice(0, 16)
}

export function buildTaskQueryParams(activeStatus) {
  const status = normalizeTaskStatusCode(activeStatus)

  if (status === 'all') {
    return {
      page: 1,
      pageSize: 20
    }
  }

  return {
    status,
    page: 1,
    pageSize: 20
  }
}

export function createTaskEmptyStateText(activeStatus, activeStatusName) {
  if (activeStatus === 'all') {
    return '当前暂无履约任务，下拉刷新可同步后端最新派发。'
  }

  return `当前没有${activeStatusName}任务。`
}

export function getNextTaskStatusCode(input) {
  return STATUS_FLOW[getTaskStatusCode(input)] || ''
}

export function getTaskAdvanceLabel(input) {
  const nextStatus = getNextTaskStatusCode(input)
  return nextStatus ? `推进到${getTaskStatusName(nextStatus)}` : '推进任务'
}

export function canCompleteTask(input) {
  return ['pending', 'accepted', 'in_progress'].includes(getTaskStatusCode(input))
}

export function resolveExpandedTaskId(expandedTaskId, nextTasks) {
  if (!expandedTaskId) {
    return ''
  }

  return nextTasks.some((task) => task.id === expandedTaskId) ? expandedTaskId : ''
}

export function buildTaskDetailExpansionPlan(currentExpandedTaskId, task) {
  const taskId = getTaskId(task)

  if (!taskId) {
    return {
      kind: 'invalid',
      reason: 'missing_task_id',
      expandedTaskId: currentExpandedTaskId || ''
    }
  }

  if (currentExpandedTaskId === taskId) {
    return {
      kind: 'collapsed',
      expandedTaskId: ''
    }
  }

  return {
    kind: 'expanded',
    expandedTaskId: taskId
  }
}

export function createTaskCardDisplay(task) {
  const contactName = fallbackDisplay(task?.contactName)
  const contactPhone = fallbackDisplay(task?.contactPhone)

  return {
    taskId: getTaskId(task),
    taskNo: fallbackDisplay(task?.taskNo),
    orderNo: fallbackDisplay(task?.orderNo),
    vehicleName: fallbackDisplay(task?.vehicleName),
    storeName: fallbackDisplay(task?.storeName),
    contactName,
    contactPhone,
    contactText: `${contactName} / ${contactPhone}`,
    dueAtText: formatTaskPageTime(task?.dueAt),
    orderStatusName: fallbackDisplay(getOrderStatusName({ status: task?.orderStatus })),
    pickupTimeText: formatTaskPageTime(task?.pickupTime),
    returnTimeText: formatTaskPageTime(task?.returnTime),
    remarks: fallbackDisplay(task?.remarks),
    note: fallbackDisplay(task?.note),
    updatedAtText: formatTaskPageTime(task?.updatedAt || task?.createdAt)
  }
}

export function createTaskCardRow(task) {
  if (!isPlainRecord(task)) {
    return null
  }

  const display = createTaskCardDisplay(task)
  if (!display.taskId) {
    return null
  }

  return {
    task,
    display,
    rowKey: `task-${display.taskId}`
  }
}

export function createTaskCardRows(tasks) {
  return Array.isArray(tasks)
    ? tasks.map((task) => createTaskCardRow(task)).filter(Boolean)
    : []
}

export function isTaskExpanded(expandedTaskId, task) {
  const taskId = getTaskId(task)
  return Boolean(expandedTaskId && taskId && expandedTaskId === taskId)
}

export function isTaskBusy(busyTaskId, task) {
  const taskId = getTaskId(task)
  return Boolean(busyTaskId && taskId && busyTaskId === taskId)
}

function normalizeTaskTotalCount(total, fallback) {
  return Number.isInteger(total) && total >= 0 ? total : fallback
}

export function createTaskPageFlow({
  state,
  getSession,
  fetchOpsTasks,
  updateFulfillmentTaskStatus,
  confirmAction,
  showToast,
  reLaunch,
  stopPullDownRefresh,
  clearSession,
  delay = setTimeout,
  now = () => new Date().toISOString(),
  listTaskActionDrafts = () => [],
  saveTaskActionDraft = () => null,
  removeTaskActionDraft = () => []
}) {
  async function ensureSession({ pullDown = false } = {}) {
    const session = getSession()
    if (!normalizeSession(session)) {
      reLaunch({ url: '/pages/login/index' })
      if (pullDown) {
        stopPullDownRefresh()
      }
      return false
    }

    return true
  }

  function redirectToLogin(message) {
    clearSession()
    showToast({
      title: message || '登录已过期',
      icon: 'none'
    })
    delay(() => {
      reLaunch({ url: '/pages/login/index' })
    }, 600)
  }

  function isUnauthorizedError(error) {
    return error?.statusCode === 401 || error?.code === 401
  }

  function isRetryableDraftError(error) {
    const statusCode = Number(error?.statusCode ?? error?.code ?? 0)
    return !statusCode || statusCode >= 500
  }

  function createFlowErrorResult(error, fallbackMessage) {
    const message = error?.message || fallbackMessage

    if (isUnauthorizedError(error)) {
      return {
        kind: 'unauthorized',
        message
      }
    }

    return {
      kind: 'error',
      message
    }
  }

  function showError(error, fallbackMessage) {
    const message = error?.message || fallbackMessage
    state.errorText.value = message

    if (isUnauthorizedError(error)) {
      redirectToLogin(message)
      return
    }

    showToast({
      title: message,
      icon: 'none'
    })
  }

  function showDraftSaved(draft) {
    state.errorText.value = TASK_ACTION_DRAFT_SAVED_MESSAGE
    showToast({
      title: TASK_ACTION_DRAFT_SAVED_MESSAGE,
      icon: 'none'
    })

    return {
      kind: 'draft_saved',
      message: TASK_ACTION_DRAFT_SAVED_MESSAGE,
      draftKey: draft.key
    }
  }

  function saveFailedActionDraft(task, action, source) {
    const draft = buildTaskActionDraft({
      task,
      action,
      source,
      now
    })

    return draft ? saveTaskActionDraft(draft) : null
  }

  function getPendingTaskActionDrafts() {
    return typeof listTaskActionDrafts === 'function' ? listTaskActionDrafts() : []
  }

  async function loadTasks() {
    const payload = await fetchOpsTasks(buildTaskQueryParams(state.activeStatus.value))
    const nextTasks = Array.isArray(payload?.tasks)
      ? payload.tasks
          .map((task) => normalizeOpsTaskPayload(task))
          .filter(Boolean)
      : []
    const visibleTasks = createTaskCardRows(nextTasks).map((row) => row.task)

    state.tasks.value = Array.isArray(visibleTasks) ? visibleTasks : []
    state.totalCount.value = normalizeTaskTotalCount(payload?.pagination?.total, state.tasks.value.length)
    state.expandedTaskId.value = resolveExpandedTaskId(state.expandedTaskId.value, state.tasks.value)

    return state.tasks.value
  }

  function markPageFresh() {
    state.errorText.value = ''
    state.lastUpdatedAt.value = formatTaskPageTime(now())
  }

  async function loadPage({ pullDown = false } = {}) {
    if (state.loading.value || state.refreshing.value) {
      if (pullDown) {
        stopPullDownRefresh()
      }
      return { kind: 'busy' }
    }

    const valid = await ensureSession({ pullDown })
    if (!valid) {
      return { kind: 'redirect' }
    }

    if (pullDown) {
      state.refreshing.value = true
    } else {
      state.loading.value = true
    }

    state.errorText.value = ''

    try {
      const tasks = await loadTasks()
      state.lastUpdatedAt.value = formatTaskPageTime(now())
      return tasks
    } catch (error) {
      showError(error, '任务列表加载失败')
      return createFlowErrorResult(error, '任务列表加载失败')
    } finally {
      state.loading.value = false
      state.refreshing.value = false
      if (pullDown) {
        stopPullDownRefresh()
      }
    }
  }

  async function selectStatus(statusCode) {
    const nextStatus = normalizeTaskStatusCode(statusCode)

    if (state.activeStatus.value === nextStatus && state.tasks.value.length > 0) {
      return { kind: 'skipped' }
    }

    const previousStatus = state.activeStatus.value
    state.activeStatus.value = nextStatus
    const result = await loadPage()

    if (!Array.isArray(result)) {
      state.activeStatus.value = previousStatus
    }

    return result
  }

  function toggleExpand(task) {
    const plan = buildTaskDetailExpansionPlan(state.expandedTaskId.value, task)

    if (plan.kind !== 'invalid') {
      state.expandedTaskId.value = plan.expandedTaskId
    }

    return plan
  }

  async function handleAdvance(task) {
    const taskId = typeof task?.id === 'string' ? task.id.trim() : ''
    if (!taskId) {
      return {
        kind: 'invalid',
        reason: 'missing_task_id'
      }
    }

    if (state.busyTaskId.value === taskId) {
      return { kind: 'busy' }
    }

    const action = buildAdvanceTaskAction(task, {
      getNextTaskStatusCode,
      getTaskStatusName
    })

    if (!action) {
      return { kind: 'cancelled' }
    }

    state.busyTaskId.value = taskId

    try {
      const result = await performTaskAction({
        task,
        action,
        confirmAction,
        updateFulfillmentTaskStatus,
        reloadTasks: loadTasks
      })

      if (result.kind === 'success') {
        markPageFresh()
        showToast({
          title: result.successMessage,
          icon: 'success'
        })
      } else if (result.kind === 'error') {
        if (isRetryableDraftError(result.error)) {
          const draft = saveFailedActionDraft(task, action, 'tasks')
          if (draft) {
            return showDraftSaved(draft)
          }
        }

        showError(result.error, '任务推进失败')
        return createFlowErrorResult(result.error, '任务推进失败')
      }

      return result
    } finally {
      state.busyTaskId.value = ''
    }
  }

  async function handleComplete(task) {
    const taskId = typeof task?.id === 'string' ? task.id.trim() : ''
    if (!taskId) {
      return {
        kind: 'invalid',
        reason: 'missing_task_id'
      }
    }

    if (state.busyTaskId.value === taskId) {
      return { kind: 'busy' }
    }

    const action = buildCompleteTaskAction(task, {
      getTaskTypeName
    })

    state.busyTaskId.value = taskId

    try {
      const result = await performTaskAction({
        task,
        action,
        confirmAction,
        updateFulfillmentTaskStatus,
        reloadTasks: loadTasks
      })

      if (result.kind === 'success') {
        markPageFresh()
        showToast({
          title: result.successMessage,
          icon: 'success'
        })
      } else if (result.kind === 'error') {
        if (isRetryableDraftError(result.error)) {
          const draft = saveFailedActionDraft(task, action, 'tasks')
          if (draft) {
            return showDraftSaved(draft)
          }
        }

        showError(result.error, '任务完成失败')
        return createFlowErrorResult(result.error, '任务完成失败')
      }

      return result
    } finally {
      state.busyTaskId.value = ''
    }
  }

  async function retryTaskActionDraft(draft) {
    const normalizedDraft = normalizeTaskActionDraft(draft)
    const taskId = getTaskActionDraftTaskId(normalizedDraft)
    const draftKey = getTaskActionDraftKeyFromDraft(normalizedDraft)

    if (!normalizedDraft || !taskId || !draftKey) {
      return {
        kind: 'invalid',
        reason: 'missing_draft'
      }
    }

    if (state.busyTaskId.value === taskId) {
      return { kind: 'busy' }
    }

    state.busyTaskId.value = taskId

    try {
      await updateFulfillmentTaskStatus(taskId, normalizedDraft.nextStatus, normalizedDraft.note, normalizedDraft.submitPayload)
      const tasks = await loadTasks()
      removeTaskActionDraft(draftKey)
      markPageFresh()
      showToast({
        title: TASK_ACTION_DRAFT_RETRY_SUCCESS_MESSAGE,
        icon: 'success'
      })

      return {
        kind: 'success',
        successMessage: TASK_ACTION_DRAFT_RETRY_SUCCESS_MESSAGE,
        tasks
      }
    } catch (error) {
      showError(error, '草稿重试失败')
      return createFlowErrorResult(error, '草稿重试失败')
    } finally {
      state.busyTaskId.value = ''
    }
  }

  return {
    ensureSession,
    showError,
    loadTasks,
    loadPage,
    selectStatus,
    toggleExpand,
    handleAdvance,
    handleComplete,
    retryTaskActionDraft,
    getPendingTaskActionDrafts
  }
}
