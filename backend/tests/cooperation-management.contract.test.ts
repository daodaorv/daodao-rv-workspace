import { randomUUID } from 'node:crypto'
import { afterAll,beforeAll,describe,expect,it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
let app:Awaited<ReturnType<typeof createApp>>,admin='',customer='',partnerId=''
const prefix='TEST-COOP-'+randomUUID(),rules:string[]=[]
const previous=process.env.COOPERATION_MANAGEMENT_ENABLED
const headers=()=>({authorization:'Bearer '+admin})
const partner={name:prefix,entityType:'company',entityName:'测试结算主体',contactName:'测试经办人',contactPhone:'13800000000',storeIds:['store_hz_001'],remark:'隔离测试'}
beforeAll(async()=>{process.env.COOPERATION_MANAGEMENT_ENABLED='true';app=await createApp();for(const phone of ['13900000000','13800000000']){const result=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}});expect(result.statusCode).toBe(200);if(phone==='13900000000')admin=result.json().data.token;else customer=result.json().data.token}})
afterAll(async()=>{
  if(previous===undefined)delete process.env.COOPERATION_MANAGEMENT_ENABLED;else process.env.COOPERATION_MANAGEMENT_ENABLED=previous
  await prisma.adminAuditLog.deleteMany({where:{targetId:{in:[partnerId,...rules].filter(Boolean)}}})
  await prisma.cooperationBusinessRule.deleteMany({where:{id:{in:rules}}})
  if(partnerId){await prisma.cooperationPartnerStore.deleteMany({where:{partnerId}});await prisma.cooperationPartner.delete({where:{id:partnerId}})}
  await app?.close();await prisma.$disconnect()
})
describe('合作方与收费分润规则正式持久化',()=>{
  it('关闭开关与客户身份不能管理合作方',async()=>{
    const url='/api/admin/v1/cooperation/partners'
    expect((await app.inject({method:'GET',url})).statusCode).toBe(401)
    expect((await app.inject({method:'GET',url,headers:{authorization:'Bearer '+customer}})).statusCode).toBe(403)
    delete process.env.COOPERATION_MANAGEMENT_ENABLED
    expect((await app.inject({method:'GET',url,headers:headers()})).statusCode).toBe(503)
    process.env.COOPERATION_MANAGEMENT_ENABLED='true'
  })
  it('验证门店并保存合作方，过期版本不能覆盖，禁止直接激活草稿',async()=>{
    const url='/api/admin/v1/cooperation/partners'
    const requestId=randomUUID()
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{...partner,requestId,storeIds:['missing']}})).statusCode).toBe(400)
    const created=await app.inject({method:'POST',url,headers:headers(),payload:{...partner,requestId}})
    expect(created.statusCode,created.body).toBe(200);partnerId=created.json().data.id
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{...partner,requestId}})).json().data.id).toBe(partnerId)
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{...partner,requestId,name:'其他主体名称'}})).statusCode).toBe(409)
    expect(created.json().data).toMatchObject({status:'draft',version:1,storeIds:['store_hz_001']})
    expect((await app.inject({method:'POST',url:url+'/'+partnerId+'/status',headers:headers(),payload:{expectedVersion:1,status:'active',reason:'不允许跳过审核'}})).statusCode).toBe(409)
    expect((await app.inject({method:'PUT',url:url+'/'+partnerId,headers:headers(),payload:{...partner,expectedVersion:1,remark:'已核对基础资料'}})).json().data.version).toBe(2)
    expect((await app.inject({method:'PUT',url:url+'/'+partnerId,headers:headers(),payload:{...partner,expectedVersion:1}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:url+'/'+partnerId+'/status',headers:headers(),payload:{expectedVersion:2,status:'pending',reason:'提交合作主体审核'}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:url+'/'+partnerId+'/status',headers:headers(),payload:{expectedVersion:3,status:'active',reason:'主体资料核实通过'}})).statusCode).toBe(200)
    const customerAccount=await prisma.account.findUniqueOrThrow({where:{phone:'13800000000'},select:{id:true}})
    const bindUrl=url+'/'+partnerId+'/account'
    expect((await app.inject({method:'POST',url:bindUrl,headers:headers(),payload:{accountId:'missing-account'}})).statusCode).toBe(400)
    const bound=await app.inject({method:'POST',url:bindUrl,headers:headers(),payload:{accountId:customerAccount.id}})
    expect(bound.statusCode,bound.body).toBe(200)
    expect((await app.inject({method:'GET',url:url+'/'+partnerId+'/profile',headers:headers()})).json().data.accountId).toBe(customerAccount.id)
    const earningsOrderId = 'binding-test-' + randomUUID()
    const customerHeaders = { authorization: 'Bearer ' + customer }
    try {
      await prisma.commissionAllocation.createMany({ data: [partnerId, 'other-' + randomUUID()].map(partyId => ({
        orderId: earningsOrderId, planId: 'binding-test-plan', planVersion: 1, partyId, partyRole: 'distributor',
        basisCents: 10000, basisPoints: 1000, amountCents: 1000, adjustmentCents: 100,
        feeSnapshot: { privateCostSnapshot: { supplierCost: 7777 } },
        planSnapshot: { participants: [{ partyId: 'other-party', amountCents: 7000 }] }
      })) })
      const readEarnings = () => app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings?pageSize=50', headers: customerHeaders })
      const earnings = await readEarnings()
      expect(earnings.statusCode, earnings.body).toBe(200)
      const ownItems = earnings.json().data.items.filter((item: { orderId: string }) => item.orderId === earningsOrderId)
      expect(ownItems).toHaveLength(1)
      expect(ownItems[0]).toMatchObject({ amountCents: 1000, adjustmentCents: 100, payableCents: 900 })
      for (const field of ['feeSnapshot', 'planSnapshot', 'privateCostSnapshot', 'basisCents', 'basisPoints', 'attributionSnapshot']) {
        expect(ownItems[0]).not.toHaveProperty(field)
      }
      expect((await app.inject({ method: 'POST', url: bindUrl, headers: customerHeaders, payload: { accountId: null } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: bindUrl, headers: headers(), payload: { accountId: null } })).statusCode).toBe(200)
      const unbound = await readEarnings()
      expect(unbound.statusCode).toBe(200)
      expect(unbound.json().data.items.some((item: { orderId: string }) => item.orderId === earningsOrderId)).toBe(false)
      expect(unbound.json().data.total).toBe(earnings.json().data.total - 1)
      expect(unbound.json().data.summary.payableCents).toBe(earnings.json().data.summary.payableCents - 900)
    } finally {
      await prisma.commissionAllocation.deleteMany({ where: { orderId: earningsOrderId } })
    }
    expect((await app.inject({method:'PUT',url:url+'/'+partnerId,headers:headers(),payload:{...partner,expectedVersion:4}})).statusCode).toBe(409)
    const list=await app.inject({method:'GET',url:url+'?keyword='+encodeURIComponent(prefix),headers:headers()})
    expect(list.json().data.items).toHaveLength(1)
  })
  it('不同业务规则不串价；分润主体及合计校验，版本只新增不覆盖',async()=>{
    const url='/api/admin/v1/cooperation/rules'
    const config={businessType:'managed',revenueShare:[{partyId:partnerId,basisPoints:6000},{partyId:'platform',basisPoints:4000}]}
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:{...config,revenueShare:[{partyId:partnerId,basisPoints:9000}]}}})).statusCode).toBe(400)
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:{...config,revenueShare:[{partyId:'missing',basisPoints:10000}]}}})).statusCode).toBe(400)
    const first=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config}})
    expect(first.statusCode,first.body).toBe(200);rules.push(first.json().data.id)
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config}})).json().data.id).toBe(rules[0])
    const approved=await app.inject({method:'POST',url:url+'/'+rules[0]+'/approve',headers:headers(),payload:{reason:'分润比例核实通过'}})
    expect(approved.statusCode,approved.body).toBe(200);expect(approved.json().data.status).toBe('approved')
    const second=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix+'-2',config}})
    expect(second.statusCode).toBe(200);rules.push(second.json().data.id)
    expect(second.json().data.version).toBe(first.json().data.version+1)
    expect((await prisma.cooperationBusinessRule.findUniqueOrThrow({where:{id:rules[0]}})).config).toMatchObject(config)
    const temporary={businessType:'temporary',handoverPairCents:42000,parkingDayCents:1500,longStayRule:'calendar_boundary_eight_hours',revenueShare:[{partyId:'platform',basisPoints:10000}]}
    const temporarySaved=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix+'-temporary',config:temporary}})
    expect(temporarySaved.statusCode,temporarySaved.body).toBe(200)
    expect(temporarySaved.json().data.config).toMatchObject(temporary)
    const consignment={businessType:'consignment',commission:{mode:'percentage',basisPoints:500},parkingWaived:true,waiverConditions:'有效寄售期间免停放费',payer:'consignor',revenueShare:[]}
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:{...consignment,parkingDayCents:1000}}})).statusCode).toBe(400)
    const saved=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:consignment}})
    expect(saved.statusCode,saved.body).toBe(200);rules.push(saved.json().data.id)
    expect(saved.json().data.config).toMatchObject(consignment)
  })
})
