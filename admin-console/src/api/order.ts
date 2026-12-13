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
import type { ArchiveOrderParams, OrderArchiveResult, OrderListPayload, OrderListQuery, OrderRecord, ReviewAdminOrderDecisionParams, ReviewAdminOrderDecisionResult, ReviewTransferProofParams, ReviewTransferProofResult, SpecialOfferWrongReturnRecord } from './types/orders'
import type { ChangeOrderFulfillmentVehicleParams, ChangeOrderFulfillmentVehicleResult, FulfillmentVehicleQuote } from './types/fulfillment'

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
    appendOptionalStringParam(query, 'rentalSource', input.rentalSource)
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

export function recordWrongSpecialOfferReturn(orderId: string, input: Pick<SpecialOfferWrongReturnRecord, 'actualReturnStoreId' | 'actualReturnedAt' | 'transportCents' | 'transportEvidenceAssetIds' | 'note'>) {
  return request<SpecialOfferWrongReturnRecord>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/special-offer/wrong-return`, {
    method: 'POST',
    body: JSON.stringify(input)
  })
}

export function completeWrongSpecialOfferTransfer(orderId: string, note: string) {
  return request<SpecialOfferWrongReturnRecord>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/special-offer/transfer-complete`, {
    method: 'POST',
    body: JSON.stringify({ note: normalizeRequiredStringParam(note, 'note') })
  })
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

export function cancelRentalAdditionalCharge(orderId: string, chargeId: string) {
  return request<{ id: string; status: string }>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/additional-charges/${encodeRequiredPathParam(chargeId, 'chargeId')}/cancel`, { method: 'POST' })
}

export interface DeliveryChargeOption {
  feeId: string
  version: number
  name: string
  pricingUnit: string
  maxQuantity: number | null
  amountCents: number
}

export function getDeliveryChargeOptions(orderId: string) {
  return request<DeliveryChargeOption[]>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/additional-charge-options`)
}

export function createDeliveryCharge(orderId: string, data: { feeId: string; version: number; quantity: number }) {
  return request<{ id: string }>(`/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/delivery-additional-charges`, { method: 'POST', body: JSON.stringify(data) })
}

export function replaceVehicleDuringRental(orderNo: string, previousVehicleId: string, vehicleId: string, reason: string) {
  return request('/admin/v1/orders/' + encodeRequiredPathParam(orderNo, 'orderNo') + '/in-use-vehicle', {
    method: 'PUT', body: JSON.stringify({ previousVehicleId, vehicleId, reason })
  })
}

export function previewOrderFulfillmentVehicle(orderIdOrOrderNo: string, vehicleId: string) {
  return request<FulfillmentVehicleQuote>(
    `/admin/v1/orders/${encodeRequiredPathParam(orderIdOrOrderNo, 'orderIdOrOrderNo')}/fulfillment-vehicle/quote`,
    { method: 'POST', body: JSON.stringify({ vehicleId }) }
  )
}

export function changeOrderFulfillmentVehicle(data: ChangeOrderFulfillmentVehicleParams) {
  const input = data as Partial<ChangeOrderFulfillmentVehicleParams> | null | undefined
  const reason = normalizeOptionalStringParam(input?.reason)
  const payload: Record<string, string> = {
    vehicleId: normalizeRequiredStringParam(input?.vehicleId, 'vehicleId'),
    ...(input?.quoteVersion ? { quoteVersion: input.quoteVersion } : {})
  }

  if (reason) {
    payload.reason = reason
  }

  return request<ChangeOrderFulfillmentVehicleResult>(
    `/admin/v1/orders/${encodeRequiredPathParam(input?.orderIdOrOrderNo, 'orderIdOrOrderNo')}/fulfillment-vehicle`,
    {
      method: 'PUT',
      body: JSON.stringify(payload)
    }
  )
}
