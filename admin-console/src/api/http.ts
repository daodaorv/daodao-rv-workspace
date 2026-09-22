import type { ApiResponse } from './types'

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')

const API_BASE_URL = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3001/api')

function getAuthToken() {
  try {
    const raw = localStorage.getItem('daodao-admin-auth')
    if (!raw) {
      return ''
    }

    const parsed = JSON.parse(raw) as { token?: string }
    return typeof parsed.token === 'string' ? parsed.token.trim() : ''
  } catch {
    return ''
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {})
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData
  if (typeof init?.body !== 'undefined' && !isFormData) {
    headers.set('content-type', 'application/json')
  }

  const token = getAuthToken()
  if (token) {
    headers.set('authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers
  })

  const payload = await response.json() as ApiResponse<T>
  if (!response.ok || payload.code !== 0) {
    throw new Error(payload.message || `request failed: ${response.status}`)
  }

  return payload.data
}

export async function requestText(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {})
  const token = getAuthToken()
  if (token) {
    headers.set('authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers
  })

  if (!response.ok) {
    throw new Error(`request failed: ${response.status}`)
  }

  return response
}

export async function requestBlob(path: string, init?: RequestInit): Promise<Blob> {
  const headers = new Headers(init?.headers || {})
  const token = getAuthToken()
  if (token) headers.set('authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  if (!response.ok) throw new Error(`request failed: ${response.status}`)
  return response.blob()
}

export { API_BASE_URL }
