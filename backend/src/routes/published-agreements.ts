import { contractTemplates } from '../services/contract-templates.js'
import { success } from '../lib/response.js'
import type { FastifyInstance } from 'fastify'
import { readPdfTemplates,isReadingAgreement,publishedVersions } from '../services/contract-template-registry.js'
import { contractHash } from '../services/electronic-contract-service.js'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../services/oss-config-service.js'
import { readOssAssetContent } from '../services/media-asset-service.js'
import { createHttpError } from './admin-helpers.js'
export async function registerPublishedAgreementRoutes(app: FastifyInstance, consentRecordingEnabled: boolean) {
 app.get('/v1/agreements/published', async (_request, reply) => {
   reply.header('Cache-Control', 'no-store')
   const templates = await readPdfTemplates(app.prisma)
   const documents = contractTemplates.filter(t => isReadingAgreement(t.businessType)).map(({ businessType, title }) => {
     const version = publishedVersions(templates, businessType)[0]?.version ?? null
     return { businessType, title, version, pdfPath: version ? '/v1/agreements/' + businessType + '/pdf' : null }
   })
   return success({ consentRecordingEnabled, documents })
 })
 app.get('/v1/agreements/:type/pdf',async(req,reply)=>{
 const {type}=req.params as {type:string}
 if(!isReadingAgreement(type))throw createHttpError(404,'协议不存在')
 const template=publishedVersions(await readPdfTemplates(app.prisma), type)[0]
 if(!template)throw createHttpError(404,'协议PDF尚未发布，请联系平台')
 const asset=await app.prisma.fileAsset.findUniqueOrThrow({where:{id:template.fileAssetId}})
 if (asset.storageProvider !== 'oss' || !asset.objectKey) throw createHttpError(409, '协议文件尚未进入 OSS')
 const config=await resolveOssConfig(app.prisma), client=createOssClient(config)
 if (!client || !isOssConfigUsable(config)) throw createHttpError(503, 'OSS 当前不可用')
 const bytes=await readOssAssetContent({objectKey:asset.objectKey,storage:{get:async key=>client.get(key)}})
 if(contractHash(bytes)!==template.fileHash)throw createHttpError(409,'协议文件校验失败')
 return reply.header('Cache-Control','no-store').header('X-Agreement-Version',String(template.version)).type('application/pdf').send(bytes)
 })
}
