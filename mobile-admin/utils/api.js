import { get, post, put } from './request'
import { API_BASE_URL } from './request'
import { getAccessToken } from './session'
import {
  buildFulfillmentTaskStatusPayload,
  buildHostingTaskVehiclesPath,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams
} from './api-logic.mjs'
export {
  ORDER_STATUS_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  buildFulfillmentTaskStatusPayload,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams,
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

export function fetchOpsWorkbench() {
  return get('/ops/v1/workbench')
}

export function fetchOpsTasks(params) {
  return get('/ops/v1/tasks', buildOpsTaskListQueryParams(params))
}

export function fetchHostingTaskVehicles(taskId) {
  return get(buildHostingTaskVehiclesPath(taskId))
}

export function updateFulfillmentTaskStatus(taskId, status, note, completionResult, assetIntake) {
  return put(buildFulfillmentTaskStatusPath(taskId), buildFulfillmentTaskStatusPayload(status, note, completionResult, assetIntake))
}

export const fetchMallAppointments = (page = 1) => get('/ops/v1/mall/appointments', { page, pageSize: 20 })
export const recordMallViewingResult = (id, data) => post(`/ops/v1/mall/appointments/${encodeURIComponent(id)}/result`, data)
export const fetchMallDeliveries = (page = 1) => get('/ops/v1/mall/deliveries', { page, pageSize: 20 })
export const completeMallDelivery = (id, data) => post(`/ops/v1/mall/deliveries/${encodeURIComponent(id)}/complete`, data)
export const uploadMallDeliveryEvidence = (id, filePath) => new Promise((resolve, reject) => uni.uploadFile({ url: `${API_BASE_URL}/ops/v1/mall/deliveries/${encodeURIComponent(id)}/evidence/upload`, filePath, name: 'file', header: { Authorization: `Bearer ${getAccessToken()}` }, success: response => { try { const payload = JSON.parse(response.data); if (response.statusCode !== 200 || payload.code !== 0) reject(new Error(payload.message || '凭证上传失败')); else resolve(payload) } catch { reject(new Error('凭证上传响应无效')) } }, fail: reject }))
