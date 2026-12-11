import { afterEach, expect, it, vi } from 'vitest'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { recognizeDriverLicense } from '../src/services/driver-license-ocr.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
vi.mock('../src/services/system-settings-service.js', () => ({ getSystemSettingPayload: async () => ({config:{appId:'fixture',appSecret:'fixture'}}) }))
afterEach(() => { vi.unstubAllGlobals(); memoryOss.clear() })

it('routes a quota failure to authorized headquarters staff and suppresses repeat alerts', async () => {
  const assets = ['front','back'].map(id => ({id, uploadedBy:'owner', storageProvider:'oss', mimeType:'image/png', size:3,
    objectKey:`private/draft/${id}/driver-license/image.png`, uploadSession:{id,createdBy:'owner',purpose:'driver-license',visibility:'private',expiresAt:new Date(Date.now()+60000)}}))
  await memoryOss.put(assets[0].objectKey, Buffer.from('img'))
  vi.stubGlobal('fetch', vi.fn(async (url:string) => Response.json(url.includes('/token?') ? {access_token:'fixture'} : {errcode:45009})))
  const findMany = vi.fn(async () => [{id:'operator',roles:[]},{id:'admin',roles:[{id:1,code:'pc_admin',name:'管理员',type:'admin'}]}])
  const create = vi.fn(async () => ({}))
  const db = { fileAsset:{findMany:async () => assets}, account:{findMany}, adminRolePermission:{findMany:async () => []},
    notificationMessage:{findFirst:async () => create.mock.calls.length ? {id:'recent'} : null,create} }
  for(let i=0;i<2;i++) await expect(recognizeDriverLicense(db as never,'owner','front','back')).rejects.toMatchObject({statusCode:503})
  expect(findMany).toHaveBeenCalledTimes(2)
  expect(findMany).toHaveBeenCalledWith({where:{userType:'staff',staffScope:'headquarters',status:'active'},select:{id:true,roles:true}})
  expect(create).toHaveBeenCalledTimes(1)
  expect(create).toHaveBeenCalledWith({data:expect.objectContaining({recipientAccountId:'admin',type:'driver_license_ocr_alert',metadata:{errorType:'quota'}})})
})
