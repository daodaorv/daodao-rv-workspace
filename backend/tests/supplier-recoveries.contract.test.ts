import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { randomUUID } from 'node:crypto'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app: Awaited<ReturnType<typeof createApp>>
let headers: {authorization:string}
beforeAll(async()=>{app=await createApp();const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD || 'Passw0rd!'}});headers={authorization:`Bearer ${login.json().data.token}`}})
afterAll(async()=>{await app.close()})

it('requires private proof and review before reducing receivables, with concurrent over-recovery protection',async()=>{
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:7000,paidCents:10000,status:'paid',privateCostSnapshot:{},createdById:'test'}})
  const base=`/api/admin/v1/supplier-settlements/${row.id}`
  const assets:Array<{id:string;path:string;objectKey:string|null}>=[]
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1cAAAAASUVORK5CYII=','base64')
  const proof=async()=>{
    const boundary=randomUUID()
    const payload=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="recovery.png"\r\nContent-Type: image/png\r\n\r\n`),png,Buffer.from(`\r\n--${boundary}--\r\n`)])
    const response=await app.inject({method:'POST',url:`${base}/recovery-proofs`,headers:{...headers,'content-type':`multipart/form-data; boundary=${boundary}`},payload})
    expect(response.statusCode,response.body).toBe(200)
    const asset=await prisma.fileAsset.findUniqueOrThrow({where:{id:response.json().data.id}})
    assets.push(asset)
    expect(asset.url).toBe('')
    expect((await app.inject({method:'GET',url:`${base}/recovery-proofs/${asset.id}`})).statusCode).toBe(401)
    return asset.id
  }
  const submit=(payload:object)=>app.inject({method:'POST',url:`${base}/recoveries`,headers,payload})
  const review=(id:string,approved=true)=>app.inject({method:'POST',url:`${base}/recoveries/${id}/review`,headers,payload:{approved,reason:'核对隔离到账流水与凭证'}})
  const amounts=async()=>{const response=await app.inject({method:'GET',url:`/api/admin/v1/supplier-settlements?subjectId=${row.subjectId}`,headers});return response.json().data.items[0]}
  try {
    const body={reference:randomUUID(),amountCents:2000,receivedAt:'2026-01-01T00:00:00.000Z',proofAssetId:'missing',remark:'隔离测试，无真实资金'}
    expect((await submit(body)).statusCode).toBe(400)
    expect((await app.inject({method:'GET',url:`${base}/recoveries`})).statusCode).toBe(401)
    const first={...body,proofAssetId:await proof()}
    const duplicate=await Promise.all([submit(first),submit(first)])
    expect(duplicate.map(r=>r.statusCode)).toEqual([200,200])
    const firstId=duplicate[0]!.json().data.id
    expect(duplicate[1]!.json().data.id).toBe(firstId)
    expect(await amounts()).toMatchObject({recoveryDueCents:3000,recoveredCents:0})
    expect((await submit({...first,amountCents:1000})).statusCode).toBe(409)
    expect((await submit({...first,reference:randomUUID()})).statusCode).toBe(409)
    const second=await submit({...body,reference:randomUUID(),proofAssetId:await proof()})
    const secondId=second.json().data.id
    const reviews=await Promise.all([review(firstId),review(secondId)])
    expect(reviews.map(r=>r.statusCode).sort()).toEqual([200,409])
    expect(await amounts()).toMatchObject({recoveryDueCents:1000,recoveredCents:2000})
    const loser=reviews[0]!.statusCode===409?firstId:secondId
    expect((await review(loser,false)).statusCode).toBe(200)
    expect(await amounts()).toMatchObject({recoveryDueCents:1000,recoveredCents:2000})
    const final=await submit({...body,reference:randomUUID(),amountCents:1000,proofAssetId:await proof()})
    expect(final.statusCode).toBe(200)
    expect((await review(final.json().data.id)).statusCode).toBe(200)
    expect((await review(final.json().data.id)).statusCode).toBe(409)
    expect(await amounts()).toMatchObject({recoveryDueCents:0,recoveredCents:3000,paidCents:10000,approvedCents:7000})
    const download=await app.inject({method:'GET',url:`${base}/recovery-proofs/${first.proofAssetId}`,headers})
    expect(download.statusCode).toBe(200)
    expect(download.rawPayload).toEqual(png)
    expect(download.headers['cache-control']).toBe('private, no-store')
    expect((await app.inject({method:'GET',url:`${base}/recovery-proofs/${first.proofAssetId}`})).statusCode).toBe(401)
  } finally {
    await prisma.supplierSettlementRecovery.deleteMany({where:{settlementId:row.id}})
    await prisma.supplierSettlement.delete({where:{id:row.id}})
    await prisma.fileAsset.deleteMany({where:{id:{in:assets.map(asset=>asset.id)}}})
    for(const asset of assets)if(asset.objectKey)await memoryOss.delete(asset.objectKey)
  }
})
