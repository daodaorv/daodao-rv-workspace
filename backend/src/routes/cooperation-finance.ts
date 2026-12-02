import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma, type CooperationBill } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { isHandoverPair, isParkingOnly, isCooperationBooking, hasHandoverService, hasParkingService, matchesFrozenHandoverAmount, parkingQuoteFromSnapshot } from '../services/cooperation-parking.js'
import { financeMediaKind, financeProofContent, saveFinanceProof } from '../services/cooperation-finance-media.js'
import { cooperationBillTotals } from '../services/cooperation-finance.js'
import { resolveActiveCommissionPlan } from '../services/commission-plan-service.js'
import { calculateCommissionAllocations } from '../services/commission-calculation.js'

const base='/v1/finance/cooperation'
const params=z.object({id:z.string().min(1).max(120)})
const version=z.number().int().positive()
const pageSchema=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),keyword:z.string().trim().max(120).default('')})
function parse<T extends z.ZodTypeAny>(schema:T,value:unknown):z.output<T> {const parsed=schema.safeParse(value);if(!parsed.success)throw createHttpError(400,'提交内容不完整或格式无效，请核对');return parsed.data}
async function scopeFor(app:FastifyInstance,request:FastifyRequest) {
  if(process.env.COOPERATION_MANAGEMENT_ENABLED!=='true')throw createHttpError(503,'合作财务尚未启用')
  const actor=await app.prisma.account.findUnique({where:{id:request.user.sub},select:{userType:true,status:true}})
  if(!actor||actor.status!=='active'||actor.userType!=='pc_admin')throw createHttpError(403,'仅有效的PC财务授权账号可操作')
  const scope=await getAdminDataScope(app,request)
  return scope.type==='platform'?{}:{storeId:scope.storeId??'__denied__'}
}
function view(bill:CooperationBill) {
  return {...bill,...cooperationBillTotals(bill)}
}
async function lockedBill(tx:Prisma.TransactionClient,id:string,scope:Prisma.CooperationBillWhereInput){
  await tx.$queryRaw`SELECT \`id\` FROM \`CooperationBill\` WHERE \`id\`=${id} FOR UPDATE`
  const bill=await tx.cooperationBill.findFirst({where:{AND:[scope,{id}]}})
  if(!bill)throw createHttpError(404,'账单不存在或无权访问')
  return bill
}
async function audit(tx:Prisma.TransactionClient,actorId:string,billId:string,action:string,after:Prisma.InputJsonValue,reason?:string){
  await tx.adminAuditLog.create({data:{module:'finance',action:'cooperation.finance.'+action,actorId,targetType:'cooperation_bill',targetId:billId,after,reason}})
}
const adjustmentKinds=['refund','receipt_reversal','waiver_reversal']
async function checkAdjustment(tx:Prisma.TransactionClient,billId:string,item:{kind:string;sourceRequestId:string;amountCents:number;receivedAt:Date|null}){
  const source=await tx.cooperationBillRequest.findFirst({where:{id:item.sourceRequestId,billId,status:'approved',kind:item.kind==='waiver_reversal'?'waiver':'receipt'}})
  if(!source)throw createHttpError(409,'请选择本账单已批准的原始收款或减免记录')
  const used=await tx.cooperationBillRequest.aggregate({where:{sourceRequestId:source.id,status:'approved'},_sum:{amountCents:true}})
  if(item.amountCents>source.amountCents-(used._sum.amountCents??0))throw createHttpError(409,'调整金额超过原记录剩余可退款或冲销金额')
  if(item.receivedAt&&(!source.receivedAt||item.receivedAt<source.receivedAt||item.receivedAt.getTime()>Date.now()))throw createHttpError(400,'实际退款时间不得早于原到账时间或晚于当前时间')
}

export async function registerCooperationFinanceRoutes(app:FastifyInstance){
  app.get(base+'/statements',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request)
    const query=parse(z.object({from:z.string().datetime({offset:true}),to:z.string().datetime({offset:true}),partnerId:z.string().min(1).max(120).optional()}),request.query)
    const from=new Date(query.from),to=new Date(query.to)
    if(from>=to)throw createHttpError(400,'账期起止时间无效')
    const services=await app.prisma.cooperationServiceOrder.findMany({where:{...scope,...(query.partnerId?{partnerId:query.partnerId}:{}),bill:{is:{createdAt:{gte:from,lt:to}}}},take:10001,select:{partnerId:true,partnerSnapshot:true,bill:{select:{grossCents:true,paidCents:true,waivedCents:true,refundedCents:true,reversedReceiptCents:true,reversedWaiverCents:true,disputed:true}}}})
    if(services.length>10000)throw createHttpError(400,'查询超过一万张账单，请缩小期间或选择合作方')
    const groups=new Map<string,{partnerId:string;partnerName:string;billCount:number;grossCents:number;netPaidCents:number;netWaivedCents:number;outstandingCents:number;disputedCount:number}>()
    for(const row of services){const b=row.bill!;const netPaid=b.paidCents-b.refundedCents-b.reversedReceiptCents,netWaived=b.waivedCents-b.reversedWaiverCents;const key=row.partnerId;const g=groups.get(key)??{partnerId:key,partnerName:String((row.partnerSnapshot as any)?.name??'未命名合作方'),billCount:0,grossCents:0,netPaidCents:0,netWaivedCents:0,outstandingCents:0,disputedCount:0};g.billCount++;g.grossCents+=b.grossCents;g.netPaidCents+=netPaid;g.netWaivedCents+=netWaived;g.outstandingCents+=b.grossCents-netPaid-netWaived;if(b.disputed)g.disputedCount++;groups.set(key,g)}
    return success({from:from.toISOString(),to:to.toISOString(),items:[...groups.values()].sort((a,b)=>a.partnerName.localeCompare(b.partnerName,'zh-CN')),totalBills:services.length})
  })
  app.get(base+'/unbilled',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),query=parse(pageSchema,request.query)
    const where:Prisma.CooperationServiceOrderWhereInput={...scope,status:'completed',bill:null,...(query.keyword?{OR:[{serviceNo:{contains:query.keyword}},{licensePlate:{contains:query.keyword}}]}:{})}
    const [items,total]=await Promise.all([app.prisma.cooperationServiceOrder.findMany({where,select:{id:true,serviceNo:true,licensePlate:true,vehicleName:true,services:true,payer:true,storeId:true,version:true,handoverAmountCents:true,parking:{select:{amountCents:true,days:true,enteredAt:true,exitedAt:true}}},orderBy:[{updatedAt:'desc'},{id:'desc'}],skip:(query.page-1)*20,take:20}),app.prisma.cooperationServiceOrder.count({where})])
    return success({items,total})
  })
  app.get(base+'/bills',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),query=parse(pageSchema,request.query)
    const where:Prisma.CooperationBillWhereInput={...scope,...(query.keyword?{OR:[{billNo:{contains:query.keyword}},{service:{OR:[{serviceNo:{contains:query.keyword}},{licensePlate:{contains:query.keyword}}]}}]}:{})}
    const [items,total]=await Promise.all([app.prisma.cooperationBill.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(query.page-1)*20,take:20}),app.prisma.cooperationBill.count({where})])
    return success({items:items.map(view),total})
  })
  app.get(base+'/bills/:id',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id}=parse(params,request.params)
    const bill=await app.prisma.cooperationBill.findFirst({where:{...scope,id}})
    if(!bill)throw createHttpError(404,'账单不存在')
    const requests=await app.prisma.cooperationBillRequest.findMany({where:{billId:id},orderBy:[{createdAt:'desc'},{id:'desc'}]})
    const people=await app.prisma.account.findMany({where:{id:{in:[...new Set(requests.flatMap(row=>[row.submittedById,...(row.reviewedById?[row.reviewedById]:[])]))]}},select:{id:true,nickname:true}})
    const names=new Map(people.map(person=>[person.id,person.nickname]))
    return success({...view(bill),requests:requests.map(row=>({...row,submittedByName:names.get(row.submittedById)??'历史经办人',reviewedByName:row.reviewedById?names.get(row.reviewedById)??'历史复核人':null}))})
  })
  app.post(base+'/bills',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request)
    const body=parse(z.object({serviceId:z.string().min(1).max(100),expectedVersion:version,checkedReconciliation:z.literal(true)}).strict(),request.body)
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\`=${body.serviceId} FOR UPDATE`
      const service=await tx.cooperationServiceOrder.findFirst({where:{...scope,id:body.serviceId},include:{parking:true,tasks:{include:{acceptance:{select:{id:true,version:true,status:true,contentHash:true}}}},bill:true}})
      if(!service)throw createHttpError(404,'服务单不存在')
      if(service.bill)return view(service.bill)
      if(service.status!=='completed'||service.version!==body.expectedVersion||service.tasks.length!==2||service.tasks.some(task=>task.status!=='completed'||task.acceptance?.status!=='completed'))throw createHttpError(409,'服务或双边验收尚未完成，或版本已更新')
      const currentBooking = isCooperationBooking(service.ruleSnapshot)
      const chargesParking = currentBooking ? hasParkingService(service.services) : isParkingOnly(service.services)
      const chargesHandover = currentBooking ? hasHandoverService(service.services) : isHandoverPair(service.services)
      if (!chargesParking && !chargesHandover) throw createHttpError(409, '缺少可对账的实际费用，不接受预估金额')
      let grossCents = 0
      if (chargesParking) {
        if (!service.parking?.exitedAt) throw createHttpError(409, '停车尚未实际离场')
        const quote = parkingQuoteFromSnapshot(service.ruleSnapshot, service.parking.enteredAt, service.parking.exitedAt)
        if (quote.status !== 'settled' || quote.amountCents !== service.parking.amountCents || quote.days !== service.parking.days) throw createHttpError(409, '停车计费记录不一致，请核查')
        grossCents += quote.amountCents
      }
      if (chargesHandover) {
        if (service.handoverAmountCents === null || !service.handoverChargedAt || !matchesFrozenHandoverAmount(service.ruleSnapshot, service.handoverAmountCents)) throw createHttpError(409, '缺少可对账的取还费用')
        grossCents += service.handoverAmountCents
      }
      const bill=await tx.cooperationBill.create({data:{id:'cb-'+randomUUID(),billNo:'CB'+randomUUID().replaceAll('-','').slice(0,20).toUpperCase(),serviceId:service.id,storeId:service.storeId,grossCents,createdById:request.user.sub,snapshot:{serviceNo:service.serviceNo,licensePlate:service.licensePlate,vehicleName:service.vehicleName,services:service.services,payer:service.payer,partner:service.partnerSnapshot,rule:service.ruleSnapshot,parking:service.parking?{enteredAt:service.parking.enteredAt.toISOString(),exitedAt:service.parking.exitedAt?.toISOString()??null,days:service.parking.days,dateDetails:service.parking.dateDetails}:null,acceptances:service.tasks.map(task=>({taskId:task.id,action:task.taskType,...task.acceptance}))} as Prisma.InputJsonValue}})
      const commissionPlan=currentBooking||service.orderType==='external'?null:await resolveActiveCommissionPlan(tx,'service',[{id:'cooperation-service',feeType:isParkingOnly(service.services)?'parking_fee':'handover_fee',name:isParkingOnly(service.services)?'合作停车费':'取还车服务费',amountCents:grossCents}],'service',service.id)
      if(commissionPlan){
        const plan=await tx.commissionPlan.findUniqueOrThrow({where:{id:commissionPlan.planId}})
        const participants=Array.isArray(plan.participants)?plan.participants as Array<{partyId:string;role:string;basisPoints:number}>:[]
        const snapshot = service.ruleSnapshot as { attribution?: { partners?: Array<{ partnerId:string; relationRole:string; basisPoints:number }> } } | null
        const extras=(snapshot?.attribution?.partners??[]).filter(item=>(item.relationRole==='vehicle_source'||item.relationRole==='distributor')&&item.basisPoints>0).map(item=>({partyId:item.partnerId,role:item.relationRole,basisPoints:item.basisPoints}))
        const existing=new Set(participants.map(item=>`${item.partyId}:${item.role}`))
        if(extras.some(item=>existing.has(`${item.partyId}:${item.role}`)))throw createHttpError(409,'车辆来源分润与方案主体重复，请核查配置')
        const result=calculateCommissionAllocations({feeItems:commissionPlan.feeSnapshot as unknown as Array<{id:string;feeType:string;name:string;amountCents:number;excludeFromCommission?:boolean}>,participants})
        const platform=result.allocations.find(item=>item.partyId==='platform'&&item.role==='platform')
        if(extras.length&&!platform)throw createHttpError(409,'存在车辆来源分润，但方案未配置平台主体')
        const extraRows=extras.map(item=>{const weighted=BigInt(result.distributableCents)*BigInt(item.basisPoints);return{...item,amountCents:Number(weighted/10000n),remainder:Number(weighted%10000n)}}).sort((a,b)=>b.remainder-a.remainder||a.partyId.localeCompare(b.partyId)||a.role.localeCompare(b.role))
        const requestedExtraCents=Math.floor(result.distributableCents*extras.reduce((sum,item)=>sum+item.basisPoints,0)/10000)
        const flooredExtraCents=extraRows.reduce((sum,item)=>sum+item.amountCents,0)
        for(let index=0;index<requestedExtraCents-flooredExtraCents;index++)extraRows[index]!.amountCents++
        const extraCents=extraRows.reduce((sum,item)=>sum+item.amountCents,0)
        if(extraCents>(platform?.amountCents??0))throw createHttpError(409,'车辆来源分润超过平台可让渡余额')
        const allocations=extras.length?result.allocations.map(item=>item.partyId==='platform'&&item.role==='platform'?{...item,amountCents:item.amountCents-extraCents}:item).concat(extraRows.map(({remainder:_remainder,...item})=>item)):result.allocations
        await tx.commissionAllocation.createMany({data:allocations.map(item=>({orderId:service.id,orderNo:service.serviceNo,planId:plan.id,planVersion:plan.version,partyId:item.partyId,partyRole:item.role,basisCents:result.distributableCents,basisPoints:item.basisPoints,amountCents:item.amountCents,status:'pending_review',feeSnapshot:{...result,allocations} as unknown as Prisma.InputJsonValue,planSnapshot:plan.snapshot as Prisma.InputJsonValue,attributionSnapshot:{serviceId:service.id,serviceNo:service.serviceNo,partnerId:service.partnerId,vehicleSource:extras} as Prisma.InputJsonValue}))})
      }
      await audit(tx,request.user.sub,bill.id,'issue',{serviceId:service.id,grossCents,checkedReconciliation:true})
      return view(bill)
    }))
  })
  for(const path of ['/proofs','/adjustments/proofs'])app.post(base+'/bills/:id'+path,{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id}=parse(params,request.params)
    if(!await app.prisma.cooperationBill.findFirst({where:{...scope,id}}))throw createHttpError(404,'账单不存在')
    return success(await saveFinanceProof(app,request,id))
  })
  app.get(base+'/bills/:id/proofs/:assetId',{preHandler:[app.authenticate]},async(request,reply)=>{
    const scope=await scopeFor(app,request),{id,assetId}=parse(params.extend({assetId:z.string().min(1)}),request.params)
    if(!await app.prisma.cooperationBill.findFirst({where:{...scope,id}}))throw createHttpError(404,'账单不存在')
    const asset=await app.prisma.fileAsset.findFirst({where:{id:assetId,kind:financeMediaKind(id)}})
    if(!asset)throw createHttpError(404,'凭证不存在')
    const linked=await app.prisma.cooperationBillRequest.findFirst({where:{billId:id,assetIds:{array_contains:[assetId]}}})
    if(asset.uploadedBy!==request.user.sub&&!linked)throw createHttpError(404,'凭证未提交或无权查看')
    const content = await financeProofContent(app, asset)
    return reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff').type(asset.mimeType).send(content)
  })
  app.post(base+'/bills/:id/requests',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id}=parse(params,request.params)
    const common={requestId:z.string().uuid(),expectedVersion:version,amountCents:z.number().int().positive().max(2147483647),reason:z.string().trim().min(5).max(1000),assetIds:z.array(z.string().min(1)).min(1).max(10).refine(ids=>new Set(ids).size===ids.length)}
    const body=parse(z.discriminatedUnion('kind',[z.object({...common,kind:z.literal('receipt'),receiptReference:z.string().trim().min(5).max(120).regex(/^[A-Za-z0-9:_-]+$/).transform(v=>v.toUpperCase()),receivedAt:z.string().datetime({offset:true})}).strict(),z.object({...common,kind:z.literal('waiver')}).strict()]),request.body)
    try{return success(await app.prisma.$transaction(async tx=>{
      const bill=await lockedBill(tx,id,scope),requestId='cbr-'+body.requestId
      const old=await tx.cooperationBillRequest.findUnique({where:{id:requestId}})
      const receiptReference=body.kind==='receipt'?body.receiptReference:null,receivedAt=body.kind==='receipt'?new Date(body.receivedAt):null
      if(old){if(old.billId!==id||old.submittedById!==request.user.sub||old.kind!==body.kind||old.amountCents!==body.amountCents||old.reason!==body.reason||old.receiptReference!==receiptReference||old.receivedAt?.getTime()!==receivedAt?.getTime()||!isDeepStrictEqual(old.assetIds,[...body.assetIds].sort()))throw createHttpError(409,'提交编号已被其他资料使用');return old}
      if(bill.version!==body.expectedVersion||bill.disputed)throw createHttpError(409,'账单已更新或有异议，请刷新并核实')
      if(body.amountCents>cooperationBillTotals(bill).outstandingCents)throw createHttpError(409,'申请金额超过剩余应收')
      if(receivedAt&&(receivedAt.getTime()>Date.now()||receivedAt.getTime()<Date.UTC(2000,0,1)))throw createHttpError(400,'请填写真实到账时间，不能晚于当前时间')
       if(await tx.fileAsset.count({where:{id:{in:body.assetIds},kind:financeMediaKind(id),uploadedBy:request.user.sub,storageProvider:'oss',objectKey:{not:null}}})!==body.assetIds.length)throw createHttpError(400,'凭证必须由本人上传且属于本账单')
       const row=await tx.cooperationBillRequest.create({data:{id:requestId,billId:id,kind:body.kind,amountCents:body.amountCents,reason:body.reason,receiptReference,receivedAt,assetIds:[...body.assetIds].sort(),submittedById:request.user.sub}})
       await tx.fileAssetReference.createMany({data:body.assetIds.map((assetId,sort)=>({assetId,ownerType:'cooperation-bill-request',ownerId:row.id,field:'assetIds',purpose:'evidence',sort,visibility:'private'})),skipDuplicates:true})
      await tx.cooperationBill.update({where:{id},data:{version:{increment:1}}})
      await audit(tx,request.user.sub,id,'submit',{requestId:row.id,kind:row.kind,amountCents:row.amountCents},body.reason)
      return row
    }))}catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw createHttpError(409,'该到账流水已提交或已入账，不得重复核销');throw error}
  })
  app.post(base+'/bills/:id/requests/:requestId/review',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id,requestId}=parse(params.extend({requestId:z.string().min(1).max(100)}),request.params)
    const body=parse(z.object({expectedVersion:version,approved:z.boolean(),note:z.string().trim().min(5).max(1000),checkedEvidence:z.literal(true)}).strict(),request.body)
    return success(await app.prisma.$transaction(async tx=>{
      const bill=await lockedBill(tx,id,scope)
      const item=await tx.cooperationBillRequest.findFirst({where:{id:requestId,billId:id}})
      if(!item)throw createHttpError(404,'申请不存在')
      if(adjustmentKinds.includes(item.kind))throw createHttpError(403,'退款或冲销必须使用独立调整复核入口')
      if(item.submittedById===request.user.sub)throw createHttpError(403,'申请人与复核人必须不同，不能自行审批')
      const next=body.approved?'approved':'rejected'
      if(item.status!=='pending'){if(item.status===next&&item.reviewedById===request.user.sub&&item.reviewNote===body.note)return view(bill);throw createHttpError(409,'申请已经复核，不能覆盖')}
      if(bill.version!==body.expectedVersion)throw createHttpError(409,'账单已更新，请刷新后复核')
      if(body.approved&&(bill.disputed||item.amountCents>cooperationBillTotals(bill).outstandingCents))throw createHttpError(409,'账单有异议或余额不足，不能批准；可驳回后重新申请')
      if(body.approved&&(item.kind==='receipt'?bill.paidCents:bill.waivedCents)+item.amountCents>2147483647)throw createHttpError(409,'累计金额达到本账单上限，请联系财务核查')
      await tx.cooperationBillRequest.update({where:{id:requestId},data:{status:next,reviewedById:request.user.sub,reviewNote:body.note,reviewedAt:new Date()}})
      const saved=await tx.cooperationBill.update({where:{id},data:{version:{increment:1},...(body.approved?item.kind==='receipt'?{paidCents:{increment:item.amountCents}}:{waivedCents:{increment:item.amountCents}}:{})}})
      await audit(tx,request.user.sub,id,'review',{requestId,approved:body.approved,kind:item.kind,amountCents:item.amountCents,paidCents:saved.paidCents,waivedCents:saved.waivedCents},body.note)
      return view(saved)
    }))
  })
  app.post(base+'/bills/:id/adjustments',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id}=parse(params,request.params)
    const common={requestId:z.string().uuid(),expectedVersion:version,sourceRequestId:z.string().min(1).max(100),amountCents:z.number().int().positive().max(2147483647),reason:z.string().trim().min(5).max(1000),assetIds:z.array(z.string().min(1)).min(1).max(10).refine(ids=>new Set(ids).size===ids.length)}
    const body=parse(z.discriminatedUnion('kind',[
      z.object({...common,kind:z.literal('refund'),receiptReference:z.string().trim().min(5).max(120).regex(/^[A-Za-z0-9:_-]+$/).transform(v=>v.toUpperCase()),receivedAt:z.string().datetime({offset:true})}).strict(),
      z.object({...common,kind:z.literal('receipt_reversal')}).strict(),
      z.object({...common,kind:z.literal('waiver_reversal')}).strict()
    ]),request.body)
    try{return success(await app.prisma.$transaction(async tx=>{
      const bill=await lockedBill(tx,id,scope),requestId='cbr-'+body.requestId
      const receivedAt=body.kind==='refund'?new Date(body.receivedAt):null,receiptReference=body.kind==='refund'?body.receiptReference:null
      const old=await tx.cooperationBillRequest.findUnique({where:{id:requestId}})
      if(old){if(old.billId!==id||old.submittedById!==request.user.sub||old.kind!==body.kind||old.sourceRequestId!==body.sourceRequestId||old.amountCents!==body.amountCents||old.reason!==body.reason||old.receiptReference!==receiptReference||old.receivedAt?.getTime()!==receivedAt?.getTime()||!isDeepStrictEqual(old.assetIds,[...body.assetIds].sort()))throw createHttpError(409,'提交编号已被其他资料使用');return old}
      if(bill.version!==body.expectedVersion||bill.disputed)throw createHttpError(409,'账单已更新或有异议，请刷新并核实')
      await checkAdjustment(tx,id,{...body,receivedAt})
       if(await tx.fileAsset.count({where:{id:{in:body.assetIds},kind:financeMediaKind(id),uploadedBy:request.user.sub,storageProvider:'oss',objectKey:{not:null}}})!==body.assetIds.length)throw createHttpError(400,'凭证必须由本人上传且属于本账单')
       const row=await tx.cooperationBillRequest.create({data:{id:requestId,billId:id,kind:body.kind,sourceRequestId:body.sourceRequestId,amountCents:body.amountCents,reason:body.reason,receivedAt,receiptReference,assetIds:[...body.assetIds].sort(),submittedById:request.user.sub}})
       await tx.fileAssetReference.createMany({data:body.assetIds.map((assetId,sort)=>({assetId,ownerType:'cooperation-bill-request',ownerId:row.id,field:'assetIds',purpose:'evidence',sort,visibility:'private'})),skipDuplicates:true})
      await tx.cooperationBill.update({where:{id},data:{version:{increment:1}}})
      await audit(tx,request.user.sub,id,'adjustment_submit',{requestId:row.id,sourceRequestId:body.sourceRequestId,kind:body.kind,amountCents:body.amountCents},body.reason)
      return row
    }))}catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2002')throw createHttpError(409,'该退款流水已提交或已入账，不得重复登记');throw error}
  })
  app.post(base+'/bills/:id/adjustments/:requestId/review',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id,requestId}=parse(params.extend({requestId:z.string().min(1).max(100)}),request.params)
    const body=parse(z.object({expectedVersion:version,approved:z.boolean(),note:z.string().trim().min(5).max(1000),checkedEvidence:z.literal(true)}).strict(),request.body)
    return success(await app.prisma.$transaction(async tx=>{
      const bill=await lockedBill(tx,id,scope)
      const item=await tx.cooperationBillRequest.findFirst({where:{id:requestId,billId:id,kind:{in:adjustmentKinds}}})
      if(!item?.sourceRequestId)throw createHttpError(404,'调整申请不存在')
      if(item.submittedById===request.user.sub)throw createHttpError(403,'申请人与复核人必须不同，不能自行审批')
      const next=body.approved?'approved':'rejected'
      if(item.status!=='pending'){if(item.status===next&&item.reviewedById===request.user.sub&&item.reviewNote===body.note)return view(bill);throw createHttpError(409,'申请已经复核，不能覆盖')}
      if(bill.version!==body.expectedVersion)throw createHttpError(409,'账单已更新，请刷新后复核')
      if(body.approved){
        if(bill.disputed)throw createHttpError(409,'账单有异议，请先核查解决')
        await checkAdjustment(tx,id,{...item,sourceRequestId:item.sourceRequestId})
      }
      const field=item.kind==='refund'?'refundedCents':item.kind==='receipt_reversal'?'reversedReceiptCents':'reversedWaiverCents'
      if(body.approved&&bill[field]+item.amountCents>2147483647)throw createHttpError(409,'累计调整金额达到本账单上限，请联系财务核查')
      await tx.cooperationBillRequest.update({where:{id:requestId},data:{status:next,reviewedById:request.user.sub,reviewNote:body.note,reviewedAt:new Date()}})
      const saved=await tx.cooperationBill.update({where:{id},data:{version:{increment:1},...(body.approved?{[field]:{increment:item.amountCents}}:{})}})
      await audit(tx,request.user.sub,id,'adjustment_review',{requestId,sourceRequestId:item.sourceRequestId,approved:body.approved,kind:item.kind,amountCents:item.amountCents,...cooperationBillTotals(saved)},body.note)
      return view(saved)
    }))
  })
  app.post(base+'/bills/:id/dispute',{preHandler:[app.authenticate]},async request=>{
    const scope=await scopeFor(app,request),{id}=parse(params,request.params)
    const body=parse(z.object({expectedVersion:version,disputed:z.boolean(),reason:z.string().trim().min(5).max(1000)}).strict(),request.body)
    return success(await app.prisma.$transaction(async tx=>{
      const bill=await lockedBill(tx,id,scope)
      if(bill.version!==body.expectedVersion)throw createHttpError(409,'账单已更新，请刷新')
      if(bill.disputed===body.disputed)throw createHttpError(409,'异议状态已处理')
      const saved=await tx.cooperationBill.update({where:{id},data:{disputed:body.disputed,disputeReason:body.disputed?body.reason:null,version:{increment:1}}})
      await audit(tx,request.user.sub,id,body.disputed?'dispute':'resolve_dispute',{disputed:body.disputed},body.reason)
      return view(saved)
    }))
  })
}
