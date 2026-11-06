import { getAccessToken } from './session'
import { createRequest, normalizeApiBaseUrl } from './request-core.mjs'

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env?.VITE_API_BASE_URL)

const request = createRequest({
  apiBaseUrl: API_BASE_URL,
  getAccessToken,
  requestImpl(options) {
    uni.request(options)
  }
})

export function post(url, data) {
  return request(url, { method: 'POST', data })
}

export function get(url, data) {
  return request(url, { method: 'GET', data })
}

export function put(url, data) {
  return request(url, { method: 'PUT', data })
}

export function patch(url, data) {
  return request(url, { method: 'PATCH', data })
}

export function del(url, data) {
  return request(url, { method: 'DELETE', data })
}

export { API_BASE_URL }
