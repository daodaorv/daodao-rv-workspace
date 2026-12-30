import type { ApiResponse } from './types/shared'
import { API_BASE_URL, assertCurrent, currentSession, notifyAuthExpired, refreshAccessToken } from './session'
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
      if (session.token === sentToken && sentToken) await refreshAccessToken(session)
      assertCurrent(session)
      if (session.token !== sentToken) response = await send(session.token)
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
  if (response.status === 429 && !path.startsWith('/admin/v1/sales-orders')) {
    const header = response.headers.get('retry-after')?.trim() || ''
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
    throw new RateLimitError(Number.isFinite(delay) ? Math.max(1000, delay) : 60000)
  }
  const payload = (await response.json()) as ApiResponse<T>
  if (session) assertCurrent(session)
  if (!response.ok || payload.code !== 0)
    throw Object.assign(new Error(payload.message || `request failed: ${response.status}`), { statusCode: response.status })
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
