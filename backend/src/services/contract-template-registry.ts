import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { PrismaClient, Prisma } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'
import type { ContractTemplateDefinition } from './contract-templates.js'
export const pdfTemplateLock = 7192201
export interface PdfTemplateVersion { requiresReconfirmation?: boolean; id:string; title:string; businessType:string; version:number; fileAssetId:string; fileHash:string; status:'draft'|'published'; providerTemplateNo:string; updatedAt:string; publishedBy?:string; legalReviewReference?:string }
export const requiresRentalLegalReview = (type:string) => type === 'rental' || type === 'rental_incident'
export const canUsePublishedContractTemplate = (template: PdfTemplateVersion) =>
 template.status === 'published' && Boolean(template.providerTemplateNo.trim()) &&
 (!requiresRentalLegalReview(template.businessType) || Boolean(template.legalReviewReference?.trim()))
export function publishedVersions(templates: PdfTemplateVersion[], type: string) {
  return templates.filter(t => t.businessType === type && t.status === 'published').sort((a, b) => b.version - a.version)
}
export const isReadingAgreement=(type:string)=>['user_agreement','privacy_policy'].includes(type)
export function buildPdfParameters(definition:ContractTemplateDefinition, source:Record<string,string>) {
 return Object.fromEntries(definition.requiredFields.map(key=>{if(!source[key]?.trim())throw createHttpError(400,`业务资料缺少：${key}，请先完善订单或车辆资料`);return [key,source[key]]}))
}
export function validatePublication(type:string, providerTemplateNo:string, confirmed:boolean) {
 if(!confirmed)throw createHttpError(400,'请核对PDF内容、必要字段和签署位置')
 if(!isReadingAgreement(type)&&!providerTemplateNo.trim())throw createHttpError(400,'请填写君子签PDF模板编号')
}
export async function readPdfTemplates(db:PrismaClient|Prisma.TransactionClient):Promise<PdfTemplateVersion[]> {
 const row=await db.systemConfig.findUnique({where:{category:'contract_templates'}})
 const value=row?.value as {templates?:PdfTemplateVersion[]}|null
 return value?.templates??[]
}
export async function mutatePdfTemplates(db:PrismaClient, actor:string, change:(rows:PdfTemplateVersion[])=>PdfTemplateVersion[]) {
 return db.$transaction(async tx=>{
 await acquireTransactionLock(tx, pdfTemplateLock)
 const templates=change(await readPdfTemplates(tx))
 const value={templates} as unknown as Prisma.InputJsonValue
 await tx.systemConfig.upsert({where:{category:'contract_templates'},create:{category:'contract_templates',value,updatedById:actor},update:{value,updatedById:actor}})
 return templates
 })
}
