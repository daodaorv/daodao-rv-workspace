import { shallowRef } from 'vue'
import type { ApiResponse } from './types/shared'
const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')
// 默认连接宿主机 Node.js 开发后端；也可通过 VITE_API_BASE_URL 显式指定。
export const API_BASE_URL = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:39217/api')
const AUTH_EXPIRED_EVENT = 'daodao-admin-auth-expired'
export interface Session { token: string; accountId?: string; refreshing?: Promise<void> }
let activeSession: Session = { token: '' }
export const accessToken = shallowRef('')
export function setAccessToken(value: unknown) {
  accessToken.value = typeof value === 'string' ? value.trim() : ''
  activeSession = { token: accessToken.value }
}
export function bindSessionAccount(accountId: string) { activeSession.accountId = accountId }
export function currentSession() { return activeSession }
export async function restoreAccess() { await refreshAccessToken(activeSession, true); return Boolean(activeSession.token) }
export async function endSession() {
  const pending = activeSession.refreshing
  setAccessToken('')
  if (pending) await pending.catch(() => undefined)
  const response = await fetch(API_BASE_URL + '/v1/auth/pc-logout', {
    method: 'POST', credentials: 'include', headers: { 'x-pc-session': '1' }
  })
  if (!response.ok) throw new Error('退出登录失败，请重试')
}
export function assertCurrent(session: Session) {
  if (currentSession() !== session) throw new Error('登录会话已切换，请重新操作')
}
export async function refreshAccessToken(session: Session, restoring = false) {
  if (session.refreshing) return session.refreshing
  session.refreshing = (async () => {
    const response = await fetch(`${API_BASE_URL}/v1/auth/refresh-token`, {
      method: 'POST',
      credentials: 'include', headers: { 'x-pc-session': '1', ...(restoring ? { 'x-pc-restore': '1' } : {}), ...(session.accountId ? { 'x-pc-account': session.accountId } : {}) }
    })
    const payload = (await response.json()) as ApiResponse<{ token?: string }>
    assertCurrent(session)
    if (restoring && response.ok && payload.code === 0 && payload.data === null) return
    if (!response.ok || payload.code !== 0 || typeof payload.data?.token !== 'string' || !payload.data.token.trim()) {
      throw new Error('登录状态已失效，请重新登录')
    }
    accessToken.value = session.token = payload.data.token
  })().finally(() => { session.refreshing = undefined })
  return session.refreshing
}
export function notifyAuthExpired() {
  setAccessToken('')
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
}
