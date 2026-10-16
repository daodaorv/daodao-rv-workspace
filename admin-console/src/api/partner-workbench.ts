import { request } from './http'
import type { InquiryResponse, ServiceInquiry } from './cooperation-inquiries'

export type MyServiceInquiry = Omit<ServiceInquiry, 'selectionSnapshot'>
export type MyInquiryStatus = MyServiceInquiry['status'] | ''
export type InquiryPricingUnit = 'fixed' | 'per_service' | 'per_day' | 'per_hour' | 'per_item' | 'per_person' | 'per_group'
export interface MyInquiryReply { priceCents: number; pricingUnit: InquiryPricingUnit; note: string }

const base = '/v1/cooperation/my-service-inquiries'
export function listMyServiceInquiries(page = 1, status: MyInquiryStatus = '') {
  return request<{ items: MyServiceInquiry[]; total: number; page: number; pageSize: number }>(
    `${base}?page=${page}&pageSize=20${status ? `&status=${encodeURIComponent(status)}` : ''}`,
  )
}
export function respondToMyServiceInquiry(id: string, body: MyInquiryReply) {
  const { priceCents, pricingUnit, note } = body
  return request<InquiryResponse>(`${base}/${encodeURIComponent(id)}/responses`, {
    method: 'POST', body: JSON.stringify({ priceCents, pricingUnit, note }),
  })
}

export interface MyProcurementOrder {
  id: string; procurementNo: string; inquiryId: string; businessType: string; serviceType: string; serviceName: string; storeIds: string[]
  requirementSnapshot: Record<string, unknown>; quotedCents: number; pricingUnit: string; status: string; completionNote: string | null
  evidenceAssetIds: string[]; completedAt: string | null; acceptedAt: string | null; acceptanceSnapshot?: Record<string, unknown> | null; createdAt: string
}
export function listMyProcurementOrders(page = 1, status = '') {
  return request<{ items: MyProcurementOrder[]; total: number }>(`/v1/cooperation/my-procurement-orders?page=${page}&pageSize=20${status ? `&status=${encodeURIComponent(status)}` : ''}`)
}
export function uploadMyProcurementEvidence(id: string, file: File) {
  const body = new FormData(); body.append('file', file)
  return request<{ id: string; url?: string }>(`/v1/cooperation/my-procurement-orders/${encodeURIComponent(id)}/evidence/upload`, { method: 'POST', body })
}
export function completeMyProcurementOrder(id: string, body: { completionNote: string; evidenceAssetIds: string[] }) {
  return request<MyProcurementOrder>(`/v1/cooperation/my-procurement-orders/${encodeURIComponent(id)}/complete`, { method: 'POST', body: JSON.stringify(body) })
}

export type MyVehicleRelationType = 'source' | 'operating'
export interface MyVehicle {
  id: string
  name: string
  licensePlate: string | null
  status: string
  storeName: string
  sourceType: 'self_operated' | 'partner' | 'agency' | 'hosting' | string
  sourceOwnerId: string | null
  relationType: MyVehicleRelationType
  partnerId: string
  assignmentId: string | null
  basisPoints?: number | null
}

export function listMyVehicles() {
  return request<{ items: MyVehicle[]; total: number }>('/v1/cooperation/my-vehicles')
}
