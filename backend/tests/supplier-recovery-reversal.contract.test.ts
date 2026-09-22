import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app:Awaited<ReturnType<typeof createApp>>,headers:{authorization:string}
beforeAll(async()=>{app=await createApp();const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD||'Passw0rd!'}});headers={authorization:`Bearer ${login.json().data.token}`}});afterAll(async()=>app.close())
it('reverses an approved recovery exactly once and restores due balance',async()=>{
 const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:7000,paidCents:10000,status:'paid',privateCostSnapshot:{},createdById:'test'}})
 const recovery=await prisma.supplierSettlementRecovery.create({data:{settlementId:row.id,reference:randomUUID(),amountCents:3000,receivedAt:new Date('2026-01-01'),proofAssetId:randomUUID(),remark:'test',status:'approved',createdById:'test',reviewedById:'test',reviewedAt:new Date()}})
 const url=`/api/admin/v1/supplier-settlements/${row.id}/recoveries/${recovery.id}/reverse`
 try { expect((await app.inject({method:'POST',url,headers,payload:{reason:'凭证金额录入错误，冲正'}})).statusCode).toBe(200);expect((await app.inject({method:'POST',url,headers,payload:{reason:'再次冲正'}})).statusCode).toBe(409);const list=await app.inject({method:'GET',url:`/api/admin/v1/supplier-settlements/${row.id}/recoveries`,headers});expect(list.json().data[0]).toMatchObject({status:'reversed',reversal:{reason:'凭证金额录入错误，冲正'}});const totals=await app.inject({method:'GET',url:`/api/admin/v1/supplier-settlements?subjectId=${row.subjectId}`,headers});expect(totals.json().data.items[0]).toMatchObject({recoveredCents:0,recoveryDueCents:3000}) } finally {await prisma.adminAuditLog.deleteMany({where:{targetId:recovery.id,action:'supplier.recovery.reverse'}});await prisma.supplierSettlementRecovery.delete({where:{id:recovery.id}});await prisma.supplierSettlement.delete({where:{id:row.id}})}
})
