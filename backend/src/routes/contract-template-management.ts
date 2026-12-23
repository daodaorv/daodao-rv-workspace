import { z } from 'zod'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { success } from '../lib/response.js'
import { getAdminAuthorizationContext, createHttpError, ensurePlatformStaffPermission } from './admin-helpers.js'
import { contractTemplates } from '../services/contract-templates.js'
import { readPdfTemplates, mutatePdfTemplates, isReadingAgreement, validatePublication, requiresRentalLegalReview } from '../services/contract-template-registry.js'
import { contractHash } from '../services/electronic-contract-service.js'
import { persistOssAsset } from '../services/media-asset-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
export function matchesContractTemplateKey(objectKey: string | null | undefined, templateId: string, version: number, pathPrefix = '') {
 return matchesMediaObjectKey(objectKey, { domain: 'contracts', entityId: `template-${templateId}-${version}`, purpose: 'template', visibility: 'private' }, pathPrefix)
}
const querySchema=z.object({id:z.string().min(1),version:z.coerce.number().int().min(1).max(10000)})
export async function registerContractTemplateRoutes(app:FastifyInstance, mobile = false) {
 const authorize=async(req:FastifyRequest)=>{if(mobile)return ensurePlatformStaffPermission(app,req,'system.settings.manage');const auth=await getAdminAuthorizationContext(app,req,'system.settings.manage');if(auth.dataScope.type!=='platform')throw createHttpError(403,'模板由平台管理员统一维护')}
 const options={preHandler:[app.authenticate]}
 app.get('/v1/system/contract-templates',options,async req=>{await authorize(req);return success({templates:await readPdfTemplates(app.prisma),definitions:contractTemplates})})
 app.get('/v1/system/contract-templates/readiness',options,async req=>{
 await authorize(req)
 return success({environment:process.env.JUNZIQIAN_ENVIRONMENT||'sandbox',signingEnabled:process.env.JUNZIQIAN_SIGNING_ENABLED==='true',callbackConfigured:/^https:\/\//.test(process.env.JUNZIQIAN_CALLBACK_URL||''),provider:'君子签',automaticSigning:false})
 })
 app.post('/v1/system/contract-templates/upload',options,async req=>{
 await authorize(req)
 const q=querySchema.parse(req.query), definition=contractTemplates.find(t=>t.id===q.id)
 if(!definition)throw createHttpError(400,'请选择已登记的业务模板')
 const part=await req.file({limits:{fileSize:15*1024*1024,files:1}})
 if(!part||part.mimetype!=='application/pdf')throw createHttpError(400,'仅支持PDF文件')
 const bytes=await part.toBuffer()
 if(part.file.truncated||bytes.subarray(0,5).toString()!=='%PDF-')throw createHttpError(400,'PDF内容无效或超过15MB')
 const ossConfig=await resolveOssConfig(app.prisma), client=createOssClient(ossConfig)
 if(!client||!isOssConfigUsable(ossConfig))throw createHttpError(503,'OSS 当前不可用，合同模板上传失败')
 const asset=await persistOssAsset({ descriptor:{domain:'contracts',entityId:`template-${q.id}-${q.version}`,purpose:'template',visibility:'private'}, filename:part.filename, mimeType:'application/pdf', buffer:bytes, kind:'contract-template-private', mediaBaseUrl:ossConfig.mediaBaseUrl, pathPrefix:ossConfig.pathPrefix, uploadedBy:req.user.sub, storage:{put:async(key,content,options)=>{await client.put(key,content,options)},delete:async key=>{await client.delete(key)}}, database:{create:async data=>{const row=await app.prisma.fileAsset.create({data});return {...data,id:row.id}}} })
 await app.prisma.fileAssetReference.create({data:{assetId:asset.id,ownerType:'contract_template',ownerId:`${q.id}:${q.version}`,field:'file',purpose:'template',sort:0,visibility:'private'}})
 const template={id:q.id,title:definition.title,businessType:definition.businessType,version:q.version,fileAssetId:asset.id,fileHash:contractHash(bytes),status:'draft' as const,providerTemplateNo:'',updatedAt:new Date().toISOString()}
 try { await mutatePdfTemplates(app.prisma,req.user.sub,rows=>{
 if(rows.some(t=>t.id===q.id&&t.version===q.version))throw createHttpError(409,'此版本已存在，请上传新版本；已有文件不可覆盖')
 return [...rows,template]
 })
 } catch(error){await app.prisma.fileAsset.delete({where:{id:asset.id}});try{await client.delete(asset.objectKey)}catch{/* best effort */}throw error}
 return success(template)
 })
 app.post('/v1/system/contract-templates/publish',options,async req=>{
 await authorize(req)
 const body=querySchema.extend({providerTemplateNo:z.string().trim().max(120).default(''),confirmed:z.literal(true),requiresReconfirmation:z.boolean().optional(),legalReviewReference:z.string().trim().min(1).max(120).optional()}).strict().parse(req.body)
 const existing=(await readPdfTemplates(app.prisma)).find(t=>t.id===body.id&&t.version===body.version)
 if(!existing)throw createHttpError(404,'模板不存在')
 const reading=isReadingAgreement(existing.businessType)
 if(!reading&&body.requiresReconfirmation!==undefined)throw createHttpError(400,'仅用户协议和隐私政策支持重新确认')
 const requiresReconfirmation=body.requiresReconfirmation??false
 validatePublication(existing.businessType,body.providerTemplateNo,body.confirmed)
 const requiresReview=requiresRentalLegalReview(existing.businessType)
 if(requiresReview&&!body.legalReviewReference)throw createHttpError(400,'请填写本版本的法务审定记录编号')
 const asset=await app.prisma.fileAsset.findUniqueOrThrow({where:{id:existing.fileAssetId}})
 if(asset.storageProvider!=='oss'||!asset.objectKey)throw createHttpError(409,'合同模板尚未进入 OSS')
 const ossConfig=await resolveOssConfig(app.prisma), client=createOssClient(ossConfig)
 if(!client||!isOssConfigUsable(ossConfig))throw createHttpError(503,'OSS 当前不可用')
 if(!matchesContractTemplateKey(asset.objectKey,body.id,body.version,ossConfig.pathPrefix))throw createHttpError(409,'合同模板目录校验失败')
 const result=await client.get(asset.objectKey), bytes=Buffer.isBuffer(result.content)?result.content:Buffer.from(result.content as Uint8Array)
 if(contractHash(bytes)!==existing.fileHash)throw createHttpError(409,'PDF文件校验失败，请重新上传新版本')
 await mutatePdfTemplates(app.prisma,req.user.sub,rows=>rows.map(t=>{
 if(t.id!==body.id||t.version!==body.version)return t
 if(t.status==='published'&&reading&&Boolean(t.requiresReconfirmation)!==requiresReconfirmation)throw createHttpError(409,'已发布版本不能修改重新确认标记')
 if(t.status==='draft'&&reading&&rows.some(row=>row.businessType===t.businessType&&row.status==='published'&&row.version>=t.version))throw createHttpError(409,'请发布高于当前协议的版本')
 if(t.status==='published'){if(t.providerTemplateNo!==body.providerTemplateNo||(requiresReview&&t.legalReviewReference!==body.legalReviewReference))throw createHttpError(409,'已发布版本不能修改供应商模板或法务审定记录');return t}
 return {...t,status:'published',...(reading?{requiresReconfirmation}:{}),providerTemplateNo:body.providerTemplateNo,...(requiresReview?{legalReviewReference:body.legalReviewReference}:{}),publishedBy:req.user.sub,updatedAt:new Date().toISOString()}
 }))
 return success({published:true})
 })
 app.get('/v1/system/contract-templates/file',options,async(req,reply)=>{
 await authorize(req);const q=querySchema.parse(req.query)
 const t=(await readPdfTemplates(app.prisma)).find(t=>t.id===q.id&&t.version===q.version)
 if(!t)throw createHttpError(404,'模板不存在')
 const asset=await app.prisma.fileAsset.findUniqueOrThrow({where:{id:t.fileAssetId}})
 if(asset.storageProvider!=='oss'||!asset.objectKey)throw createHttpError(409,'合同模板尚未进入 OSS')
 const ossConfig=await resolveOssConfig(app.prisma), client=createOssClient(ossConfig)
 if(!client||!isOssConfigUsable(ossConfig))throw createHttpError(503,'OSS 当前不可用')
 if(!matchesContractTemplateKey(asset.objectKey,q.id,q.version,ossConfig.pathPrefix))throw createHttpError(409,'合同模板目录校验失败')
 const result=await client.get(asset.objectKey), bytes=Buffer.isBuffer(result.content)?result.content:Buffer.from(result.content as Uint8Array)
 if(t.fileHash&&contractHash(bytes)!==t.fileHash)throw createHttpError(409,'PDF校验失败')
 return reply.header('Cache-Control','private, no-store').type('application/pdf').send(bytes)
 })
}
