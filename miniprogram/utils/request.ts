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

// 只给商城使用固定操作名。动态路径、查询参数和原始错误对象不得进入日志与错误上报。
function mallOperation(url: string) {
  const path = url.split(/[?#]/, 1)[0]
  if (!path.startsWith('/v1/mall/')) return ''
  if (path.startsWith('/v1/mall/listings/')) return path.endsWith('/viewing-slots') ? '商城看车时段' : '商城车源详情'
  if (path.startsWith('/v1/mall/me/viewing-appointments/')) return '商城取消预约'
  if (path.startsWith('/v1/mall/sell-applications/')) return '商城卖车图片'
  const operations: Record<string, string> = {
    '/v1/mall/listings': '商城车源列表', '/v1/mall/leads': '商城提交咨询',
    '/v1/mall/viewing-appointments': '商城提交预约', '/v1/mall/sell-applications': '商城提交卖车意向',
    '/v1/mall/me/leads': '商城本人咨询', '/v1/mall/me/viewing-appointments': '商城本人预约',
    '/v1/mall/me/sell-applications': '商城本人卖车意向'
  }
  return operations[path] ?? '商城请求'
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
  const containsPaymentPassword = (method === 'POST' && options.url.startsWith('/v1/auth/payment-password')) ||
    (typeof data === 'object' && data !== null && 'paymentPassword' in data)
  const operation = mallOperation(options.url)
  if (operation) logger.debug(operation)
  else logger.logRequest(method, options.url, containsDriverLicense || containsPaymentPassword ? { redacted: true } : data)

  return new Promise((resolve, reject) => {
    if (isLocalApiOffline()) {
      reject(
        createRequestError('本地后端未启动，请先启动 127.0.0.1:39217', {
          isNetworkUnavailable: true
        })
      )
      return
    }

    function handleResponse(statusCode: number, rawBody: unknown) {
      if (operation) {
        const code = Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599 ? statusCode : 0
        if (code >= 400 || !code) logger.error(operation, { statusCode: code })
        else logger.debug(operation, { statusCode: code })
      } else logger.logResponse(method, options.url, statusCode, containsDriverLicense ? { redacted: true } : rawBody)
      const body = rawBody && typeof rawBody === 'object' ? rawBody as ResponseData<T> : undefined
      const token = uni.getStorageSync('token')
      if (typeof token === 'string' && token && header.Authorization === `Bearer ${token}`) {
        if (statusCode === 401 || body?.code === 401) {
          emitAuthExpired('unauthorized')
        } else if (body && isMissingCurrentAccountResponse(statusCode, body)) {
          emitAuthExpired('account-missing')
        }
      }

      if (!body) {
        reject(createRequestError('响应格式错误', { statusCode, raw: rawBody }))
        return
      }
      if (statusCode >= 200 && statusCode < 300 && body.code === 0) {
        resolve({ ...body, data: convertKeysToCamel<T>(body.data) })
        return
      }
      reject(createRequestError(body.message || '请求失败', { code: body.code, statusCode, raw: body }))
    }

    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method,
      data: data === null || typeof data === 'number' || typeof data === 'boolean' ? JSON.stringify(data) : data,
      header,
      success: (res: UniRequestResponse<unknown>) => handleResponse(res.statusCode, res.data),
      fail: (error: { statusCode?: number; status?: number; data?: unknown; errMsg?: string; errorMessage?: string }) => {
        const status = [error.statusCode, error.status].find((value): value is number =>
          typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599
        )
        if (status !== undefined) {
          handleResponse(status, error.data)
          return
        }
        const message = error.errMsg || error.errorMessage || '网络请求失败'
        const isNetworkUnavailable = isRequestNetworkFailure(message)

        if (isNetworkUnavailable) {
          markLocalApiOffline()
          if (operation) logger.warn(operation, { statusCode: 0 })
          else logger.warn('网络请求不可用，已使用页面兜底数据', error)
        } else {
          if (operation) logger.error(operation, { statusCode: 0 })
          else logger.error('网络请求失败', error)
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
