import { getTaskStatusCode } from './api-logic.mjs'

const HOSTING_SELF_USE_PREFIX = 'hosting-self-use:'
const HOSTING_OWNER_CAR_PREFIX = 'hosting-owner-car:'
const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress']

export const HOSTING_VIEW_CHIPS = [
  { code: 'all', name: '全部' },
  { code: 'open', name: '待处理' },
  { code: 'completed', name: '已完成' }
]

export function normalizeHostingViewCode(activeView = 'all') {
  return HOSTING_VIEW_CHIPS.some((item) => item.code === activeView) ? activeView : 'all'
}

export const HOSTING_SCOPE_ITEMS = [
  '当前托管范围覆盖托管自用取车、托管自用还车和自有车现场核验。',
  '自有车托管申请仍由 PC 管理端审核，本页只处理审核后派发的现场任务。',
  '托管页复用任务中心的取车、还车和核验任务，方便现场人员按业务域查看。'
]

export const HOSTING_CHECKLIST_ITEMS = [
  {
    label: '外观证据',
    copy: '拍摄车头、车尾、两侧、里程和油电状态，确保图片清晰可追溯。'
  },
  {
    label: '证件与身份',
    copy: '核对驾驶人、车辆授权材料及必要保险凭证。'
  },
  {
    label: '车厢与设备',
    copy: '记录车厢状态、电池、水电和缺失配件，异常必须备注。'
  }
]

export function formatHostingTime(value) {
  if (!value) {
    return '--'
  }

  const normalized = typeof value === 'number'
    ? new Date(value).toISOString()
    : value instanceof Date
      ? value.toISOString()
      : String(value)

  return normalized.replace('T', ' ').replace('Z', '').slice(0, 16)
}

export function isHostingTask(task) {
  if (task?.taskType === 'hosting_verify') {
    return true
  }

  const remarks = typeof task?.remarks === 'string' ? task.remarks.trim() : ''
  return remarks.startsWith(HOSTING_SELF_USE_PREFIX) || remarks.startsWith(HOSTING_OWNER_CAR_PREFIX)
}

export function getHostingApplicationNo(task) {
  if (!isHostingTask(task)) {
    return ''
  }

  const applicationNo = typeof task?.applicationNo === 'string' ? task.applicationNo.trim() : ''
  if (task?.taskType === 'hosting_verify' && applicationNo) {
    return applicationNo
  }

  const remarks = typeof task?.remarks === 'string' ? task.remarks.trim() : ''
  if (remarks.startsWith(HOSTING_OWNER_CAR_PREFIX)) {
    return remarks.slice(HOSTING_OWNER_CAR_PREFIX.length).trim()
  }

  if (remarks.startsWith(HOSTING_SELF_USE_PREFIX)) {
    return remarks.slice(HOSTING_SELF_USE_PREFIX.length).trim()
  }

  return ''
}

export function filterHostingTasksByView(tasks, activeView = 'all') {
  const normalizedView = normalizeHostingViewCode(activeView)
  const hostingTasks = Array.isArray(tasks) ? tasks.filter(isHostingTask) : []

  if (normalizedView === 'open') {
    return hostingTasks.filter((task) => OPEN_TASK_STATUSES.includes(getTaskStatusCode(task)))
  }

  if (normalizedView === 'completed') {
    return hostingTasks.filter((task) => getTaskStatusCode(task) === 'completed')
  }

  return hostingTasks
}

export function createHostingSummary(tasks) {
  const hostingTasks = filterHostingTasksByView(tasks, 'all')

  return hostingTasks.reduce(
    (summary, task) => {
      const status = getTaskStatusCode(task)

      summary.total += 1

      if (OPEN_TASK_STATUSES.includes(status)) {
        summary.open += 1
      }

      if (status === 'in_progress') {
        summary.inProgress += 1
      }

      if (status === 'completed') {
        summary.completed += 1
      }

      return summary
    },
    {
      total: 0,
      open: 0,
      inProgress: 0,
      completed: 0
    }
  )
}

export function createHostingCards(summary) {
  return [
    {
      label: '托管任务',
      value: summary.total,
      tip: '当前现场人员可见的托管履约任务。'
    },
    {
      label: '待处理',
      value: summary.open,
      tip: '待接单、已接单和处理中任务仍需现场动作。'
    },
    {
      label: '已完成',
      value: summary.completed,
      tip: '已通过标准取还车或核验流程闭环。'
    }
  ]
}

export function createHostingEmptyStateText(activeView, activeViewName) {
  if (activeView === 'all') {
    return '当前暂无托管现场任务，PC 管理端派发托管自用或自有车核验任务后会显示在这里。'
  }

  return `当前没有${activeViewName}托管任务。`
}

export function getHostingTaskScopeLabel(task) {
  if (task?.taskType === 'hosting_verify') {
    return '自有车现场核验'
  }

  if (task?.taskType === 'pickup') {
    return '托管自用取车'
  }

  if (task?.taskType === 'return') {
    return '托管自用还车'
  }

  return '托管现场任务'
}

export function canCompleteHostingTask(task) {
  return task?.taskType === 'hosting_verify' && OPEN_TASK_STATUSES.includes(getTaskStatusCode(task))
}

function buildHostingSubmitPayload(task) {
  const payload = {}

  if (typeof task?.completionResult !== 'undefined') {
    payload.completionResult = task.completionResult
  }

  if (typeof task?.assetIntake !== 'undefined') {
    payload.assetIntake = task.assetIntake
  }

  return Object.keys(payload).length > 0 ? payload : undefined
}

export function buildHostingVerifyCompleteAction(task) {
  if (!canCompleteHostingTask(task)) {
    return null
  }

  const applicationNo = getHostingApplicationNo(task)
  const submitPayload = buildHostingSubmitPayload(task)

  return {
    nextStatus: 'completed',
    note: `移动管理端已完成自有车现场核验：${applicationNo || task.taskNo || task.id}`,
    ...(submitPayload ? { submitPayload } : {}),
    title: '确认完成核验',
    content: `确认完成自有车现场核验 ${task.taskNo || task.id}？`,
    successMessage: '核验已完成'
  }
}
