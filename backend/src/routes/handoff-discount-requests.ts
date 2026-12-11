import type {FastifyInstance} from 'fastify'
import {z} from 'zod'
import {success} from '../lib/response.js'
import {acquireTransactionLock} from '../lib/transaction-lock.js'
import {createHttpError,getAdminAuthorizationContext} from './admin-helpers.js'

const params = z.object({id:z.string().min(1).max(191)})
const reason = z.string().trim().min(1).max(500)
export async function registerHandoffDiscountRequests(app:FastifyInstance) {
  const path = '/v1/handoff-services/lines/:id/discount-requests'
  const options = {preHandler:[app.authenticate]}
  app.get('/v1/handoff-services/discount-requests/pending',options,async req=>{
    const {dataScope}=await getAdminAuthorizationContext(app,req,'handoff.discount.review')
    if(dataScope.type!=='platform')throw createHttpError(403,'请在总部工作范围审核减免')
    const {page}=z.object({page:z.coerce.number().int().min(1).max(100000).default(1)}).strict().parse(req.query)
    const records=await app.prisma.handoffDiscountRequest.findMany({where:{status:'pending',applicantId:{not:req.user.sub}},orderBy:[{createdAt:'asc'},{id:'asc'}],skip:(page-1)*20,take:21,
      select:{id:true,discountBps:true,reason:true,line:{select:{store:{select:{name:true}},revision:{select:{name:true}},serviceOrder:{select:{externalOrderNo:true}}}}}})
    return success({items:records.slice(0,20),hasMore:records.length>20})
  })
  app.get(path,options,async req=>{
    const {dataScope} = await getAdminAuthorizationContext(app,req,'handoff.orders.view')
    const {id} = params.parse(req.params)
    const line = await app.prisma.handoffServiceLine.findUnique({where:{id},select:{storeId:true}})
    if (!line || (dataScope.type !== 'platform' && line.storeId !== dataScope.storeId)) throw createHttpError(404,'服务项目不存在')
    return success(await app.prisma.handoffDiscountRequest.findMany({where:{lineId:id},orderBy:[{createdAt:'desc'},{id:'desc'}]}))
  })
  app.post(path,options,async req=>{
    const {dataScope} = await getAdminAuthorizationContext(app,req,'handoff.discount.apply')
    if (dataScope.type !== 'store' || !dataScope.storeId) throw createHttpError(403,'请在执行门店提交申请')
    const {id:lineId} = params.parse(req.params)
    const input = z.object({requestKey:z.string().min(16).max(100),reason,discountBps:z.number().int().min(0).max(10000)}).strict().parse(req.body)
    const applicantId = req.user.sub
    return success(await app.prisma.$transaction(async tx=>{
      await acquireTransactionLock(tx,'handoff-discount-line:'+lineId)
      const line = await tx.handoffServiceLine.findUnique({where:{id:lineId},include:{serviceOrder:true}})
      if (!line || line.storeId !== dataScope.storeId) throw createHttpError(404,'服务项目不存在')
      const previous = await tx.handoffDiscountRequest.findUnique({where:{applicantId_requestKey:{applicantId,requestKey:input.requestKey}}})
      if (previous) {
        if (previous.lineId !== lineId || previous.reason !== input.reason || previous.discountBps !== input.discountBps) throw createHttpError(409,'请求编号已用于其他申请')
        return previous
      }
      if (line.serviceOrder.source !== 'external' || line.status === 'cancelled') throw createHttpError(409,'当前项目不可申请减免')
      if (await tx.handoffDiscountRequest.count({where:{lineId,status:'pending'}})) throw createHttpError(409,'已有待审减免申请')
      return tx.handoffDiscountRequest.create({data:{lineId,applicantId,...input}})
    }))
  })
  app.post('/v1/handoff-services/discount-requests/:id/decision',options,async req=>{
    const {id} = params.parse(req.params)
    const input = z.object({action:z.enum(['approve','reject','withdraw']),reason}).strict().parse(req.body)
    const withdraw = input.action === 'withdraw'
    const {dataScope} = await getAdminAuthorizationContext(app,req,withdraw?'handoff.discount.apply':'handoff.discount.review')
    const status = {approve:'approved',reject:'rejected',withdraw:'withdrawn'}[input.action]
    return success(await app.prisma.$transaction(async tx=>{
      const row = await tx.handoffDiscountRequest.findUnique({where:{id},include:{line:{select:{storeId:true}}}})
      if (!row) throw createHttpError(404,'申请不存在')
      if (withdraw ? dataScope.type !== 'store' || dataScope.storeId !== row.line.storeId || row.applicantId !== req.user.sub :
        dataScope.type !== 'platform' || row.applicantId === req.user.sub) throw createHttpError(403,'无权处理该申请')
      if (row.status === status && row.decidedBy === req.user.sub && row.decisionReason === input.reason) return {id,status}
      const updated = await tx.handoffDiscountRequest.updateMany({where:{id,status:'pending'},data:{status,decidedBy:req.user.sub,decisionReason:input.reason,decidedAt:new Date()}})
      if (!updated.count) throw createHttpError(409,'申请状态已变更')
      if (status === 'approved') await tx.handoffServiceLine.update({where:{id:row.lineId},data:{approvedDiscountBps:row.discountBps,version:{increment:1}}})
      return {id,status}
    }))
  })
}
