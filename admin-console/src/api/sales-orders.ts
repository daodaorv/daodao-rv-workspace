import { encodeOptionalQuery } from './params'
import { request } from './http'

export type SalesBusinessType = 'new_vehicle_sale'|'used_vehicle_sale'|'consignment_sale'|'marketplace'|'accessory'
export type SalesOrderStatus = 'draft'|'pending_payment'|'paid'|'delivered'|'completed'|'cancelled'|'refunded'
export interface SalesOrder { id:string; orderNo:string; businessType:SalesBusinessType; status:SalesOrderStatus; buyerAccountId?:string|null; ownerPartyId?:string|null; salesPartyId?:string|null; resourceId?:string|null; resourceSnapshot:Record<string,unknown>; feeSnapshot:Array<{id:string;feeType:string;name:string;amountCents:number;excludeFromCommission:boolean}>; totalAmountCents:number; paidAmountCents:number; refundedAmountCents:number; createdAt:string }
export const listSalesOrders=(params:{businessType?:SalesBusinessType;status?:SalesOrderStatus;keyword?:string;page?:string;pageSize?:string}={})=>request<{items:SalesOrder[];total:number;page:number;pageSize:number}>(`/admin/v1/sales-orders?${encodeOptionalQuery(params)}`)
export const createSalesOrder=(body:Record<string,unknown>)=>request<SalesOrder>('/admin/v1/sales-orders',{method:'POST',body:JSON.stringify(body)})
export const changeSalesOrderStatus=(id:string,status:SalesOrderStatus,message:string)=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({status,message})})
export const recordSalesPayment=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/payment`,{method:'POST',body:JSON.stringify(body)})
export const recordSalesRefund=(id:string,body:{reference:string;amountCents:number;evidence?:Record<string,unknown>})=>request<SalesOrder>(`/admin/v1/sales-orders/${encodeURIComponent(id)}/refund`,{method:'POST',body:JSON.stringify(body)})
