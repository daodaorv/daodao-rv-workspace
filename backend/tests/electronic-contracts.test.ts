import { mkdtemp,writeFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { contractHash } from '../src/services/electronic-contract-service.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { contractTemplates, templateFields } from '../src/services/contract-templates.js'
import { sendContract } from '../src/services/electronic-contract-service.js'
import type { JunziqianClient } from '../src/services/junziqian-client.js'
import * as templateRegistry from '../src/services/contract-template-registry.js'
let app: Awaited<ReturnType<typeof createApp>>, ownerId: string, adminId: string, storeId: string, adminToken: string, ownerToken: string
const ids: string[] = []
let assetId:string,assetDir:string
const pdfBytes=Buffer.from('%PDF-1.4 test')
beforeAll(async () => { app=await createApp(); assetDir=await mkdtemp(path.join(tmpdir(),'pdf-contract-test-'));const filePath=path.join(assetDir,'template.pdf');await writeFile(filePath,pdfBytes);assetId=(await prisma.fileAsset.create({data:{kind:'contract-template-private',url:'',path:filePath,filename:'template.pdf',mimeType:'application/pdf',size:pdfBytes.length}})).id; for(const phone of ['13900000000','13800000000']){const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}});const account=await prisma.account.findUniqueOrThrow({where:{phone}});if(phone==='13900000000'){adminId=account.id;adminToken=login.json().data.token}else{ownerId=account.id;ownerToken=login.json().data.token}} const vehicle=await prisma.vehicle.findFirstOrThrow();storeId=vehicle.storeId })
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks()})
afterAll(async()=>{await prisma.electronicContractEvent.deleteMany({where:{contractId:{in:ids}}});await prisma.electronicContract.deleteMany({where:{id:{in:ids}}});await prisma.fileAsset.delete({where:{id:assetId}});await rm(assetDir,{recursive:true,force:true});await app.close()})
async function fixture(status='draft'){const row=await prisma.electronicContract.create({data:{businessType:'rental',businessId:'TEST-JZQ-'+crypto.randomUUID(),accountId:ownerId,storeId,templateId:'rental-pdf-v1',version:1,title:'测试PDF合同',html:JSON.stringify({format:'pdf',fileAssetId:assetId,fileHash:contractHash(pdfBytes),templateVersion:1,templateNo:'TPL-1',templateParams:{orderNo:'TEST-1'}}),contentHash:'test',status,signers:[{accountId:ownerId,identityType:1,fullName:'测试',identityCard:'TEST-ID',mobile:'13800000000',searchKey:'承租方签署处'}],createdBy:adminId}});ids.push(row.id);return row}
describe('电子合同 PDF 模板流程',()=>{
 it('待授权委托可以创建授权协议，草稿合同不使委托自动生效',async()=>{
  const vehicle=await prisma.vehicle.findFirstOrThrow({where:{storeId}})
  const mandate=await prisma.consignmentMandate.create({data:{ownerAccountId:ownerId,storeId,vehicleId:vehicle.id,status:'pending_authorization',evaluation:{},authorization:{},settlement:{}}})
  vi.spyOn(templateRegistry,'readPdfTemplates').mockResolvedValue([{id:'consignment-pdf-v1',title:'测试寄售协议',businessType:'consignment',version:1,fileAssetId:assetId,fileHash:contractHash(pdfBytes),status:'published',providerTemplateNo:'TEST-CONSIGNMENT',updatedAt:new Date().toISOString()}])
  try{
   const response=await app.inject({method:'POST',url:'/api/admin/v1/electronic-contracts',headers:{authorization:`Bearer ${adminToken}`},payload:{businessType:'consignment',businessId:mandate.id,templateId:'consignment-pdf-v1',version:1,templateVersion:1,fields:{},signers:[{accountId:ownerId,fullName:'测试车主',identityType:1,identityCard:'TEST-OWNER-ID',mobile:'13800000000',searchKey:'委托人签署处'},{accountId:adminId,fullName:'测试企业',identityType:11,identityCard:'TEST-ENTERPRISE-ID',email:'test@example.test',searchKey:'运营方签署处'}]}})
   expect(response.statusCode,response.body).toBe(200)
   ids.push(response.json().data.id)
   expect(response.json().data.status).toBe('draft')
   expect((await prisma.consignmentMandate.findUniqueOrThrow({where:{id:mandate.id}})).status).toBe('pending_authorization')
  }finally{await prisma.consignmentMandate.delete({where:{id:mandate.id}})}
 })
 it('模板仅声明 PDF 和订单自动带入字段',()=>{expect(contractTemplates.every(t=>t.format==='pdf')).toBe(true);const t=contractTemplates.find(t=>t.id==='rental-pdf-v1');expect(templateFields(t)).toEqual(['orderNo','tenantName','tenantIdentity','vehiclePlateNumber','rentalPeriod'])})
 it('模板列表和PDF详情权限正确',async()=>{const row=await fixture();expect((await app.inject({url:'/api/admin/v1/electronic-contracts/templates',headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(200);expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${ownerToken}`}})).json().data.format).toBe('pdf');expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(404)})
 it('并发PDF发起只调用供应商一次',async()=>{vi.stubEnv('JUNZIQIAN_SIGNING_ENABLED','true');vi.stubEnv('JUNZIQIAN_CALLBACK_URL','https://callback.example.test');const row=await fixture();const createPdfTemplateContract=vi.fn().mockRejectedValue(new Error('timeout'));const client={createPdfTemplateContract} as unknown as JunziqianClient;await Promise.allSettled([sendContract(prisma,row.id,client),sendContract(prisma,row.id,client)]);expect(createPdfTemplateContract).toHaveBeenCalledTimes(1);expect((await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).status).toBe('uncertain')})
})
