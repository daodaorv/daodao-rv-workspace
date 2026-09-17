import { request, type ResponseData } from '@/utils/request'

export type EnterpriseBookingScenario = 'enterprise_rental' | 'team_building' | 'event_support' | 'long_term_contract'
export type EnterpriseBookingSettlementMethod = 'offline_bank_transfer' | 'platform_balance' | 'monthly_settlement'

export interface CreateEnterpriseBookingParams extends Record<string, unknown> {
  companyName: string
  contactName: string
  contactPhone: string
  contactEmail?: string
  businessScenario: EnterpriseBookingScenario
  vehicleCount: number
  attendeeCount: number
  startTime: string
  endTime: string
  pickupCity?: string
  pickupStoreId?: string
  returnStoreId?: string
  itinerary?: string
  budgetAmount?: number
  contractRequired?: boolean
  invoiceRequired?: boolean
  creditRequired?: boolean
  settlementMethod?: EnterpriseBookingSettlementMethod
}

export interface EnterpriseBookingReadinessItem {
  code: string
  label: string
  required: boolean
  status: string
  statusText: string
}

export interface EnterpriseBookingRequestRecord {
  id: string
  requestNo: string
  companyName: string
  contactName: string
  contactPhone: string
  businessScenario: EnterpriseBookingScenario
  vehicleCount: number
  attendeeCount: number
  startTime: string
  endTime: string
  pickupCity: string
  pickupStoreName: string
  returnStoreName: string
  budgetAmount: number | null
  contractRequired: boolean
  invoiceRequired: boolean
  creditRequired: boolean
  settlementMethod: EnterpriseBookingSettlementMethod
  status: string
  statusText: string
  readinessSummary: {
    items: EnterpriseBookingReadinessItem[]
    requiredTotal: number
    readyTotal: number
    blockedTotal: number
    allRequiredReady: boolean
  }
  riskNotes: string
  reviewRemark: string
  createdAt: string
  updatedAt: string
}

export interface EnterpriseBookingListResponse {
  requests: EnterpriseBookingRequestRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export const createEnterpriseBooking = (
  params: CreateEnterpriseBookingParams
): Promise<ResponseData<EnterpriseBookingRequestRecord>> =>
  request({
    url: '/v1/enterprise-bookings',
    method: 'POST',
    data: params
  })

export const getMyEnterpriseBookings = (params: { status?: string; page?: number; pageSize?: number } = {}): Promise<ResponseData<EnterpriseBookingListResponse>> =>
  request({
    url: '/v1/enterprise-bookings',
    method: 'GET',
    data: params
  })
