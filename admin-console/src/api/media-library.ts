import { request } from './http'

export interface MediaAssetReference { id:string; assetId:string; ownerType:string; ownerId:string; field:string; purpose:string; sort:number; visibility:string; createdAt:string }
export interface MediaAsset { id:string; kind:string; folderId?:string|null; url:string; path:string; filename:string; relativePath?:string|null; mimeType:string; size:number; uploadedBy?:string|null; storageProvider?:string; mirrorStatus?:string; objectKey?:string|null; createdAt:string; references?:MediaAssetReference[] }
export interface MediaAssetPage { items:MediaAsset[]; pagination:{current:number;pageSize:number;total:number;pages:number} }
export interface MediaAssetFolder { id:string; name:string; createdAt:string; updatedAt:string }
export interface MediaDirectory { name:string; path:string; count:number }
export interface MediaDirectoryPage { prefix:string; folders:MediaDirectory[]; items:MediaAsset[]; pagination:{current:number;pageSize:number;total:number;pages:number} }
export interface MediaAssetFilters { kind?:string; folderId?:string; domain?:string; entityId?:string; purpose?:string; visibility?:'public'|'private'; ownerType?:string; ownerId?:string; keyword?:string; page?:number; pageSize?:number }
export type MediaPromotionStatus = 'pending' | 'processing' | 'failed' | 'completed'
export interface MediaPromotionJob { id:string; ownerType:string; ownerId:string; status:MediaPromotionStatus; attempts:number; nextAttemptAt:string; leaseUntil:string|null; createdAt:string; updatedAt:string }
export interface MediaPromotionPage { items:MediaPromotionJob[]; pagination:{current:number;pageSize:number;total:number;pages:number} }
export const listMediaPromotions=(status?:MediaPromotionStatus,page=1)=>request<MediaPromotionPage>(`/admin/v1/media-library/promotions?${new URLSearchParams({...(status ? {status} : {}),page:String(page),pageSize:'20'})}`)
export const retryMediaPromotion=(id:string,reason:string)=>request<MediaPromotionJob>(`/admin/v1/media-library/promotions/${encodeURIComponent(id)}/retry`,{method:'POST',body:JSON.stringify({reason})})

export const listMediaFolders=()=>request<MediaAssetFolder[]>('/admin/v1/media-library/folders')
export const createMediaFolder=(name:string)=>request<MediaAssetFolder>('/admin/v1/media-library/folders',{method:'POST',body:JSON.stringify({name})})
export const listMediaDirectory=(prefix='',keyword='')=>request<MediaDirectoryPage>(`/admin/v1/media-library/directories?prefix=${encodeURIComponent(prefix)}&keyword=${encodeURIComponent(keyword)}&page=1&pageSize=50`)
export const listMediaAssets=(params:MediaAssetFilters={})=>{
  const query=new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value))
  return request<MediaAssetPage>(`/admin/v1/media-library/assets?${query.toString()}`)
}
export const listMediaAssetReferences=(id:string)=>request<MediaAssetReference[]>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}/references`)
export const moveMediaAsset=(id:string,folderId:string|null)=>request<MediaAsset>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}/folder`,{method:'PATCH',body:JSON.stringify({folderId})})

export const uploadMediaAsset=(file:File,relativePath?:string)=>{const form=new FormData();if(relativePath)form.append('relativePath',relativePath);form.append('file',file);return request<MediaAsset>('/admin/v1/media-library/assets/upload',{method:'POST',body:form})}
export const listOssObjects=(prefix='')=>request<{configured:boolean;items:Array<{key:string;size:number;lastModified?:string}>}>(`/admin/v1/media-library/oss/objects?prefix=${encodeURIComponent(prefix)}`)
export const testOssConnection=()=>request<{connected:boolean;bucket:string;endpoint:string}>('/admin/v1/media-library/oss/test-connection',{method:'POST'})
export interface MediaCleanupResult { inspected:number; cleanedAssets:number; cleanedSessions:number; retryable:number; dryRun:boolean; failed:Array<{sessionId:string;assetId:string;error:string}> }
export interface MediaCleanupAudit { id:string; actorId?:string|null; actorName?:string|null; reason?:string|null; after?:MediaCleanupResult|null; createdAt:string }
export const runMediaCleanup=(dryRun=true,limit=100)=>request<MediaCleanupResult>('/admin/v1/media-library/cleanup',{method:'POST',body:JSON.stringify({dryRun,limit})})
export const listMediaCleanupAudit=(limit=20)=>request<MediaCleanupAudit[]>(`/admin/v1/media-library/cleanup/audit?limit=${limit}`)
export const syncMediaAsset=(id:string)=>request<MediaAsset>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}/sync`,{method:'POST'})
export const deleteMediaAsset=(id:string)=>request<{deleted:boolean}>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}`,{method:'DELETE'})
