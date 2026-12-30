import { useAuthStore } from '@/stores/auth'
import { encodeOptionalQuery } from './params'
import { request } from './http'

export interface VehicleSalesReservation { id: string; orderId: string; vehicleId: string; status: 'active' | 'released' | 'sold'; expiresAt: string; releasedAt?: string | null }
export const reserveSalesVehicle = (id: string) => salesRequest<VehicleSalesReservation>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/reserve`, { method: 'POST', body: JSON.stringify({}) })

export type SalesBusinessType = 'new_vehicle_sale'|'used_vehicle_sale'|'consignment_sale'
export type SalesOrderStatus = 'draft'|'pending_payment'|'paid'|'delivered'|'completed'|'cancelled'|'refunded'
export interface SalesOrder { id:string; orderNo:string; businessType:SalesBusinessType; status:SalesOrderStatus; buyerAccountId?:string|null; ownerPartyId?:string|null; salesPartyId?:string|null; resourceId?:string|null; resourceSnapshot:Record<string,unknown>; feeSnapshot:Array<{id:string;feeType:string;name:string;amountCents:number;excludeFromCommission:boolean}>; totalAmountCents:number; paidAmountCents:number; refundedAmountCents:number; createdAt:string; saleMode?:'stock'|'preorder'|null; vehicleId?:string|null; brandModelProfileId?:string|null }
export const listSalesOrders=(params:{businessType?:SalesBusinessType;status?:SalesOrderStatus;keyword?:string;page?:string;pageSize?:string}={})=>salesRequest<{items:SalesOrder[];total:number;page:number;pageSize:number}>('read', `/admin/v1/sales-orders?${encodeOptionalQuery(params)}`)
export const createSalesOrder=(body:Record<string,unknown>)=>salesRequest<SalesOrder>('manage', '/admin/v1/sales-orders',{method:'POST',body:JSON.stringify(body)})
export const changeSalesOrderStatus=(id:string,status:SalesOrderStatus,message:string)=>salesRequest<SalesOrder>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message})})
export const recordSalesPayment=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>salesRequest<SalesOrder>('payment', `/admin/v1/sales-orders/${encodeURIComponent(id)}/payment`,{method:'POST',body:JSON.stringify(body)})
export const recordSalesRefund=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>salesRequest<SalesOrder>('refund', `/admin/v1/sales-orders/${encodeURIComponent(id)}/refund`,{method:'POST',body:JSON.stringify(body)})
export const uploadSalesTransferEvidence=(id:string,file:File)=>{const body=new FormData();body.append('file',file);return salesRequest<{assetId:string;mimeType:string}>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/transfer-evidence/upload`,{method:'POST',body})}
export const recordSalesTransferEvidence=(id:string,body:{reference:string;assetIds:string[];transferredAt:string;remark:string})=>salesRequest<{orderId:string}>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/transfer-evidence`,{method:'POST',body:JSON.stringify(body)})
export const recordSalesDelivery=(id:string,body:{reference:string;evidence?:Record<string,unknown>})=>salesRequest<SalesOrder>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/delivery`,{method:'POST',body:JSON.stringify(body)})

export const completeSalesOrder = (id: string, body: { reference: string; evidence?: Record<string, unknown> }) => salesRequest<SalesOrder>('complete', `/admin/v1/sales-orders/${encodeURIComponent(id)}/complete`, { method: 'POST', body: JSON.stringify(body) })

export type MallListingType = 'new_stock'|'new_preorder'|'used'
export type MallListingStatus = 'draft'|'pending_review'|'approved'|'published'|'off_shelf'
export interface MallListingRevision { id: string; listingId: string; version: number; status: 'pending_review' | 'approved' | 'rejected' | 'published'; title: string; publicSnapshot: Record<string, unknown> }
export const createMallListingRevision = (id: string, body: { title: string; publicSnapshot: Record<string, unknown>; quoteId?: string; newQuote?: { amountCents: number; depositCents: number }; expectedVersion: string; reason: string }) => request<MallListingRevision>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/revisions`, { method: 'POST', body: JSON.stringify(body) })
export const createMallListingQuote = (id: string, body: { amountCents: number; depositCents?: number; reason: string }) => request<{ id: string; listingUpdatedAt: string }>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/quotes`, { method: 'POST', body: JSON.stringify(body) })
export const reviewMallListingRevision = (id: string, revisionId: string, decision: 'approved' | 'rejected', reason: string) => request<MallListingRevision>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/revisions/${encodeURIComponent(revisionId)}/review`, { method: 'POST', body: JSON.stringify({ decision, reason }) })
export const publishMallListingRevision = (id: string, revisionId: string, reason: string) => request<MallListing>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/publish`, { method: 'POST', body: JSON.stringify({ revisionId, reason }) })
export interface MallListing { updatedAt:string; pendingRevision?:MallListingRevision|null; publishedRevision?:MallListingRevision|null; id:string; listingType:MallListingType; status:MallListingStatus; title:string; vehicleId?:string|null; brandModelProfileId?:string|null; storeId?:string|null; media:unknown; publicSnapshot:Record<string,unknown>; currentQuote?:{amountCents:number;depositCents?:number|null;status:string}|null }
export const listMallListings=(params:{status?:MallListingStatus;listingType?:MallListingType;page?:string;pageSize?:string}={})=>request<{items:MallListing[];total:number;page:number;pageSize:number}>(`/admin/v1/mall/listings?${encodeOptionalQuery(params)}`)
export const createMallListing=(body:Record<string,unknown>)=>request<MallListing>('/admin/v1/mall/listings',{method:'POST',body:JSON.stringify(body)})
export const changeMallListingStatus=(id:string,status:MallListingStatus,message:string)=>request<MallListing>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message})})
export interface ConsignmentMandate { id:string; status:string; ownerAccountId:string; vehicleId?:string|null; storeId?:string|null; createdAt:string; settlement?:Record<string,unknown> }
export interface MallSellApplication { id:string; accountId:string; vehicleId?:string|null; storeId?:string|null; status:string; createdAt:string; consignmentMandate?:{id:string;status:string}|null }
export const listMallSellApplications=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:MallSellApplication[];total:number}>(`/admin/v1/mall/sell-applications?${encodeOptionalQuery(params)}`)
export const createConsignmentMandateFromSellApplication=(id:string,body:{storeId?:string;reason:string;evaluation?:Record<string,unknown>})=>request<ConsignmentMandate>(`/admin/v1/mall/sell-applications/${encodeURIComponent(id)}/consignment-mandate`,{method:'POST',body:JSON.stringify(body)})
export const listConsignmentMandates=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:ConsignmentMandate[];total:number}>(`/admin/v1/mall/consignment-mandates?${encodeOptionalQuery(params)}`)
export const changeConsignmentMandateStatus=(id:string,status:string,message:string,authorization?:Record<string,unknown>)=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message,authorization})})
export const updateConsignmentAssessment=(id:string,body:{mileage?:number;conditionGrade:string;estimatedValueCents?:number;findings:string;reason:string})=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/assessment`,{method:'POST',body:JSON.stringify(body)})
export const uploadConsignmentEvidence=(id:string,kind:'authorization'|'payment',file:File)=>{
  const body=new FormData();body.append('file',file)
  const suffix=kind==='authorization'?'authorization-asset':'settlement/payment-evidence/upload'
  return request<{assetId:string;mimeType:string}>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/${suffix}`,{method:'POST',body})
}
export const submitConsignmentSettlement=(id:string,body:{commissionCents?:number;commissionPercentBps?:number;expenseCents?:number;minimumOwnerCents?:number;reason:string})=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/settlement`,{method:'POST',body:JSON.stringify(body)})
export const reviewConsignmentSettlement=(id:string,body:{expectedVersion:number;approved:boolean;reason:string})=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/settlement/review`,{method:'POST',body:JSON.stringify(body)})
export const recordConsignmentSettlementPayment=(id:string,body:{expectedVersion:number;paymentReference:string;paymentProofAssetId:string;reason:string})=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/settlement/payment-record`,{method:'POST',body:JSON.stringify(body)})
export const listMallLeads=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:Array<{id:string;accountId:string;listingId?:string|null;status:string;message?:string|null;createdAt:string;updatedAt:string;assigneeId?:string|null}>;total:number}>(`/admin/v1/mall/leads?${encodeOptionalQuery(params)}`)
export interface MallSalesLead { id: string; status: string; updatedAt: string; assigneeId?: string | null }
export const listMallLeadAssignees = (id: string, keyword = '') => request<Array<{ id: string; nickname: string }>>(`/admin/v1/mall/leads/${encodeURIComponent(id)}/assignees?${encodeOptionalQuery({ keyword })}`)
export const assignMallLead = (id: string, body: { assigneeId: string; expectedVersion: string; reason: string }) => request<MallSalesLead>(`/admin/v1/mall/leads/${encodeURIComponent(id)}/assign`, { method: 'POST', body: JSON.stringify(body) })
export const changeMallLeadStage = (id: string, body: { status: string; expectedVersion: string; reason: string }) => request<MallSalesLead>(`/admin/v1/mall/leads/${encodeURIComponent(id)}/stage`, { method: 'POST', body: JSON.stringify(body) })
export interface MallViewingAppointment { id:string; leadId?:string|null; slotId?:string|null; accountId:string; listingId:string; status:string; startsAt:string; endsAt:string; updatedAt:string }
export const listMallAppointments=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:MallViewingAppointment[];total:number}>(`/admin/v1/mall/viewing-appointments?${encodeOptionalQuery(params)}`)
export const getMallAppointmentSlots=(listingId:string)=>request<{items:Array<{id:string;startsAt:string;endsAt:string;remaining:number}>}>(`/v1/mall/listings/${encodeURIComponent(listingId)}/viewing-slots`)
export const actOnMallAppointment=(id:string,action:'confirm'|'reschedule'|'result'|'cancel',body:{expectedVersion:string;reason:string;slotId?:string;status?:'completed'|'no_show'})=>request<MallViewingAppointment>(`/admin/v1/mall/viewing-appointments/${encodeURIComponent(id)}/${action}`,{method:'POST',body:JSON.stringify(body)})

export const linkPreorderVehicle = (id: string, body: { vehicleId: string; reason: string }) => salesRequest<SalesOrder>('manage', `/admin/v1/sales-orders/${encodeURIComponent(id)}/vehicle`, { method: 'POST', body: JSON.stringify(body) })

function salesRequest<T>(action: keyof ReturnType<typeof useAuthStore>['sales'], path: string, options?: RequestInit) {
  if (!useAuthStore().sales[action]) throw new Error('当前账号没有平台操作权限')
  return request<T>(path, options)
}

export const getSalesOrder = (id: string) => salesRequest<SalesOrder>('read', `/admin/v1/sales-orders/${encodeURIComponent(id)}`)
