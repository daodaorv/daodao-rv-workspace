import { request } from './http'

export type ServiceCatalogCategory = 'cooperation' | 'fulfillment' | 'aftersale'
export type SupportedServiceFlow = 'appointment' | 'inquiry' | 'work_order' | 'fixed_package'
export interface ServiceCatalogItem { id:string; serviceCode:string; name:string; category:ServiceCatalogCategory; businessLines:string[]; requiresExecutor:boolean; customerVisible:boolean; status:'active'|'inactive'; version:number; readonly supportedFlows: readonly SupportedServiceFlow[] }
export interface ServiceCatalogInput { serviceCode?:string; name:string; category:ServiceCatalogCategory; businessLines:string[]; requiresExecutor:boolean; customerVisible:boolean; status:'active'|'inactive' }
export const listServiceCatalog=(params:{category?:ServiceCatalogCategory;customerVisible?:boolean;status?:'active'|'inactive'|'all'}={})=>{const q=new URLSearchParams();if(params.category)q.set('category',params.category);if(params.customerVisible!==undefined)q.set('customerVisible',String(params.customerVisible));if(params.status)q.set('status',params.status);const suffix=q.toString()?`?${q}`:'';return request<ServiceCatalogItem[]>(`/admin/v1/service-catalog${suffix}`)}
export const createServiceCatalog=(body:ServiceCatalogInput)=>request<ServiceCatalogItem>('/admin/v1/service-catalog',{method:'POST',body:JSON.stringify(body)})
export const updateServiceCatalog=(id:string,body:Partial<ServiceCatalogInput>)=>request<ServiceCatalogItem>(`/admin/v1/service-catalog/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(body)})
export const deleteServiceCatalog=(id:string)=>request<{deleted:true}>(`/admin/v1/service-catalog/${encodeURIComponent(id)}`,{method:'DELETE'})
