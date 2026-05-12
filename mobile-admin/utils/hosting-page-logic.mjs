import {
  buildHostingVerifyCompleteAction,
  createHostingSummary,
  filterHostingTasksByView,
  formatHostingTime,
  getHostingApplicationNo,
  getHostingTaskScopeLabel,
  normalizeHostingViewCode
} from './hosting-logic.mjs'
import { getTaskTypeName, normalizeOpsTaskPayload } from './api-logic.mjs'
import { normalizeSession } from './session-core.mjs'
import { performTaskAction } from './task-action-logic.mjs'
import {
  TASK_ACTION_DRAFT_RETRY_SUCCESS_MESSAGE,
  TASK_ACTION_DRAFT_SAVED_MESSAGE,
  buildTaskActionDraft,
  getTaskActionDraftKeyFromDraft,
  getTaskActionDraftTaskId,
  normalizeTaskActionDraft
} from './task-action-drafts.mjs'

export const HOSTING_PAGE_SIZE = 50
export const HOSTING_MAX_PAGES = 10

export function getHostingPageInitialState(session) {
  return {
    shouldRedirectToLogin: !normalizeSession(session)
  }
}

function normalizeTotalPages(pages) {
  return Number.isInteger(pages) && pages >= 0 ? pages : 0
}

function normalizeDisplayString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function fallbackDisplay(value) {
  return normalizeDisplayString(value) || '--'
}

function getHostingTaskId(task) {
  return normalizeDisplayString(task?.id)
}

export function createHostingTaskCardDisplay(task) {
  const contactName = fallbackDisplay(task?.contactName)
  const contactPhone = fallbackDisplay(task?.contactPhone)

  return {
    taskId: getHostingTaskId(task),
    scopeLabel: getHostingTaskScopeLabel(task),
    taskTypeName: fallbackDisplay(getTaskTypeName(task)),
    taskNo: fallbackDisplay(task?.taskNo),
    applicationNo: fallbackDisplay(getHostingApplicationNo(task)),
    orderNo: fallbackDisplay(task?.orderNo),
    vehicleName: fallbackDisplay(task?.vehicleName),
    storeName: fallbackDisplay(task?.storeName),
    contactName,
    contactPhone,
    contactText: `${contactName} / ${contactPhone}`,
    dueAtText: formatHostingTime(task?.dueAt),
    updatedAtText: formatHostingTime(task?.updatedAt || task?.createdAt)
  }
}

export function isHostingTaskBusy(activeTaskId, task) {
  const normalizedActiveTaskId = normalizeDisplayString(activeTaskId)
  const taskId = getHostingTaskId(task)
  return Boolean(normalizedActiveTaskId && taskId && normalizedActiveTaskId === taskId)
}

export async function loadAllOpsTasks({
  fetchOpsTasks,
  pageSize = HOSTING_PAGE_SIZE,
  maxPages = HOSTING_MAX_PAGES
}) {
  const tasks = []

  for (let page = 1; page <= maxPages; page += 1) {
    const payload = await fetchOpsTasks({
      page,
      pageSize
    })
    const nextTasks = Array.isArray(payload?.tasks)
      ? payload.tasks
          .map((task) => normalizeOpsTaskPayload(task))
          .filter(Boolean)
      : []
    const totalPages = normalizeTotalPages(payload?.pagination?.pages)

    tasks.push(...nextTasks)

    if (nextTasks.length === 0 || totalPages === 0 || page >= totalPages) {
      break
    }
  }

  return tasks
}

export async function loadHostingPageData({
  fetchOpsTasks,
  clearSession,
  now = Date.now,
  listTaskActionDrafts = () => [],
  saveTaskActionDraft = () => null,
  removeTaskActionDraft = () => []
}) {
  try {
    const allTasks = await loadAllOpsTasks({
      fetchOpsTasks
    })
    const hostingTasks = filterHostingTasksByView(allTasks, 'all')

    return {
      kind: 'success',
      tasks: hostingTasks,
      summary: createHostingSummary(hostingTasks),
      loadedAt: now()
    }
  } catch (error) {
    if (error?.statusCode === 401 || error?.code === 401) {
      clearSession()

      return {
        kind: 'unauthorized',
        message: error?.message || ''
      }
    }

    return {
      kind: 'error',
      message: error?.message || ''
    }
  }
}

export function createHostingPageFlow({
  state,
  getSession,
  clearSession,
  fetchOpsTasks,
  updateFulfillmentTaskStatus,
  confirmAction,
  showToast,
  reLaunch,
  stopPullDownRefresh,
  switchTab,
  delay = setTimeout,
  now = Date.now,
  listTaskActionDrafts = () => [],
  saveTaskActionDraft = () => null,
  removeTaskActionDraft = () => []
}) {
  function redirectToLogin(message, { shouldClearSession = true } = {}) {
    if (shouldClearSession) {
      clearSession()
    }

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

  function createUnauthorizedResult(error, fallbackMessage) {
    return {
      kind: 'unauthorized',
      message: error?.message || fallbackMessage
    }
  }

  function createErrorResult(error, fallbackMessage) {
    return {
      kind: 'error',
      message: error?.message || fallbackMessage
    }
  }

  function showError(error, fallbackMessage, { sessionAlreadyCleared = false } = {}) {
    const message = error?.message || fallbackMessage
    state.errorText.value = message

    if (isUnauthorizedError(error)) {
      redirectToLogin(message, {
        shouldClearSession: !sessionAlreadyCleared
      })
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

  async function loadPage({ pullDown = false } = {}) {
    if (state.loading.value || state.refreshing.value) {
      if (pullDown) {
        stopPullDownRefresh()
      }
      return { kind: 'busy' }
    }

    const session = getSession()
    const initialState = getHostingPageInitialState(session)

    if (initialState.shouldRedirectToLogin) {
      if (pullDown) {
        stopPullDownRefresh()
      }
      reLaunch({ url: '/pages/login/index' })
      return { kind: 'redirect' }
    }

    if (pullDown) {
      state.refreshing.value = true
    } else {
      state.loading.value = true
    }

    state.errorText.value = ''

    try {
      const result = await loadHostingPageData({
        fetchOpsTasks,
        clearSession,
        now
      })

      if (result.kind === 'success') {
        state.allHostingTasks.value = Array.isArray(result.tasks) ? result.tasks : []
        state.summary.value = result.summary
        state.lastUpdatedAt.value = formatHostingTime(result.loadedAt)
      } else {
        showError(
          {
            message: result.message,
            statusCode: result.kind === 'unauthorized' ? 401 : 500
          },
          '托管任务加载失败',
          {
            sessionAlreadyCleared: result.kind === 'unauthorized'
          }
        )
      }

      return result
    } finally {
      state.loading.value = false
      state.refreshing.value = false

      if (pullDown) {
        stopPullDownRefresh()
      }
    }
  }

  function selectView(viewCode) {
    state.activeView.value = normalizeHostingViewCode(viewCode)
  }

  function handleRefresh() {
    return loadPage()
  }

  async function reloadHostingTasksAfterAction() {
    const allTasks = await loadAllOpsTasks({
      fetchOpsTasks
    })
    const hostingTasks = filterHostingTasksByView(allTasks, 'all')

    state.allHostingTasks.value = Array.isArray(hostingTasks) ? hostingTasks : []
    state.summary.value = createHostingSummary(hostingTasks)
    state.lastUpdatedAt.value = formatHostingTime(now())
    state.errorText.value = ''

    return state.allHostingTasks.value
  }

  async function handleCompleteVerification(task) {
    const taskId = getHostingTaskId(task)
    if (!taskId) {
      return {
        kind: 'invalid',
        reason: 'missing_task_id'
      }
    }

    if (isHostingTaskBusy(state.activeTaskId.value, task)) {
      return { kind: 'busy' }
    }

    state.activeTaskId.value = taskId

    try {
      const action = buildHostingVerifyCompleteAction(task)
      const result = await performTaskAction({
        task,
        action,
        confirmAction,
        updateFulfillmentTaskStatus,
        reloadTasks: reloadHostingTasksAfterAction
      })

      if (result.kind === 'success') {
        showToast({
          title: result.successMessage,
          icon: 'success'
        })
      } else if (result.kind === 'error') {
        if (isRetryableDraftError(result.error)) {
          const draft = saveFailedActionDraft(task, action, 'hosting')
          if (draft) {
            return showDraftSaved(draft)
          }
        }

        showError(result.error, 'Verification update failed')
        if (isUnauthorizedError(result.error)) {
          return createUnauthorizedResult(result.error, 'Verification update failed')
        }

        return createErrorResult(result.error, 'Verification update failed')
      }

      return result
    } finally {
      state.activeTaskId.value = ''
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

    if (isHostingTaskBusy(state.activeTaskId.value, { id: taskId })) {
      return { kind: 'busy' }
    }

    state.activeTaskId.value = taskId

    try {
      await updateFulfillmentTaskStatus(taskId, normalizedDraft.nextStatus, normalizedDraft.note, normalizedDraft.submitPayload)
      const tasks = await reloadHostingTasksAfterAction()
      removeTaskActionDraft(draftKey)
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
      showError(error, 'Verification draft retry failed')
      if (isUnauthorizedError(error)) {
        return createUnauthorizedResult(error, 'Verification draft retry failed')
      }

      return createErrorResult(error, 'Verification draft retry failed')
    } finally {
      state.activeTaskId.value = ''
    }
  }

  function goToTasks() {
    switchTab({ url: '/pages/tasks/index' })
  }

  function goToWorkbench() {
    switchTab({ url: '/pages/workbench/index' })
  }

  return {
    showError,
    loadPage,
    selectView,
    handleRefresh,
    handleCompleteVerification,
    retryTaskActionDraft,
    getPendingTaskActionDrafts,
    goToTasks,
    goToWorkbench
  }
}
