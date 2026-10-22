import { NEXT_API_BASE_URL } from '../config/api.ts'
import {
  request,
  requestAtBase,
  type RequestData,
  type RequestOptions,
  type ResponseData
} from './request.ts'

/** 将仍沿用小程序契约路径的业务请求切换到新后端。 */
export function toNextApiPath(url: string) {
  return url.startsWith('/api/') ? url : `/api${url.startsWith('/') ? url : `/${url}`}`
}

export function nextApiRequest<T = unknown>(options: RequestOptions): Promise<ResponseData<T>> {
  return NEXT_API_BASE_URL
    ? requestAtBase(NEXT_API_BASE_URL, { ...options, url: toNextApiPath(options.url) })
    : request<T>(options)
}

export function nextApiGet<T = unknown>(url: string, data?: RequestData) {
  return nextApiRequest<T>({ url, method: 'GET', data })
}

export function nextApiPost<T = unknown>(url: string, data?: RequestData) {
  return nextApiRequest<T>({ url, method: 'POST', data })
}
