import { request } from './http'

export type ServiceCatalogCategory = 'cooperation' | 'fulfillment' | 'aftersale'
export interface ServiceCatalogItem { id:string; serviceCode:string; name:string; category:ServiceCatalogCategory; businessLines:string[]; requiresExecutor:boolean; customerVisible:boolean; status:'active'|'inactive'; version:number }
export interface ServiceCatalogInput { serviceCode?:string; name:string; category:ServiceCatalogCategory; businessLines:string[]; requiresExecutor:boolean; customerVisible:boolean; status:'active'|'inactive' }
export const listServiceCatalog=(params:{category?:ServiceCatalogCategory;customerVisible?:boolean;status?:'active'|'inactive'|'all'}={})=>{const q=new URLSearchParams();if(params.category)q.set('category',params.category);if(params.customerVisible!==undefined)q.set('customerVisible',String(params.customerVisible));if(params.status)q.set('status',params.status);const suffix=q.toString()?`?${q}`:'';return request<ServiceCatalogItem[]>(`/admin/v1/service-catalog${suffix}`)}
export const createServiceCatalog=(body:ServiceCatalogInput)=>request<ServiceCatalogItem>('/admin/v1/service-catalog',{method:'POST',body:JSON.stringify(body)})
export const updateServiceCatalog=(id:string,body:Partial<ServiceCatalogInput>)=>request<ServiceCatalogItem>(`/admin/v1/service-catalog/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(body)})
