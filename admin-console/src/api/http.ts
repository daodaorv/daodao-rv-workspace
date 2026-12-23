import type { ApiResponse } from './types/shared'
const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')
// 默认连接宿主机 Node.js 开发后端；也可通过 VITE_API_BASE_URL 显式指定。
const API_BASE_URL = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:39217/api')
const AUTH_EXPIRED_EVENT = 'daodao-admin-auth-expired'
const storageKey = 'daodao-admin-auth'
interface Session {
  token: string
  refreshToken: string
  refreshing?: Promise<void>
}
let activeSession: Session | undefined
function readCredentials() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || 'null')
    return {
      token: typeof value?.token === 'string' ? value.token.trim() : '',
      refreshToken: typeof value?.refreshToken === 'string' ? value.refreshToken.trim() : '',
      profile: value?.profile ?? null
    }
  } catch {
    return { token: '', refreshToken: '', profile: null }
  }
}
// A legitimate rotation keeps the object identity. Login/logout replaces it, even during a refresh.
function currentSession(): Session {
  const { token, refreshToken } = readCredentials()
  if (!activeSession || activeSession.token !== token || activeSession.refreshToken !== refreshToken) {
    activeSession = { token, refreshToken }
  }
  return activeSession
}
function assertCurrent(session: Session) {
  if (currentSession() !== session) throw new Error('登录会话已切换，请重新操作')
}
async function refreshAccessToken(session: Session) {
  if (session.refreshing) return session.refreshing
  session.refreshing = (async () => {
    const response = await fetch(`${API_BASE_URL}/v1/auth/refresh-token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken })
    })
    const payload = (await response.json()) as ApiResponse<{ token?: string; refreshToken?: string }>
    assertCurrent(session)
    if (!response.ok || payload.code !== 0 || typeof payload.data?.token !== 'string' || !payload.data.token.trim() ||
        typeof payload.data.refreshToken !== 'string' || !payload.data.refreshToken.trim()) {
      throw new Error('登录状态已失效，请重新登录')
    }
    const { token, refreshToken } = payload.data
    localStorage.setItem(storageKey, JSON.stringify({ token, refreshToken, profile: readCredentials().profile }))
    session.token = token
    session.refreshToken = refreshToken
  })().finally(() => { session.refreshing = undefined })
  return session.refreshing
}
function notifyAuthExpired() {
  localStorage.removeItem(storageKey)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
}
function isPublicAuthRequest(url: string) {
  try {
    const pathname = new URL(url).pathname
    return pathname.endsWith('/v1/agreements/published') || pathname.endsWith('/v1/auth/login') || pathname.endsWith('/v1/auth/login-with-code') || pathname.endsWith('/v1/auth/send-code') || pathname.endsWith('/v1/auth/register') || pathname.endsWith('/v1/auth/refresh-token')
  } catch {
    return false
  }
}
function sessionFor(url: string) {
  return isPublicAuthRequest(url) ? null : currentSession()
}
async function fetchWithAuth(url: string, init: RequestInit, session = sessionFor(url)) {
  const send = (token: string) => {
    const headers = new Headers(init.headers || {})
    if (token) headers.set('authorization', `Bearer ${token}`)
    return fetch(url, { ...init, headers })
  }
  if (!session) return send('')
  const sentToken = session.token
  let response = await send(sentToken)
  if (response.status === 401) {
    assertCurrent(session)
    try {
      if (session.token === sentToken && session.refreshToken) await refreshAccessToken(session)
      assertCurrent(session)
      if (session.token !== sentToken || session.refreshToken) response = await send(session.token)
    } catch {
      assertCurrent(session)
      notifyAuthExpired()
      throw new Error('登录状态已失效，请重新登录')
    }
    assertCurrent(session)
    if (response.status === 401) {
      notifyAuthExpired()
      throw new Error('登录状态已失效，请重新登录')
    }
  }
  return response
}
export class RateLimitError extends Error {
  constructor(readonly retryAfterMs: number) { super('请求过于频繁，请稍后重试') }
}
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {})
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData
  if (typeof init?.body !== 'undefined' && !isFormData) headers.set('content-type', 'application/json')
  const url = API_BASE_URL + path
  const session = sessionFor(url)
  const response = await fetchWithAuth(url, { ...init, headers }, session)
  if (response.status === 429) {
    const header = response.headers.get('retry-after')?.trim() || ''
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
    throw new RateLimitError(Number.isFinite(delay) ? Math.max(1000, delay) : 60000)
  }
  const payload = (await response.json()) as ApiResponse<T>
  if (session) assertCurrent(session)
  if (!response.ok || payload.code !== 0)
    throw new Error(payload.message || `request failed: ${response.status}`)
  return payload.data
}
export async function requestText(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetchWithAuth(`${API_BASE_URL}${path}`, init || {})
  if (!response.ok) throw new Error(`request failed: ${response.status}`)
  return response
}
export async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const response = await fetchWithAuth(`${API_BASE_URL}${path}`, init || {})
  if (!response.ok) throw new Error(`request failed: ${response.status}`)
  return response.blob()
}
export { API_BASE_URL }
