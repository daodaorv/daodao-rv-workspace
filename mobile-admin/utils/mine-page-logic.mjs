import { normalizeSession, requireProfilePayload } from './session-core.mjs'

function normalizeDisplayString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeRoleName(role) {
  if (typeof role === 'string') {
    return role.trim()
  }

  return normalizeDisplayString(role?.name)
}

export function createMineProfileDisplay(profile) {
  const nickname = normalizeDisplayString(profile?.nickname)
    || normalizeDisplayString(profile?.realName)
    || normalizeDisplayString(profile?.phone)
    || '--'
  const phone = normalizeDisplayString(profile?.phone) || '--'
  const roleNames = Array.isArray(profile?.roles)
    ? profile.roles
        .map((role) => normalizeRoleName(role))
        .filter(Boolean)
    : []

  return {
    nickname,
    phone,
    roleSummary: roleNames.join(' / ') || '--'
  }
}

export function getMinePageInitialState(session) {
  const normalizedSession = normalizeSession(session)

  return {
    shouldRedirectToLogin: !normalizedSession,
    profile: normalizedSession?.profile || null
  }
}

export async function refreshMineProfile({
  session,
  fetchProfile,
  saveSession,
  clearSession
}) {
  try {
    const profile = requireProfilePayload(await fetchProfile())

    saveSession({
      ...session,
      profile
    })

    return {
      kind: 'success',
      profile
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

export function createMinePageFlow({
  state,
  getSession,
  refreshMineProfile,
  clearSession,
  showToast,
  reLaunch,
  delay = setTimeout
}) {
  async function loadPage() {
    if (state.loading.value) {
      return { kind: 'busy' }
    }

    const session = getSession()
    const initialState = getMinePageInitialState(session)

    if (initialState.shouldRedirectToLogin) {
      reLaunch({ url: '/pages/login/index' })
      return { kind: 'redirect' }
    }

    state.profile.value = initialState.profile
    state.loading.value = true

    try {
      const result = await refreshMineProfile({
        session
      })

      if (result.kind === 'success') {
        state.profile.value = result.profile
        return result
      }

      const message = result.message || '账号资料加载失败'
      showToast({
        title: message,
        icon: 'none'
      })

      if (result.kind === 'unauthorized') {
        delay(() => {
          reLaunch({ url: '/pages/login/index' })
        }, 800)
      }

      return {
        kind: result.kind,
        message
      }
    } finally {
      state.loading.value = false
    }
  }

  function handleLogout() {
    clearSession()
    reLaunch({ url: '/pages/login/index' })

    return {
      kind: 'logout'
    }
  }

  return {
    loadPage,
    handleLogout
  }
}
