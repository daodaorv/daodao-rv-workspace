import { createHash } from 'node:crypto'
import { notifyNewPendingLines } from './handoff-store-notification.js'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError as createHttpError } from '../lib/http-error.js'
import { findActivePartnerBinding } from './cooperation-partner-identity-service.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { handoffIntakePaused } from './handoff-cutover.js'
import { checkRentalWindowOccupancy } from './rental-inventory.js'

const id = z.string().trim().min(1).max(191)
export const handoffOrderPayload = z.object({
  requestKey: z.string().min(16).max(100), externalOrderNo: id, vehiclePlate: id,
  payer: z.discriminatedUnion('type', [
    z.object({type:z.literal('partner'), partnerId:id}).strict(),
    z.object({type:z.literal('temporary'), name:id, contact:id}).strict()
  ]),
  plannedPickupAt:z.string().datetime({offset:true}).optional(),
  plannedReturnAt:z.string().datetime({offset:true}).optional(),
  inventoryStartAt:z.string().datetime({offset:true}).optional(),
  inventoryEndAt:z.string().datetime({offset:true}).optional(),
  lines:z.array(z.object({code:id, version:z.number().int().positive(), storeId:id, agreedAt:z.string().datetime({offset:true}).optional()}).strict()).min(1).max(50)
}).strict()

export async function createHandoffExternalOrder(db: PrismaClient, accountId: string, body: z.output<typeof handoffOrderPayload>, selfPartnerId?: string) {
  if(new Set(body.lines.map(l=>l.code)).size!==body.lines.length) throw createHttpError(400,'请勿重复选择项目')
  const pickup=body.plannedPickupAt?new Date(body.plannedPickupAt):null
  const drop=body.plannedReturnAt?new Date(body.plannedReturnAt):null
  if(pickup && drop && drop<pickup) throw createHttpError(400,'还车时间不能早于交车时间')
  const hash=createHash('sha256').update(JSON.stringify(body)).digest('hex')
  const key={creatorId:accountId,requestKey:body.requestKey}
  const replay=(old:{id:string;requestHash:string})=>{
    if(old.requestHash!==hash)throw createHttpError(409,'请求编号已用于不同委托')
    return {id:old.id}
  }
  return db.$transaction(async tx => {
    await acquireTransactionLock(tx, JSON.stringify(['handoff-order', accountId, body.requestKey]))
    if (selfPartnerId) {
      if (body.payer.type !== 'partner' || body.payer.partnerId !== selfPartnerId) throw createHttpError(403, '仅可为本组织提交委托')
      await tx.$queryRaw`SELECT id FROM CooperationPartnerAccountBinding WHERE accountId = ${accountId} FOR UPDATE`
      if ((await findActivePartnerBinding(tx, accountId))?.id !== selfPartnerId) throw createHttpError(403, '当前账号未绑定有效合作方')
    }
    const existing=await tx.handoffServiceOrder.findUnique({where:{creatorId_requestKey:key}})
    if(existing)return replay(existing)
    if(handoffIntakePaused())throw createHttpError(409,'取还车服务已暂停接收新单，已建服务单可继续办理')
    const stores=[...new Set(body.lines.map(l=>l.storeId))]
    const pilotPartner=process.env.HANDOFF_EXTERNAL_PILOT_PARTNER_ID?.trim()
    const pilotStore=process.env.HANDOFF_EXTERNAL_PILOT_STORE_ID?.trim()
    if ((pilotPartner !== undefined || pilotStore !== undefined) &&
        (!pilotPartner || !pilotStore || body.payer.type !== 'partner' || body.payer.partnerId !== pilotPartner || stores.some(id=>id!==pilotStore))) {
      throw createHttpError(403,'该委托不在已开放的门店与合作商范围内')
    }
    let discount: {version:number;discountBps:number} | null = null
    if (body.payer.type === 'partner') {
      const partner = await tx.cooperationPartner.findFirst({
        where: { id: body.payer.partnerId, status: 'active' },
        select: { storeScopeMode: true, stores: { where: { storeId: { in: stores } }, select: { storeId: true } } }
      })
      if (!partner || (partner.storeScopeMode !== 'all_stores' && partner.stores.length !== stores.length)) {
        throw createHttpError(400, '付款合作方未启用或不适用于执行门店')
      }
      discount = await tx.handoffPayerDiscount.findFirst({where:{partnerId:body.payer.partnerId},
        orderBy:{version:'desc'},select:{version:true,discountBps:true}})
    }
    if(await tx.store.count({where:{id:{in:stores},status:'active'}})!==stores.length)throw createHttpError(400,'执行门店未启用')
    let hasReturn=false
    const lines=[]
    for(const l of body.lines){
      const project=await tx.handoffProject.findUnique({where:{code:l.code},include:{revisions:{where:{version:l.version}}}})
      if(!project?.active || project.currentVersion!==l.version || !project.revisions.length)throw createHttpError(409,'项目已停用或报价已变更，请刷新')
      const trigger=project.revisions[0].trigger
      if(trigger==='return')hasReturn=true
      const agreed=l.agreedAt ? new Date(l.agreedAt) : null
      if(agreed && (trigger!=='before_pickup_48h' || pickup))throw createHttpError(400,'约定查验时间仅用于没有交车时间的独立查验')
      if(['pickup','before_pickup_48h','before_pickup_24h'].includes(trigger)&&!pickup&&!agreed)throw createHttpError(400,'所选项目需要交车时间或独立查验约定时间')
      if(trigger==='return'&&!drop)throw createHttpError(400,'收车项目需要还车时间')
      const dueAt=agreed ?? (trigger==='return'?drop:trigger==='pickup'?pickup:trigger.startsWith('before_pickup_')?new Date(pickup!.getTime()-(trigger==='before_pickup_48h'?48:24)*3600000):null)
      lines.push({storeId:l.storeId,projectCode:l.code,projectVersion:l.version,dueAt,
        status:dueAt && dueAt.getTime()>Date.now()?'scheduled':'pending'})
    }
    validateReturnPlan(drop,hasReturn)
    const occupancy=await resolveHandoffOccupancy(tx,body,pickup,drop,lines,selfPartnerId)
    const order=await tx.handoffServiceOrder.create({data:{...key,source:'external',requestHash:hash,externalOrderNo:body.externalOrderNo,vehiclePlate:body.vehiclePlate,
      ...(body.payer.type==='partner'?{payerPartnerId:body.payer.partnerId}:{temporaryPayer:body.payer.name,payerContact:body.payer.contact}),
      plannedPickupAt:pickup,plannedReturnAt:drop,payerDiscountBps:discount?.discountBps ?? 10000,
      discountVersion:discount?.version,lines:{create:lines}},select:{id:true}})
    if (occupancy) await tx.vehicleLock.create({data:{...occupancy,accountId,createdById:accountId,orderNo:`HANDOFF:${order.id}`,lockType:'handoff_external',expiresAt:occupancy.endDate}})
    if (lines.some(line => line.status === 'pending')) await notifyNewPendingLines(tx, order.id)
    return order
  }, {isolationLevel:'ReadCommitted'})
}

export function validateReturnPlan(drop:Date|null, hasReturn:boolean) {
  if (drop && !hasReturn) throw createHttpError(400,'未选择收车项目，不能填写计划还车时间，请使用库存占用结束时间')
}

export async function resolveHandoffOccupancy(tx:Prisma.TransactionClient,body:{vehiclePlate:string;inventoryStartAt?:string;inventoryEndAt?:string},pickup:Date|null,drop:Date|null,lines:{dueAt:Date|null}[],selfPartnerId?:string){
    // Resolve the real vehicle under the same row lock used by rental booking. Never
    // create a fleet vehicle just because a service-only customer supplied a plate.
    const [matched] = await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM Vehicle WHERE licensePlate = ${body.vehiclePlate.trim().toUpperCase()} FOR UPDATE`
    const vehicle = matched && await tx.vehicle.findUnique({where:{id:matched.id},select:{businessForms:true,sourceType:true,sourceOwnerId:true}})
    let occupancy: {vehicleId:string; startDate:Date; endDate:Date} | undefined
    if (vehicle && Array.isArray(vehicle.businessForms) && vehicle.businessForms.includes('rental')) {
      if (selfPartnerId && !(vehicle.sourceOwnerId===selfPartnerId && ['partner','agency'].includes(vehicle.sourceType)) && !await tx.vehicleOperatingAssignment.findFirst({where:{partnerId:selfPartnerId,vehicleId:matched.id,endedAt:null},select:{id:true}})) throw createHttpError(403,'该库存车辆请由有权门店代录')
      const start = body.inventoryStartAt ? new Date(body.inventoryStartAt) : pickup
      const end = body.inventoryEndAt ? new Date(body.inventoryEndAt) : drop
      if (!start || !end || end<=start) throw createHttpError(400,'请提供库存车辆完整、有效的占用起止时间')
      const dates = [pickup,drop,...lines.map(line=>line.dueAt)].filter((date): date is Date=>date!==null)
      if (dates.some(date=>(body.inventoryStartAt && date<start) || date>end)) {
        throw createHttpError(400,'占用时段必须覆盖所选服务和租期')
      }
      const startDate = new Date(Math.min(start.getTime(),...dates.map(date=>date.getTime())))
      if (!await checkRentalWindowOccupancy(tx,matched.id,startDate,end)) throw createHttpError(409,'车辆在所选时段已被占用')
      occupancy = {vehicleId:matched.id,startDate,endDate:end}
    }
  return occupancy
}
