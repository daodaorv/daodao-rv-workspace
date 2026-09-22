import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app:Awaited<ReturnType<typeof createApp>>,headers:{authorization:string}
beforeAll(async()=>{app=await createApp();const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD||'Passw0rd!'}});headers={authorization:`Bearer ${login.json().data.token}`}});afterAll(async()=>app.close())
it('does not reuse a reversed recovery reference',async()=>{
 const settlement=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:1000,paidCents:2000,status:'paid',privateCostSnapshot:{},createdById:'test'}})
 const proof=await prisma.fileAsset.create({data:{kind:`supplier-recovery-${settlement.id}`,url:'http://localhost/test',path:'test',filename:'test',mimeType:'image/png',size:1,uploadedBy:'test'}})
 const reference=randomUUID();const recovery=await prisma.supplierSettlementRecovery.create({data:{settlementId:settlement.id,reference,amountCents:1000,receivedAt:new Date('2026-01-01'),proofAssetId:proof.id,remark:'test',status:'reversed',createdById:'test'}})
 try {const response=await app.inject({method:'POST',url:`/api/admin/v1/supplier-settlements/${settlement.id}/recoveries`,headers,payload:{reference,amountCents:1000,receivedAt:'2026-01-01T00:00:00.000Z',proofAssetId:proof.id,remark:'再次登记'}});expect(response.statusCode).toBe(409);expect(response.body).toContain('已冲正');expect((await prisma.supplierSettlementRecovery.findUniqueOrThrow({where:{id:recovery.id}})).status).toBe('reversed')} finally {await prisma.supplierSettlementRecovery.delete({where:{id:recovery.id}});await prisma.fileAsset.delete({where:{id:proof.id}});await prisma.supplierSettlement.delete({where:{id:settlement.id}})}
})
