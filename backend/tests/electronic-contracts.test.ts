import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { contractTemplates, renderContract, templateFields } from '../src/services/contract-templates.js'
import { downloadContractFile, sendContract, syncContract } from '../src/services/electronic-contract-service.js'
import type { JunziqianClient } from '../src/services/junziqian-client.js'

let app: Awaited<ReturnType<typeof createApp>>, ownerId: string, adminId: string, storeId: string
let adminToken: string, ownerToken: string
const ids: string[] = []
beforeAll(async () => {
  app = await createApp()
  for (const phone of ['13900000000', '13800000000']) {
    const login = await app.inject({ method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'} })
    const account=await prisma.account.findUniqueOrThrow({where:{phone}})
    if(phone==='13900000000'){adminId=account.id;adminToken=login.json().data.token}else{ownerId=account.id;ownerToken=login.json().data.token}
  }
  storeId=(await prisma.store.findFirstOrThrow()).id
})
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})
afterAll(async()=>{
  await prisma.electronicContractEvent.deleteMany({where:{contractId:{in:ids}}})
  await prisma.electronicContract.deleteMany({where:{id:{in:ids}}})
  await app.close()
})
async function fixture(status='draft') {
  const row=await prisma.electronicContract.create({data:{businessType:'rental',businessId:'TEST-JZQ-'+crypto.randomUUID(),accountId:ownerId,storeId,templateId:'rental-v1',version:1,title:'测试合同',html:'<p>测试</p>',contentHash:'test',status,
    signers:[{accountId:ownerId,identityType:1,fullName:'测试',identityCard:'TEST-ID',mobile:'13800000000',searchKey:'承租方签署处'}],createdBy:adminId}})
  ids.push(row.id);return row
}
describe('电子合同持久化流程',()=>{
  it('批准模板完整保留、缺字段阻止生成、转义HTML',()=>{
    expect(contractTemplates).toHaveLength(5)
    for(const t of contractTemplates){
      expect(()=>renderContract(t.id,{})).toThrow('必填项')
      const fields=Object.fromEntries(templateFields(t.text).map(k=>[k,'<script>测试</script>']))
      const html=renderContract(t.id,fields).html
      expect(html).not.toContain('<script>');expect(html).toContain('&lt;script&gt;');expect(html).not.toContain('{{')
    }
  })
  it('管理员模板与列表可访问、匿名拒绝、客户不能访问他人合同',async()=>{
    const row=await fixture()
    expect((await app.inject({url:'/api/admin/v1/electronic-contracts/templates',headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(200)
    expect((await app.inject({url:'/api/v1/electronic-contracts'})).statusCode).toBe(401)
    expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${ownerToken}`}})).statusCode).toBe(200)
    expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(404)
    const list=await app.inject({url:'/api/v1/electronic-contracts',headers:{authorization:`Bearer ${ownerToken}`}})
    expect(list.body).not.toContain('identityCard');expect(list.body).not.toContain('archivePath')
  })
  it('并发发起只调用供应商一次，超时进入待核实不重试',async()=>{
    vi.stubEnv('JUNZIQIAN_SIGNING_ENABLED','true');vi.stubEnv('JUNZIQIAN_CALLBACK_URL','https://callback.example.test')
    const row=await fixture()
    const createHtmlContract=vi.fn().mockRejectedValue(new Error('timeout'))
    const client={createHtmlContract} as unknown as JunziqianClient
    await Promise.allSettled([sendContract(prisma,row.id,client),sendContract(prisma,row.id,client)])
    expect(createHtmlContract).toHaveBeenCalledTimes(1)
    expect((await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).status).toBe('uncertain')
    await sendContract(prisma,row.id,client);expect(createHtmlContract).toHaveBeenCalledTimes(1)
  })
  it('回调原文验签、持久化去重，单方已签不改变合同状态',async()=>{
    vi.stubEnv('JUNZIQIAN_APP_KEY','test-key');vi.stubEnv('JUNZIQIAN_APP_SECRET','test-secret')
    const row=await fixture('pending');const applyNo='APL'+row.id
    await prisma.electronicContract.update({where:{id:row.id},data:{applyNo}})
    const data=JSON.stringify({applyNo,signStatus:1})
    const fields={method:'sign.status',version:'1.0.0',timestamp:'1700000000000',data,appkey:'test-key',sign:''}
    fields.sign=createHash('sha1').update(`data${data}methodsign.statusversion1.0.0timestamp1700000000000appKeytest-keyappSecrettest-secret`).digest('hex')
    const post=async(payload:string)=>app.inject({method:'POST',url:'/api/integrations/junziqian/callback',headers:{'content-type':'application/x-www-form-urlencoded'},payload})
    expect((await post(new URLSearchParams(fields).toString())).json()).toEqual({success:true})
    await post(new URLSearchParams(fields).toString())
    expect(await prisma.electronicContractEvent.count({where:{contractId:row.id}})).toBe(1)
    expect((await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).status).toBe('pending')
    expect((await post(new URLSearchParams({...fields,sign:'0'.repeat(40)}).toString())).statusCode).toBe(401)
    expect((await post(new URLSearchParams(fields).toString()+'&data={}')).statusCode).toBe(400)
  })
  it('归档失败保留已保全事实，下一次可重试；不回退状态',async()=>{
    const row=await fixture('signed');await prisma.electronicContract.update({where:{id:row.id},data:{applyNo:'APL'+row.id}})
    const client={status:vi.fn().mockResolvedValue('preserved'),fileLink:vi.fn().mockRejectedValue(new Error('network'))} as unknown as JunziqianClient
    await syncContract(prisma,row.id,client)
    expect(await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).toMatchObject({status:'preserved',archiveStatus:'failed'})
    vi.mocked(client.status).mockResolvedValue('pending');await syncContract(prisma,row.id,client)
    expect((await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).status).toBe('preserved')
  })
  it('归档下载拒绝非批准域名、重定向、错误文件格式',async()=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('not pdf'))
    await expect(downloadContractFile('https://127.0.0.1/private','pdf',transport)).rejects.toThrow('域名')
    expect(transport).not.toHaveBeenCalled()
    await expect(downloadContractFile('https://s.junziqian.com/test','pdf',transport)).rejects.toThrow('格式')
    expect(transport.mock.calls[0]?.[1]?.redirect).toBe('error')
  })
  it('整单保全后归档PDF和证据包，下载校验哈希且拒绝其他账号',async()=>{
    const folder=await mkdtemp(path.join(tmpdir(),'jzq-archive-test-'))
    vi.stubEnv('CONTRACT_PRIVATE_DIR',folder)
    const row=await fixture('signed')
    await prisma.electronicContract.update({where:{id:row.id},data:{applyNo:'APL'+row.id}})
    vi.stubGlobal('fetch',vi.fn(async(url:URL)=>new Response(url.pathname.endsWith('.pdf')?'%PDF-1.7\nTest contract':'PK\u0003\u0004Test evidence')))
    const client={status:vi.fn().mockResolvedValue('preserved'),fileLink:vi.fn().mockResolvedValue('https://s.junziqian.com/test.pdf'),evidenceLink:vi.fn().mockResolvedValue('https://s.junziqian.com/test.zip')} as unknown as JunziqianClient
    try {
      await syncContract(prisma,row.id,client)
      const stored=await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})
      expect(stored).toMatchObject({status:'preserved',archiveStatus:'archived'})
      expect(stored.archiveHash).toHaveLength(64);expect(stored.evidenceHash).toHaveLength(64)
      const download=await app.inject({url:`/api/v1/electronic-contracts/${row.id}/file`,headers:{authorization:`Bearer ${ownerToken}`}})
      expect(download.statusCode).toBe(200);expect(download.body).toContain('%PDF-1.7')
      expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}/file`,headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(404)
      await prisma.electronicContract.update({where:{id:row.id},data:{archiveHash:'tampered'}})
      expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}/file`,headers:{authorization:`Bearer ${ownerToken}`}})).statusCode).toBe(409)
    } finally { await rm(folder,{recursive:true,force:true}) }
  })
  it('无业务记录不能创建合同，客户不能冒充现场员工读取合同',async()=>{
    const t=contractTemplates.find(t=>t.id==='rental-v1')!
    const result=await app.inject({method:'POST',url:'/api/admin/v1/electronic-contracts',headers:{authorization:`Bearer ${adminToken}`},payload:{
      businessType:'rental',businessId:'missing-business',templateId:t.id,version:1,fields:Object.fromEntries(templateFields(t.text).map(k=>[k,'测试'])),
      signers:[{accountId:ownerId,fullName:'测试客户',identityType:1,identityCard:'TEST-ID',mobile:'13800000000',searchKey:'承租方签署处'},
        {accountId:adminId,fullName:'测试企业',identityType:12,identityCard:'TEST-ORG',email:'test@example.com',searchKey:'出租方签署处'}]}})
    expect(result.statusCode).toBe(400)
    expect((await app.inject({url:'/api/ops/v1/tasks/missing/electronic-contracts',headers:{authorization:`Bearer ${ownerToken}`}})).statusCode).toBe(403)
  })
  it('真实租赁单冻结创建可幂等重试，修改同版返回409且业务金额不可覆盖',async()=>{
    const vehicle=await prisma.vehicle.findFirstOrThrow()
    const order=await prisma.order.create({data:{orderNo:'TEST-JZQ-'+crypto.randomUUID(),accountId:ownerId,vehicleId:vehicle.id,
      pickupStoreId:storeId,returnStoreId:storeId,pickupTime:new Date(),returnTime:new Date(Date.now()+86400000),status:'pending',
      totalAmount:12345,actualAmount:12345,contactName:'测试签约人',contactPhone:'13800000000',contactIdCard:'TEST-IDENTITY'}})
    await prisma.vehicle.update({where:{id:vehicle.id},data:{vin:vehicle.vin||'TESTVIN12345678901',licensePlate:vehicle.licensePlate||'测试车牌'}})
    const template=contractTemplates.find(t=>t.id==='rental-v1')!
    const payload={businessType:'rental',businessId:order.id,templateId:template.id,version:1,
      fields:{...Object.fromEntries(templateFields(template.text).map(k=>[k,'已核验测试约定'])),payableAmount:'999999'} as Record<string,string>,
      signers:[{accountId:ownerId,fullName:'测试签约人',identityType:1,identityCard:'TEST-IDENTITY',mobile:'13800000000',searchKey:'承租方签署处'},
        {accountId:adminId,fullName:'测试企业',identityType:12,identityCard:'TEST-ORG',email:'test@example.com',searchKey:'出租方签署处'}]}
    const post=()=>app.inject({method:'POST',url:'/api/admin/v1/electronic-contracts',headers:{authorization:`Bearer ${adminToken}`},payload})
    try {
      const first=await post();expect(first.statusCode).toBe(200)
      const id=first.json().data.id;ids.push(id)
      expect((await post()).json().data.id).toBe(id)
      const saved=await prisma.electronicContract.findUniqueOrThrow({where:{id}})
      expect(saved.html).toContain('123.45');expect(saved.html).not.toContain('999999')
      payload.fields={...payload.fields,lessorContact:'改变条款'}
      expect((await post()).statusCode).toBe(409)
    } finally {
      await prisma.order.delete({where:{id:order.id}})
      await prisma.vehicle.update({where:{id:vehicle.id},data:{vin:vehicle.vin,licensePlate:vehicle.licensePlate}})
    }
  })
})
