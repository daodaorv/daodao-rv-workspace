import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

export async function registerHandoffExtras(app: FastifyInstance) {
  const base = '/v1/handoff-services/orders/:id/extra-projects'
  const opts = { preHandler: [app.authenticate] }
  async function scoped(req: FastifyRequest) {
    const {dataScope} = await getAdminAuthorizationContext(app, req, 'handoff.orders.execute')
    if (dataScope.type !== 'store' || !dataScope.storeId) throw createHttpError(403, '请选择办理门店')
    const {id} = z.object({id:z.string().min(1).max(191)}).parse(req.params)
    const storeId = dataScope.storeId
    const line = await app.prisma.handoffServiceLine.findFirst({where:{serviceOrderId:id,storeId,status:{not:'cancelled'}},select:{id:true}})
    if (!line) throw createHttpError(404, '本店没有该服务单')
    return {id,storeId}
  }
  app.get(base, opts, async req => {
    await scoped(req)
    const projects = await app.prisma.handoffProject.findMany({where:{active:true},orderBy:{code:'asc'},select:{code:true,revisions:{orderBy:{version:'desc'},take:1,select:{name:true,trigger:true,version:true,storeCents:true}}}})
    return success(projects.flatMap(({code,revisions:[revision]}) => revision?.trigger === 'on_occurrence' ? [{code,...revision}] : []))
  })
  app.post(base, opts, async req => {
    const {id,storeId} = await scoped(req)
    const body = z.object({code:z.string().min(1).max(64),version:z.number().int().positive(),requestKey:z.string().min(16).max(100)}).strict().parse(req.body)
    const lineId = 'extra_'+createHash('sha256').update(JSON.stringify([id,storeId,req.user.sub,body.requestKey])).digest('hex')
    return success(await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx,'handoff-extra:'+id)
      await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${id} FOR UPDATE`
      const existing = await tx.handoffServiceLine.findUnique({where:{id:lineId}})
      if (existing) {
        if(existing.projectCode!==body.code || existing.projectVersion!==body.version) throw createHttpError(409,'请求编号已用于其他增项')
        return {id:lineId}
      }
      if(!await tx.handoffServiceLine.count({where:{serviceOrderId:id,storeId,status:{not:'cancelled'}}})) throw createHttpError(409,'本店委托已撤销')
      const project=await tx.handoffProject.findFirst({where:{code:body.code,active:true,currentVersion:body.version,revisions:{some:{version:body.version,trigger:'on_occurrence'}}},select:{code:true}})
      if(!project) throw createHttpError(409,'服务项目已变化，请重新选择')
      const last=await tx.handoffServiceLine.aggregate({where:{serviceOrderId:id,projectCode:body.code},_max:{occurrence:true}})
      return tx.handoffServiceLine.create({data:{id:lineId,serviceOrderId:id,storeId,projectCode:body.code,projectVersion:body.version,occurrence:(last._max.occurrence ?? 0)+1,status:'pending'},select:{id:true}})
    },{isolationLevel:'ReadCommitted'}))
  })
}
