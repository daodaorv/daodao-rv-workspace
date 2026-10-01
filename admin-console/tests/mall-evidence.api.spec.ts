import { beforeEach, describe, expect, it, vi } from 'vitest'
const fetchMock=vi.fn<typeof fetch>()
vi.stubGlobal('fetch',fetchMock)
describe('商城受控凭证上传',()=>{
 beforeEach(()=>{fetchMock.mockReset();localStorage.clear();localStorage.setItem('daodao-admin-auth',JSON.stringify({token:'mall-token'}));fetchMock.mockResolvedValue({ok:true,status:200,json:async()=>({code:0,data:{assetId:'asset-1',mimeType:'image/png'}})} as Response)})
 it.each(['authorization','payment'] as const)('上传%s凭证发送文件且不把其设为JSON',async kind=>{
  const {uploadConsignmentEvidence}=await import('@/api/sales-orders')
  const file=new File(['proof'],'凭证.png',{type:'image/png'})
  expect((await uploadConsignmentEvidence('mandate/1',kind,file)).assetId).toBe('asset-1')
  const [url,init]=fetchMock.mock.calls[0]
  expect(String(url)).toContain(`/mall/consignment-mandates/mandate%2F1/${kind==='authorization'?'authorization-asset':'settlement/payment-evidence/upload'}`)
  expect(init?.body).toBeInstanceOf(FormData)
  expect((init?.body as FormData).get('file')).toBe(file)
  expect(new Headers(init?.headers).get('Content-Type')).toBeNull()
  expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer mall-token')
 })
})
