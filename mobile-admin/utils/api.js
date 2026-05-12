import { del, get, post, put } from './request'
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
  buildOrderStatusPayload,
  buildOrderStatusPath,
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
  buildOrderStatusPayload,
  buildOrderStatusPath,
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

export function updateOrderStatus(orderNo, status) {
  return put(buildOrderStatusPath(orderNo), buildOrderStatusPayload(status))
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

export function updateFulfillmentTaskStatus(taskId, status, note, extraPayload) {
  return put(buildFulfillmentTaskStatusPath(taskId), buildFulfillmentTaskStatusPayload(status, note, extraPayload))
}
