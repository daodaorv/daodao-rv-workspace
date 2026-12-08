import type { ApiResponse } from './types/shared'
const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')
// 默认连接宿主机 Node.js 开发后端；也可通过 VITE_API_BASE_URL 显式指定。
const API_BASE_URL = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:39217/api')
function getAuthToken() {
  try {
    const parsed = JSON.parse(localStorage.getItem('daodao-admin-auth') || 'null') as {
      token?: unknown
    } | null
    return typeof parsed?.token === 'string' ? parsed.token.trim() : ''
  } catch {
    return ''
  }
}
let refreshInFlight: Promise<string> | null = null
const AUTH_EXPIRED_EVENT = 'daodao-admin-auth-expired'
function getStoredSession() {
  try {
    const parsed = JSON.parse(localStorage.getItem('daodao-admin-auth') || 'null') as {
      refreshToken?: unknown
      profile?: unknown
    } | null
    return parsed && typeof parsed.refreshToken === 'string' && parsed.refreshToken.trim() ? parsed : null
  } catch {
    return null
  }
}
async function refreshAccessToken() {
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = (async () => {
    const session = getStoredSession()
    if (!session) throw new Error('Authorization token expired')
    const response = await fetch(`${API_BASE_URL}/v1/auth/refresh-token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken })
    })
    const payload = (await response.json()) as ApiResponse<{ token?: string; refreshToken?: string }>
    if (
      !response.ok ||
      payload.code !== 0 ||
      typeof payload.data?.token !== 'string' ||
      typeof payload.data?.refreshToken !== 'string'
    ) {
      localStorage.removeItem('daodao-admin-auth')
      throw new Error(payload.message || 'Authorization token expired')
    }
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: payload.data.token,
        refreshToken: payload.data.refreshToken,
        profile: session.profile ?? null
      })
    )
    return payload.data.token
  })().finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}
function notifyAuthExpired() {
  localStorage.removeItem('daodao-admin-auth')
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
}
function isPublicAuthRequest(url: string) {
  try {
    const pathname = new URL(url).pathname
    return pathname.endsWith('/v1/auth/login') || pathname.endsWith('/v1/auth/login-with-code') || pathname.endsWith('/v1/auth/send-code') || pathname.endsWith('/v1/auth/register') || pathname.endsWith('/v1/auth/refresh-token')
  } catch {
    return false
  }
}
async function fetchWithAuth(url: string, init: RequestInit) {
  const publicAuthRequest = isPublicAuthRequest(url)
  const send = (token: string) => {
    const headers = new Headers(init.headers || {})
    if (token) headers.set('authorization', `Bearer ${token}`)
    return fetch(url, { ...init, headers })
  }
  let response = await send(publicAuthRequest ? '' : getAuthToken())
  if (!publicAuthRequest && response.status === 401) {
    try {
      if (getStoredSession()) response = await send(await refreshAccessToken())
    } catch {
      notifyAuthExpired()
      throw new Error('登录状态已失效，请重新登录')
    }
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
  const response = await fetchWithAuth(`${API_BASE_URL}${path}`, { ...init, headers })
  if (response.status === 429) {
    const header = response.headers.get('retry-after')?.trim() || ''
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
    throw new RateLimitError(Number.isFinite(delay) ? Math.max(1000, delay) : 60000)
  }
  const payload = (await response.json()) as ApiResponse<T>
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
