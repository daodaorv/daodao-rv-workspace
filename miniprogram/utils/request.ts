import { API_BASE_URL } from '../config/api.ts'
import { convertKeysToCamel } from './case-converter.ts'
import { isRequestNetworkFailure } from './network-error.ts'
import { omitUndefinedFields } from './request-data.ts'
import { logger } from './logger.ts'
import { emitAuthExpired } from './auth-session.ts'

export type RequestData = object | string | number | boolean | null

export interface RequestHeader {
  [key: string]: string
}

export interface RequestOptions {
  url: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  data?: RequestData
  header?: RequestHeader
}

export interface ResponseData<T = unknown> {
  code: number
  message: string
  data: T
}

type RequestError = Error & {
  code?: number
  statusCode?: number
  raw?: unknown
  isNetworkUnavailable?: true
}

interface UniRequestResponse<T = unknown> {
  data: T
  statusCode: number
  header: Record<string, string | string[]>
  cookies?: string[]
}

function createRequestError(message: string, extra: Partial<RequestError> = {}): RequestError {
  const error = new Error(message) as RequestError
  Object.assign(error, extra)
  return error
}

const LOCAL_API_OFFLINE_COOLDOWN_MS = 5000
let localApiOfflineUntil = 0

function isLocalApiUrl() {
  return /^https?:\/\/(127\.0\.0\.1|localhost):39217\/api\b/.test(API_BASE_URL)
}

function isLocalApiOffline() {
  return isLocalApiUrl() && Date.now() < localApiOfflineUntil
}

function markLocalApiOffline() {
  if (isLocalApiUrl()) {
    localApiOfflineUntil = Date.now() + LOCAL_API_OFFLINE_COOLDOWN_MS
  }
}

function withAuthHeader(header: RequestHeader = {}): RequestHeader {
  const nextHeader = { ...header }
  const token = uni.getStorageSync('token')

  if (typeof token === 'string' && token) {
    nextHeader.Authorization = `Bearer ${token}`
  }

  return nextHeader
}

function shouldSendJson(method: RequestOptions['method'], data: RequestData | undefined) {
  return method && method !== 'GET' && typeof data !== 'undefined'
}

function isMissingCurrentAccountResponse(statusCode: number, body: ResponseData<unknown>) {
  return statusCode === 404 && body.code === 404 && body.message === '账号不存在'
}

export function request<T = unknown>(options: RequestOptions): Promise<ResponseData<T>> {
  const method = options.method ?? 'GET'
  const header = withAuthHeader(options.header)
  const data = omitUndefinedFields(options.data)

  if (shouldSendJson(method, data)) {
    header['Content-Type'] = 'application/json'
  }

  const containsDriverLicense = options.url === '/v1/driver-license/ocr' ||
    ((options.url === '/v1/orders' || options.url.includes('/special-offers/')) && method === 'POST')
  logger.logRequest(method, options.url, containsDriverLicense ? { redacted: true } : data)

  return new Promise((resolve, reject) => {
    if (isLocalApiOffline()) {
      reject(
        createRequestError('本地后端未启动，请先启动 127.0.0.1:39217', {
          isNetworkUnavailable: true
        })
      )
      return
    }

    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method,
      data: data === null || typeof data === 'number' || typeof data === 'boolean' ? JSON.stringify(data) : data,
      header,
      success: (res: UniRequestResponse<unknown>) => {
        logger.logResponse(method, options.url, res.statusCode, containsDriverLicense ? { redacted: true } : res.data)

        const rawBody = res.data
        if (!rawBody || typeof rawBody !== 'object') {
          reject(
            createRequestError('响应格式错误', {
              statusCode: res.statusCode,
              raw: rawBody
            })
          )
          return
        }

        const body = rawBody as ResponseData<T>
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve({
            ...body,
            data: convertKeysToCamel<T>(body.data)
          })
          return
        }

        if (res.statusCode === 401 || body.code === 401) {
          emitAuthExpired('unauthorized')
        } else if (isMissingCurrentAccountResponse(res.statusCode, body)) {
          emitAuthExpired('account-missing')
        }

        reject(
          createRequestError(body.message || '请求失败', {
            code: body.code,
            statusCode: res.statusCode,
            raw: body
          })
        )
      },
      fail: (error: { errMsg?: string }) => {
        const message = error?.errMsg || '网络请求失败'
        const isNetworkUnavailable = isRequestNetworkFailure(message)

        if (isNetworkUnavailable) {
          markLocalApiOffline()
          logger.warn('网络请求不可用，已使用页面兜底数据', error)
        } else {
          logger.error('网络请求失败', error)
        }

        reject(
          createRequestError(message, {
            isNetworkUnavailable: isNetworkUnavailable ? true : undefined
          })
        )
      }
    })
  })
}

export function get<T = unknown>(url: string, data?: RequestData) {
  return request<T>({ url, method: 'GET', data })
}

export function post<T = unknown>(url: string, data?: RequestData) {
  return request<T>({ url, method: 'POST', data })
}

export function put<T = unknown>(url: string, data?: RequestData) {
  return request<T>({ url, method: 'PUT', data })
}

export function del<T = unknown>(url: string, data?: RequestData) {
  return request<T>({ url, method: 'DELETE', data })
}
