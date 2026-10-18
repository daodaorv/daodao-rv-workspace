import { request } from './http'

export type InquiryServiceType = 'repair' | 'maintenance' | 'campsite' | 'tour'
export interface ServiceInquiryInput {
  businessType: 'service' | 'campsite' | 'tour'
  serviceType: InquiryServiceType
  serviceName: string
  storeIds: string[]
  partnerIds: string[]
  requirement: { description: string; serviceCatalogItemId?: string; supplierProductId?: string }
  responseDueAt?: string
}
export interface InquiryResponse {
  id: string
  partnerId: string
  partner?: { name: string; partnerNo: string }
  priceCents: number | null
  pricingUnit: string
  note: string
  status: string
  submittedAt: string | null
}
export interface ServiceInquiry {
  id: string
  inquiryNo: string
  businessType: string
  serviceType: InquiryServiceType
  serviceName: string
  storeIds: string[]
  requirement: { description: string }
  status: 'published' | 'awarded' | 'cancelled'
  responseDueAt: string | null
  responses: InquiryResponse[]
  selectionSnapshot?: { partnerId?: string; priceCents?: number; pricingUnit?: string; note?: string; reason?: string }
  createdAt: string
}
export interface ProcurementOrder {
  id: string
  procurementNo: string
  inquiryId: string
  inquiryNo?: string
  partnerId: string
  partner?: { id: string; name: string; partnerNo: string }
  businessType: string
  serviceType: InquiryServiceType
  serviceName: string
  storeIds: string[]
  requirementSnapshot: Record<string, unknown>
  quotedCents: number
  pricingUnit: string
  status: 'pending_fulfillment' | 'in_progress' | 'pending_acceptance' | 'completed' | 'cancelled'
  completionNote?: string | null
  evidenceAssetIds?: string[]
  completedAt?: string | null
  acceptedAt?: string | null
  createdAt: string
}
const base = '/admin/v1/cooperation/service-inquiries'
export const listServiceInquiries = (page = 1, status = '', storeId = '', sourceNo = '') => request<{ items: ServiceInquiry[]; total: number }>(`${base}?page=${page}&pageSize=20${status ? `&status=${encodeURIComponent(status)}` : ''}${storeId ? `&storeId=${encodeURIComponent(storeId)}` : ''}${sourceNo ? `&sourceNo=${encodeURIComponent(sourceNo)}` : ''}`)
export const createServiceInquiry = (input: ServiceInquiryInput) => request<ServiceInquiry>(base, { method: 'POST', body: JSON.stringify(input) })
export const selectInquiryResponse = (id: string, responseId: string, reason: string) => request<ServiceInquiry>(`${base}/${encodeURIComponent(id)}/select`, { method: 'POST', body: JSON.stringify({ responseId, reason }) })
export const cancelServiceInquiry = (id: string, reason: string) => request<ServiceInquiry>(`${base}/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) })
export const getInquirySupplierOptions = (serviceType: InquiryServiceType, storeIds: string[]) => request<{ partners: Array<{ id: string; name: string; partnerNo: string }>; products: Array<{ id: string; partnerId: string; code: string; name: string; businessType: string }> }>(`${base}/options?serviceType=${encodeURIComponent(serviceType)}&storeIds=${encodeURIComponent(storeIds.join(','))}`)
const procurementBase = '/admin/v1/cooperation/procurement-orders'
export const listProcurementOrders = (page = 1, status = '', storeId = '', sourceNo = '') => request<{ items: ProcurementOrder[]; total: number }>(`${procurementBase}?page=${page}&pageSize=20${status ? `&status=${encodeURIComponent(status)}` : ''}${storeId ? `&storeId=${encodeURIComponent(storeId)}` : ''}${sourceNo ? `&sourceNo=${encodeURIComponent(sourceNo)}` : ''}`)
export const acceptProcurementOrder = (id: string, note: string) => request<ProcurementOrder>(`${procurementBase}/${encodeURIComponent(id)}/accept`, { method: 'POST', body: JSON.stringify({ note }) })
