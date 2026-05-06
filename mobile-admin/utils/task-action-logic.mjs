export function buildAdvanceTaskAction(task, { getNextTaskStatusCode, getTaskStatusName }) {
  const nextStatus = getNextTaskStatusCode(task)
  if (!nextStatus) {
    return null
  }

  const nextStatusName = getTaskStatusName(nextStatus)

  return {
    nextStatus,
    title: '确认推进任务',
    content: `确认将任务 ${task.taskNo} 推进到${nextStatusName}？`,
    successMessage: `已推进到${nextStatusName}`
  }
}

export function buildCompleteTaskAction(task, { getTaskTypeName }) {
  const taskTypeName = getTaskTypeName(task)

  return {
    nextStatus: 'completed',
    note: `移动管理端已完成${taskTypeName}`,
    title: '确认完成任务',
    content: `确认完成${taskTypeName} ${task.taskNo}？`,
    successMessage: '任务已完成'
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
    await updateFulfillmentTaskStatus(taskId, nextStatus, action.note)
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
