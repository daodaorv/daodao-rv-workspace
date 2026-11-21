import { normalizeSession, requireProfilePayload } from './session-core.mjs'
import { getTaskStatusName, getTaskTypeName } from './api-logic.mjs'

export function getWorkbenchPageInitialState(session) {
  const normalizedSession = normalizeSession(session)

  return {
    shouldRedirectToLogin: !normalizedSession,
    profile: normalizedSession?.profile || null
  }
}

function normalizeSummaryNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function fallbackDisplay(value) {
  return normalizeString(value) || '--'
}

function normalizeOptionalString(value) {
  return typeof value === 'string' ? value.trim() || undefined : undefined
}

function normalizeNullableString(value) {
  if (value === null) {
    return null
  }

  return normalizeOptionalString(value)
}

function normalizeTaskStatusPayload(value) {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return ''
  }

  return {
    code: normalizeString(value.code),
    name: normalizeString(value.name)
  }
}

function normalizeStringArray(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []
}

function normalizeAssetIdArray(value) {
  return normalizeStringArray(value)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function normalizeWorkbenchTaskPayload(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    return null
  }

  const normalized = {}
  const normalizedTaskType = normalizeString(task.taskType)
  const isHostingVerificationTask = normalizedTaskType === 'hosting_verify'

  for (const key of Object.keys(task)) {
    const value = task[key]

    if (key === 'status' || key === 'orderStatus') {
      normalized[key] = normalizeTaskStatusPayload(value)
    } else if (key === 'taskType') {
      normalized[key] = normalizedTaskType
    } else if (key === 'assetIds' || key === 'photoAssetIds') {
      if (key === 'assetIds' || isHostingVerificationTask) {
        normalized[key] = normalizeAssetIdArray(value)
      }
    } else if (key === 'photos') {
      if (!isHostingVerificationTask) {
        normalized[key] = normalizeStringArray(value)
      }
    } else if (key === 'id' || key === 'taskNo' || key === 'taskType' || key === 'taskTypeName') {
      normalized[key] = normalizeString(value)
    } else if (
      key === 'orderId' ||
      key === 'applicationId' ||
      key === 'contactName'
    ) {
      normalized[key] = normalizeNullableString(value)
    } else if (key === 'licenseImage') {
      if (!isHostingVerificationTask) {
        normalized[key] = normalizeNullableString(value)
      }
    } else {
      normalized[key] = normalizeOptionalString(value)
    }
  }

  return normalized
}

export function createWorkbenchTaskCardDisplay(task) {
  const orderNo = fallbackDisplay(task?.orderNo)
  const vehicleName = fallbackDisplay(task?.vehicleName)

  return {
    taskId: normalizeString(task?.id),
    taskNo: fallbackDisplay(task?.taskNo),
    taskTypeName: fallbackDisplay(getTaskTypeName(task)),
    taskStatusName: fallbackDisplay(getTaskStatusName(task)),
    orderNo,
    vehicleName,
    storeName: fallbackDisplay(task?.storeName),
    orderVehicleText: `${orderNo} / ${vehicleName}`
  }
}

export function normalizeWorkbenchPayload(payload) {
  const sourceSummary = payload?.summary || {}
  const recentTasks = Array.isArray(payload?.recentTasks)
    ? payload.recentTasks
        .map((task) => normalizeWorkbenchTaskPayload(task))
        .filter(Boolean)
    : []

  return {
    summary: {
      total: normalizeSummaryNumber(sourceSummary.total),
      pending: normalizeSummaryNumber(sourceSummary.pending),
      accepted: normalizeSummaryNumber(sourceSummary.accepted),
      inProgress: normalizeSummaryNumber(sourceSummary.inProgress),
      completed: normalizeSummaryNumber(sourceSummary.completed)
    },
    recentTasks
  }
}

export async function loadWorkbenchPageData({
  session,
  fetchProfile,
  fetchOpsWorkbench,
  saveSession,
  clearSession,
  now = Date.now
}) {
  try {
    const [profilePayload, workbenchPayload] = await Promise.all([fetchProfile(), fetchOpsWorkbench()])
    const profile = requireProfilePayload(profilePayload)
    const normalizedPayload = normalizeWorkbenchPayload(workbenchPayload)

    saveSession({
      ...session,
      profile,
      loggedInAt: now()
    })

    return {
      kind: /** @type {const} */ ('success'),
      profile,
      ...normalizedPayload
    }
  } catch (error) {
    if (error?.statusCode === 401 || error?.code === 401) {
      clearSession()

      return {
        kind: /** @type {const} */ ('unauthorized'),
        message: error?.message || ''
      }
    }

    return {
      kind: /** @type {const} */ ('error'),
      message: error?.message || ''
    }
  }
}

export function createWorkbenchPageFlow({
  state,
  getSession,
  fetchProfile,
  fetchOpsWorkbench,
  saveSession,
  clearSession,
  showToast,
  reLaunch,
  delay = setTimeout,
  now = Date.now
}) {
  async function loadPage() {
    if (state.loading.value) {
      return { kind: 'busy' }
    }

    const session = getSession()
    const initialState = getWorkbenchPageInitialState(session)

    if (initialState.shouldRedirectToLogin) {
      reLaunch({ url: '/pages/login/index' })
      return { kind: 'redirect' }
    }

    state.profile.value = initialState.profile
    state.loading.value = true
    state.errorText.value = ''

    const result = await loadWorkbenchPageData({
      session,
      fetchProfile,
      fetchOpsWorkbench,
      saveSession,
      clearSession,
      now
    })

    if (result.kind === 'success') {
      state.profile.value = result.profile
      state.summary.value = result.summary
      state.recentTasks.value = Array.isArray(result.recentTasks) ? result.recentTasks : []
    } else {
      state.errorText.value = result.message || '工作台加载失败'
      showToast({
        title: state.errorText.value,
        icon: 'none'
      })

      if (result.kind === 'unauthorized') {
        delay(() => {
          reLaunch({ url: '/pages/login/index' })
        }, 600)
      }
    }

    state.loading.value = false
    return result
  }

  return {
    loadPage
  }
}
