import { getVehicleTypeLabel } from './vehicle-types.mjs'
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
  canCollectStructuredCompletionResult,
  performTaskAction,
  requiresInspectionEvidence
} from './task-action-logic.mjs'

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

function normalizeCompletionSummary(completionInput) {
  return typeof completionInput?.summary === 'string' ? completionInput.summary.trim() : ''
}

function normalizeCompletionPhotoText(value) {
  return typeof value === 'string' ? value.trim() : ''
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
  const baseQuery = {
    domain: 'rental',
    page: 1,
    pageSize: 20
  }

  if (status === 'all') {
    return baseQuery
  }

  return {
    ...baseQuery,
    status,
    page: 1,
    pageSize: 20
  }
}

export function createTaskEmptyStateText(activeStatus, activeStatusName) {
  if (activeStatus === 'all') {
    return '当前暂无订单现场执行记录，下拉刷新可同步后端最新节点。'
  }

  return `当前没有${activeStatusName}订单现场执行记录。`
}

export function getNextTaskStatusCode(input) {
  const status = getTaskStatusCode(input)
  return Object.prototype.hasOwnProperty.call(STATUS_FLOW, status) ? STATUS_FLOW[status] : ''
}

export function getTaskAdvanceLabel(input) {
  const nextStatus = getNextTaskStatusCode(input)
  return nextStatus ? `记录为${getTaskStatusName(nextStatus)}` : '处理记录'
}

export function canCompleteTask(input) {
  return ['pending', 'accepted', 'in_progress'].includes(getTaskStatusCode(input))
}

export function canSubmitStructuredCompletionResult(input) {
  return canCollectStructuredCompletionResult(input)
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
    vehicleTypeLabel: getVehicleTypeLabel(task?.vehicleType),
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
  now = () => new Date().toISOString()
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
        showError(result.error, '现场记录处理失败')
        return createFlowErrorResult(result.error, '现场记录处理失败')
      }

      return result
    } finally {
      state.busyTaskId.value = ''
    }
  }

  async function handleComplete(task, completionInput) {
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

    if (canCollectStructuredCompletionResult(task) && !normalizeCompletionSummary(completionInput)) {
      const message = '请填写现场完成结果后再完成记录'
      showToast({
        title: message,
        icon: 'none'
      })
      return {
        kind: 'invalid',
        reason: 'missing_completion_result',
        message
      }
    }

    if (
      requiresInspectionEvidence(task) &&
      !normalizeCompletionPhotoText(completionInput?.assetIds) &&
      !normalizeCompletionPhotoText(completionInput?.signatureAssetId) &&
      !normalizeCompletionPhotoText(completionInput?.exceptionAssetIds)
    ) {
      const message = '请上传现场照片后再完成记录'
      showToast({
        title: message,
        icon: 'none'
      })
      return {
        kind: 'invalid',
        reason: 'missing_completion_photos',
        message
      }
    }

    const action = buildCompleteTaskAction(task, {
      getTaskTypeName
    }, completionInput)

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
        showError(result.error, '现场记录完成失败')
        return createFlowErrorResult(result.error, '现场记录完成失败')
      }

      return result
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
    handleComplete
  }
}
const contractStatusLabels = new Map([
  ['draft', '准备中'], ['sending', '发起中'], ['uncertain', '待核实'], ['pending', '待签署'],
  ['signed', '已签待保全'], ['preserved', '已保全'], ['refused', '已拒签'], ['voided', '已作废']
])

const workOrderSources = new Map([
  ['manual', '人工任务'], ['order_incident_report', '租赁异常单'], ['fulfillment_task', '履约任务'],
  ['cooperation_service_order', '合作服务预约'], ['cooperation_procurement_order', '采购履约']
])
const workOrderStatuses = new Map([
  ['draft', '草稿'], ['pending_source', '待生成执行'], ['published', '待接单'], ['accepted', '已接单'],
  ['pending_acceptance', '待验收'], ['returned_for_rework', '退回整改'], ['completed', '已完成'], ['cancelled', '已取消']
])

export function getServiceWorkOrderSourceText(source) {
  return source ? workOrderSources.get(source) ?? '来源待核查' : '人工任务'
}

export function getServiceWorkOrderStatusText(status) {
  return workOrderStatuses.get(status) ?? '状态待核查'
}

export function getTaskContractStatusText(status) {
  return contractStatusLabels.get(status) ?? '待核实'
}

export function getTaskContractStartEndpoint(task) {
  if (!['pending', 'accepted', 'in_progress'].includes(getTaskStatusCode(task))) return ''
  const orderStatus = getTaskStatusCode({ status: task?.orderStatus })
  if (task?.taskType === 'pickup' && orderStatus === 'ready') return 'electronic-contracts'
  if (task?.taskType === 'incident_followup' && ['in_use', 'suspended'].includes(orderStatus)) return 'incident-agreement'
  return ''
}

export function formatTaskContractRecords(records) {
  return Array.isArray(records) && records.length
    ? records.map(item => `${item.title || '电子合同'}：${getTaskContractStatusText(item.status)}`).join('\n')
    : '该订单暂无电子合同。合同签署不代表现场交接完成。'
}

export function createTaskContractActions({ get, post, busyTaskId }) {
  const taskPath = id => `/ops/v1/tasks/${encodeURIComponent(id)}`
  return {
    async load(taskId) {
      return formatTaskContractRecords(await get(`${taskPath(taskId)}/electronic-contracts`))
    },
    async start(taskId, endpoint) {
      if (!taskId || busyTaskId.value) return null
      busyTaskId.value = taskId
      try {
        const result = await post(`${taskPath(taskId)}/${endpoint}`, { send: true })
        return result?.status === 'pending'
          ? { title: '合同已发起', icon: /** @type {const} */ ('success') }
          : { title: `合同${getTaskContractStatusText(result?.status)}`, icon: /** @type {const} */ ('none') }
      } finally {
        busyTaskId.value = ''
      }
    }
  }
}
