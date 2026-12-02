import { get, post } from '../utils/request'
export interface CooperationServiceOrder { id: string; serviceNo: string; storeId: string; vehicleName: string; licensePlate: string; vehicleType: string; services: string[]; serviceCode?: string | null; serviceCatalogVersion?: number | null; workOrderId?: string | null; workOrderNo?: string | null; workOrderStatus?: string | null; workOrderServiceCode?: string | null; acceptanceSnapshot?: unknown; expectedStartAt: string; expectedEndAt: string | null; status: string; createdAt: string }
export interface CooperationServiceQuote { id:string; partnerId:string; serviceCatalogItemId:string; version:number; priceCents:number; pricingUnit:string; status:string; serviceCatalogItem:{serviceCode:string;name:string} }
export interface CooperationServiceOptions { stores: Array<{ id: string; name: string }>; quotes: CooperationServiceQuote[]; serviceCatalog?: Array<{ serviceCode: string; name: string; version: number }> }
export const cooperationApi = {
  getMyServices(page = 1, pageSize = 20) { return get<{ items: CooperationServiceOrder[]; total: number; page: number; pageSize: number; options: CooperationServiceOptions }>(`/v1/cooperation/my-services?page=${page}&pageSize=${pageSize}`) },
  submitServiceQuote(data: Record<string, unknown>) { return post<CooperationServiceQuote>('/v1/cooperation/my-service-quotes', data) },
  createMyService(data: Record<string, unknown>) { return post<CooperationServiceOrder>('/v1/cooperation/my-services', data) }
}

export interface PartnerHandover {
  id: string
  serviceNo: string
  externalOrderNo: string
  vehicleName: string
  licensePlate: string
  expectedStartAt: string
  expectedEndAt: string | null
  services: string[]
  status: string
  handoverAmountCents: number | null
  parking: { amountCents: number | null } | null
  frozenRates: { handoverPairCents: number; parkingDayCents: number } | null
  tasks: Array<{ taskType: string; status: string }>
}

export const partnerHandoverApi = {
  list(page = 1, vehicleKeyword = '') {
    return get<{
      items: PartnerHandover[]
      vehicles: Array<{ id: string; name: string; licensePlate: string }>
      rental: Array<{ id: string; orderNo: string | null; partyRole: string; amountCents: number; adjustmentCents: number; posted: boolean; settledAt: string | null }>
      page: number
      pageSize: number
      total: number
    }>(`/v1/cooperation/my-handover?page=${page}&vehicleKeyword=${encodeURIComponent(vehicleKeyword)}`)
  },
  create(data: Record<string, unknown>) {
    return post<{ id: string; serviceNo: string }>('/v1/cooperation/my-handover', data)
  }
}
