import type { GuaranteeLedger } from '../../mobile-admin/utils/enterprise-guarantee'
import { API_BASE_URL } from '@/config/api'
import { uploadPrivateAsset } from './upload'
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

export interface EnterpriseRentalSubOrderRecord {
  isFree: boolean
  id: string
  subOrderNo: string
  status: string
  inventoryStatus: string
  quoteAmount: number
  actualAmount: number
  refundAmount: number
  vehicleId: string | null
  vehicleSnapshot: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export interface EnterpriseGuaranteeLedgerRecord extends GuaranteeLedger {
  reason: string
  createdAt: string
  updatedAt: string
}

export interface EnterpriseProofSummary {
  id: string
  reviewStatus: 'pending' | 'approved' | 'rejected'
  remark: string | null
  reviewRemark: string | null
  createdAt: string
  reviewedAt: string | null
}

export interface EnterpriseMasterOrderRecord {
  canPay: boolean
  canSubmitProof: boolean
  settlementMethod: string | null
  transferProofs: EnterpriseProofSummary[]
  id: string
  masterOrderNo: string
  accountId: string
  status: string
  contractStatus: string
  creditStatus: string
  paymentStatus: string
  totalAmount: number
  actualAmount: number
  paidAmount: number
  guaranteeAmount: number
  invoiceStatus: string
  contractSnapshot: Record<string, unknown> | null
  vehicleSnapshot: Record<string, unknown> | null
  subOrders: EnterpriseRentalSubOrderRecord[]
  guaranteeLedgers: EnterpriseGuaranteeLedgerRecord[]
  invoices: Array<{ id: string; invoiceNo: string; amount: number; status: string; issuedAt: string | null; createdAt: string }>
  createdAt: string
  updatedAt: string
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

export const getEnterpriseMasterOrderDetail = (id: string): Promise<ResponseData<EnterpriseMasterOrderRecord>> =>
  request({ url: `/v1/enterprise-master-orders/${encodeURIComponent(id)}`, method: 'GET' })

export const payEnterpriseMasterOrderByWallet = (id: string, paymentPassword: string, confirmedAmount: number): Promise<ResponseData<{ masterOrderNo: string; status: string; amount: number }>> =>
  request({ url: `/v1/enterprise-master-orders/${encodeURIComponent(id)}/pay-wallet`, method: 'POST', data: { paymentPassword, confirmedAmount } })

export type EnterpriseMasterOrderSummary = Pick<EnterpriseMasterOrderRecord,
  'id' | 'masterOrderNo' | 'status' | 'paymentStatus' | 'actualAmount' | 'paidAmount' | 'createdAt'> & {
  enterpriseRequest: { companyName: string; requestNo: string } | null
  subOrderCount: number
  Count?: { subOrders: number }
  _count?: { subOrders: number }
}

export const getMyEnterpriseMasterOrders = (params: { page?: number; pageSize?: number } = {}):
  Promise<ResponseData<{ items: EnterpriseMasterOrderSummary[]; page: number; pageSize: number; total: number }>> =>
  request({ url: '/v1/enterprise-master-orders', method: 'GET', data: params })

export const uploadEnterpriseTransferProof = (id: string, filePath: string) =>
  uploadPrivateAsset(filePath, `${API_BASE_URL}/v1/enterprise-master-orders/${encodeURIComponent(id)}/transfer-proof/upload`)

export const submitEnterpriseTransferProof = (id: string, assetIds: string[], confirmedAmount: number, remark?: string): Promise<ResponseData<EnterpriseProofSummary>> =>
  request({ url: `/v1/enterprise-master-orders/${encodeURIComponent(id)}/transfer-proofs`, method: 'POST', data: { assetIds, confirmedAmount, remark } })

type OwnerGuaranteeData = { version: number; idempotencyKey: string }
export function writeEnterpriseGuarantee(id: string, input:
  | { action: 'pay-wallet' | 'authorize'; data: OwnerGuaranteeData & { paymentPassword: string; confirmedAmount: number } }
  | { action: 'revoke'; data: OwnerGuaranteeData & { authorizationId: string } }
) {
  return request({ url: `/v1/enterprise-guarantees/${encodeURIComponent(id)}/${input.action}`, method: 'POST', data: input.data })
}
