import type { LocationQuery, LocationQueryValue } from 'vue-router'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'

export interface TaskFocusQuery {
  taskId: string
  taskNo?: string
  taskType?: string
  autoAssign: boolean
}

export interface TaskFocusNotice {
  type: 'success' | 'warning'
  message: string
  shouldStartAssign: boolean
}

const TASK_TYPE_LABELS: Record<string, string> = {
  pickup: '取车交付记录',
  return: '还车回收记录',
  hosting_verify: '现场核验记录'
}

function readQueryString(value: LocationQueryValue | LocationQueryValue[] | undefined) {
  if (Array.isArray(value)) {
    return value[0]?.trim() || ''
  }

  return value?.trim() || ''
}

export function parseTaskFocusQuery(query: LocationQuery): TaskFocusQuery | null {
  const taskId = readQueryString(query.taskId)

  if (!taskId) {
    return null
  }

  return {
    taskId,
    taskNo: readQueryString(query.taskNo) || undefined,
    taskType: readQueryString(query.taskType) || undefined,
    autoAssign: readQueryString(query.autoAssign) === '1'
  }
}

function resolveTaskLabel(focus: TaskFocusQuery, task: FulfillmentTaskRecord | null) {
  const taskType = task?.taskType ?? focus.taskType
  const taskName = (taskType && TASK_TYPE_LABELS[taskType]) || '现场记录'

  if (focus.taskNo) {
    return `${taskName} ${focus.taskNo}`
  }

  return taskType ? `该${taskName}` : '该现场记录'
}

export function buildTaskFocusNotice(
  focus: TaskFocusQuery | null,
  task: FulfillmentTaskRecord | null
): TaskFocusNotice | null {
  if (!focus) {
    return null
  }

  const taskLabel = resolveTaskLabel(focus, task)

  if (!task) {
    return {
      type: 'warning',
      message: `当前列表未定位到${taskLabel}，请刷新后重试`,
      shouldStartAssign: false
    }
  }

  if (task.status.code === 'completed' || task.status.code === 'cancelled') {
    return {
      type: 'warning',
      message: `${taskLabel}当前已${task.status.name}，无需再补录人员`,
      shouldStartAssign: false
    }
  }

  if (task.assigneeId) {
    return {
      type: 'success',
      message: `已定位${taskLabel}，当前执行人可继续调整`,
      shouldStartAssign: focus.autoAssign
    }
  }

  return {
    type: 'success',
    message: `已定位${taskLabel}，请先选择执行人完成补录`,
    shouldStartAssign: focus.autoAssign
  }
}
