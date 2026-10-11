import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { randomUUID } from 'node:crypto'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { isActiveUpload, isPublicUploadPath } from '../src/lib/public-upload-policy.js'
let app: Awaited<ReturnType<typeof createApp>>
beforeAll(async()=>{app=await createApp()})
afterAll(async()=>{await app.close()})

it('rejects alternate encodings and Windows separators without blocking public product media',()=>{
  for(const path of ['supplier-settlement-a/image.png','/SUPPLIER-SETTLEMENT-a/image.png','supplier%2Dsettlement-a/image.png','supplier-settlement-a\\image.png','supplier-recovery-a/image.png']) expect(isPublicUploadPath(path)).toBe(false)
  expect(isPublicUploadPath('vehicle-models/image.png')).toBe(true)
  for (const kind of ['mall-consignment-authorization-a', 'mall-consignment-settlement-a', 'mall-transfer-a']) {
    expect(isPublicUploadPath(`${kind}/proof.png`)).toBe(false)
    expect(isPublicUploadPath(`${kind.toUpperCase()}\\proof.png`)).toBe(false)
    expect(isPublicUploadPath(`${kind.replaceAll('-', '%2D')}/proof.png`)).toBe(false)
  }
})

it('rejects active content by extension, MIME and content signature', () => {
  expect(isActiveUpload('avatar.svg', 'image/svg+xml')).toBe(true)
  expect(isActiveUpload('avatar.png', 'text/html')).toBe(true)
  expect(isActiveUpload('avatar.bin', 'application/octet-stream', Buffer.from('<!doctype html><script>alert(1)</script>'))).toBe(true)
  expect(isActiveUpload('avatar.png', 'image/png', Buffer.from([137, 80, 78, 71]))).toBe(false)
})

it('denies public payment proof URLs but permits the authorized bound proof endpoint',async()=>{
  const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD || 'Passw0rd!'}})
  const authorization=`Bearer ${login.json().data.token}`
  const batch=await prisma.settlementBatch.create({data:{batchNo:randomUUID(),batchType:'supplier',createdById:'test'}})
  let assetId='',assetPath=''
  try {
    const boundary='proof-test-'+randomUUID()
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1cAAAAASUVORK5CYII=','base64')
    const payload=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`),png,Buffer.from(`\r\n--${boundary}--\r\n`)])
    const response=await app.inject({method:'POST',url:`/api/admin/v1/settlement-batches/${batch.id}/payment-proofs`,headers:{authorization,'content-type':`multipart/form-data; boundary=${boundary}`},payload})
    expect(response.statusCode,response.body).toBe(200)
    assetId=response.json().data.id
    const asset=await prisma.fileAsset.findUniqueOrThrow({where:{id:assetId}})
    assetPath=asset.path
    expect(asset.url).toBe('')
    expect(asset.storageProvider).toBe('oss')
    expect(memoryOss.object(asset.objectKey!)?.acl).toBe('private')
    const publicUrl=`/uploads/${asset.kind}/${asset.path.replaceAll('\\', '/').split('/').at(-1)}`
    expect((await app.inject({method:'GET',url:publicUrl})).statusCode).toBe(404)
    expect((await app.inject({method:'GET',url:publicUrl.replace('supplier-settlement','supplier%2Dsettlement')})).statusCode).toBe(404)
    const protectedUrl=response.json().data.url
    expect(protectedUrl).not.toContain('/uploads/')
    expect((await app.inject({method:'GET',url:protectedUrl})).statusCode).toBe(401)
    expect((await app.inject({method:'GET',url:protectedUrl,headers:{authorization}})).statusCode).toBe(404)
    await prisma.settlementBatch.update({where:{id:batch.id},data:{paymentProofAssetIds:[assetId]}})
    const allowed=await app.inject({method:'GET',url:protectedUrl,headers:{authorization}})
    expect(allowed.statusCode).toBe(200)
    expect(allowed.rawPayload).toEqual(png)
    expect(allowed.headers['cache-control']).toBe('private, no-store')
  } finally {
    await prisma.settlementBatch.delete({where:{id:batch.id}})
    if(assetId)await prisma.fileAsset.delete({where:{id:assetId}})
    if(assetPath)await memoryOss.delete(assetPath)
  }
})
