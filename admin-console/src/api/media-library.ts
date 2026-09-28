import { request } from './http'

export interface MediaAsset { id:string; kind:string; folderId?:string|null; url:string; path:string; filename:string; relativePath?:string|null; mimeType:string; size:number; uploadedBy?:string|null; storageProvider?:string; mirrorStatus?:string; objectKey?:string|null; createdAt:string }
export interface MediaAssetPage { items:MediaAsset[]; pagination:{current:number;pageSize:number;total:number;pages:number} }
export interface MediaAssetFolder { id:string; name:string; createdAt:string; updatedAt:string }
export interface MediaDirectory { name:string; path:string; count:number }
export interface MediaDirectoryPage { prefix:string; folders:MediaDirectory[]; items:MediaAsset[]; pagination:{current:number;pageSize:number;total:number;pages:number} }

export const listMediaFolders=()=>request<MediaAssetFolder[]>('/admin/v1/media-library/folders')
export const createMediaFolder=(name:string)=>request<MediaAssetFolder>('/admin/v1/media-library/folders',{method:'POST',body:JSON.stringify({name})})
export const listMediaDirectory=(prefix='',keyword='')=>request<MediaDirectoryPage>(`/admin/v1/media-library/directories?prefix=${encodeURIComponent(prefix)}&keyword=${encodeURIComponent(keyword)}&page=1&pageSize=50`)
export const listMediaAssets=(params:{kind?:string;folderId?:string;keyword?:string;page?:number;pageSize?:number}={})=>{
  const query=new URLSearchParams()
  if(params.kind) query.set('kind',params.kind)
  if(params.folderId) query.set('folderId',params.folderId)
  if(params.keyword) query.set('keyword',params.keyword)
  if(params.page) query.set('page',String(params.page))
  if(params.pageSize) query.set('pageSize',String(params.pageSize))
  return request<MediaAssetPage>(`/admin/v1/media-library/assets?${query.toString()}`)
}
export const moveMediaAsset=(id:string,folderId:string|null)=>request<MediaAsset>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}/folder`,{method:'PATCH',body:JSON.stringify({folderId})})

export const uploadMediaAsset=(file:File,relativePath?:string)=>{const form=new FormData();if(relativePath)form.append('relativePath',relativePath);form.append('file',file);return request<MediaAsset>('/admin/v1/media-library/assets/upload',{method:'POST',body:form})}
export const listOssObjects=(prefix='')=>request<{configured:boolean;items:Array<{key:string;size:number;lastModified?:string}>}>(`/admin/v1/media-library/oss/objects?prefix=${encodeURIComponent(prefix)}`)
export const testOssConnection=()=>request<{connected:boolean;bucket:string;endpoint:string}>('/admin/v1/media-library/oss/test-connection',{method:'POST'})
export const syncMediaAsset=(id:string)=>request<MediaAsset>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}/sync`,{method:'POST'})
export const deleteMediaAsset=(id:string)=>request<{deleted:boolean}>(`/admin/v1/media-library/assets/${encodeURIComponent(id)}`,{method:'DELETE'})
