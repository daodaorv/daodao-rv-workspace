import type { PaginationPayload } from './shared'

export type EnterpriseBookingStatus = 'pending' | 'reviewing' | 'approved' | 'rejected' | 'converted' | 'cancelled'

export type EnterpriseBookingScenario = 'enterprise_rental' | 'team_building' | 'event_support' | 'long_term_contract'

export type EnterpriseBookingReadinessStatus = 'not_required' | 'pending' | 'ready' | 'blocked' | 'signed' | 'approved'

export type EnterpriseBookingSettlementMethod = 'offline_bank_transfer' | 'platform_balance' | 'monthly_settlement'

export interface EnterpriseBookingReadinessItem {
  code: 'contract' | 'invoice' | 'credit' | 'settlement'
  label: string
  required: boolean
  status: EnterpriseBookingReadinessStatus
  statusText: string
}

export interface EnterpriseBookingReadinessSummary {
  items: EnterpriseBookingReadinessItem[]
  requiredTotal: number
  readyTotal: number
  blockedTotal: number
  allRequiredReady: boolean
}

export interface EnterpriseBookingRecord {
  id: string
  requestNo: string
  accountId: string
  companyName: string
  contactName: string
  contactPhone: string
  contactEmail: string
  businessScenario: EnterpriseBookingScenario
  vehicleCount: number
  attendeeCount: number
  startTime: string
  endTime: string
  pickupCity: string
  pickupStoreId: string
  pickupStoreName: string
  returnStoreId: string
  returnStoreName: string
  itinerary: string
  budgetAmount: number | null
  contractRequired: boolean
  invoiceRequired: boolean
  creditRequired: boolean
  settlementMethod: EnterpriseBookingSettlementMethod
  contractStatus: EnterpriseBookingReadinessStatus
  invoiceStatus: EnterpriseBookingReadinessStatus
  creditStatus: EnterpriseBookingReadinessStatus
  settlementStatus: EnterpriseBookingReadinessStatus
  readinessSummary: EnterpriseBookingReadinessSummary
  status: EnterpriseBookingStatus
  statusText: string
  riskNotes: string
  reviewRemark: string
  reviewedAt: string | null
  reviewedById: string | null
  approvedAt: string | null
  rejectedAt: string | null
  metadata?: unknown
  createdAt: string
  updatedAt: string
}

export interface EnterpriseBookingListSummary {
  total: number
  pendingCount: number
  reviewingCount: number
  approvedCount: number
  convertedCount: number
  blockedReadinessCount: number
  budgetAmount: number
}

export interface EnterpriseBookingListPayload {
  requests: EnterpriseBookingRecord[]
  summary: EnterpriseBookingListSummary
  pagination: PaginationPayload
}

export interface EnterpriseBookingListQuery {
  status?: string
  businessScenario?: string
  settlementStatus?: string
  keyword?: string
  page?: number
  pageSize?: number
}

export interface CreateEnterpriseBookingParams {
  accountId?: string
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
  riskNotes?: string
}

export interface UpdateEnterpriseBookingParams {
  expectedUpdatedAt?: string
  id: string
  status?: EnterpriseBookingStatus
  contractStatus?: EnterpriseBookingReadinessStatus
  invoiceStatus?: EnterpriseBookingReadinessStatus
  creditStatus?: EnterpriseBookingReadinessStatus
  settlementStatus?: EnterpriseBookingReadinessStatus
  riskNotes?: string | null
  reviewRemark?: string | null
}
