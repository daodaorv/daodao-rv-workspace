import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app:Awaited<ReturnType<typeof createApp>>,headers:{authorization:string}
beforeAll(async()=>{app=await createApp();const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD||'Passw0rd!'}});headers={authorization:`Bearer ${login.json().data.token}`}});afterAll(async()=>app.close())
it('does not allocate one bank reference across two supplier liabilities',async()=>{
 const first=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:1000,paidCents:2000,status:'paid',privateCostSnapshot:{},createdById:'test'}})
 const second=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:1000,paidCents:2000,status:'paid',privateCostSnapshot:{},createdById:'test'}})
 const ref=randomUUID(), proof=async(id:string)=>{const asset=await prisma.fileAsset.create({data:{kind:`supplier-recovery-${id}`,url:'http://localhost/test',path:'test',filename:'test',mimeType:'image/png',size:1,uploadedBy:'test'}});return asset}
 const assets=[await proof(first.id),await proof(second.id)]
 const submit=(id:string,assetId:string)=>app.inject({method:'POST',url:`/api/admin/v1/supplier-settlements/${id}/recoveries`,headers,payload:{reference:ref,amountCents:1000,receivedAt:'2026-01-01T00:00:00.000Z',proofAssetId:assetId,remark:'全局流水防重'}})
 try {expect((await submit(first.id,assets[0].id)).statusCode).toBe(200);expect((await submit(second.id,assets[1].id)).statusCode).toBe(409);expect(await prisma.supplierSettlementRecovery.count({where:{reference:ref}})).toBe(1)} finally {await prisma.supplierSettlementRecovery.deleteMany({where:{reference:ref}});await prisma.fileAsset.deleteMany({where:{id:{in:assets.map(a=>a.id)}}});await prisma.supplierSettlement.deleteMany({where:{id:{in:[first.id,second.id]}}})}
})
