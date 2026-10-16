import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app: Awaited<ReturnType<typeof createApp>>
let headers: {authorization:string}
beforeAll(async()=>{ app=await createApp(); const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone:'13900000000',password:process.env.COOPERATION_TEST_PASSWORD || 'Passw0rd!'}}); headers={authorization:`Bearer ${login.json().data.token}`} })
afterAll(async()=>{await app.close()})
it('blocks approval in an unpaid batch and records rejection without changing money',async()=>{
  const batch=await prisma.settlementBatch.create({data:{batchNo:randomUUID(),batchType:'supplier',totalCents:10000,createdById:'test'}})
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:10000,status:'approved',batchId:batch.id,privateCostSnapshot:{},createdById:'test'}})
  const url=`/api/admin/v1/supplier-settlements/${row.id}/credits`
  try {
    const submitted=await app.inject({method:'POST',url,headers,payload:{reference:randomUUID(),amountCents:1000,reason:'已核对退费条件'}})
    expect(submitted.statusCode).toBe(200)
    const reviewUrl=`${url}/${submitted.json().data.id}/review`
    expect((await app.inject({method:'POST',url:reviewUrl,headers,payload:{approved:true,reason:'确认'}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:reviewUrl,headers,payload:{approved:false,reason:'取消调整，保留批次'}})).statusCode).toBe(200)
    const saved=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})
    expect(saved.approvedCents).toBe(10000)
    expect((await prisma.settlementBatch.findUniqueOrThrow({where:{id:batch.id}})).totalCents).toBe(10000)
    const history=await app.inject({method:'GET',url,headers})
    expect(history.json().data[0]).toMatchObject({status:'rejected',reviewReason:'取消调整，保留批次'})
  } finally {await prisma.supplierSettlementCredit.deleteMany({where:{settlementId:row.id}});await prisma.supplierSettlement.delete({where:{id:row.id}});await prisma.settlementBatch.delete({where:{id:batch.id}})}
})
it.each([false,true])('reviews supplier credits once, without inventing cash recovery (paid: %s)',async paid=>{
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'campsite',sourceId:randomUUID(),quotedCents:10000,approvedCents:10000,paidCents:paid?10000:0,status:paid?'paid':'approved',privateCostSnapshot:{},createdById:'test'}})
  const url=`/api/admin/v1/supplier-settlements/${row.id}/credits`
  const body={reference:randomUUID(),amountCents:3000,reason:'供应商确认退费3000分，合同取消约定'}
  try {
    expect((await app.inject({method:'POST',url,payload:body})).statusCode).toBe(401)
    const submit=()=>app.inject({method:'POST',url,headers,payload:body})
    const attempts=await Promise.all([submit(),submit()])
    expect(attempts.map(r=>r.statusCode)).toEqual([200,200])
    expect(attempts[0]!.json().data.id).toBe(attempts[1]!.json().data.id)
    expect((await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})).approvedCents).toBe(10000)
    const id=attempts[0]!.json().data.id
    const review=()=>app.inject({method:'POST',url:`${url}/${id}/review`,headers,payload:{approved:true,reason:'已核对供应商确认金额'}})
    expect((await Promise.all([review(),review()])).map(r=>r.statusCode).sort()).toEqual([200,409])
    const saved=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})
    expect(saved.approvedCents).toBe(7000)
    expect(saved.paidCents).toBe(paid?10000:0)
    expect(saved.quotedCents).toBe(10000)
    expect((await app.inject({method:'POST',url,headers,payload:{...body,amountCents:4000}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url,headers,payload:{...body,reference:randomUUID(),amountCents:8000}})).statusCode).toBe(400)
    const list=await app.inject({method:'GET',url:`/api/admin/v1/supplier-settlements?subjectId=${row.subjectId}`,headers})
    expect(list.json().data.items[0]).toMatchObject({recoveryDueCents:paid?3000:0,remainingPayableCents:paid?0:7000})
  } finally {await prisma.supplierSettlementCredit.deleteMany({where:{settlementId:row.id}});await prisma.supplierSettlement.delete({where:{id:row.id}})}
})

it('采购履约应付沿用退费调整与待追回规则，不混入客户退款',async()=>{
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'supplier_procurement',sourceId:randomUUID(),quotedCents:12000,approvedCents:12000,paidCents:12000,status:'paid',privateCostSnapshot:{procurementNo:'PO-TEST'},createdById:'test'}})
  const url=`/api/admin/v1/supplier-settlements/${row.id}/credits`
  try {
    const submitted=await app.inject({method:'POST',url,headers,payload:{reference:randomUUID(),amountCents:2500,reason:'采购履约验收后供应商确认退费'}})
    expect(submitted.statusCode).toBe(200)
    const reviewed=await app.inject({method:'POST',url:`${url}/${submitted.json().data.id}/review`,headers,payload:{approved:true,reason:'采购履约退费已核对'}})
    expect(reviewed.statusCode).toBe(200)
    const saved=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})
    expect(saved).toMatchObject({sourceType:'supplier_procurement',approvedCents:9500,paidCents:12000})
    const list=await app.inject({method:'GET',url:`/api/admin/v1/supplier-settlements?subjectId=${row.subjectId}&sourceType=supplier_procurement`,headers})
    expect(list.statusCode).toBe(200)
    expect(list.json().data.items[0]).toMatchObject({sourceType:'supplier_procurement',recoveryDueCents:2500,remainingPayableCents:0})
  } finally {await prisma.supplierSettlementCredit.deleteMany({where:{settlementId:row.id}});await prisma.supplierSettlement.delete({where:{id:row.id}})}
})

it('cancels an unpaid batch, preserves its evidence and permits adjustment and regrouping',async()=>{
  const batch=await prisma.settlementBatch.create({data:{batchNo:randomUUID(),batchType:'supplier',status:'approved',totalCents:10000,createdById:'test'}})
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:10000,status:'approved',batchId:batch.id,privateCostSnapshot:{},createdById:'test'}})
  let regroupedId=''
  try {
    const url=`/api/admin/v1/settlement-batches/${batch.id}/cancel`
    const cancel=()=>app.inject({method:'POST',url,headers,payload:{reason:'退费调整后重新组批'}})
    expect((await app.inject({method:'POST',url,payload:{reason:'test'}})).statusCode).toBe(401)
    expect((await Promise.all([cancel(),cancel()])).map(r=>r.statusCode).sort()).toEqual([200,409])
    expect((await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})).batchId).toBeNull()
    const detail=await app.inject({method:'GET',url:`/api/admin/v1/settlement-batches/${batch.id}`,headers})
    expect(detail.json().data.cancellation).toMatchObject({reason:'退费调整后重新组批',settlements:[{id:row.id,approvedCents:10000}]})
    const credits=`/api/admin/v1/supplier-settlements/${row.id}/credits`
    const credit=await app.inject({method:'POST',url:credits,headers,payload:{reference:randomUUID(),amountCents:3000,reason:'已核对供应商退费'}})
    expect((await app.inject({method:'POST',url:`${credits}/${credit.json().data.id}/review`,headers,payload:{approved:true,reason:'复核通过'}})).statusCode).toBe(200)
    const regrouped=await app.inject({method:'POST',url:'/api/admin/v1/settlement-batches',headers,payload:{settlementIds:[row.id]}})
    expect(regrouped.statusCode).toBe(200)
    regroupedId=regrouped.json().data.id
    expect(regrouped.json().data.totalCents).toBe(7000)
    expect((await app.inject({method:'POST',url:`/api/admin/v1/settlement-batches/${batch.id}/pay`,headers,payload:{paymentReference:'test'}})).statusCode).toBe(409)
  } finally {
    await prisma.supplierSettlementCredit.deleteMany({where:{settlementId:row.id}})
    await prisma.supplierSettlement.delete({where:{id:row.id}})
    await prisma.adminAuditLog.deleteMany({where:{targetId:batch.id,action:'supplier.batch.cancel'}})
    await prisma.settlementBatch.deleteMany({where:{id:{in:[batch.id,regroupedId].filter(Boolean)}}})
  }
})

it('serializes payment registration against cancellation without partial side effects',async()=>{
  const batch=await prisma.settlementBatch.create({data:{batchNo:randomUUID(),batchType:'supplier',status:'approved',totalCents:10000,createdById:'test'}})
  const row=await prisma.supplierSettlement.create({data:{subjectId:randomUUID(),subjectType:'supplier',sourceType:'tour',sourceId:randomUUID(),approvedCents:10000,status:'approved',batchId:batch.id,privateCostSnapshot:{},createdById:'test'}})
  const base=`/api/admin/v1/settlement-batches/${batch.id}`
  try {
    const results=await Promise.all([
      app.inject({method:'POST',url:`${base}/pay`,headers,payload:{paymentReference:'ISOLATED-NO-BANK-PAYMENT'}}),
      app.inject({method:'POST',url:`${base}/cancel`,headers,payload:{reason:'并发隔离测试'}})
    ])
    expect(results.map(r=>r.statusCode).sort()).toEqual([200,409])
    const finalBatch=await prisma.settlementBatch.findUniqueOrThrow({where:{id:batch.id}})
    const finalRow=await prisma.supplierSettlement.findUniqueOrThrow({where:{id:row.id}})
    if(finalBatch.status==='paid') {
      expect(finalRow).toMatchObject({paidCents:10000,batchId:batch.id,status:'paid'})
      expect((await app.inject({method:'POST',url:`${base}/cancel`,headers,payload:{reason:'已付不可撤回'}})).statusCode).toBe(409)
      expect(await prisma.adminAuditLog.count({where:{targetId:batch.id,action:'supplier.batch.cancel'}})).toBe(0)
    } else {
      expect(finalBatch.status).toBe('cancelled')
      expect(finalRow).toMatchObject({paidCents:0,batchId:null,status:'approved'})
      expect(finalBatch.paymentReference).toBeNull()
    }
  } finally {
    await prisma.supplierSettlement.delete({where:{id:row.id}})
    await prisma.adminAuditLog.deleteMany({where:{targetId:batch.id,action:'supplier.batch.cancel'}})
    await prisma.settlementBatch.delete({where:{id:batch.id}})
  }
})
