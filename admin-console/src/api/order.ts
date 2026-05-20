import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam,
  normalizeReviewActionParam
} from './params'
import type {
  OrderListPayload,
  OrderListQuery,
  OrderRecord,
  OrderStatusItem,
  ReviewAdminOrderDecisionParams,
  ReviewAdminOrderDecisionResult,
  ReviewTransferProofParams,
  ReviewTransferProofResult
} from './types'

function buildOrderQuery(params?: OrderListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

export function fetchOrders(params?: OrderListQuery) {
  return request<OrderListPayload>(`/v1/orders${buildOrderQuery(params)}`)
}

export function fetchOrderDetail(orderIdOrOrderNo: string) {
  return request<OrderRecord>(`/v1/orders/${encodeRequiredPathParam(orderIdOrOrderNo, 'orderIdOrOrderNo')}`)
}

export function fetchOrderStatuses() {
  return request<OrderStatusItem[]>('/v1/orders/statuses')
}

export function cancelOrder(orderId: string, reason?: string) {
  const normalizedReason = normalizeOptionalStringParam(reason)

  return request<{ success: boolean; orderNo?: string; status?: string }>(
    `/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify(normalizedReason ? { reason: normalizedReason } : {})
    }
  )
}

export function deleteOrder(orderId: string) {
  return request<{ success: boolean; orderId?: string }>(`/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}`, {
    method: 'DELETE'
  })
}

export function reviewTransferProof(data: ReviewTransferProofParams) {
  const input = data as Partial<ReviewTransferProofParams> | null | undefined
  const remark = normalizeOptionalStringParam(input?.remark)
  const payload: Record<string, string> = {
    orderNo: normalizeRequiredStringParam(input?.orderNo, 'orderNo'),
    action: normalizeReviewActionParam(input?.action)
  }

  if (remark) {
    payload.remark = remark
  }

  return request<ReviewTransferProofResult>('/admin/v1/payments/review', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}

export function reviewAdminOrderDecision(data: ReviewAdminOrderDecisionParams) {
  const input = data as Partial<ReviewAdminOrderDecisionParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const payload: Record<string, string> = {
    action: normalizeReviewActionParam(input?.action)
  }

  if (reason) {
    payload.reason = reason
  }

  return request<ReviewAdminOrderDecisionResult>(
    `/admin/v1/orders/${encodeRequiredPathParam(input?.orderIdOrOrderNo, 'orderIdOrOrderNo')}/decision`,
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  )
}
