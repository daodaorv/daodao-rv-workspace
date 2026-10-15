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
