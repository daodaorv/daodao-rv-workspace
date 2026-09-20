import { request } from './http'
export interface CommissionPlan { id:string; planNo:string; version:number; businessType:string; status:string; participants:Array<{partyId:string;role:string;basisPoints:number}>; applicableFeeTypes:string[]; excludedFeeTypes:string[]; createdAt:string }
export interface FeeItem { id:string; feeType:string; name:string; amountCents:number; excludeFromCommission?:boolean }
export const listCommissionPlans=(params={})=>request<{items:CommissionPlan[];total:number}>('/admin/v1/commission/plans?'+new URLSearchParams(params as Record<string,string>).toString())
export const createCommissionPlan=(body:Record<string,unknown>)=>request<CommissionPlan>('/admin/v1/commission/plans',{method:'POST',body:JSON.stringify(body)})
export const approveCommissionPlan=(id:string)=>request<CommissionPlan>(`/admin/v1/commission/plans/${id}/approve`,{method:'POST'})
export const listCommissionAllocations=(params: {orderId?:string;partyId?:string;partyRole?:string;businessType?:string;planId?:string;status?:string;page?:string;pageSize?:string}={})=>{
  const query=new URLSearchParams(params as Record<string,string>).toString()
  return request<{items:Array<Record<string,unknown>>;total:number}>(`/admin/v1/commission/allocations${query?`?${query}`:''}`)
}
export const approveCommissionAllocation=(id:string)=>request<Record<string,unknown>>(`/admin/v1/commission/allocations/${id}/approve`,{method:'POST'})
export const previewCommission=(body:{feeItems:FeeItem[];participants:CommissionPlan['participants']})=>request<{orderTotalCents:number;excludedCents:number;distributableCents:number;excludedItems:FeeItem[];allocations:Array<{partyId:string;role:string;basisPoints:number;amountCents:number}>}>('/admin/v1/commission/preview',{method:'POST',body:JSON.stringify(body)})
export interface CommissionFeeRule { id:string; resourceType:string; resourceId:string; feeType:string; excludeFromCommission:boolean; version:number; status:string }
export const listCommissionFeeRules=(resourceType:string,resourceId:string)=>request<CommissionFeeRule[]>(`/admin/v1/commission/fee-rules?resourceType=${encodeURIComponent(resourceType)}&resourceId=${encodeURIComponent(resourceId)}`)
export const saveCommissionFeeRule=(body:{resourceType:'vehicle'|'campsite'|'tour'|'service';resourceId:string;feeType:string;excludeFromCommission:boolean;expectedVersion?:number})=>request<CommissionFeeRule>('/admin/v1/commission/fee-rules',{method:'PUT',body:JSON.stringify(body)})
