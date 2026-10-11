const FIELD_COMPLETION_TASK_TYPES = new Set(['cleaning', 'repair', 'maintenance', 'inspection'])
const MOBILE_INSPECTION_TASK_TYPES = new Set(['pickup', 'return', 'hosting_verify'])
const REQUIRED_INSPECTION_EVIDENCE_TASK_TYPES = new Set(['pickup', 'return', 'cleaning'])
const STRUCTURED_COMPLETION_TASK_TYPES = new Set([...FIELD_COMPLETION_TASK_TYPES, ...MOBILE_INSPECTION_TASK_TYPES])

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAssetId(value) {
  const normalized = normalizeString(value)
  if (!normalized || /[\s/\\]/.test(normalized) || /^[a-z][a-z\d+.-]*:/i.test(normalized)) {
    return ''
  }

  return normalized
}

function normalizePhotoList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeAssetId(item)).filter(Boolean)
  }

  if (typeof value === 'string') {
    return value.split(/[,\n]/).map((item) => normalizeAssetId(item)).filter(Boolean)
  }

  return []
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))]
}

function normalizeOptionalNumber(value) {
  const normalized = typeof value === 'string' ? value.trim() : value
  if (normalized === '' || normalized === null || normalized === undefined) {
    return undefined
  }

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : undefined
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

export function requiresInspectionEvidence(task) {
  return REQUIRED_INSPECTION_EVIDENCE_TASK_TYPES.has(normalizeString(task?.taskType))
}

export function buildStructuredCompletionResult(task, input = {}) {
  const taskType = normalizeString(task?.taskType)
  if (!STRUCTURED_COMPLETION_TASK_TYPES.has(taskType)) {
    return null
  }

  const isMobileInspection = MOBILE_INSPECTION_TASK_TYPES.has(taskType)
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const summary = normalizeString(source.summary)
  const note = normalizeString(source.note)
  const assetIds = normalizePhotoList(source.assetIds)
  const signatureAssetId = normalizeAssetId(source.signatureAssetId)
  const signatureSigner = normalizeString(source.signatureSigner || source.signerName)
  const locationAddress = normalizeString(source.locationAddress || source.locationName)
  const latitude = normalizeOptionalNumber(source.latitude)
  const longitude = normalizeOptionalNumber(source.longitude)
  const scanCode = normalizeString(source.scanCode)
  const scanSource = normalizeString(source.scanSource)
  const offlineDraftId = normalizeString(source.offlineDraftId)
  const offlineSavedAt = normalizeString(source.offlineSavedAt)
  const photoWatermarkText = normalizeString(source.photoWatermarkText)
  const exceptionDescription = normalizeString(source.exceptionDescription)
  const exceptionSeverity = normalizeString(source.exceptionSeverity) || 'normal'
  const exceptionAssetIds = normalizePhotoList(source.exceptionAssetIds)
  const checklistResults = Array.isArray(source.checklistResults)
    ? source.checklistResults.map((item) => normalizeChecklistResult(item)).filter(Boolean)
    : []
  const inspectionNote = normalizeString(source.inspectionNote)
  const vin = normalizeString(source.vin).toUpperCase()
  const attachments = uniqueStrings([...assetIds, signatureAssetId, ...exceptionAssetIds])
  const metrics = {}

  if (signatureAssetId || signatureSigner) {
    metrics.signature = {
      ...(signatureSigner ? { signerName: signatureSigner } : {}),
      ...(signatureAssetId ? { assetId: signatureAssetId } : {})
    }
  }

  if (locationAddress || latitude !== undefined || longitude !== undefined) {
    metrics.location = {
      ...(locationAddress ? { address: locationAddress } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {})
    }
  }

  if (scanCode || scanSource) {
    metrics.scan = {
      ...(scanCode ? { code: scanCode } : {}),
      ...(scanSource ? { source: scanSource } : {})
    }
  }

  if (offlineDraftId || offlineSavedAt) {
    metrics.offlineDraft = {
      ...(offlineDraftId ? { id: offlineDraftId } : {}),
      ...(offlineSavedAt ? { savedAt: offlineSavedAt } : {})
    }
  }

  if (photoWatermarkText) {
    metrics.photoWatermark = {
      text: photoWatermarkText
    }
  }

  const issueReports = exceptionDescription
    ? [
        {
          code: normalizeString(source.exceptionCode) || 'onsite_exception',
          severity: exceptionSeverity,
          resolved: source.exceptionResolved === true,
          remark: exceptionDescription,
          ...(exceptionAssetIds.length > 0 ? { assetIds: exceptionAssetIds } : {})
        }
      ]
    : []

  const checklist = checklistResults.length > 0
    ? checklistResults
    : requiresInspectionEvidence(task)
      ? [
          {
            code: `${taskType}_onsite_inspection`,
            label: taskType === 'cleaning' ? '整备验收单' : '现场验车单',
            passed: true,
            remark: inspectionNote || summary || note || '现场已完成验车'
          }
        ]
      : []

  return {
    resultType: isMobileInspection ? 'mobile_onsite_inspection' : 'onsite_task_completion',
    ...(isMobileInspection ? { taskType } : {}),
    ...(summary ? { summary } : {}),
    ...(note ? { note } : {}),
    ...(vin ? { vin } : {}),
    ...(attachments.length > 0 ? { assetIds: attachments } : {}),
    ...(checklist.length > 0 ? { checklist } : {}),
    ...(Object.keys(metrics).length > 0 ? { metrics } : {}),
    ...(issueReports.length > 0 ? { issueReports } : {})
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
