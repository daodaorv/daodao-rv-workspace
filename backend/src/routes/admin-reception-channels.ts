import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma, ReceptionChannelAccount } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, ensurePlatformStaffPermission } from './admin-helpers.js'
import { channelSummary, openCredential, sealCredential, wechatCredentials } from '../services/reception-settings.js'
import { accessToken } from '../services/wechat-customer-channel.js'

const fields = z.object({
  channel: z.enum(['wechat','alipay','douyin']), appId: z.string().trim().min(1).max(100),
  environment: z.enum(['test','production']), displayName: z.string().trim().min(1).max(100),
  mode: z.enum(['native','inbox','workbench','phone']), hotline: z.string().trim().max(35).optional(),
  entryLabel: z.string().trim().min(1).max(40).optional(), unavailableText: z.string().trim().max(150).optional(),
  serviceHours: z.string().trim().max(100).optional(), platformProduct: z.string().trim().max(100).optional(),
  platformAccount: z.string().trim().max(100).optional(), reuseAppSecret: z.boolean().optional(),
  appSecret: z.string().trim().min(1).max(256).optional(), callbackToken: z.string().regex(/^[A-Za-z0-9]{3,32}$/, '回调令牌须为 3 至 32 位字母或数字').optional()
}).strict()
const versioned = z.object({version:z.number().int().positive()}).strict()
const changes = fields.partial().extend(versioned.shape)
const path = '/v1/reception-channels'

function input<S extends z.ZodTypeAny>(schema:S, body: unknown):z.infer<S> {
  const result = schema.safeParse(body)
  if (!result.success) throw createHttpError(400, '请核对渠道参数格式')
  return result.data
}

function protectedFields(id: string, data: Partial<z.infer<typeof fields>>) {
  const { appSecret, callbackToken, ...plain } = data
  return { ...plain, ...(appSecret ? { encryptedAppSecret: sealCredential(appSecret, id + ':secret') } : {}),
    ...(callbackToken ? { encryptedToken: sealCredential(callbackToken, id + ':token') } : {}) }
}

async function audit(tx:Prisma.TransactionClient, request:FastifyRequest, id:string, action:string, version:number, keys:string[] = []) {
  await tx.adminAuditLog.create({data:{module:'customer_service', action:'reception_channel.'+action, actorId:request.user.sub,
    actorPhone:request.user.phone, actorName:request.user.phone, targetType:'reception_channel', targetId:id, after:{version,fields:keys}}})
}

async function check(row:ReceptionChannelAccount) {
  if(row.mode === 'native') {
    if (row.channel !== 'wechat') throw createHttpError(409,'该平台的外部收发能力待确认')
    openCredential(row.encryptedToken, row.id + ':token')
    await accessToken(wechatCredentials(row))
  }
  if(row.mode === 'phone' && !/^[+\d][\d ()-]{4,34}$/.test(row.hotline)) throw createHttpError(400,'请填写有效客服电话')
  if(row.mode === 'workbench' && (!row.platformProduct || !row.platformAccount)) throw createHttpError(400,'请登记已开通的平台客服产品和接待账号')
}

export async function registerAdminReceptionChannels(app: FastifyInstance) {
  registerReceptionChannelHandlers(app, ensurePcAdminUser)
}

export function registerOpsReceptionChannels(app: FastifyInstance) {
  registerReceptionChannelHandlers(app, (request, action) => ensurePlatformStaffPermission(app, request, 'content.reception_channels.' + action))
}

function registerReceptionChannelHandlers(app: FastifyInstance, authorize: (request: FastifyRequest, action: 'view' | 'edit' | 'activate') => void | Promise<void>) {
  app.get(path, {preHandler:[app.authenticate]}, async req=>{
    await authorize(req, 'view')
    return success({items:(await app.prisma.receptionChannelAccount.findMany({orderBy:[{channel:'asc'},{createdAt:'asc'}]})).map(channelSummary)})
  })
  app.post(path, {preHandler:[app.authenticate]},async req=>{
    await authorize(req, 'edit')
    const data=input(fields,req.body)
    if(data.mode==='native' && data.channel!=='wechat') throw createHttpError(400,'此渠道尚未开通原生双向收发')
    const id=randomUUID()
    const row=await app.prisma.$transaction(async tx=>{
      const row=await tx.receptionChannelAccount.create({data:{...protectedFields(id,data), id} as Prisma.ReceptionChannelAccountUncheckedCreateInput})
      await audit(tx,req,id,'create',row.version,Object.keys(data))
      return row
    })
    return success(channelSummary(row))
  })
  app.post(path + '/:id/confirm-delivery', {preHandler:[app.authenticate]}, async req => {
    await authorize(req, 'edit')
    const { id } = req.params as { id: string }
    const { version, messageId } = input(versioned.extend({messageId:z.string().min(1).max(191)}), req.body)
    const row = await app.prisma.$transaction(async tx => {
      const message = await tx.conversationMessage.findFirst({where:{id:messageId, direction:'outbound', conversation:{channelAccountId:id}, OR:[{sendStatus:'sent'},{sendStatus:null,conversation:{replyMode:'inbox'}}]}})
      if (!message) throw createHttpError(400,'请选择该应用已受理的客服回复')
      const updated = await tx.receptionChannelAccount.updateMany({where:{id,version,lastOutboundAt:{not:null}},data:{deliveredAt:new Date(),version:{increment:1}}})
      if (!updated.count) throw createHttpError(409,'应用状态已变更，请刷新后重试')
      await tx.adminAuditLog.create({data:{module:'customer_service',action:'reception_channel.confirm_delivery',actorId:req.user.sub,actorPhone:req.user.phone,actorName:req.user.phone,targetType:'reception_channel',targetId:id,after:{messageId,version:version+1}}})
      return tx.receptionChannelAccount.findUniqueOrThrow({where:{id}})
    })
    return success(channelSummary(row))
  })
  for(const op of ['edit','verify','enable','disable'] as const) {
    app.route({method:op==='edit'?'PATCH':'POST',url:path+'/:id'+(op==='edit'?'':'/'+op),preHandler:[app.authenticate],handler:async req=>{
      await authorize(req, op === 'enable' || op === 'disable' ? 'activate' : 'edit')
      const id=(req.params as {id:string}).id
      const data=input(op==='edit'?changes:versioned,req.body) as z.infer<typeof changes>
      const row=await app.prisma.receptionChannelAccount.findUnique({where:{id}})
      if(!row) throw createHttpError(404,'渠道配置不存在')
      if(row.version!==data.version) throw createHttpError(409,'配置已更新，请刷新')
      let patch:Prisma.ReceptionChannelAccountUpdateManyMutationInput
      if(op==='edit'){
        if (row.enabled) throw createHttpError(409,'请由有启停权限的管理员先停用渠道，再修改配置')
        const {version: _version,...draft}=data
        if(draft.channel && draft.channel!==row.channel || draft.appId && draft.appId!==row.appId || draft.environment && draft.environment!==row.environment) throw createHttpError(409,'请为新的应用标识或环境另建配置')
        if((draft.mode??row.mode)==='native' && row.channel!=='wechat') throw createHttpError(400,'该渠道原生收发能力待确认')
        patch={...protectedFields(id,draft), enabled:false, verifiedAt:null, callbackVerifiedAt:null,deliveredAt:null,lastOutboundAt:null,lastInboundAt:null}
      } else if(op==='verify'){
        await check(row)
        patch={verifiedAt:new Date()}
      } else {
        if(op==='enable' && (!row.verifiedAt || row.mode==='native' && !row.callbackVerifiedAt)) throw createHttpError(409,'请先验证配置并完成原生回调挑战')
        patch={enabled:op==='enable'}
      }
      const updated=await app.prisma.$transaction(async tx=>{
        const result=await tx.receptionChannelAccount.updateMany({where:{id,version:data.version},data:{...patch,version:{increment:1}}})
        if(!result.count) throw createHttpError(409,'配置已更新，请刷新')
        const current=await tx.receptionChannelAccount.findUniqueOrThrow({where:{id}})
        await audit(tx,req,id,op,current.version,Object.keys(data))
        return current
      })
      return success(channelSummary(updated))
    }})
  }
}

