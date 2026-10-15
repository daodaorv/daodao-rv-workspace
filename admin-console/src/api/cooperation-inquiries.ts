import { request } from './http'

export type InquiryServiceType = 'repair' | 'maintenance' | 'campsite' | 'tour'
export interface ServiceInquiryInput {
  businessType: 'service' | 'campsite' | 'tour'
  serviceType: InquiryServiceType
  serviceName: string
  storeIds: string[]
  partnerIds: string[]
  requirement: { description: string }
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
const base = '/admin/v1/cooperation/service-inquiries'
export const listServiceInquiries = (page = 1, status = '') => request<{ items: ServiceInquiry[]; total: number }>(`${base}?page=${page}&pageSize=20${status ? `&status=${encodeURIComponent(status)}` : ''}`)
export const createServiceInquiry = (input: ServiceInquiryInput) => request<ServiceInquiry>(base, { method: 'POST', body: JSON.stringify(input) })
export const selectInquiryResponse = (id: string, responseId: string, reason: string) => request<ServiceInquiry>(`${base}/${encodeURIComponent(id)}/select`, { method: 'POST', body: JSON.stringify({ responseId, reason }) })
export const cancelServiceInquiry = (id: string, reason: string) => request<ServiceInquiry>(`${base}/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) })
export const getInquirySupplierOptions = (serviceType: InquiryServiceType, storeIds: string[]) => request<{ partners: Array<{ id: string; name: string; partnerNo: string }> }>(`${base}/options?serviceType=${encodeURIComponent(serviceType)}&storeIds=${encodeURIComponent(storeIds.join(','))}`)
