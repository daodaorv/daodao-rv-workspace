import { mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { success } from '../lib/response.js'
import { getAdminAuthorizationContext, createHttpError } from './admin-helpers.js'
import { contractTemplates } from '../services/contract-templates.js'
import { readPdfTemplates, mutatePdfTemplates, validatePublication } from '../services/contract-template-registry.js'
import { archiveRoot, contractHash } from '../services/electronic-contract-service.js'
const querySchema=z.object({id:z.string().min(1),version:z.coerce.number().int().min(1).max(10000)})
export async function registerContractTemplateRoutes(app:FastifyInstance) {
 const authorize=async(req:FastifyRequest)=>{const auth=await getAdminAuthorizationContext(app,req,'system.settings.manage');if(auth.dataScope.type!=='platform')throw createHttpError(403,'模板由平台管理员统一维护')}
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
 const directory=path.join(archiveRoot(),'templates');await mkdir(directory,{recursive:true})
 const filePath=path.join(directory,randomUUID()+'.pdf');await writeFile(filePath,bytes)
 const asset=await app.prisma.fileAsset.create({data:{kind:'contract-template-private',url:'',path:filePath,filename:part.filename,mimeType:'application/pdf',size:bytes.length,uploadedBy:req.user.sub}})
 const template={id:q.id,title:definition.title,businessType:definition.businessType,version:q.version,fileAssetId:asset.id,fileHash:contractHash(bytes),status:'draft' as const,providerTemplateNo:'',updatedAt:new Date().toISOString()}
 try { await mutatePdfTemplates(app.prisma,req.user.sub,rows=>{
 if(rows.some(t=>t.id===q.id&&t.version===q.version))throw createHttpError(409,'此版本已存在，请上传新版本；已有文件不可覆盖')
 return [...rows,template]
 })
 } catch(error){await app.prisma.fileAsset.delete({where:{id:asset.id}});await rm(filePath,{force:true});throw error}
 return success(template)
 })
 app.post('/v1/system/contract-templates/publish',options,async req=>{
 await authorize(req)
 const body=querySchema.extend({providerTemplateNo:z.string().trim().max(120).default(''),confirmed:z.literal(true)}).parse(req.body)
 const existing=(await readPdfTemplates(app.prisma)).find(t=>t.id===body.id&&t.version===body.version)
 if(!existing)throw createHttpError(404,'模板不存在')
 validatePublication(existing.businessType,body.providerTemplateNo,body.confirmed)
 const asset=await app.prisma.fileAsset.findUniqueOrThrow({where:{id:existing.fileAssetId}})
 if(contractHash(await readFile(asset.path))!==existing.fileHash)throw createHttpError(409,'PDF文件校验失败，请重新上传新版本')
 await mutatePdfTemplates(app.prisma,req.user.sub,rows=>rows.map(t=>{
 if(t.id!==body.id||t.version!==body.version)return t
 if(t.status==='published'){if(t.providerTemplateNo!==body.providerTemplateNo)throw createHttpError(409,'已发布版本不能改绑供应商模板');return t}
 return {...t,status:'published',providerTemplateNo:body.providerTemplateNo,publishedBy:req.user.sub,updatedAt:new Date().toISOString()}
 }))
 return success({published:true})
 })
 app.get('/v1/system/contract-templates/file',options,async(req,reply)=>{
 await authorize(req);const q=querySchema.parse(req.query)
 const t=(await readPdfTemplates(app.prisma)).find(t=>t.id===q.id&&t.version===q.version)
 if(!t)throw createHttpError(404,'模板不存在')
 const asset=await app.prisma.fileAsset.findUniqueOrThrow({where:{id:t.fileAssetId}}),bytes=await readFile(asset.path)
 if(t.fileHash&&contractHash(bytes)!==t.fileHash)throw createHttpError(409,'PDF校验失败')
 return reply.header('Cache-Control','private, no-store').type('application/pdf').send(bytes)
 })
}
