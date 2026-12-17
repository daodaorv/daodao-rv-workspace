import { closeHandoffParking } from '../services/handoff-parking-exit.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { guardParkingEntry } from '../services/handoff-parking-guard.js'
import { quoteHandoffParking } from '../services/handoff-parking-pricing.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const requestKey = z.string().trim().min(16).max(100)
const reference = z.object({code:z.string().min(1).max(64), version:z.number().int().positive()}).strict()
const entryBody = z.discriminatedUnion('billable', [
  z.object({requestKey, billable:z.literal(false)}).strict(),
  z.object({requestKey, billable:z.literal(true), project:reference}).strict()
])
const exitBody = z.object({requestKey, reason:z.enum(['departure','pickup'])}).strict()
const params = z.object({id:z.string().min(1).max(191)})
const details = {parkingLine:{select:{projectCode:true,projectVersion:true,revision:{select:{externalCents:true,storeCents:true}}}}} as const
type Interval = Prisma.HandoffParkingIntervalGetPayload<{include:typeof details}>

function project(interval: Interval, includeExternal: boolean, includeStore = true) {
  const price = interval.parkingLine?.revision
  const amounts = interval.exitedAt
    ? {externalCents:interval.externalCents, storeCents:interval.storeCents}
    : quoteHandoffParking(interval.enteredAt, new Date(), price?.externalCents ?? 0, price?.storeCents ?? 0)
  return {id:interval.id, serviceOrderId:interval.serviceOrderId, storeId:interval.storeId,
    parkingLineId:interval.parkingLineId, enteredAt:interval.enteredAt, exitedAt:interval.exitedAt,
    billable:!!price, exitReason:interval.exitReason, ...(includeStore ? {storeCents:amounts.storeCents} : {}),
    ...(includeExternal ? {externalCents:amounts.externalCents} : {})}
}

export async function registerHandoffParkingRoutes(app: FastifyInstance) {
  const opts = {preHandler:[app.authenticate]}
  const base = '/v1/handoff-services'
  async function scope(req: FastifyRequest, write: boolean) {
    const ctx = await getAdminAuthorizationContext(app, req, write ? 'handoff.orders.execute' : 'handoff.orders.view')
    if (ctx.dataScope.type === 'store' && ctx.dataScope.storeId) return { storeId:ctx.dataScope.storeId, includeStore:true }
    if (!write && ctx.dataScope.type === 'platform') return { storeId:undefined, includeStore:ctx.permissions.includes('handoff.catalog.manage') }
    throw createHttpError(403, '请切换至有办理权限的执行门店')
  }
  app.get(base + '/orders/:id/parking-projects', opts, async req => {
    const storeId = (await scope(req, true)).storeId!
    const serviceOrderId = params.parse(req.params).id
    const access = await app.prisma.handoffServiceLine.findFirst({where:{serviceOrderId,storeId,status:{not:'cancelled'}},select:{id:true}})
    if (!access) throw createHttpError(404, '服务单不存在或不在当前门店范围')
    const [reserved, active] = await Promise.all([
      app.prisma.handoffServiceLine.findMany({where:{serviceOrderId,storeId,status:{in:['scheduled','pending']},revision:{trigger:'parking_entry',unit:'day'}},select:{projectCode:true,projectVersion:true,revision:{select:{name:true}}}}),
      app.prisma.handoffProject.findMany({where:{active:true},select:{code:true,revisions:{orderBy:{version:'desc'},take:1,select:{name:true,trigger:true,unit:true,version:true}}}})
    ])
    const projects = reserved.map(line => ({code:line.projectCode,version:line.projectVersion,name:line.revision.name}))
    const reservedCodes = new Set(projects.map(p => p.code))
    for (const item of active) {
      const revision = item.revisions[0]
      if (!reservedCodes.has(item.code) && revision?.trigger === 'parking_entry' && revision.unit === 'day') {
        projects.push({code:item.code,version:revision.version,name:revision.name})
      }
    }
    return success({projects})
  })
  app.get(base + '/orders/:id/parking', opts, async req => {
    const {storeId,includeStore} = await scope(req, false)
    const orderId = params.parse(req.params).id
    const order = await app.prisma.handoffServiceOrder.findFirst({where:{id:orderId,lines:{some:{storeId}}}, select:{id:true}})
    if (!order) throw createHttpError(404, '服务单不存在或不在当前门店范围')
    const rows = await app.prisma.handoffParkingInterval.findMany({where:{serviceOrderId:orderId, storeId}, include:details, orderBy:{enteredAt:'desc'}})
    return success(rows.map(row => project(row, !storeId, includeStore)))
  })
  app.get(base + '/parking/:id/quote', opts, async req => {
    const {storeId,includeStore} = await scope(req, false)
    const row = await app.prisma.handoffParkingInterval.findFirst({where:{id:params.parse(req.params).id, storeId}, include:details})
    if (!row) throw createHttpError(404, '在场记录不存在或不在当前门店范围')
    return success(project(row, !storeId, includeStore))
  })
  app.post(base + '/orders/:id/parking-entry', opts, async req => {
    const storeId = (await scope(req, true)).storeId!
    const serviceOrderId = params.parse(req.params).id
    const body = entryBody.parse(req.body)
    const enteredBy = req.user.sub
    try {
      const row = await app.prisma.$transaction(async tx => {
        // Serialize line allocation and replays for this service order.
        await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${serviceOrderId} FOR UPDATE`
        const order = await tx.handoffServiceOrder.findFirst({where:{id:serviceOrderId,lines:{some:{storeId}}},select:{source:true,vehiclePlate:true,lines:{where:{storeId,status:{not:'cancelled'}},select:{id:true},take:1}}})
        if (!order) throw createHttpError(404, '服务单不存在或不在当前门店范围')
        const previous = await tx.handoffParkingInterval.findUnique({where:{enteredBy_entryKey:{enteredBy,entryKey:body.requestKey}},include:details})
        if (previous) {
          if (previous.serviceOrderId !== serviceOrderId || previous.storeId !== storeId ||
            (body.billable ? previous.parkingLine?.projectCode !== body.project.code || previous.parkingLine.projectVersion !== body.project.version : !!previous.parkingLineId))
            throw createHttpError(409, '入场请求已用于其他记录')
          return previous
        }
        if (!order.lines.length) throw createHttpError(409, '本店服务已取消，无法登记入场')
        const plate = order.vehiclePlate.trim().toUpperCase()
        await guardParkingEntry(tx, plate, 'handoff')
        if (order.source === 'external') {
          // 改期会留下已释放的旧锁。订单行锁阻止换锁，按主键当前读复核并发出场或完工。
          const locks = await tx.vehicleLock.findMany({
            where:{orderNo:'HANDOFF:'+serviceOrderId,lockType:'handoff_external'},
            select:{id:true,releasedAt:true}
          })
          const active = locks.find(lock => lock.releasedAt === null)
          if (locks.length && (!active || !(await tx.$queryRaw<{id:string}[]>`
            SELECT id FROM VehicleLock WHERE id = ${active.id} AND releasedAt IS NULL FOR UPDATE
          `).length)) throw createHttpError(409, '该委托已释放车辆库存，不能再次登记入场')
        }
        let parkingLineId: string | null = null
        const now = new Date()
        if (body.billable) {
          const code = body.project.code
          const version = body.project.version
          const reserved = await tx.handoffServiceLine.findFirst({where:{serviceOrderId,storeId,projectCode:code,status:{in:['scheduled','pending']},revision:{trigger:'parking_entry',unit:'day'}},select:{id:true,projectVersion:true}})
          if (reserved) {
            if (reserved.projectVersion !== version) throw createHttpError(409, '请使用服务单已约定的停车版本')
            parkingLineId = reserved.id
            const claim = await tx.handoffServiceLine.updateMany({where:{id:reserved.id,status:{in:['scheduled','pending']}},data:{status:'in_progress',executorId:enteredBy,version:{increment:1}}})
            if (!claim.count) throw createHttpError(409, '停车项目状态已变更')
          } else {
            const active = await tx.handoffProject.findFirst({where:{code,currentVersion:version,active:true,revisions:{some:{version,trigger:'parking_entry',unit:'day'}}},select:{code:true}})
            if (!active) throw createHttpError(409, '请选择已启用的日价停车项目')
            const max = await tx.handoffServiceLine.aggregate({where:{serviceOrderId,projectCode:code},_max:{occurrence:true}})
            const line = await tx.handoffServiceLine.create({data:{serviceOrderId,storeId,projectCode:code,projectVersion:version,occurrence:(max._max.occurrence ?? 0)+1,status:'in_progress',executorId:enteredBy},select:{id:true}})
            parkingLineId = line.id
          }
        }
        await tx.handoffServiceLine.updateMany({
          where:{serviceOrderId,storeId,status:{in:['scheduled','pending']},revision:{trigger:'parking_entry'}},
          data:{status:'cancelled',version:{increment:1}}
        })
        return tx.handoffParkingInterval.create({data:{serviceOrderId,storeId,parkingLineId,openPlate:plate,enteredAt:now,enteredBy,entryKey:body.requestKey},include:details})
      })
      return success(project(row, false))
    } catch (error) {
      if ((error as {code?:string}).code === 'P2002') throw createHttpError(409, '车辆已有入场记录，请刷新核对')
      throw error
    }
  })
  app.post(base + '/parking/:id/exit', opts, async req => {
    const storeId = (await scope(req, true)).storeId!
    const id = params.parse(req.params).id
    const body = exitBody.parse(req.body)
    const row = await app.prisma.$transaction(tx => closeHandoffParking(tx, id, {
      storeId, actorId:req.user.sub, requestKey:body.requestKey, reason:body.reason, exitedAt:new Date()
    }))
    return success(project(row, false))
  })
}
