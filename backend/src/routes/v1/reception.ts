import { hostingAllowsNewRental } from '../../services/hosting-rental-admission.js'
import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { createHttpError } from '../admin-helpers.js'
import { notifyInboundAttention } from '../../services/operator-attention.js'

const base = '/v1/reception'
const accountQuery = z.object({channelAccountId:z.string().min(1).max(100)})
const entryQuery = z.object({ channel:z.enum(['wechat','alipay','douyin']),appId:z.string().min(1).max(100),environment:z.enum(['test','production']) })
const messageBody = z.object({ requestId:z.string().min(8).max(100), content:z.string().trim().min(1).max(5000) }).strict()
const startBody = messageBody.extend({ ...accountQuery.shape, vehicleId:z.string().max(100).optional(),orderId:z.string().max(100).optional() })
const summary = {id:true,subject:true,status:true,source:true,replyMode:true,channelAccountId:true,businessContext:true,lastMessageAt:true,customerReadAt:true} as const
const messageFields = {id:true,direction:true,content:true,createdAt:true} as const
function customer(req:FastifyRequest) {
  if(req.user.userType!=='customer') throw createHttpError(403,'请使用客户账号')
  return req.user.sub
}
function parse<S extends z.ZodTypeAny>(schema:S,input:unknown):z.infer<S> {
  const r=schema.safeParse(input)
  if(!r.success) throw createHttpError(400,'咨询参数有误')
  return r.data
}

export async function registerCustomerReception(app:FastifyInstance) {
  app.get(base+'/entry',async req=>{
    const key=parse(entryQuery,req.query)
    const row=await app.prisma.receptionChannelAccount.findUnique({where:{channel_appId_environment:key}})
    if(!row) {
      const legacy = key.channel === 'wechat' && key.appId === process.env.WECHAT_CUSTOMER_APP_ID &&
        Boolean(process.env.WECHAT_CUSTOMER_CALLBACK_TOKEN && (process.env.WECHAT_CUSTOMER_APP_SECRET || process.env.WECHAT_MINIPROGRAM_APP_SECRET)) &&
        key.environment === (process.env.NODE_ENV === 'production' ? 'production' : 'test')
      return success({available:legacy,channelAccountId:null,mode:legacy?'native':null,entryLabel:'联系客服',hotline:'',serviceHours:'',unavailableText:'在线客服暂不可用'})
    }
    return success({available:row.enabled,channelAccountId:row.id,mode:row.mode,
      ...(row.enabled && row.channel === 'douyin' && row.mode === 'workbench' && row.platformProduct === 'douyin_im' ? {publicImId:row.platformAccount} : {}),
      ...(row.enabled && row.channel === 'alipay' && row.mode === 'workbench' ? {alipayContact:{tntInstId:row.platformAccount,scene:row.platformProduct}} : {}),
      entryLabel:row.entryLabel,hotline:row.hotline,serviceHours:row.serviceHours,unavailableText:row.unavailableText})
  })
  const auth={preHandler:[app.authenticate]}
  app.get(base+'/conversations',auth,async req=>{
    const accountId=customer(req)
    const {channelAccountId}=parse(accountQuery,req.query)
    const items=await app.prisma.conversation.findMany({where:{customerIdentity:{accountId},channelAccountId,replyMode:'inbox'},select:summary,orderBy:{lastMessageAt:'desc'}})
    const unread = items.length ? await app.prisma.conversationMessage.groupBy({by:['conversationId'], where:{direction:'outbound',OR:items.map(item=>({conversationId:item.id,...(item.customerReadAt ? {createdAt:{gt:item.customerReadAt}} : {})}))}, _count:{_all:true}}) : []
    const counts = new Map(unread.map(group=>[group.conversationId,group._count._all]))
    return success({items:items.map(item=>({...item,unreadCount:counts.get(item.id)??0}))})
  })
  app.get(base+'/conversations/:id',auth,async req=>{
    const accountId=customer(req), {id}=req.params as {id:string}
    return success(await app.prisma.$transaction(async tx=>{
      const where={id,replyMode:'inbox',customerIdentity:{accountId}}
      const result=await tx.conversation.findFirst({where,select:{...summary,messages:{select:messageFields,orderBy:[{createdAt:'asc'},{id:'asc'}]}}})
      if(!result) throw createHttpError(404,'咨询会话不存在')
      const readAt=result.messages.at(-1)?.createdAt
      if(readAt) await tx.conversation.updateMany({where:{id,OR:[{customerReadAt:null},{customerReadAt:{lt:readAt}}]},data:{customerReadAt:readAt}})
      return result
    }))
  })
  for(const start of [true,false]) {
    app.post(base+'/conversations'+(start?'':'/:id/messages'),auth,async req=>{
      const accountId=customer(req)
      const body=parse(start?startBody:messageBody,req.body) as z.infer<typeof startBody>
      const id=start?undefined:(req.params as {id:string}).id
      const result=await app.prisma.$transaction(async tx=>{
        await acquireTransactionLock(tx,'site-inbox:'+accountId)
        const key='site:'+createHash('sha256').update(JSON.stringify([accountId,id??body.channelAccountId,body.requestId])).digest('hex')
        const digest=createHash('sha256').update(JSON.stringify([body.content,body.orderId??null,body.vehicleId??null])).digest('hex')
        const duplicate=await tx.conversationMessage.findUnique({where:{externalMessageId:key},include:{conversation:{select:summary}}})
        if(duplicate){
          if((duplicate.metadata as {digest?:string})?.digest!==digest) throw createHttpError(409,'请求编号已用于其他消息')
          return {conversation:duplicate.conversation,notice:null}
        }
        if(id) await acquireTransactionLock(tx,'conversation:'+id)
        const previous=id?await tx.conversation.findFirst({where:{id,customerIdentity:{accountId},replyMode:'inbox'}}):null
        if(id && !previous) throw createHttpError(404,'咨询会话不存在')
        if(previous?.status==='closed') throw createHttpError(409,'会话已关闭，请重新发起咨询')
        const channel=await tx.receptionChannelAccount.findFirst({where:{id:previous?.channelAccountId??body.channelAccountId,mode:'inbox',enabled:true}})
        if(!channel) throw createHttpError(409,'站内咨询暂不可用')
        const order=body.orderId?await tx.order.findFirst({where:{id:body.orderId,accountId},select:{id:true,orderNo:true}}):null
        if(body.orderId && !order) throw createHttpError(404,'订单不存在')
        const vehicle=body.vehicleId?await tx.vehicle.findFirst({where:{id:body.vehicleId,...hostingAllowsNewRental, status:'available',businessForms:{array_contains:['rental']},brandModelProfile:{status:'active'}},select:{id:true}}):null
        if(body.vehicleId && !vehicle) throw createHttpError(404,'车辆暂不可咨询')
        const identity=await tx.customerIdentity.upsert({where:{channel_externalId:{channel:'site:'+channel.id,externalId:accountId}},
          create:{channel:'site:'+channel.id,externalId:accountId,accountId},update:{}})
        const context={vehicleId:vehicle?.id??null,orderId:order?.id??null}
        const open=previous??await tx.conversation.findFirst({where:{channelAccountId:channel.id,customerIdentityId:identity.id,replyMode:'inbox',status:'open',businessContext:{equals:context}},orderBy:{createdAt:'desc'}})
        if(!id && open) {
          await acquireTransactionLock(tx,'conversation:'+open.id)
          // The guarded update below arbitrates concurrent closure.
        }
        const conversation=open??await tx.conversation.create({data:{customerIdentityId:identity.id,source:channel.channel,replyMode:'inbox',
          channelAccountId:channel.id,linkedOrderId:order?.id,businessContext:context,subject:order?'订单咨询 '+order.orderNo:vehicle?'车辆咨询':'在线咨询'}})
        const now=new Date()
        const touched=await tx.conversation.updateMany({where:{id:conversation.id,status:'open'},data:{lastMessageAt:now}})
        if(!touched.count) throw createHttpError(409,'会话刚刚关闭，请重新发起咨询')
        const message=await tx.conversationMessage.create({data:{conversationId:conversation.id,externalMessageId:key,authorType:'customer',
          authorAccountId:accountId,direction:'inbound',content:body.content,metadata:{digest}}})
        await tx.receptionChannelAccount.update({where:{id:channel.id},data:{lastInboundAt:now}})
        return {conversation:await tx.conversation.findUniqueOrThrow({where:{id:conversation.id},select:summary}),
          notice:{channel:channel.channel,messageId:message.id,conversationId:conversation.id,customerIdentityId:identity.id,content:message.content,createdAt:message.createdAt}}
      })
      if(result.notice) void notifyInboundAttention(result.notice,app.log)
      return success(result.conversation)
    })
  }
}

