import { del, get, post, put } from './request'
import { API_BASE_URL } from './request'
import { getAccessToken } from './session'
import {
  buildFulfillmentTaskStatusPayload,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams,
  buildOrderCancelPayload,
  buildOrderCancelPath,
  buildOrderDeletePath,
  buildOrderDetailPath,
  buildOrderListQueryParams,
  buildStoreQueryParams
} from './api-logic.mjs'
export {
  ORDER_STATUS_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  buildFulfillmentTaskStatusPayload,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams,
  buildOrderCancelPayload,
  buildOrderCancelPath,
  buildOrderDeletePath,
  buildOrderDetailPath,
  buildOrderListQueryParams,
  buildStoreQueryParams,
  getOrderStatusCode,
  getOrderStatusName,
  getTaskStatusCode,
  getTaskStatusName,
  getTaskTypeName
} from './api-logic.mjs'

export function loginWithPassword(payload) {
  return post('/v1/auth/login', buildLoginPayload(payload))
}

export function fetchProfile() {
  return get('/v1/users/profile')
}

export function fetchCities() {
  return get('/v1/stores/cities')
}

export function fetchStores(cityId) {
  return get('/v1/stores', buildStoreQueryParams(cityId))
}

export function fetchOrders(params) {
  return get('/v1/orders', buildOrderListQueryParams(params))
}

export function fetchOrderStatuses() {
  return get('/v1/orders/statuses')
}

export function fetchOrderDetail(orderIdOrOrderNo) {
  return get(buildOrderDetailPath(orderIdOrOrderNo))
}

export function cancelOrder(orderId, reason) {
  return post(buildOrderCancelPath(orderId), buildOrderCancelPayload(reason))
}

export function deleteOrder(orderId) {
  return del(buildOrderDeletePath(orderId))
}

export function fetchOpsWorkbench() {
  return get('/ops/v1/workbench')
}

export function fetchOpsTasks(params) {
  return get('/ops/v1/tasks', buildOpsTaskListQueryParams(params))
}

export function updateFulfillmentTaskStatus(taskId, status, note, completionResult, assetIntake) {
  return put(buildFulfillmentTaskStatusPath(taskId), buildFulfillmentTaskStatusPayload(status, note, completionResult, assetIntake))
}

export const fetchMallAppointments = (page = 1) => get('/ops/v1/mall/appointments', { page, pageSize: 20 })
export const recordMallViewingResult = (id, data) => post(`/ops/v1/mall/appointments/${encodeURIComponent(id)}/result`, data)
export const fetchMallDeliveries = (page = 1) => get('/ops/v1/mall/deliveries', { page, pageSize: 20 })
export const completeMallDelivery = (id, data) => post(`/ops/v1/mall/deliveries/${encodeURIComponent(id)}/complete`, data)
export const uploadMallDeliveryEvidence = (id, filePath) => new Promise((resolve, reject) => uni.uploadFile({ url: `${API_BASE_URL}/ops/v1/mall/deliveries/${encodeURIComponent(id)}/evidence/upload`, filePath, name: 'file', header: { Authorization: `Bearer ${getAccessToken()}` }, success: response => { try { const payload = JSON.parse(response.data); if (response.statusCode !== 200 || payload.code !== 0) reject(new Error(payload.message || '凭证上传失败')); else resolve(payload) } catch { reject(new Error('凭证上传响应无效')) } }, fail: reject }))

export function fetchStaticParkingRecords(params = {}) {
  return get('/ops/v1/static-parking', params)
}

export function renewStaticParking(recordId, months) {
  return post(`/ops/v1/static-parking/${recordId}/renew`, { months })
}

export function refundStaticParking(recordId, amount, reason) {
  return post(`/ops/v1/static-parking/${recordId}/refund`, { amount, reason })
}

export function sendStaticParkingExpiryReminder(recordId) {
  return post(`/ops/v1/static-parking/${recordId}/expiry-reminder`, {})
}
