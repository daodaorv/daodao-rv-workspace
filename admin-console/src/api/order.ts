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
import type { ArchiveOrderParams, OrderArchiveResult, OrderListPayload, OrderListQuery, OrderRecord, ReviewAdminOrderDecisionParams, ReviewAdminOrderDecisionResult, ReviewTransferProofParams, ReviewTransferProofResult } from './types/orders'
import type { AssignOrderFulfillmentParams, AssignOrderFulfillmentResult } from './types/fulfillment'

function buildOrderQuery(params?: OrderListQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    const archiveStatus = normalizeOptionalStringParam(input.archiveStatus)
    if (archiveStatus) {
      if (!['active', 'archived', 'all'].includes(archiveStatus)) {
        throw new TypeError('archiveStatus must be active, archived, or all')
      }
      query.set('archiveStatus', archiveStatus)
    }
    appendOptionalStringParam(query, 'keyword', input.keyword)
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

export function fetchOrders(params?: OrderListQuery) {
  return request<OrderListPayload>(`/admin/v1/orders${buildOrderQuery(params)}`)
}

export function fetchOrderDetail(orderIdOrOrderNo: string) {
  return request<OrderRecord>(`/admin/v1/orders/${encodeRequiredPathParam(orderIdOrOrderNo, 'orderIdOrOrderNo')}`)
}

export function cancelOrder(orderId: string, reason?: string) {
  const normalizedReason = normalizeOptionalStringParam(reason)

  return request<{ success: boolean; orderNo?: string; status?: string; cancellationRequestStatus?: string | null; cashRefundStatus?: string | null }>(
    `/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify(normalizedReason ? { reason: normalizedReason } : {})
    }
  )
}

export function rejectOrderCancellation(orderId: string, reason: string) {
  return request<{ status: string; cancellationRequestStatus: 'rejected' }>(
    `/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/cancellation/reject`,
    { method: 'POST', body: JSON.stringify({ reason }) }
  )
}

export function archiveOrder(data: ArchiveOrderParams) {
  const input = data as Partial<ArchiveOrderParams> | null | undefined
  const orderId = encodeRequiredPathParam(input?.id, 'orderId')
  const reason = normalizeRequiredStringParam(input?.reason, 'reason')

  return request<OrderArchiveResult>(`/admin/v1/orders/${orderId}/archive`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  })
}

export function unarchiveOrder(orderId: string) {
  return request<OrderArchiveResult>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/unarchive`, {
    method: 'POST'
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

export function adjustAdminOrderAmount(orderIdOrOrderNo: string, data: { actualAmount: number; reason: string }) {
  return request<{
    id: string
    orderNo: string
    status: string
    totalAmount: number
    actualAmount: number
    topUpAmount: number
    refundAmount: number
    pricingVersion: number
    reason: string
    updatedAt: string
  }>(`/admin/v1/orders/${encodeRequiredPathParam(orderIdOrOrderNo, 'orderIdOrOrderNo')}/amount`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  })
}

export function createRentalAdditionalCharge(orderId: string, data: { amountCents: number; reason: string }) {
  return request<{ id: string; status: string }>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/additional-charges`, {
    method: 'POST', body: JSON.stringify(data)
  })
}

export function assignOrderFulfillment(data: AssignOrderFulfillmentParams) {
  const input = data as Partial<AssignOrderFulfillmentParams> | null | undefined
  const dueAt = normalizeOptionalStringParam(input?.dueAt)
  const reason = normalizeOptionalStringParam(input?.reason)
  const payload: Record<string, string> = {
    vehicleId: normalizeRequiredStringParam(input?.vehicleId, 'vehicleId'),
    assigneeId: normalizeRequiredStringParam(input?.assigneeId, 'assigneeId')
  }

  if (dueAt) {
    payload.dueAt = dueAt
  }

  if (reason) {
    payload.reason = reason
  }

  return request<AssignOrderFulfillmentResult>(
    `/admin/v1/orders/${encodeRequiredPathParam(input?.orderIdOrOrderNo, 'orderIdOrOrderNo')}/fulfillment-assignment`,
    {
      method: 'PUT',
      body: JSON.stringify(payload)
    }
  )
}
