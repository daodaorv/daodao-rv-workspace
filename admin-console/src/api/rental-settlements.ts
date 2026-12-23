import { request, requestText } from './http'
import { encodeOptionalQuery } from './params'
import type { CommissionAllocation, FeeItem } from './commission'
import type { VehicleCooperationTerms } from './types/vehicles'

export interface RentalPlanTerms {
  sourceType: 'self_operated' | 'hosting' | 'partner'
  distributionBasis?: 'order_distributable'
  hostingBasis?: 'order_distributable'
  ownerBasisPoints?: number
  cooperationTerms?: VehicleCooperationTerms
}

export interface RentalOrderAllocation {
  id: string
  orderNo: string
  vehicle: { id: string; name: string; licensePlate: string | null }
  sourceType: string
  sourceOwnerId?: string | null
  terms?: VehicleCooperationTerms | null
  sourceOwnerName?: string | null
  planName?: string | null
  planVersion?: number | null
  pickupStoreName?: string
  returnStoreName?: string
  contractNo?: string | null
  contractCapturedAt?: string | null
  reviewReason?: string | null
  segments?: Array<{ vehicleId: string; startedAt: string; endedAt: string; sourceType: string; contractNo?: string; costRecordId?: string; partyId?: string | null; basisPoints?: number; dailyCents?: number; basisCents: number; amountCents: number }>
  storeShares?: Array<{ id: string; name: string; amountCents: number; basisPoints: number; storeType: string }>
  promotionRule?: { ruleId: string; basisPoints: number; ruleUpdatedAt: string } | null
  unifiedBasis?: boolean
  hostingOwnerCents?: number | null
  hostingOwnerBasisPoints?: number | null
  orderTotalCents: number
  distributableCents: number
  platformRemainderCents: number | null
  excludedItems: FeeItem[]
  orderStatus?: string
  status: 'posted' | 'pending' | 'review'
  allocations: CommissionAllocation[]
}

export interface RentalReconciliationRow {
  id: string
  internal?: boolean
  referenceNo: string
  partyId?: string
  partyName?: string
  vehicleName?: string
  orderNo?: string
  subject: string
  subjectLabel: string
  amountCents: number
  direction: string
  inPool: boolean
  status: string
  statusLabel: string
  serviceId?: string
  billId?: string | null
  settlementBatchId?: string | null
}

const base = '/admin/v1/commission'
export const listRentalOrderAllocations = (filters: Record<string, string | number | undefined>) =>
  request<{ items: RentalOrderAllocation[]; total: number }>(base + '/rental-orders?' + encodeOptionalQuery(Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value == null ? undefined : String(value)]))))

export const retryRentalOrderSplit = (id: string, reason: string) =>
  request<{ posted: boolean; reason: string | null }>(base + '/rental-orders/' + encodeURIComponent(id) + '/retry', { method: 'POST', body: JSON.stringify({ reason }) })

export const listRentalReconciliation = (filters: Record<string, string | number | undefined>) =>
  request<{ items: RentalReconciliationRow[]; total: number }>(base + '/rental-reconciliation?' + encodeOptionalQuery(Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value == null ? undefined : String(value)]))))

export const exportRentalReconciliation = (keyword: string) =>
  requestText(base + '/rental-reconciliation/export?' + encodeOptionalQuery({ keyword }))

export interface RentalReconciliationBatch {
  id: string
  statementNo: string
  partyId: string
  partyRole: 'user'
  status: string
  totalCents: number
  settlementDueAt: string | null
  createdAt: string
  paidAt: string | null
  allocations: Array<{
    id: string
    orderId: string
    orderNo: string | null
    partyId: string
    partyRole: 'user'
    amountCents: number
    adjustmentCents: number
    status: string
  }>
}

export const getRentalReconciliationBatch = (id: string) =>
  request<RentalReconciliationBatch>(base + '/rental-reconciliation/batches/' + encodeURIComponent(id))

export function listRentalParties(purpose: 'plan' | 'filter') {
  return request<{ items: Array<{ id: string; name: string; label: string; roles: string[] }> }>(
    '/admin/v1/commission/rental-parties?' + encodeOptionalQuery({ purpose })
  )
}
