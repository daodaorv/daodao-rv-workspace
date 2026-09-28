import { requireProfilePayload } from './session-core.mjs'
import { buildLoginPayload } from './api-logic.mjs'

function normalizeLoginEnvString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isEnabledFlag(value) {
  if (value === true) {
    return true
  }

  return typeof value === 'string' && value.trim().toLowerCase() === 'true'
}

export function normalizeLoginErrorMessage(error) {
  const rawMessage = typeof error?.message === 'string' ? error.message.trim() : ''

  if (error?.statusCode === 401 || /^(phone|username) or password invalid$/i.test(rawMessage)) {
    return '手机号或密码错误，请使用已分配的移动管理端账号'
  }

  if (error?.statusCode === 403 || /账号尚未通过审核或已停用/.test(rawMessage)) {
    return '账号尚未通过审核或已停用，请联系管理员'
  }

  if (!rawMessage || /login failed/i.test(rawMessage)) {
    return '登录失败，请检查账号密码或网络连接'
  }

  if (/login response missing token/i.test(rawMessage)) {
    return '登录响应缺少登录凭证，请稍后重试'
  }

  if (/request:fail|failed to connect|timeout|network|abort/i.test(rawMessage)) {
    return '网络连接失败，请确认本地后端已启动并重新登录'
  }

  return rawMessage
}

export function createLoginInitialState(env = {}) {
  const phone = normalizeLoginEnvString(env?.VITE_MOBILE_ADMIN_LOGIN_PHONE)
  const password = normalizeLoginEnvString(env?.VITE_MOBILE_ADMIN_LOGIN_PASSWORD)
  const canShowHint = isEnabledFlag(env?.VITE_MOBILE_ADMIN_SHOW_LOGIN_HINT) && phone && password

  return {
    phone,
    password,
    credentialHint: canShowHint ? `联调账号：${phone} / ${password}` : ''
  }
}

export async function submitLoginAndFetchProfile({
  phone,
  password,
  loginWithPassword,
  fetchProfile,
  saveSession,
  now = Date.now
}) {
  const loginResult = await loginWithPassword(buildLoginPayload({
    phone,
    password
  }))
  const token = typeof loginResult?.token === 'string' ? loginResult.token.trim() : ''

  if (!token) {
    throw new Error('login response missing token')
  }

  const baseSession = {
    token,
    refreshToken: loginResult.refreshToken,
    loggedInAt: now()
  }

  saveSession(baseSession)

  const profile = requireProfilePayload(await fetchProfile())
  const nextSession = {
    ...baseSession,
    profile
  }

  saveSession(nextSession)

  return nextSession
}

export function createLoginPageFlow({
  state,
  submitLoginAndFetchProfile,
  showToast,
  switchTab
}) {
  async function submit() {
    if (state.loading.value) {
      return { kind: 'busy' }
    }

    state.loading.value = true

    try {
      await submitLoginAndFetchProfile({
        phone: state.phone.value,
        password: state.password.value
      })

      switchTab({
        url: '/pages/workbench/index'
      })

      return { kind: 'success' }
    } catch (error) {
      const message = normalizeLoginErrorMessage(error)
      showToast({
        title: message,
        icon: 'none'
      })

      return {
        kind: 'error',
        message
      }
    } finally {
      state.loading.value = false
    }
  }

  return {
    submit
  }
}
