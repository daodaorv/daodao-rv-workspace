import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { resolveOssConfig } from '../services/oss-config-service.js'
import { success } from '../lib/response.js'
import { closeParkingAtPickup } from '../services/handoff-parking-exit.js'
import { releaseFinishedHandoffLock } from '../services/handoff-inventory-release.js'

const evidence = (id:string) => ({domain:'fulfillment', entityId:'handoff-'+id, purpose:'evidence', visibility:'private'} as const)
const bodySchema = z.object({version:z.number().int().positive(), note:z.string().trim().min(1).max(2000),
  signedReceiptId:z.string().min(1).max(191).optional(),assetIds:z.array(z.string().min(1).max(191)).min(1).max(20)}).strict()

export async function registerHandoffExecution(app:FastifyInstance) {
  const base='/v1/handoff-services/lines/:id'
  const options={preHandler:[app.authenticate]}
  async function editable(req:FastifyRequest) {
    const {dataScope}=await getAdminAuthorizationContext(app,req,'handoff.orders.execute')
    if (dataScope.type!=='store' || !dataScope.storeId) throw createHttpError(403,'请切换到实际办理门店')
    const {id}=z.object({id:z.string().min(1).max(191)}).parse(req.params)
    const line=await app.prisma.handoffServiceLine.findFirst({where:{id,storeId:dataScope.storeId},include:{revision:true,serviceOrder:true}})
    if (!line) throw createHttpError(404,'本店没有该服务项目')
    if (line.revision.trigger==='parking_entry') throw createHttpError(409,'请通过停车入出场办理')
    if (line.serviceOrder.source==='platform' && ['pickup','return'].includes(line.revision.trigger)) throw createHttpError(409,'请在租赁交还车记录完成签署')
    return line
  }
  app.post(base+'/start',options,async req=>{
    const line=await editable(req)
    const {version}=z.object({version:z.number().int().positive()}).strict().parse(req.body)
    if (line.status==='in_progress' && line.executorId===req.user.sub && line.version===version+1) return success({id:line.id,version:line.version})
    const changed=await app.prisma.handoffServiceLine.updateMany({where:{id:line.id,storeId:line.storeId,version,status:'pending'},data:{status:'in_progress',executorId:req.user.sub,version:{increment:1}}})
    if (!changed.count) throw createHttpError(409,'任务状态已变化，请刷新')
    return success({id:line.id,version:version+1})
  })
  app.post(base+'/evidence/upload',options,async req=>{
    const line=await editable(req)
    if (line.status!=='in_progress') throw createHttpError(409,'请先开始办理')
    const asset=await persistMultipartUpload(app,req,'handoff-evidence',{mediaOnly:true,maxBytes:50*1024*1024,mediaDescriptor:evidence(line.id)})
    return success({id:asset.id})
  })
  app.post(base+'/complete',options,async req=>{
    const line=await editable(req)
    const body=bodySchema.parse(req.body)
    const assets=[...new Set(body.assetIds)]
    const needsReceipt=line.serviceOrder.source==='external' && ['pickup','return'].includes(line.revision.trigger)
    if ((needsReceipt || body.signedReceiptId) && !assets.includes(body.signedReceiptId ?? '')) throw createHttpError(400,'请提交本次交接的签收单照片')
    const prefix=(await resolveOssConfig(app.prisma)).pathPrefix
    const actorId=req.user.sub
    return success(await app.prisma.$transaction(async tx=>{
      const changed=await tx.handoffServiceLine.updateMany({where:{id:line.id,storeId:line.storeId,status:'in_progress',version:body.version},
        data:{status:'completed',completedAt:new Date(),executorId:actorId,version:{increment:1}}})
      if (!changed.count) {
        const recorded=await tx.adminAuditLog.findFirst({where:{action:'handoff.line.complete',targetType:'handoff_line',targetId:line.id,actorId},select:{after:true}})
        const previous=recorded?.after
        if(previous && typeof previous==='object' && !Array.isArray(previous) && previous.requestVersion===body.version && previous.note===body.note && (previous.signedReceiptId ?? null)===(body.signedReceiptId ?? null) && JSON.stringify(previous.assetIds)===JSON.stringify(assets)) return {id:line.id,version:body.version+1}
        throw createHttpError(409,'任务已处理或版本已变化，请刷新')
      }
      const photos=await tx.fileAsset.findMany({where:{id:{in:assets},uploadedBy:actorId,storageProvider:'oss'},select:{id:true,mimeType:true,objectKey:true}})
      if (photos.length!==assets.length || photos.some(p=>!matchesMediaObjectKey(p.objectKey,evidence(line.id),prefix))) throw createHttpError(400,'请上传当前项目的现场凭证')
      if (body.signedReceiptId && !photos.some(p=>p.id===body.signedReceiptId && p.mimeType.startsWith('image/'))) throw createHttpError(400,'签收单凭证必须为图片')
      await tx.fileAssetReference.createMany({data:assets.map((assetId,sort)=>({assetId,sort,ownerType:'handoff_line',ownerId:line.id,field:'completion',purpose:'evidence',visibility:'private'}))})
      await tx.adminAuditLog.create({data:{module:'value-fees',action:'handoff.line.complete',actorId,targetType:'handoff_line',targetId:line.id,after:{requestVersion:body.version,note:body.note,signedReceiptId:body.signedReceiptId ?? null,assetIds:assets}}})
      if(line.revision.trigger==='pickup') await closeParkingAtPickup(tx,{plate:line.serviceOrder.vehiclePlate,storeId:line.storeId,actorId,taskId:line.id,at:new Date()})
      if(line.serviceOrder.source==='external') await releaseFinishedHandoffLock(tx,line.serviceOrderId)
      return {id:line.id,version:body.version+1}
    }))
  })
}
