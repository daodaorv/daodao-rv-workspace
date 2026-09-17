import { createHash } from 'node:crypto'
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
})
