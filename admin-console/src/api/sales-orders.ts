import { encodeOptionalQuery } from './params'
import { request } from './http'

export type SalesBusinessType = 'new_vehicle_sale'|'used_vehicle_sale'|'consignment_sale'
export type SalesOrderStatus = 'draft'|'pending_payment'|'paid'|'delivered'|'completed'|'cancelled'|'refunded'
export interface SalesOrder { id:string; orderNo:string; businessType:SalesBusinessType; status:SalesOrderStatus; buyerAccountId?:string|null; ownerPartyId?:string|null; salesPartyId?:string|null; resourceId?:string|null; resourceSnapshot:Record<string,unknown>; feeSnapshot:Array<{id:string;feeType:string;name:string;amountCents:number;excludeFromCommission:boolean}>; totalAmountCents:number; paidAmountCents:number; refundedAmountCents:number; createdAt:string }
export const listSalesOrders=(params:{businessType?:SalesBusinessType;status?:SalesOrderStatus;keyword?:string;page?:string;pageSize?:string}={})=>request<{items:SalesOrder[];total:number;page:number;pageSize:number}>(`/admin/v1/sales-orders?${encodeOptionalQuery(params)}`)
export const createSalesOrder=(body:Record<string,unknown>)=>request<SalesOrder>('/admin/v1/sales-orders',{method:'POST',body:JSON.stringify(body)})
export const changeSalesOrderStatus=(id:string,status:SalesOrderStatus,message:string)=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message})})
export const recordSalesPayment=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/payment`,{method:'POST',body:JSON.stringify(body)})
export const recordSalesRefund=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/refund`,{method:'POST',body:JSON.stringify(body)})

export type MallListingType = 'new_stock'|'new_preorder'|'used'
export type MallListingStatus = 'draft'|'pending_review'|'approved'|'published'|'off_shelf'
export interface MallListing { id:string; listingType:MallListingType; status:MallListingStatus; title:string; vehicleId?:string|null; brandModelProfileId?:string|null; storeId?:string|null; media:unknown; publicSnapshot:Record<string,unknown>; currentQuote?:{amountCents:number;depositCents?:number|null;status:string}|null }
export const listMallListings=(params:{status?:MallListingStatus;listingType?:MallListingType;page?:string;pageSize?:string}={})=>request<{items:MallListing[];total:number;page:number;pageSize:number}>(`/admin/v1/mall/listings?${encodeOptionalQuery(params)}`)
export const createMallListing=(body:Record<string,unknown>)=>request<MallListing>('/admin/v1/mall/listings',{method:'POST',body:JSON.stringify(body)})
export const changeMallListingStatus=(id:string,status:MallListingStatus,message:string)=>request<MallListing>(`/admin/v1/mall/listings/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message})})
export interface ConsignmentMandate { id:string; status:string; ownerAccountId:string; vehicleId?:string|null; storeId?:string|null; createdAt:string }
export const listConsignmentMandates=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:ConsignmentMandate[];total:number}>(`/admin/v1/mall/consignment-mandates?${encodeOptionalQuery(params)}`)
export const changeConsignmentMandateStatus=(id:string,status:string,message:string,authorization?:Record<string,unknown>)=>request<ConsignmentMandate>(`/admin/v1/mall/consignment-mandates/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message,authorization})})
export const listMallLeads=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:Array<{id:string;accountId:string;listingId?:string|null;status:string;message?:string|null;createdAt:string}>;total:number}>(`/admin/v1/mall/leads?${encodeOptionalQuery(params)}`)
export const listMallAppointments=(params:{status?:string;page?:string;pageSize?:string}={})=>request<{items:Array<{id:string;accountId:string;listingId:string;status:string;startsAt:string;endsAt:string}>;total:number}>(`/admin/v1/mall/viewing-appointments?${encodeOptionalQuery(params)}`)
