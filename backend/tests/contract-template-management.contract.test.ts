import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { beforeAll,afterAll,it,expect } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import type { Prisma } from '@prisma/client'
import { memoryOss } from './fixtures/oss-config-mock.js'
let app:Awaited<ReturnType<typeof createApp>>, token:string, customer:string, adminId:string
let previous:Prisma.JsonValue|null=null
const assets:string[]=[],contracts:string[]=[],orders:string[]=[]
const version=9220
beforeAll(async()=>{app=await createApp();previous=(await prisma.systemConfig.findUnique({where:{category:'contract_templates'}}))?.value??null
for(const phone of ['13900000000','13800000000']){const r=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}});if(phone==='13900000000'){token=r.json().data.token;adminId=(await prisma.account.findUniqueOrThrow({where:{phone}})).id}else customer=r.json().data.token}
})
afterAll(async()=>{await prisma.electronicContractEvent.deleteMany({where:{contractId:{in:contracts}}});await prisma.electronicContract.deleteMany({where:{id:{in:contracts}}});await prisma.order.deleteMany({where:{id:{in:orders}}});for(const id of assets){const a=await prisma.fileAsset.findUnique({where:{id}});if(a){if(a.objectKey)await memoryOss.delete(a.objectKey);await prisma.fileAsset.delete({where:{id}})}}if(previous)await prisma.systemConfig.update({where:{category:'contract_templates'},data:{value:previous as Prisma.InputJsonValue}});else await prisma.systemConfig.deleteMany({where:{category:'contract_templates'}});await app.close()})
const headers=()=>({authorization:`Bearer ${token}`})
async function upload(id:string,content='%PDF-1.4\n%%EOF',v=version){const boundary='pdf-boundary';return app.inject({method:'POST',url:`/api/admin/v1/system/contract-templates/upload?id=${id}&version=${v}`,headers:{...headers(),'content-type':`multipart/form-data; boundary=${boundary}`},payload:Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.pdf"\r\nContent-Type: application/pdf\r\n\r\n${content}\r\n--${boundary}--\r\n`)})}
it('拒绝未授权和伪PDF，发布不可改绑，创建引用发布版本并自动取字段',async()=>{
 expect((await app.inject({url:'/api/admin/v1/system/contract-templates',headers:{authorization:`Bearer ${customer}`}})).statusCode).toBe(403)
 expect((await upload('rental-pdf-v1','not a pdf')).statusCode).toBe(400)
 const uploaded=await upload('rental-pdf-v1');expect(uploaded.statusCode).toBe(200);assets.push(uploaded.json().data.fileAssetId)
 const again=await upload('rental-pdf-v1');if(again.statusCode===200)assets.push(again.json().data.fileAssetId);expect(again.statusCode).toBe(409)
 const publish=(providerTemplateNo:string,legalReviewReference?:string,id='rental-pdf-v1')=>app.inject({method:'POST',url:'/api/admin/v1/system/contract-templates/publish',headers:headers(),payload:{id,version,providerTemplateNo,confirmed:true,legalReviewReference}})
 expect((await publish('')).statusCode).toBe(400)
 expect((await publish('REMOTE-PDF-9220')).statusCode).toBe(400)
 expect((await publish('REMOTE-PDF-9220','  ')).statusCode).toBe(400)
 expect((await publish('REMOTE-PDF-9220','LEGAL-TEST-9220')).statusCode).toBe(200)
 expect((await publish('REMOTE-PDF-9220','LEGAL-TEST-9220')).statusCode).toBe(200)
 expect((await publish('REMOTE-PDF-9220','OTHER-REFERENCE')).statusCode).toBe(409)
 expect((await publish('CHANGED','LEGAL-TEST-9220')).statusCode).toBe(409)
 const listing=await app.inject({url:'/api/admin/v1/system/contract-templates',headers:headers()})
 expect(listing.json().data.templates).toContainEqual(expect.objectContaining({id:'rental-pdf-v1',version,status:'published',publishedBy:adminId,legalReviewReference:'LEGAL-TEST-9220'}))
 const v=await prisma.vehicle.findFirstOrThrow({where:{licensePlate:{not:null}}})
 const owner=await prisma.account.findUniqueOrThrow({where:{phone:'13800000000'}})
 const driverLicense = '330102199001011234'
 const lessorName = '深圳市叨叨网络科技有限公司'
 const lessorCreditCode = '91440300MA5GU5657U'
 const order=await prisma.order.create({data:{orderNo:'PDF-'+crypto.randomUUID(),accountId:owner.id,vehicleId:v.id,pickupStoreId:v.storeId,returnStoreId:v.storeId,pickupTime:new Date(),returnTime:new Date(Date.now()+86400000),status:'pending_payment',totalAmount:100,actualAmount:100,contactName:'测试承租人',contactPhone:owner.phone!,contactDriverLicense:driverLicense,driverLicenseSnapshot:{name:'测试承租人',licenseNo:driverLicense,verifiedAt:new Date().toISOString()},pricingSnapshot:{guarantees:{vehicleDepositCents:1000000,violationDepositCents:500000}}}});orders.push(order.id)
 const body={businessType:'rental',businessId:order.id,templateId:'rental-pdf-v1',templateVersion:version,version:1,fields:{tenantName:'伪造姓名',fuel:'90'},signers:[{accountId:owner.id,fullName:order.contactName,identityType:1,identityCard:driverLicense,mobile:owner.phone,searchKey:'承租方签署处'},{accountId:adminId,fullName:lessorName,identityType:12,identityCard:lessorCreditCode,email:'pdf@example.test',searchKey:'出租方签署处'}]}
 const create=()=>app.inject({method:'POST',url:'/api/admin/v1/electronic-contracts',headers:headers(),payload:body})
 const created=await create();expect(created.statusCode, created.body).toBe(200);contracts.push(created.json().data.id)
 const record=await prisma.electronicContract.findUniqueOrThrow({where:{id:contracts[0]}}),frozen=JSON.parse(record.html)
 const format=(value:Date)=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(value)
 expect(frozen.templateNo).toBe('REMOTE-PDF-9220');expect(frozen.templateVersion).toBe(version);expect(frozen.templateParams).toEqual({orderNo:order.orderNo,tenantName:order.contactName,tenantIdentity:driverLicense,lessorName,lessorCreditCode,payableAmount:'1.00',vehicleDepositAmount:'10000.00',violationDepositAmount:'5000.00',vehiclePlateNumber:v.licensePlate,rentalPeriod:`${format(order.pickupTime)} 至 ${format(order.returnTime)}（北京时间）`})
 expect((await create()).json().data.id).toBe(record.id)
 const file=await app.inject({url:`/api/admin/v1/system/contract-templates/file?id=rental-pdf-v1&version=${version}`,headers:headers()});expect(file.statusCode).toBe(200);expect(file.rawPayload.equals((await memoryOss.get((await prisma.fileAsset.findUniqueOrThrow({where:{id:assets[0]}})).objectKey!)).content)).toBe(true)
 body.templateVersion=version-1;expect((await create()).statusCode).toBe(409)
 const incident=await upload('rental-incident-pdf-v1');expect(incident.statusCode).toBe(200);assets.push(incident.json().data.fileAssetId)
 expect((await publish('REMOTE-INCIDENT',undefined,'rental-incident-pdf-v1')).statusCode).toBe(400)
 expect((await publish('REMOTE-INCIDENT','LEGAL-INCIDENT-TEST','rental-incident-pdf-v1')).statusCode).toBe(200)
})

it('阅读协议只公开已发布PDF，电子签模板禁止匿名访问',async()=>{
 const uploadResult=await upload('privacy-policy-pdf-v1');expect(uploadResult.statusCode).toBe(200);assets.push(uploadResult.json().data.fileAssetId)
 const response=await app.inject({method:'POST',url:'/api/admin/v1/system/contract-templates/publish',headers:headers(),payload:{id:'privacy-policy-pdf-v1',version,providerTemplateNo:'',confirmed:true}});expect(response.statusCode).toBe(200)
 const pdf=await app.inject({url:'/api/v1/agreements/privacy_policy/pdf'});expect(pdf.statusCode).toBe(200);expect(pdf.headers['content-type']).toContain('application/pdf')
 expect((await app.inject({url:'/api/v1/agreements/rental/pdf'})).statusCode).toBe(404)
})


it('已发布 PDF 不会把供应商通道标为可自动签署', async () => {
  vi.stubEnv('JUNZIQIAN_SIGNING_ENABLED', 'false')
  vi.stubEnv('JUNZIQIAN_CALLBACK_URL', 'https://callback.example.test')
  try {
    const url = '/api/admin/v1/system/contract-templates/readiness'
    expect((await app.inject({ url, headers: { authorization: `Bearer ${customer}` } })).statusCode).toBe(403)
    const result = await app.inject({ url, headers: headers() })
    expect(result.statusCode).toBe(200)
    expect(result.json().data).toMatchObject({
      signingEnabled: false, callbackConfigured: true, automaticSigning: false
    })
  } finally {
    vi.unstubAllEnvs()
  }
})
