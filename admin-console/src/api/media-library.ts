import { request } from './http'

export interface MediaAsset { id:string; kind:string; url:string; path:string; filename:string; mimeType:string; size:number; uploadedBy?:string|null; createdAt:string }
export interface MediaAssetPage { items:MediaAsset[]; pagination:{current:number;pageSize:number;total:number;pages:number} }

export const listMediaAssets=(params:{kind?:string;keyword?:string;page?:number;pageSize?:number}={})=>{
  const query=new URLSearchParams()
  if(params.kind) query.set('kind',params.kind)
  if(params.keyword) query.set('keyword',params.keyword)
  if(params.page) query.set('page',String(params.page))
  if(params.pageSize) query.set('pageSize',String(params.pageSize))
  return request<MediaAssetPage>(`/admin/v1/media-library/assets?${query.toString()}`)
}

export const uploadMediaAsset=(file:File)=>{const form=new FormData();form.append('file',file);return request<MediaAsset>('/admin/v1/media-library/assets/upload',{method:'POST',body:form})}
