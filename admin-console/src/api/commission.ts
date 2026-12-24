import type { RentalPlanTerms } from './rental-settlements'
import { encodeOptionalQuery } from './params'
import { request, requestText } from './http'
export interface CommissionPlanScope { id:string; resourceType:string; resourceId:string|null; role:string|null }
export interface CommissionPlan { rentalTerms?: RentalPlanTerms | null; serviceRules?: { directBps?: number; franchiseBps?: number; channelBps?: number; departureBps?: number; returnBps?: number } | null; snapshot?: { rentalTerms?: RentalPlanTerms; serviceRules?: CommissionPlan['serviceRules'] }; effectiveTo?: string | null; id:string; planNo:string; version:number; businessType:string; status:string; basisType:string; participants:Array<{partyId:string;role:string;basisPoints:number}>; applicableFeeTypes:string[]; excludedFeeTypes:string[]; settlementTrigger:string; settlementCycle:string; refundAdjustmentRule:string; refundWindowDays:number; scopes:CommissionPlanScope[]; createdAt:string }
export interface FeeItem { id:string; feeType:string; name:string; amountCents:number; excludeFromCommission?:boolean }
export interface CommissionExcludedItem { id:string; feeType:string; name:string; amountCents:number }
export type CommissionSettlementMethod = 'bank_transfer' | 'wallet' | 'internal' | 'hosting_income'
export interface CommissionAllocation { settlementMethod:CommissionSettlementMethod; settlementBatchId?:string|null; platformBalance?:{operatingCents:number;extraCommissionCents:number;retainedCents:number}|null; id:string; orderId:string; orderNo?:string|null; partyId:string; partyRole:string; partyName?:string; businessType?:string|null; basisCents:number; basisPoints:number; amountCents:number; adjustmentCents:number; payableCents:number; excludedCents:number; excludedItems:CommissionExcludedItem[]; status:string; settledAt?:string|null; createdAt:string }
export type CommissionPlanRemoval = 'deleted' | 'disabled'
export type ListedCommissionPlan = CommissionPlan & { isReferenced: boolean }
export const listCommissionPlans=(params={})=>request<{items:ListedCommissionPlan[];total:number}>('/admin/v1/commission/plans?'+encodeOptionalQuery(params))
export const removeCommissionPlan = (id: string, expectedAction: CommissionPlanRemoval) =>
  request<{ action: CommissionPlanRemoval }>(`/admin/v1/commission/plans/${encodeURIComponent(id)}?expectedAction=${expectedAction}`, { method: 'DELETE' })
export const createCommissionPlan=(body:Record<string,unknown>)=>request<CommissionPlan>('/admin/v1/commission/plans',{method:'POST',body:JSON.stringify(body)})
export const approveCommissionPlan=(id:string,reason:string)=>request<CommissionPlan>(`/admin/v1/commission/plans/${id}/approve`,{method:'POST',body:JSON.stringify({reason})})
export const listCommissionAllocations=(params: {orderId?:string;partyId?:string;partyRole?:string;businessType?:string;planId?:string;status?:string;page?:string;pageSize?:string}={})=>{
  const query=encodeOptionalQuery(params)
  return request<{items:CommissionAllocation[];total:number;page:number;pageSize:number}>(`/admin/v1/commission/allocations${query?`?${query}`:''}`)
}
export const exportCommissionAllocations=(params: {orderId?:string;partyId?:string;partyRole?:string;businessType?:string;planId?:string;status?:string}={})=>{
  const query=encodeOptionalQuery(params)
  return requestText(`/admin/v1/commission/allocations/export${query?`?${query}`:''}`)
}
export const approveCommissionAllocation=(id:string)=>request<Record<string,unknown>>(`/admin/v1/commission/allocations/${id}/approve`,{method:'POST'})
export const reviewCommissionAdjustment=(id:string,body:{approved:boolean;reason:string})=>request<Record<string,unknown>>(`/admin/v1/commission/allocations/${id}/adjustment-review`,{method:'POST',body:JSON.stringify(body)})
export const settleCommissionAllocation=(id:string)=>request<Record<string,unknown>>(`/admin/v1/commission/allocations/${id}/settle`,{method:'POST'})
export interface SettlementAccountSummary { id:string; accountType:string; accountName:string; accountNumber:string; bankName?:string|null; status:string }
export interface CommissionPendingRecovery {
  id:string; allocationId:string; orderId:string; orderNo:string|null; partyId:string; partyRole:string
  refundId:string; refundNo:string; settlementBatchId:string; createdAt:string; amountCents:number
}
export type CommissionSettlementBatchStatus = 'draft' | 'approved' | 'paid' | 'no_payment_required'
export interface CommissionSettlementBatch { pendingRecoveryCents?:number; pendingRecoveries?:CommissionPendingRecovery[]; id:string; statementNo:string; partyId:string; partyRole:string; periodFrom?:string|null; periodTo?:string|null; settlementDueAt?:string|null; totalCents:number; status:CommissionSettlementBatchStatus; settlementAccountId?:string|null; settlementAccount?:SettlementAccountSummary|null; createdById:string; reviewedById?:string|null; reviewedAt?:string|null; paymentReference?:string|null; paidAt?:string|null; createdAt:string; updatedAt:string; _count?:{allocations:number}; allocations?:CommissionAllocation[] }
export const listCommissionSettlementBatches=(params:{partyId?:string;partyRole?:string;status?:string;from?:string;to?:string;page?:string;pageSize?:string}={})=>request<{items:CommissionSettlementBatch[];pendingRecoveryTotalCents:number;total:number;page:number;pageSize:number}>(`/admin/v1/commission/settlement-batches?${encodeOptionalQuery(params)}`)
export const getCommissionSettlementBatch=(id:string)=>request<CommissionSettlementBatch>(`/admin/v1/commission/settlement-batches/${encodeURIComponent(id)}`)
export const createCommissionSettlementBatch=(body:{allocationIds:string[];periodFrom?:string;periodTo?:string})=>request<CommissionSettlementBatch>('/admin/v1/commission/settlement-batches',{method:'POST',body:JSON.stringify(body)})
export const reviewCommissionSettlementBatch=(id:string,expectedTotalCents:number)=>request<CommissionSettlementBatch>(`/admin/v1/commission/settlement-batches/${encodeURIComponent(id)}/review`,{method:'POST',body:JSON.stringify({expectedTotalCents})})
export const payCommissionSettlementBatch=(id:string,paymentReference:string,paymentProofAssetIds:string[],expectedTotalCents:number,expectedReviewedAt:string)=>request<CommissionSettlementBatch>(`/admin/v1/commission/settlement-batches/${encodeURIComponent(id)}/pay`,{method:'POST',body:JSON.stringify({paymentReference,paymentProofAssetIds,expectedTotalCents,expectedReviewedAt})})
export const uploadCommissionSettlementPaymentProof=async(id:string,file:File)=>{const form=new FormData();form.append('file',file);return request<{id:string;mimeType:string;url:string}>(`/admin/v1/commission/settlement-batches/${encodeURIComponent(id)}/payment-proofs`,{method:'POST',body:form})}
export const previewCommission=(body:{feeItems:FeeItem[];participants:CommissionPlan['participants']})=>request<{orderTotalCents:number;excludedCents:number;distributableCents:number;excludedItems:FeeItem[];allocations:Array<{partyId:string;role:string;basisPoints:number;amountCents:number}>}>('/admin/v1/commission/preview',{method:'POST',body:JSON.stringify(body)})
export interface CommissionFeeRule { id:string; resourceType:string; resourceId:string; feeType:string; excludeFromCommission:boolean; version:number; status:string }
export interface CommissionFeeCatalogItem { feeType:string; name:string; description:string; locked?:boolean; excludeFromCommission?:boolean }
export const listCommissionFeeCatalog=(resourceType:'vehicle'|'campsite'|'tour'|'service')=>request<CommissionFeeCatalogItem[]>(`/admin/v1/commission/fee-catalog?resourceType=${encodeURIComponent(resourceType)}`)
export const listCommissionFeeRules=(resourceType:string,resourceId:string)=>request<CommissionFeeRule[]>(`/admin/v1/commission/fee-rules?resourceType=${encodeURIComponent(resourceType)}&resourceId=${encodeURIComponent(resourceId)}`)
export const saveCommissionFeeRule=(body:{resourceType:'vehicle'|'campsite'|'tour'|'service';resourceId:string;feeType:string;excludeFromCommission:boolean;expectedVersion?:number})=>request<CommissionFeeRule>('/admin/v1/commission/fee-rules',{method:'PUT',body:JSON.stringify(body)})
export interface MyCommissionEarningsPayload {
  items:Array<Pick<CommissionAllocation,'id'|'orderId'|'orderNo'|'partyRole'|'amountCents'|'adjustmentCents'|'payableCents'|'status'|'businessType'|'excludedCents'|'excludedItems'|'settledAt'|'createdAt'>>
  total:number
  page:number
  pageSize:number
  summary:{amountCents:number;adjustmentCents:number;payableCents:number}
}
export const listMyCommissionEarnings=(params:{status?:string;partyRole?:string;businessType?:string;from?:string;to?:string;page?:string;pageSize?:string}={})=>{
  const query=encodeOptionalQuery(params)
  return request<MyCommissionEarningsPayload>(`/v1/commission/my-earnings${query?`?${query}`:''}`)
}
export const exportMyCommissionEarnings=(params:{status?:string;partyRole?:string;businessType?:string;from?:string;to?:string}={})=>{
  const query=encodeOptionalQuery(params)
  return requestText(`/v1/commission/my-earnings/export${query?`?${query}`:''}`)
}
export interface MyCommissionSettlementBatch { id:string; statementNo:string; partyRole:string; periodFrom?:string|null; periodTo?:string|null; totalCents:number; status:CommissionSettlementBatchStatus; paymentReference?:string|null; paidAt?:string|null; createdAt:string; _count?:{allocations:number}; allocations?:Array<{id:string;orderId:string;orderNo?:string|null;partyRole:string;amountCents:number;adjustmentCents:number;status:string;settledAt?:string|null;createdAt:string}> }
export const listMyCommissionSettlementBatches=(params:{partyRole?:string;status?:string;page?:string;pageSize?:string}={})=>request<{items:MyCommissionSettlementBatch[];total:number;page:number;pageSize:number}>(`/v1/commission/my-settlement-batches?${encodeOptionalQuery(params)}`)
