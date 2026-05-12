export const TASK_ACTION_DRAFT_STORAGE_KEY = 'mobileAdminTaskActionDrafts'

export const TASK_ACTION_DRAFT_SAVED_MESSAGE = '现场数据已保存为本地草稿，请网络恢复后手动重试'
export const TASK_ACTION_DRAFT_RETRY_SUCCESS_MESSAGE = '草稿已重试提交'
export const TASK_ACTION_DRAFT_BACKEND_GAP = '草稿保留 completionResult/photos/VIN/signature/contract/assetIntake；重试会沿 /api/ops/v1/tasks/{id}/status 真实接口重新提交，不会端侧假装完成。'

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeOptionalString(value) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

function normalizeStringArray(value) {
  return Array.isArray(value)
    ? value
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : []
}

function normalizeEvidenceValue(value) {
  if (Array.isArray(value)) {
    return normalizeStringArray(value)
  }

  return normalizeOptionalString(value)
}

function compactRecord(record) {
  const compacted = {}

  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      if (value.length > 0) {
        compacted[key] = value
      }
      continue
    }

    if (value && typeof value === 'object') {
      if (Object.keys(value).length > 0) {
        compacted[key] = value
      }
      continue
    }

    if (typeof value !== 'undefined') {
      compacted[key] = value
    }
  }

  return compacted
}

function normalizeSubmitPayloadValue(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeSubmitPayloadValue(item))
      .filter((item) => typeof item !== 'undefined')
  }

  if (value && typeof value === 'object') {
    return compactRecord(
      Object.fromEntries(
        Object.entries(value)
          .map(([key, nestedValue]) => [key, normalizeSubmitPayloadValue(nestedValue)])
          .filter(([, nestedValue]) => typeof nestedValue !== 'undefined')
      )
    )
  }

  if (typeof value === 'string') {
    return normalizeOptionalString(value)
  }

  return typeof value === 'undefined' ? undefined : value
}

function normalizeSubmitPayload(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return compactRecord({
    completionResult: normalizeSubmitPayloadValue(value.completionResult),
    assetIntake: normalizeSubmitPayloadValue(value.assetIntake)
  })
}

function buildTaskActionSubmitPayload(task, action) {
  return {
    ...normalizeSubmitPayload(task),
    ...normalizeSubmitPayload(action?.submitPayload)
  }
}

export function getTaskActionDraftKey(taskId, nextStatus) {
  const normalizedTaskId = normalizeString(taskId)
  const normalizedNextStatus = normalizeString(nextStatus)

  return normalizedTaskId && normalizedNextStatus
    ? `ops-task-action:${normalizedTaskId}:${normalizedNextStatus}`
    : ''
}

export function getTaskActionDraftTaskId(draft) {
  return normalizeString(draft?.taskId)
}

export function getTaskActionDraftKeyFromDraft(draft) {
  const explicitKey = normalizeString(draft?.key)
  return explicitKey || getTaskActionDraftKey(draft?.taskId, draft?.nextStatus)
}

export function normalizeTaskActionEvidence(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    return {}
  }

  return compactRecord({
    completionResult: normalizeEvidenceValue(task.completionResult),
    photos: normalizeEvidenceValue(task.photos),
    VIN: normalizeEvidenceValue(task.VIN ?? task.vin),
    signature: normalizeEvidenceValue(task.signature ?? task.signatureData),
    contract: normalizeEvidenceValue(task.contract ?? task.contractNo ?? task.contractUrl),
    entryResult: normalizeEvidenceValue(task.entryResult ?? task.vehicleEntryResult ?? task.warehouseResult)
  })
}

export function buildTaskActionDraft({ task, action, source = 'tasks', now = () => new Date().toISOString() } = {}) {
  const taskId = normalizeString(task?.id)
  const nextStatus = normalizeString(action?.nextStatus)
  const key = getTaskActionDraftKey(taskId, nextStatus)

  if (!taskId || !nextStatus || !key) {
    return null
  }

  return {
    key,
    taskId,
    taskNo: normalizeString(task?.taskNo),
    source: normalizeString(source) || 'tasks',
    nextStatus,
    note: normalizeString(action?.note),
    savedAt: typeof now === 'function' ? String(now()) : new Date().toISOString(),
    retryState: 'pending',
    evidence: normalizeTaskActionEvidence(task),
    submitPayload: buildTaskActionSubmitPayload(task, action),
    backendGap: TASK_ACTION_DRAFT_BACKEND_GAP
  }
}

export function normalizeTaskActionDraft(draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    return null
  }

  const taskId = normalizeString(draft.taskId)
  const nextStatus = normalizeString(draft.nextStatus)
  const key = getTaskActionDraftKeyFromDraft({ ...draft, taskId, nextStatus })

  if (!taskId || !nextStatus || !key) {
    return null
  }

  return {
    key,
    taskId,
    taskNo: normalizeString(draft.taskNo),
    source: normalizeString(draft.source) || 'tasks',
    nextStatus,
    note: normalizeString(draft.note),
    savedAt: normalizeString(draft.savedAt),
    retryState: normalizeString(draft.retryState) || 'pending',
    evidence: draft.evidence && typeof draft.evidence === 'object' && !Array.isArray(draft.evidence)
      ? compactRecord({
          completionResult: normalizeEvidenceValue(draft.evidence.completionResult),
          photos: normalizeEvidenceValue(draft.evidence.photos),
          VIN: normalizeEvidenceValue(draft.evidence.VIN ?? draft.evidence.vin),
          signature: normalizeEvidenceValue(draft.evidence.signature),
          contract: normalizeEvidenceValue(draft.evidence.contract),
          entryResult: normalizeEvidenceValue(draft.evidence.entryResult)
        })
      : {},
    submitPayload: normalizeSubmitPayload(draft.submitPayload),
    backendGap: normalizeString(draft.backendGap) || TASK_ACTION_DRAFT_BACKEND_GAP
  }
}

export function normalizeTaskActionDrafts(value) {
  const drafts = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value)
      : []
  const normalizedDrafts = []
  const seenKeys = new Set()

  for (const draft of drafts) {
    const normalizedDraft = normalizeTaskActionDraft(draft)
    if (!normalizedDraft || seenKeys.has(normalizedDraft.key)) {
      continue
    }

    seenKeys.add(normalizedDraft.key)
    normalizedDrafts.push(normalizedDraft)
  }

  return normalizedDrafts
}

export function filterTaskActionDraftsBySource(drafts, source) {
  const normalizedSource = normalizeString(source)
  return normalizeTaskActionDrafts(drafts).filter((draft) => {
    return !normalizedSource || draft.source === normalizedSource
  })
}

export function saveTaskActionDraftToStorage(storage, draft, storageKey = TASK_ACTION_DRAFT_STORAGE_KEY) {
  const normalizedDraft = normalizeTaskActionDraft(draft)
  if (!normalizedDraft) {
    return null
  }

  const currentDrafts = normalizeTaskActionDrafts(storage.getStorageSync(storageKey))
  const nextDrafts = currentDrafts.filter((item) => item.key !== normalizedDraft.key)
  nextDrafts.unshift(normalizedDraft)
  storage.setStorageSync(storageKey, nextDrafts)

  return normalizedDraft
}

export function listTaskActionDraftsFromStorage(storage, storageKey = TASK_ACTION_DRAFT_STORAGE_KEY) {
  return normalizeTaskActionDrafts(storage.getStorageSync(storageKey))
}

export function removeTaskActionDraftFromStorage(storage, draftKey, storageKey = TASK_ACTION_DRAFT_STORAGE_KEY) {
  const normalizedDraftKey = normalizeString(draftKey)
  if (!normalizedDraftKey) {
    return []
  }

  const nextDrafts = normalizeTaskActionDrafts(storage.getStorageSync(storageKey)).filter((draft) => {
    return draft.key !== normalizedDraftKey
  })
  storage.setStorageSync(storageKey, nextDrafts)

  return nextDrafts
}
