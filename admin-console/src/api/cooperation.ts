import { request } from './http'
export interface CooperationPartner {
  id:string;partnerNo:string;name:string;entityType:'company'|'individual';entityName:string;contactName:string;contactPhone:string;storeScopeMode:'all_stores'|'selected_stores';storeIds:string[];remark:string;status:string;version:number
}
export type PartnerInput=Omit<Pick<CooperationPartner,'name'|'entityType'|'entityName'|'contactName'|'contactPhone'|'storeScopeMode'|'storeIds'|'remark'>,'storeScopeMode'> & { storeScopeMode?: CooperationPartner['storeScopeMode'] }
export interface CooperationRule {id:string;businessType:'temporary'|'managed'|'consignment';version:number;name:string;status:string;config:Record<string,unknown>;createdAt:string}
const base='/admin/v1/cooperation'
export type CooperationPayer = {kind:'partner';partnerId:string} | {kind:'other';name:string}
export interface CooperationServiceInput {
  requestId:string;partnerId:string;quoteId:string;ruleId?:string;storeId:string;externalOrderNo:string;vehicleId?:string;
  vehicleName:string;licensePlate:string;vehicleType:string;contactName:string;contactPhone:string;
  services:Array<'handover'|'pickup'|'return'|'parking'>;expectedStartAt:string;expectedEndAt:string|null;payer:CooperationPayer;remark:string
}
export interface CooperationServiceOrder extends Omit<CooperationServiceInput,'requestId'|'payer'> {
  id:string;serviceNo:string;serviceCode?:string|null;serviceCatalogVersion?:number|null;workOrderId?:string|null;workOrderNo?:string|null;workOrderStatus?:string|null;acceptanceSnapshot?:unknown;version:number;payer:{kind:'partner'|'other';partnerId?:string;name:string};partnerSnapshot:{name:string};createdAt:string
}
export interface CooperationAppointmentOrder {
  id:string;orderNo:string;orderType:'platform'|'external';vehicleId:string;vehicleName:string;licensePlate:string;vehicleType:string;
  vehicleSourceType:string;vehicleSourceName:string;partnerId:string;storeId:string;contactName:string;contactPhone:string
}
export interface OrderCooperationServiceInput {
  requestId:string;orderId?:string;orderType:'platform'|'external';externalOrderNo?:string;vehicleId:string;storeId:string;serviceCode:string;
  expectedStartAt:string;expectedEndAt:string|null;remark:string
}
export interface CooperationServiceOptions { orders?:CooperationAppointmentOrder[];orderAppointmentEnabled?:boolean;partners:Array<{id:string;name:string;partnerNo:string;storeIds:string[]}>;quotes:Array<{id:string;partnerId:string;serviceCode:string;serviceName:string;version:number;priceCents:number;pricingUnit:string;storeIds:string[]}>;stores:Array<{id:string;name:string}> }
export const createOrderCooperationService=(input:OrderCooperationServiceInput)=>request<CooperationServiceOrder>(`${base}/services`,{method:'POST',body:JSON.stringify(input)})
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
export const savePartner=(input:PartnerInput,id?:string,expectedVersion?:number,requestId?:string)=>request<CooperationPartner>(base+'/partners'+(id?'/'+encodeURIComponent(id):''),{method:id?'PUT':'POST',body:JSON.stringify({...input,storeIds:input.storeIds??[],...(id?{expectedVersion}:{requestId})})})
export const deletePartner=(id:string)=>request<{deleted:true}>(`${base}/partners/${encodeURIComponent(id)}`,{method:'DELETE'})
export const changePartnerStatus=(id:string,expectedVersion:number,status:string,reason:string)=>request<CooperationPartner>(`${base}/partners/${encodeURIComponent(id)}/status`,{method:'POST',body:JSON.stringify({expectedVersion,status,reason})})
export type PartnerRole='supplier'|'agency'|'distributor'|'vehicle_source'|'operator'|'store'|'service_provider'
export interface CooperationSettlementAccount { id:string; accountType:'bank'|'wechat'|'alipay'; accountName:string; accountNumber:string; bankName?:string|null; isDefault:boolean; status:string }
export interface CooperationResourceBinding { id:string;resourceType:string;resourceId:string;relationRole:string;basisPoints:number|null;effectiveFrom:string|null;effectiveTo:string|null;status:string }
export interface VehicleSourceTermsInput { basisPoints:number|null;effectiveFrom:string|null;effectiveTo:string|null;reason:string }
export function updatePartnerVehicleSourceTerms(partnerId:string,bindingId:string,input:VehicleSourceTermsInput) {
  const { basisPoints,effectiveFrom,effectiveTo,reason } = input
  return request<CooperationResourceBinding>(`${base}/partners/${encodeURIComponent(partnerId)}/resources/${encodeURIComponent(bindingId)}/source-terms`, {
    method:'PATCH',body:JSON.stringify({basisPoints,effectiveFrom,effectiveTo,reason})
  })
}
export interface CooperationSupplierProduct { id:string;partnerId:string;code:string;name:string;serviceType:string;businessType:string;pricingUnit:string;adultCostCents:number;childCostCents:number;fixedCostCents:number;settlementMethod:string;assetIds:string[];status:string;effectiveFrom:string|null;effectiveTo:string|null }
export interface CooperationServiceCapability { id:string; partnerId:string; serviceCatalogItemId:string; storeScopeMode:'all_stores'|'selected_stores'; status:'active'|'inactive'; validFrom:string|null; validTo:string|null; serviceCatalogItem:{id:string;serviceCode:string;name:string;category:string;businessLines:string[];customerVisible:boolean} }
export interface CooperationServiceQuote { id:string; partnerId:string; serviceCatalogItemId:string; version:number; storeScopeMode:'all_stores'|'selected_stores'; storeIdsSnapshot:string[]; priceCents:number; pricingUnit:'per_service'|'per_day'|'per_hour'|'per_item'|'fixed'; status:'draft'|'pending_review'|'approved'|'rejected'|'inactive'; validFrom:string|null; validTo:string|null; reviewedAt?:string|null; reviewReason?:string|null; serviceCatalogItem:{id:string;serviceCode:string;name:string;category:string;businessLines:string[];customerVisible:boolean} }
export interface CooperationProfile extends CooperationPartner { accountBindings?:CooperationAccountBinding[]; roles:Array<{id:string;role:PartnerRole;status:string}>; ownedStores?:Array<{id:string;name:string;cityName:string;storeType:string;status:string;supportsCrossStoreReturn:boolean}>; settlementAccounts:CooperationSettlementAccount[]; resourceBindings:CooperationResourceBinding[]; vehicles:Array<{id:string;name:string;licensePlate:string|null;status:string;intakeAt:string|null;storeName:string}>; vehiclesTotal:number; vehiclesPage:number; vehiclesPageSize:number; serviceCapabilities: CooperationServiceCapability[]; serviceQuotes?: CooperationServiceQuote[] }
export const getPartnerProfile=(id:string,query:{vehiclesPage?:number;vehiclesPageSize?:number}={})=>{
  const params=new URLSearchParams(Object.entries(query).filter(([,value])=>value!==undefined).map(([key,value])=>[key,String(value)]))
  return request<CooperationProfile>(`${base}/partners/${encodeURIComponent(id)}/profile${params.size?'?'+params:''}`)
}
export const listPartnerSupplierProducts=(id:string,keyword='',status='active')=>request<CooperationSupplierProduct[]>(`${base}/partners/${encodeURIComponent(id)}/supplier-products?keyword=${encodeURIComponent(keyword)}&status=${encodeURIComponent(status)}`)
export interface CooperationAccountOption { id:string;nickname:string;phone:string;status:string;boundPartnerId:string|null }
export interface CooperationAccountBinding { id:string;accountId:string;status:'active'|'inactive';account:{id:string;nickname:string;phone:string;status:string} }
export const listPartnerAccountOptions=(id:string,query:{keyword?:string;page?:number;pageSize?:number}={})=>{
  const params=new URLSearchParams({keyword:query.keyword??'',page:String(query.page??1),pageSize:String(query.pageSize??20)})
  return request<{items:CooperationAccountOption[];total:number;page:number;pageSize:number}>(`${base}/partners/${encodeURIComponent(id)}/account-options?${params}`)
}
export const listPartnerAccountBindings=(id:string)=>request<CooperationAccountBinding[]>(`${base}/partners/${encodeURIComponent(id)}/account-bindings`)
export const savePartnerAccountBindings=(id:string,accountIds:string[])=>request<CooperationAccountBinding[]>(`${base}/partners/${encodeURIComponent(id)}/account-bindings/batch`,{method:'POST',body:JSON.stringify({accountIds})})
export const changePartnerAccountBindingStatus=(id:string,bindingId:string,status:CooperationAccountBinding['status'])=>request<CooperationAccountBinding>(`${base}/partners/${encodeURIComponent(id)}/account-bindings/${encodeURIComponent(bindingId)}`,{method:'PATCH',body:JSON.stringify({status})})
export const removePartnerAccountBinding=(id:string,bindingId:string)=>request<{deleted:true}>(`${base}/partners/${encodeURIComponent(id)}/account-bindings/${encodeURIComponent(bindingId)}`,{method:'DELETE'})
export const savePartnerRole=(id:string,role:PartnerRole)=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/roles`,{method:'POST',body:JSON.stringify({role})})
export const removePartnerRole=(id:string,role:PartnerRole)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/roles/${encodeURIComponent(role)}`,{method:'DELETE'})
export const savePartnerAccount=(id:string,body:Record<string,unknown>)=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts`,{method:'POST',body:JSON.stringify(body)})
export const updatePartnerSettlementAccount=(id:string,accountId:string,body:Record<string,unknown>)=>request<CooperationSettlementAccount>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts/${encodeURIComponent(accountId)}`,{method:'PUT',body:JSON.stringify(body)})
export const removePartnerSettlementAccount=(id:string,accountId:string)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/settlement-accounts/${encodeURIComponent(accountId)}`,{method:'DELETE'})
export const savePartnerResource=(id:string,body:{resourceType:string;resourceId:string;relationRole:string;basisPoints:number|null;effectiveFrom:string|null;effectiveTo:string|null})=>request<Record<string,unknown>>(`${base}/partners/${encodeURIComponent(id)}/resources`,{method:'POST',body:JSON.stringify(body)})
export const removePartnerResource=(id:string,bindingId:string)=>request<{updated:boolean}>(`${base}/partners/${encodeURIComponent(id)}/resources/${encodeURIComponent(bindingId)}`,{method:'DELETE'})
export interface CooperationServiceCapabilityInput { serviceCode:string;storeScopeMode:'all_stores'|'selected_stores';configSnapshot?:Record<string,unknown>;status?:'active'|'inactive';validFrom?:string|null;validTo?:string|null }
export const savePartnerServiceCapabilities=(id:string,items:CooperationServiceCapabilityInput[])=>request<{items:CooperationServiceCapability[]}>(`${base}/partners/${encodeURIComponent(id)}/service-capabilities/batch`,{method:'POST',body:JSON.stringify({items})})
export const changePartnerServiceCapabilityStatus=(id:string,capabilityId:string,status:CooperationServiceCapability['status'])=>request<CooperationServiceCapability>(`${base}/partners/${encodeURIComponent(id)}/service-capabilities/${encodeURIComponent(capabilityId)}`,{method:'PATCH',body:JSON.stringify({status})})
export const removePartnerServiceCapability=(id:string,capabilityId:string)=>request<{deleted:true}>(`${base}/partners/${encodeURIComponent(id)}/service-capabilities/${encodeURIComponent(capabilityId)}`,{method:'DELETE'})
export const createPartnerServiceQuote=(id:string,body:{serviceCode:string;storeScopeMode:'all_stores'|'selected_stores';storeIds:string[];priceCents:number;pricingUnit:CooperationServiceQuote['pricingUnit'];validFrom?:string|null;validTo?:string|null})=>request<CooperationServiceQuote>(`${base}/partners/${encodeURIComponent(id)}/service-quotes`,{method:'POST',body:JSON.stringify(body)})
export const reviewPartnerServiceQuote=(id:string,quoteId:string,decision:'approve'|'reject'|'inactive',reason:string)=>request<CooperationServiceQuote>(`${base}/partners/${encodeURIComponent(id)}/service-quotes/${encodeURIComponent(quoteId)}/review`,{method:'POST',body:JSON.stringify({decision,reason})})
export const listCooperationParties=(keyword='', page=1, pageSize=100)=>request<{items:Array<{id:string;name:string;partnerNo:string;roles:string[]}>;total:number;page:number;pageSize:number}>(`${base}/rules/parties?keyword=${encodeURIComponent(keyword)}&page=${page}&pageSize=${pageSize}`)
export interface DistributionChannelCode { id:string; code:string; partnerId:string; basisPoints:number; status:string; version:number }
export const listPartnerChannelCodes=(id:string)=>request<DistributionChannelCode[]>(`${base}/partners/${encodeURIComponent(id)}/channel-codes`)
export const createPartnerChannelCode=(id:string,body:{code:string;basisPoints:number})=>request<DistributionChannelCode>(`${base}/partners/${encodeURIComponent(id)}/channel-codes`,{method:'POST',body:JSON.stringify(body)})
export const listCooperationRules=(businessType:string,page=1)=>request<{items:CooperationRule[];total:number}>(`${base}/rules?businessType=${encodeURIComponent(businessType)}&page=${page}`)
export const createCooperationRule=(name:string,config:Record<string,unknown>)=>request<CooperationRule>(base+'/rules',{method:'POST',body:JSON.stringify({name,config})})
export const approveCooperationRule=(id:string,reason:string)=>request<CooperationRule>(`${base}/rules/${encodeURIComponent(id)}/approve`,{method:'POST',body:JSON.stringify({reason})})
