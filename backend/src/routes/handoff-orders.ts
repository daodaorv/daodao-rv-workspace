import { releaseFinishedHandoffLock } from '../services/handoff-inventory-release.js'
import { createHandoffExternalOrder, validateReturnPlan, handoffOrderPayload, resolveHandoffOccupancy } from '../services/handoff-external-order.js'
import { notifyHandoffStore } from '../services/handoff-store-notification.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const id = z.string().trim().min(1).max(191)
export async function registerHandoffOrderRoutes(app: FastifyInstance) {
  app.get('/v1/handoff-services/order-options', { preHandler: [app.authenticate] }, async req => {
    const { dataScope } = await getAdminAuthorizationContext(app, req, 'handoff.orders.create')
    const storeId = dataScope.type === 'store' ? dataScope.storeId : undefined
    if (dataScope.type === 'store' && !storeId) throw createHttpError(403, '请先选择执行门店')
    const pilotPartner = process.env.HANDOFF_EXTERNAL_PILOT_PARTNER_ID?.trim()
    const pilotStore = process.env.HANDOFF_EXTERNAL_PILOT_STORE_ID?.trim()
    const pilotConfigured = pilotPartner !== undefined || pilotStore !== undefined
    const emptyOptions = { projects: [], stores: [], partners: [] }
    if (pilotConfigured && (!pilotPartner || !pilotStore || (storeId && storeId !== pilotStore))) return success(emptyOptions)
    const optionStore = storeId || pilotStore
    const [catalog, stores, partners] = await Promise.all([
      app.prisma.handoffProject.findMany({
        where: { active: true },
        orderBy: { code: 'asc' },
        select: { code: true, revisions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, name: true, trigger: true } } }
      }),
      app.prisma.store.findMany({
        where: { status: 'active', id: optionStore ?? undefined },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }]
      }),
      app.prisma.cooperationPartner.findMany({
        where: { status: 'active', id: pilotPartner, ...(optionStore ? { OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: optionStore } } }] } : {}) },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }]
      })
    ])
    if (pilotConfigured && (!stores.length || !partners.length)) return success(emptyOptions)
    return success({ projects: catalog.flatMap(({ code, revisions }) => revisions.map(revision => ({ code, ...revision }))), stores, partners })
  })
  async function readOrders(req: import('fastify').FastifyRequest, orderId?:string, permission = 'handoff.orders.view') {
    const ctx = await getAdminAuthorizationContext(app, req, permission)
    if (!['store','platform'].includes(ctx.dataScope.type)) throw createHttpError(403,'请选择有权查看服务单的工作范围')
    const store = ctx.dataScope.type === 'store'
    const storeId = ctx.dataScope.storeId
    if(store && !storeId) throw createHttpError(403,'请先选择执行门店')
    const query=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),source:z.enum(['platform','external']).optional(),vehiclePlate:id.optional(),externalOrderNo:id.optional(),storeId:id.optional(),status:id.optional(),payerPartnerId:id.optional(),payerName:id.optional(),storeName:id.optional()}).strict().parse(req.query)
    if(store && query.storeId && query.storeId!==storeId)throw createHttpError(403,'不能查看其他门店服务单')
    const lineWhere={storeId:store?storeId!:query.storeId,status:query.status,store:query.storeName?{name:{contains:query.storeName}}:undefined}
    const showStoreAmounts = store || ctx.permissions.includes('handoff.catalog.manage') || ctx.permissions.includes('handoff.finance.view')
    const result=await app.prisma.handoffServiceOrder.findMany({
      where:{id:orderId,source:query.source,vehiclePlate:query.vehiclePlate,externalOrderNo:query.externalOrderNo,payerPartnerId:query.payerPartnerId,OR:query.payerName?[{temporaryPayer:{contains:query.payerName}},{payerPartner:{name:{contains:query.payerName}}}]:undefined,lines:{some:lineWhere}},
      orderBy:[{createdAt:'desc'},{id:'desc'}],take:orderId?1:31,skip:orderId?0:(query.page-1)*30,
      select:{id:true,version:true,source:true,externalOrderNo:true,platformOrderId:true,vehiclePlate:true,plannedPickupAt:true,plannedReturnAt:true,
        lines:{where:lineWhere,orderBy:{id:'asc'},select:{id:true,storeId:true,store:{select:{name:true}},status:true,version:true,dueAt:true,projectCode:true,projectVersion:true,
          financeEntries:{where:{accrualVersion:{not:null}},select:{storeDelta:true}},
          revision:{select:{name:true,acceptance:true,unit:true,trigger:true,storeCents:showStoreAmounts,externalCents:!store}}}}}
    })
    if(orderId && !result.length) throw createHttpError(404,'服务单不存在或不在当前工作范围')
    const visible=result.slice(0,30)
    const cancellable = permission==='handoff.orders.view' && ctx.permissions.includes('handoff.orders.create') && visible.length
      ? await app.prisma.handoffServiceOrder.findMany({where:{id:{in:visible.map(o=>o.id)},creatorId:req.user.sub,source:'external',parkingIntervals:{none:{}},lines:{some:{status:{in:['scheduled','pending']}},every:{status:{in:['scheduled','pending','cancelled']},...(store?{storeId:storeId!}:{})}}},select:{id:true}}) : []
    const eligible=new Set(cancellable.map(o=>o.id))
    const activeLocks=eligible.size ? await app.prisma.vehicleLock.findMany({where:{orderNo:{in:[...eligible].map(id=>`HANDOFF:${id}`)},lockType:'handoff_external',releasedAt:null},select:{orderNo:true,startDate:true,endDate:true}}) : []
    const windows=new Map(activeLocks.map(lock=>[lock.orderNo,lock]))
    const items = visible.map(order => ({...order,canCancel:eligible.has(order.id),inventoryStartAt:windows.get(`HANDOFF:${order.id}`)?.startDate,inventoryEndAt:windows.get(`HANDOFF:${order.id}`)?.endDate,lines:order.lines.map(({financeEntries,...line}) => ({
      ...line, ...(showStoreAmounts ? {postedStoreCents:financeEntries.length ? financeEntries.reduce((sum,e)=>sum+e.storeDelta,0) : null} : {})
    }))}))
    return success(orderId?items[0]:{items,page:query.page,hasMore:result.length>30})
  }
  app.get('/v1/handoff-services/finance/orders',{preHandler:[app.authenticate]},req=>readOrders(req, undefined, 'handoff.finance.view'))
  app.get('/v1/handoff-services/orders',{preHandler:[app.authenticate]},req=>readOrders(req))
  app.get('/v1/handoff-services/orders/:id',{preHandler:[app.authenticate]},req=>readOrders(req,z.object({id}).parse(req.params).id))
  app.patch('/v1/handoff-services/orders/:id/schedule',{preHandler:[app.authenticate]},async req=>{
    const ctx=await getAdminAuthorizationContext(app,req,'handoff.orders.create')
    const orderId=z.object({id}).parse(req.params).id
    const date=z.string().datetime({offset:true})
    const body=z.object({version:z.number().int().positive(),vehiclePlate:id,plannedPickupAt:date.nullable(),plannedReturnAt:date.nullable(),inspectionTimes:z.record(id,date).optional(),inventoryStartAt:date.optional(),inventoryEndAt:date.optional(),reason:z.string().trim().min(1).max(300)}).strict().parse(req.body)
    const pickup=body.plannedPickupAt?new Date(body.plannedPickupAt):null,drop=body.plannedReturnAt?new Date(body.plannedReturnAt):null
    if(pickup && drop && drop<=pickup)throw createHttpError(400,'还车时间必须晚于交车时间')
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${orderId} FOR UPDATE`
      const order=await tx.handoffServiceOrder.findUnique({where:{id:orderId},include:{lines:{include:{revision:{select:{trigger:true}}}},_count:{select:{parkingIntervals:true}}}})
      if(!order || order.source!=='external' || order.creatorId!==req.user.sub || !['store','platform'].includes(ctx.dataScope.type) || (ctx.dataScope.type==='store' && order.lines.some(l=>l.storeId!==ctx.dataScope.storeId)))throw createHttpError(404,'未找到可调整的本人外部委托')
      if(order.version!==body.version || order._count.parkingIntervals || !order.lines.length || order.lines.some(l=>!['scheduled','pending'].includes(l.status)))throw createHttpError(409,'委托已变化或已开始办理，请刷新')
      validateReturnPlan(drop,order.lines.some(line=>line.revision.trigger==='return'))
      if(Object.keys(body.inspectionTimes ?? {}).some(id=>pickup || !order.lines.some(l=>l.id===id && l.revision.trigger==='before_pickup_48h')))throw createHttpError(400,'约定查验时间仅适用于本单独立查验行')
      const changes=order.lines.map(line=>{
        const trigger=line.revision.trigger
        const agreed=trigger==='before_pickup_48h' && !pickup ? (body.inspectionTimes?.[line.id] ? new Date(body.inspectionTimes[line.id]) : !order.plannedPickupAt ? line.dueAt : null) : null
        if((['pickup','before_pickup_24h','before_pickup_48h'].includes(trigger) && !pickup && !agreed) || (trigger==='return' && !drop))throw createHttpError(400,'所选项目缺少约定交还车时间')
        const dueAt=agreed ?? (trigger==='return'?drop:trigger==='pickup'?pickup:trigger.startsWith('before_pickup_')?new Date(pickup!.getTime()-(trigger==='before_pickup_48h'?48:24)*3600000):null)
        return {id:line.id,version:line.version,dueAt,status:dueAt && dueAt.getTime()>Date.now()?'scheduled':'pending'}
      })
      const owner={orderNo:`HANDOFF:${orderId}`,lockType:'handoff_external',releasedAt:null}
      const priorOccupancy=await tx.vehicleLock.updateMany({where:owner,data:{releasedAt:new Date()}})
      const occupancy=await resolveHandoffOccupancy(tx,body,pickup,drop,changes)
      if(priorOccupancy.count && !occupancy)throw createHttpError(409,'未匹配到可租库存车辆，保留原车占用；请核对换车车牌')
      if(occupancy)await tx.vehicleLock.create({data:{...owner,...occupancy,accountId:req.user.sub,createdById:req.user.sub,expiresAt:occupancy.endDate}})
      for(const change of changes){
        const updated=await tx.handoffServiceLine.updateMany({where:{id:change.id,version:change.version,status:{in:['scheduled','pending']}},data:{dueAt:change.dueAt,status:change.status,version:{increment:1}}})
        if(!updated.count)throw createHttpError(409,'服务状态已变化，请刷新')
      }
      const result=await tx.handoffServiceOrder.update({where:{id:orderId},data:{vehiclePlate:body.vehiclePlate,plannedPickupAt:pickup,plannedReturnAt:drop,version:{increment:1}},select:{id:true,version:true}})
      await tx.adminAuditLog.create({data:{module:'handoff',action:'handoff.orders.schedule',targetType:'handoff_service_order',targetId:orderId,actorId:req.user.sub,reason:body.reason,before:{plate:order.vehiclePlate,version:order.version,plannedReturnAt:order.plannedReturnAt?.toISOString() ?? null},after:{plate:body.vehiclePlate,version:result.version,plannedReturnAt:body.plannedReturnAt}}})
      for (const storeId of new Set(order.lines.map(line => line.storeId))) {
        await notifyHandoffStore(tx, storeId, {
          type: 'handoff_schedule_changed', title: '外部委托安排已调整',
          content: '请查看本店服务单，核对最新车辆和办理时间。', sentAt: new Date(),
          metadata: { orderId, storeId, version: result.version }
        })
      }
      return result
    },{isolationLevel:'ReadCommitted'}))
  })
  app.post('/v1/handoff-services/orders/:id/cancel',{preHandler:[app.authenticate]},async req=>{
    const ctx=await getAdminAuthorizationContext(app,req,'handoff.orders.create')
    const orderId=z.object({id}).parse(req.params).id
    const {reason}=z.object({reason:z.string().trim().min(1).max(300)}).strict().parse(req.body)
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${orderId} FOR UPDATE`
      const order=await tx.handoffServiceOrder.findUnique({where:{id:orderId},include:{lines:{select:{id:true,storeId:true,status:true}},_count:{select:{parkingIntervals:true}}}})
      if (!order || order.source!=='external' || order.creatorId!==req.user.sub || !['store','platform'].includes(ctx.dataScope.type) || (ctx.dataScope.type==='store' && order.lines.some(l=>l.storeId!==ctx.dataScope.storeId))) throw createHttpError(404,'未找到可撤销的本人外部委托')
      if(order.lines.every(l=>l.status==='cancelled')) return {id:orderId,cancelled:true}
      if(order._count.parkingIntervals || order.lines.some(l=>!['scheduled','pending','cancelled'].includes(l.status))) throw createHttpError(409,'已开始履约，不可撤销整单')
      const result=await tx.handoffServiceLine.updateMany({where:{serviceOrderId:orderId,status:{in:['scheduled','pending']}},data:{status:'cancelled',version:{increment:1}}})
      if(result.count!==order.lines.filter(l=>l.status!=='cancelled').length) throw createHttpError(409,'服务状态已变化，请刷新')
      await tx.vehicleLock.updateMany({where:{orderNo:`HANDOFF:${orderId}`,lockType:'handoff_external',releasedAt:null},data:{releasedAt:new Date()}})
      await tx.handoffServiceOrder.update({where:{id:orderId},data:{version:{increment:1}}})
      await tx.adminAuditLog.create({data:{module:'handoff',action:'handoff.orders.cancel',targetType:'handoff_service_order',targetId:orderId,actorId:req.user.sub,reason}})
      for (const storeId of new Set(order.lines.filter(line => line.status !== 'cancelled').map(line => line.storeId))) {
        await notifyHandoffStore(tx, storeId, {
          type: 'handoff_order_cancelled', title: '外部委托已撤销', content: '本店对应的服务任务已取消，无需办理。',
          sentAt: new Date(), metadata: { orderId, storeId }
        })
      }
      return {id:orderId,cancelled:true}
    },{isolationLevel:'ReadCommitted'}))
  })
  app.post('/v1/handoff-services/orders', {preHandler:[app.authenticate]}, async req => {
    const ctx=await getAdminAuthorizationContext(app, req, 'handoff.orders.create')
    const body=handoffOrderPayload.parse(req.body)
    if(ctx.dataScope.type==='store' && body.lines.some(l=>l.storeId!==ctx.dataScope.storeId)) throw createHttpError(403,'只能为当前门店代录')
    return success(await createHandoffExternalOrder(app.prisma, req.user.sub, body))
  })
}

export async function registerHandoffReturnCorrection(app: FastifyInstance) {
  app.post('/v1/handoff-services/orders/:id/correct-return', {preHandler:[app.authenticate]}, async req => {
    const { dataScope } = await getAdminAuthorizationContext(app, req, 'handoff.orders.create')
    const { id: orderId } = z.object({id}).parse(req.params)
    const { version, reason } = z.object({version:z.number().int().positive(),reason:z.string().trim().min(1).max(300)}).strict().parse(req.body)
    const actorId = req.user.sub
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${orderId} FOR UPDATE`
      const order = await tx.handoffServiceOrder.findUnique({
        where:{id:orderId},
        include:{lines:{select:{storeId:true,status:true,completedAt:true,revision:{select:{trigger:true}}}},
          parkingIntervals:{where:{exitedAt:null},select:{id:true}}}
      })
      if (!order || order.source!=='external' || order.creatorId!==actorId ||
          !(dataScope.type==='platform' || (dataScope.type==='store' && dataScope.storeId && order.lines.every(l=>l.storeId===dataScope.storeId)))) {
        throw createHttpError(404,'未找到可纠正的本人外部委托')
      }
      const audit = {module:'handoff',action:'handoff.orders.correct_return',targetType:'handoff_service_order',targetId:orderId,actorId,reason}
      const result = {id:orderId,version:version+1}
      if (!order.plannedReturnAt && order.version===result.version &&
          await tx.adminAuditLog.findFirst({where:{...audit,before:{path:'$.version',equals:version}},select:{id:true}})) return result
      if (order.version!==version || !order.plannedReturnAt || order.plannedReturnAt>new Date() || order.parkingIntervals.length ||
          order.lines.some(l=>l.revision.trigger==='return' || !['completed','cancelled'].includes(l.status)) ||
          !order.lines.some(l=>l.status==='completed' && l.completedAt && ['pickup','before_pickup_24h','before_pickup_48h'].includes(l.revision.trigger))) {
        throw createHttpError(409,'仅可纠正计划还车时间已过、无收车项目且已完工并退出停车的发车委托')
      }
      const locks = await tx.vehicleLock.findMany({
        where:{orderNo:'HANDOFF:'+orderId,lockType:'handoff_external',releasedAt:null},
        select:{id:true,vehicleId:true,accountId:true,endDate:true,vehicle:{select:{licensePlate:true}}}
      })
      const lock = locks[0]
      if (locks.length!==1 || lock.accountId!==actorId || lock.endDate>new Date() ||
          lock.vehicle.licensePlate?.trim().toUpperCase()!==order.vehiclePlate.trim().toUpperCase()) {
        throw createHttpError(409,'请核对原车及已到期的委托库存占用')
      }
      await tx.handoffServiceOrder.update({where:{id:orderId},data:{plannedReturnAt:null,version:{increment:1}}})
      if (await releaseFinishedHandoffLock(tx,orderId,lock.id)!==1) throw createHttpError(409,'库存占用已变化，请刷新')
      await tx.adminAuditLog.create({data:{...audit,
        before:{version,plannedReturnAt:order.plannedReturnAt.toISOString(),lockId:lock.id,vehicleId:lock.vehicleId},
        after:{version:result.version,plannedReturnAt:null,released:true}}})
      return result
    },{isolationLevel:'ReadCommitted'}))
  })
}
