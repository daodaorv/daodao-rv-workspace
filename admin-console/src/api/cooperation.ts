import { request } from './http'
export interface CooperationPartner {
  id:string;partnerNo:string;name:string;entityType:'company'|'individual';entityName:string;contactName:string;contactPhone:string;storeIds:string[];remark:string;status:string;version:number
}
export type PartnerInput=Pick<CooperationPartner,'name'|'entityType'|'entityName'|'contactName'|'contactPhone'|'storeIds'|'remark'>
export interface CooperationRule {id:string;businessType:'temporary'|'managed'|'consignment';version:number;name:string;status:string;config:Record<string,unknown>;createdAt:string}
const base='/admin/v1/cooperation'
export type CooperationPayer = {kind:'partner';partnerId:string} | {kind:'other';name:string}
export interface CooperationServiceInput {
  requestId:string;partnerId:string;ruleId:string;storeId:string;externalOrderNo:string;
  vehicleName:string;licensePlate:string;vehicleType:string;contactName:string;contactPhone:string;
  services:Array<'pickup'|'return'|'parking'>;expectedStartAt:string;expectedEndAt:string|null;payer:CooperationPayer;remark:string
}
export interface CooperationServiceOrder extends Omit<CooperationServiceInput,'requestId'|'payer'> {
  id:string;serviceNo:string;status:string;version:number;payer:{kind:'partner'|'other';partnerId?:string;name:string};partnerSnapshot:{name:string};createdAt:string
}
export interface CooperationServiceOptions { partners:Array<{id:string;name:string;partnerNo:string;storeIds:string[]}>;rules:Array<{id:string;name:string;version:number}> }
export const fetchCooperationServiceOptions=(keyword='')=>request<CooperationServiceOptions>(`${base}/service-options?keyword=${encodeURIComponent(keyword)}`)
export const listCooperationServices=(keyword='',page=1)=>request<{items:CooperationServiceOrder[];total:number}>(`${base}/services?keyword=${encodeURIComponent(keyword)}&page=${page}`)
export const createCooperationService=(input:CooperationServiceInput)=>request<CooperationServiceOrder>(`${base}/services`,{method:'POST',body:JSON.stringify(input)})
export const changeCooperationServiceStatus=(id:string,expectedVersion:number,status:'rejected'|'withdrawn',reason:string)=>request<CooperationServiceOrder>(`${base}/services/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({expectedVersion,status,reason})})
export interface CooperationParkingService {
  serviceMode:'parking'|'handover_pair';handover?:{amountCents:number|null;chargedAt:string|null;billingStatus:string;unit:string};
  id:string;serviceNo:string;status:string;version:number;vehicleName:string;licensePlate:string;assigneeName:string|null;
  tasks:Array<{id:string;taskNo:string;action:string;status:string;acceptanceStatus:string|null}>;
  parking:null|{enteredAt:string;exitedAt:string|null;days:number|null;amountCents:number|null;billingStatus:string;dateDetails:null|Array<{date:string;occupiedMilliseconds:number;chargedDays:number;reason:string}>}
}
export const listCooperationParkingServices=(page=1)=>request<{items:CooperationParkingService[];total:number}>(`${base}/parking-services?page=${page}`)
export const getCooperationParkingService=(id:string)=>request<CooperationParkingService>(`${base}/parking-services/${encodeURIComponent(id)}`)
export const confirmCooperationParking=(id:string,body:{expectedVersion:number;signerPhone:string;assigneePhone:string;authorizationRef:string;checkedAuthorization:true})=>request<CooperationParkingService>(`${base}/services/${encodeURIComponent(id)}/confirm-parking`,{method:'POST',body:JSON.stringify(body)})
export const confirmCooperationHandover=(id:string,body:{expectedVersion:number;signerPhone:string;assigneePhone:string;authorizationRef:string;checkedAuthorization:true})=>request<CooperationParkingService>(`${base}/services/${encodeURIComponent(id)}/confirm-handover`,{method:'POST',body:JSON.stringify(body)})
export const startCooperationHandover=(id:string,body:{expectedVersion:number;requestId:string;action:'pickup'|'return';confirmedOnSite:true})=>request<CooperationParkingService>(`${base}/parking-services/${encodeURIComponent(id)}/handover-actions`,{method:'POST',body:JSON.stringify(body)})
export const recordCooperationParkingMovement=(id:string,body:{expectedVersion:number;requestId:string;action:'entry'|'exit';confirmedPhysicalMovement:true})=>request<CooperationParkingService>(`${base}/parking-services/${encodeURIComponent(id)}/movements`,{method:'POST',body:JSON.stringify(body)})
export const listPartners=(keyword='',page=1)=>request<{items:CooperationPartner[];total:number}>(`${base}/partners?keyword=${encodeURIComponent(keyword)}&page=${page}`)
export const savePartner=(input:PartnerInput,id?:string,expectedVersion?:number,requestId?:string)=>request<CooperationPartner>(base+'/partners'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:JSON.stringify({...input,...(id?{expectedVersion}:{requestId})})})
export const changePartnerStatus=(id:string,expectedVersion:number,status:string,reason:string)=>request<CooperationPartner>(`${base}/partners/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({expectedVersion,status,reason})})
export type PartnerRole='supplier'|'distributor'|'vehicle_source'|'operator'|'store'|'guide'|'route_supplier'|'service_provider'
export interface CooperationSettlementAccount { id:string; accountType:'bank'|'wechat'|'alipay'; accountName:string; accountNumber:string; bankName?:string|null; isDefault:boolean; status:string }
export interface CooperationResourceBinding { id:string;resourceType:string;resourceId:string;relationRole:string;basisPoints:number|null;effectiveFrom:string|null;effectiveTo:string|null;status:string }
export interface CooperationSupplierProduct { id:string;partnerId:string;code:string;name:string;serviceType:string;businessType:string;pricingUnit:string;adultCostCents:number;childCostCents:number;fixedCostCents:number;settlementMethod:string;assetIds:string[];status:string;effectiveFrom:string|null;effectiveTo:string|null }
export interface CooperationProfile extends CooperationPartner { accountId?:string|null; roles:Array<{id:string;role:PartnerRole;status:string}>; settlementAccounts:CooperationSettlementAccount[]; resourceBindings:CooperationResourceBinding[] }
export const getPartnerProfile=(id:string)=>request<CooperationProfile>(`${base}/partners/${encodeURIComponent(id)}/profile`)
export const listPartnerSupplierProducts=(id:string,keyword='',status='active')=>request<CooperationSupplierProduct[]>(`${base}/partners/${encodeURIComponent(id)}/supplier-products?keyword=${encodeURIComponent(keyword)}&status=${encodeURIComponent(status)}`)
export const createPartnerSupplierProduct=(id:string,body:Omit<CooperationSupplierProduct,'id'|'partnerId'|'effectiveFrom'|'effectiveTo'>&{effectiveFrom?:string|null;effectiveTo?:string|null})=>request<CooperationSupplierProduct>(`${base}/partners/${encodeURIComponent(id)}/supplier-products`,{method:'POST',body:JSON.stringify(body)})
export const updatePartnerSupplierProduct=(id:string,productId:string,body:Partial<CooperationSupplierProduct>)=>request<CooperationSupplierProduct>(`${base}/partners/${encodeURIComponent(id)}/supplier-products/${encodeURIComponent(productId)}`,{method:'PATCH',body:JSON.stringify(body)})
export const bindPartnerAccount=(id:string,accountId:string|null)=>request<CooperationPartner>(`${base}/partners/${encodeURIComponent(id)}/account`,{method:'POST',body:JSON.stringify({accountId})})
export const savePartnerRole=(id:string,role:PartnerRole)=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/roles`,{method:'POST',body:JSON.stringify({role})})
export const removePartnerRole=(id:string,role:PartnerRole)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/roles/${encodeURIComponent(role)}`,{method:'DELETE'})
export const savePartnerAccount=(id:string,body:Record<string,unknown>)=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts`,{method:'POST',body:JSON.stringify(body)})
export const updatePartnerSettlementAccount=(id:string,accountId:string,body:Record<string,unknown>)=>request<CooperationSettlementAccount>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts/${encodeURIComponent(accountId)}`,{method:'PUT',body:JSON.stringify(body)})
export const removePartnerSettlementAccount=(id:string,accountId:string)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts/${encodeURIComponent(accountId)}`,{method:'DELETE'})
export const savePartnerResource=(id:string,body:{resourceType:string;resourceId:string;relationRole:string;basisPoints:number|null;effectiveFrom:string|null;effectiveTo:string|null})=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/resources`,{method:'POST',body:JSON.stringify(body)})
export const removePartnerResource=(id:string,bindingId:string)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/resources/${encodeURIComponent(bindingId)}`,{method:'DELETE'})
export const listCooperationParties=(keyword='')=>request<{items:Array<{id:string;name:string;partnerNo:string;roles:string[]}>}>(`${base}/rules/parties?keyword=${encodeURIComponent(keyword)}`)
export const listCooperationDirectories=(resourceType:'guide'|'route',keyword='')=>request<Array<Record<string,string>>>(`${base}/directories?resourceType=${resourceType}&keyword=${encodeURIComponent(keyword)}`)
export const createCooperationDirectory=(body:Record<string,unknown>)=>request<Record<string,unknown>>(`${base}/directories`,{method:'POST',body:JSON.stringify(body)})
export interface DistributionChannelCode { id:string; code:string; partnerId:string; basisPoints:number; status:string; version:number }
export const listPartnerChannelCodes=(id:string)=>request<DistributionChannelCode[]>(`${base}/partners/${encodeURIComponent(id)}/channel-codes`)
export const createPartnerChannelCode=(id:string,body:{code:string;basisPoints:number})=>request<DistributionChannelCode>(`${base}/partners/${encodeURIComponent(id)}/channel-codes`,{method:'POST',body:JSON.stringify(body)})
export const listCooperationRules=(businessType:string,page=1)=>request<{items:CooperationRule[];total:number}>(`${base}/rules?businessType=${encodeURIComponent(businessType)}&page=${page}`)
export const createCooperationRule=(name:string,config:Record<string,unknown>)=>request<CooperationRule>(base+'/rules',{method:'POST',body:JSON.stringify({name,config})})
export const approveCooperationRule=(id:string,reason:string)=>request<CooperationRule>(`${base}/rules/${encodeURIComponent(id)}/approve`,{method:'POST',body:JSON.stringify({reason})})
