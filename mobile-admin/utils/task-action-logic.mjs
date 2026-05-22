const STRUCTURED_COMPLETION_TASK_TYPES = new Set(['cleaning', 'repair', 'maintenance', 'inspection'])

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePhotoList(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
  }

  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }

  return []
}

function normalizeChecklistResult(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return null
  }

  const code = normalizeString(item.code)
  if (!code || typeof item.checked !== 'boolean') {
    return null
  }

  const note = normalizeString(item.note)
  return {
    code,
    passed: item.checked,
    ...(note ? { remark: note } : {})
  }
}

export function canCollectStructuredCompletionResult(task) {
  return STRUCTURED_COMPLETION_TASK_TYPES.has(normalizeString(task?.taskType))
}

export function buildStructuredCompletionResult(task, input = {}) {
  const taskType = normalizeString(task?.taskType)
  if (!STRUCTURED_COMPLETION_TASK_TYPES.has(taskType)) {
    return null
  }

  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const summary = normalizeString(source.summary)
  const note = normalizeString(source.note)
  const photos = normalizePhotoList(source.photos)
  const checklistResults = Array.isArray(source.checklistResults)
    ? source.checklistResults.map((item) => normalizeChecklistResult(item)).filter(Boolean)
    : []
  const vin = normalizeString(source.vin).toUpperCase()

  return {
    resultType: 'onsite_task_completion',
    ...(summary ? { summary } : {}),
    ...(note ? { note } : {}),
    ...(vin ? { vin } : {}),
    ...(photos.length > 0 ? { attachments: photos } : {}),
    ...(checklistResults.length > 0 ? { checklist: checklistResults } : {})
  }
}

export function buildAdvanceTaskAction(task, { getNextTaskStatusCode, getTaskStatusName }) {
  const nextStatus = getNextTaskStatusCode(task)
  if (!nextStatus) {
    return null
  }

  const nextStatusName = getTaskStatusName(nextStatus)

  return {
    nextStatus,
    title: '确认处理记录',
    content: `确认将现场记录 ${task.taskNo} 记录为${nextStatusName}？`,
    successMessage: `已记录为${nextStatusName}`
  }
}

export function buildCompleteTaskAction(task, { getTaskTypeName }, completionInput) {
  const taskTypeName = getTaskTypeName(task)
  const completionResult = buildStructuredCompletionResult(task, completionInput)
  const summary = normalizeString(completionResult?.summary)

  return {
    nextStatus: 'completed',
    note: summary ? `移动管理端已完成${taskTypeName}：${summary}` : `移动管理端已完成${taskTypeName}`,
    title: '确认完成记录',
    content: `确认完成${taskTypeName} ${task.taskNo}？`,
    ...(completionResult ? { completionResult } : {}),
    successMessage: '现场记录已完成'
  }
}

export async function performTaskAction({
  task,
  action,
  confirmAction,
  updateFulfillmentTaskStatus,
  reloadTasks
}) {
  if (!action) {
    return {
      kind: 'cancelled'
    }
  }

  const taskId = typeof task?.id === 'string' ? task.id.trim() : ''
  if (!taskId) {
    return {
      kind: 'invalid',
      reason: 'missing_task_id'
    }
  }

  const nextStatus = typeof action.nextStatus === 'string' ? action.nextStatus.trim() : ''
  if (!nextStatus) {
    return {
      kind: 'invalid',
      reason: 'missing_next_status'
    }
  }

  const confirmed = await confirmAction(action.title, action.content)
  if (!confirmed) {
    return {
      kind: 'cancelled'
    }
  }

  try {
    await updateFulfillmentTaskStatus(taskId, nextStatus, action.note, action.completionResult, action.assetIntake)
    const tasks = await reloadTasks()

    return {
      kind: 'success',
      successMessage: action.successMessage,
      tasks
    }
  } catch (error) {
    return {
      kind: 'error',
      error
    }
  }
}
