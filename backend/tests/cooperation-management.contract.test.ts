import { randomUUID } from 'node:crypto'
import { afterAll,beforeAll,describe,expect,it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { resolveResourceAttribution } from '../src/services/cooperation-attribution-service.js'
import { resolveDistributionChannel } from '../src/services/distribution-channel-service.js'
let app:Awaited<ReturnType<typeof createApp>>,admin='',customer='',partnerId='',allStoresPartnerId=''
const prefix='TEST-COOP-'+randomUUID(),rules:string[]=[],quotes:string[]=[]
const bindingIds:string[]=[]
let originalVehicleSource: { id: string; sourceType: string; sourceOwnerId: string | null } | null = null
const previous=process.env.COOPERATION_MANAGEMENT_ENABLED
const headers=()=>({authorization:'Bearer '+admin})
const partner={name:prefix,entityType:'company',entityName:'测试结算主体',contactName:'测试经办人',contactPhone:'13800000000',storeIds:['store_hz_001'],remark:'隔离测试'}
beforeAll(async()=>{process.env.COOPERATION_MANAGEMENT_ENABLED='true';app=await createApp();for(const phone of ['13900000000','13800000000']){const result=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}});expect(result.statusCode).toBe(200);if(phone==='13900000000')admin=result.json().data.token;else customer=result.json().data.token}})
afterAll(async()=>{
  if (originalVehicleSource) {
    const { id, ...data } = originalVehicleSource
    await prisma.vehicle.update({ where: { id }, data })
  }
  if(previous===undefined)delete process.env.COOPERATION_MANAGEMENT_ENABLED;else process.env.COOPERATION_MANAGEMENT_ENABLED=previous
  await prisma.adminAuditLog.deleteMany({where:{targetId:{in:[partnerId,...rules].filter(Boolean)}}})
  if (quotes.length) await prisma.cooperationPartnerServiceQuote.deleteMany({where:{id:{in:quotes}}})
  await prisma.cooperationServiceOrder.deleteMany({where:{partnerId}})
  await prisma.cooperationPartnerServiceCapability.deleteMany({where:{partnerId}})
  await prisma.cooperationBusinessRule.deleteMany({where:{id:{in:rules}}})
  if(partnerId) await prisma.distributionChannelCode.deleteMany({where:{partnerId}})
  if(partnerId){await prisma.cooperationResourceBinding.deleteMany({where:{partnerId}});await prisma.cooperationPartnerRole.deleteMany({where:{partnerId}});await prisma.cooperationSettlementAccount.deleteMany({where:{partnerId}});await prisma.cooperationPartnerStore.deleteMany({where:{partnerId}});await prisma.cooperationPartner.delete({where:{id:partnerId}})}
  if(allStoresPartnerId){await prisma.distributionChannelCode.deleteMany({where:{partnerId:allStoresPartnerId}});await prisma.adminAuditLog.deleteMany({where:{targetId:allStoresPartnerId}});await prisma.cooperationPartner.delete({where:{id:allStoresPartnerId}})}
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
    const {storeIds: _storeIds,...partnerWithoutStores}=partner
    const allStores=await app.inject({method:'POST',url,headers:headers(),payload:{...partnerWithoutStores,name:prefix+'-all-stores',storeScopeMode:'all_stores',requestId:randomUUID()}})
    expect(allStores.statusCode,allStores.body).toBe(200)
    allStoresPartnerId=allStores.json().data.id
    expect(allStores.json().data).toMatchObject({storeScopeMode:'all_stores',storeIds:[]})
    const allStoresUpdated=await app.inject({method:'PUT',url:url+'/'+allStoresPartnerId,headers:headers(),payload:{...partnerWithoutStores,name:prefix+'-all-stores',storeScopeMode:'all_stores',storeIds:[],expectedVersion:1}})
    expect(allStoresUpdated.statusCode,allStoresUpdated.body).toBe(200)
    expect(allStoresUpdated.json().data).toMatchObject({storeScopeMode:'all_stores',storeIds:[],version:2})
    const deletable=await app.inject({method:'POST',url,headers:headers(),payload:{...partnerWithoutStores,name:prefix+'-deletable',storeScopeMode:'all_stores',requestId:randomUUID()}})
    expect(deletable.statusCode,deletable.body).toBe(200)
    const deletableId=deletable.json().data.id as string
    const deleted=await app.inject({method:'DELETE',url:url+'/'+deletableId,headers:headers()})
    expect(deleted.statusCode,deleted.body).toBe(200)
    expect((await app.inject({method:'GET',url:url+'/'+deletableId+'/profile',headers:headers()})).statusCode).toBe(404)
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
    expect((await app.inject({method:'DELETE',url:url+'/'+partnerId,headers:headers()})).statusCode).toBe(409)
    const customerAccount=await prisma.account.findUniqueOrThrow({where:{phone:'13800000000'},select:{id:true}})
    const customerHeaders = { authorization: 'Bearer ' + customer }
    const bindUrl=url+'/'+partnerId+'/account-bindings/batch'
    expect((await app.inject({method:'POST',url:bindUrl,headers:headers(),payload:{accountIds:['missing-account']}})).statusCode).toBe(400)
    const bound=await app.inject({method:'POST',url:bindUrl,headers:headers(),payload:{accountIds:[customerAccount.id]}})
    expect(bound.statusCode,bound.body).toBe(200)
    const settlementUrl=url+'/'+partnerId+'/settlement-accounts'
    const createdSettlement=await app.inject({method:'POST',url:settlementUrl,headers:headers(),payload:{accountType:'bank',accountName:'测试结算主体',accountNumber:'6222000012345678',bankName:'测试银行',isDefault:true}})
    expect(createdSettlement.statusCode,createdSettlement.body).toBe(200)
    expect(createdSettlement.json().data).toMatchObject({isDefault:true,accountNumber:'************5678'})
    const settlementId=createdSettlement.json().data.id as string
    const listedSettlements=await app.inject({method:'GET',url:settlementUrl,headers:headers()})
    expect(listedSettlements.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({id:settlementId,accountNumber:'************5678'})]))
    expect((await app.inject({method:'PUT',url:settlementUrl+'/'+settlementId,headers:headers(),payload:{accountType:'alipay',accountName:'测试结算主体二',accountNumber:'alipay-9988',bankName:'',isDefault:true}})).statusCode).toBe(400)
    const missingBank=await app.inject({method:'POST',url:settlementUrl,headers:headers(),payload:{accountType:'bank',accountName:'测试结算主体',accountNumber:'6222000012345678',isDefault:true}})
    expect(missingBank.statusCode,missingBank.body).toBe(400)
    expect(missingBank.body).toContain('请填写开户行')
    const updatedSettlement=await app.inject({method:'PUT',url:settlementUrl+'/'+settlementId,headers:headers(),payload:{accountType:'bank',accountName:'测试结算主体二',accountNumber:'622200009988',bankName:'测试开户行',isDefault:true}})
    expect(updatedSettlement.statusCode,updatedSettlement.body).toBe(200)
    expect(updatedSettlement.json().data).toMatchObject({accountType:'bank',accountNumber:'********9988'})
    expect((await app.inject({method:'DELETE',url:settlementUrl+'/'+settlementId,headers:headers()})).statusCode).toBe(200)
    expect((await app.inject({method:'GET',url:settlementUrl,headers:headers()})).json().data.items).not.toEqual(expect.arrayContaining([expect.objectContaining({id:settlementId})]))
    const profile=(await app.inject({method:'GET',url:url+'/'+partnerId+'/profile',headers:headers()})).json().data
    expect(profile.accountBindings).toEqual(expect.arrayContaining([expect.objectContaining({accountId:customerAccount.id,status:'active'})]))
    expect(profile).not.toHaveProperty('accountId')
    const partnerServiceRule = await app.inject({method:'POST',url:'/api/admin/v1/cooperation/rules',headers:headers(),payload:{name:prefix+'-partner-service',config:{businessType:'temporary',handoverPairCents:42000,parkingDayCents:1000,longStayRule:'calendar_boundary_eight_hours',revenueShare:[{partyId:'platform',basisPoints:10000}]}}})
    expect(partnerServiceRule.statusCode,partnerServiceRule.body).toBe(200)
    const partnerServiceRuleId = partnerServiceRule.json().data.id as string
    rules.push(partnerServiceRuleId)
    expect((await app.inject({method:'POST',url:'/api/admin/v1/cooperation/rules/'+partnerServiceRuleId+'/approve',headers:headers(),payload:{reason:'合作方自助服务规则核验通过'}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:'/api/admin/v1/cooperation/partners/'+partnerId+'/service-capabilities/batch',headers:headers(),payload:{items:[{serviceCode:'parking',storeScopeMode:'selected_stores'}]}})).statusCode).toBe(200)
    const quoteDraft = await app.inject({method:'POST',url:'/api/admin/v1/cooperation/partners/'+partnerId+'/service-quotes',headers:headers(),payload:{serviceCode:'parking',storeScopeMode:'selected_stores',storeIds:['store_hz_001'],priceCents:1000,pricingUnit:'per_day'}})
    expect(quoteDraft.statusCode,quoteDraft.body).toBe(200)
    const quoteId = quoteDraft.json().data.id as string; quotes.push(quoteId)
    expect((await app.inject({method:'POST',url:'/api/admin/v1/cooperation/partners/'+partnerId+'/service-quotes/'+quoteId+'/review',headers:headers(),payload:{decision:'approve',reason:'报价核验通过'}})).statusCode).toBe(200)
    const serviceRequestId = randomUUID()
    const servicePayload = { requestId: serviceRequestId, storeId: 'store_hz_001', quoteId, vehicleName: '自助测试车辆', licensePlate: '浙A12345', vehicleType: 'motorhome_c', contactName: '合作方联系人', contactPhone: '13800000000', services: ['parking'], expectedStartAt: '2026-09-20T10:00:00+08:00', expectedEndAt: null, remark: '合作方自助提交测试' }
    const partnerService = await app.inject({method:'POST',url:'/api/v1/cooperation/my-services',headers:customerHeaders,payload:servicePayload})
    expect(partnerService.statusCode,partnerService.body).toBe(200)
    expect(partnerService.json().data).toMatchObject({source:'partner',partnerId,createdById:customerAccount.id,status:'pending'})
    const repeatedPartnerService = await app.inject({method:'POST',url:'/api/v1/cooperation/my-services',headers:customerHeaders,payload:servicePayload})
    expect(repeatedPartnerService.statusCode).toBe(200)
    const tamperedPartnerService = await app.inject({method:'POST',url:'/api/v1/cooperation/my-services',headers:customerHeaders,payload:{...servicePayload,vehicleName:'篡改车辆'}})
    expect(tamperedPartnerService.statusCode).toBe(409)
    const ownServices = await app.inject({method:'GET',url:'/api/v1/cooperation/my-services?pageSize=50',headers:customerHeaders})
    expect(ownServices.statusCode).toBe(200)
    expect(ownServices.json().data.options.stores).toEqual(expect.arrayContaining([{ id: 'store_hz_001', name: expect.any(String) }]))
    expect(ownServices.json().data.options.quotes).toEqual(expect.arrayContaining([expect.objectContaining({ id: quoteId, status: 'approved' })]))
    expect(ownServices.json().data.items.some((item: { id: string }) => item.id === partnerService.json().data.id)).toBe(true)
    await prisma.cooperationServiceOrder.delete({where:{id:partnerService.json().data.id}})
    const earningsOrderId = 'binding-test-' + randomUUID()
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
      const unbindUrl=url+'/'+partnerId+'/account-bindings/'+bound.json().data[0].id
      expect((await app.inject({ method: 'DELETE', url: unbindUrl, headers: customerHeaders })).statusCode).toBe(403)
      expect((await app.inject({ method: 'DELETE', url: unbindUrl, headers: headers() })).statusCode).toBe(200)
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
    expect(list.json().data.items).toHaveLength(2)
  })
  it('不同业务规则不串价；分润主体及合计校验，版本只新增不覆盖',async()=>{
    const url='/api/admin/v1/cooperation/rules'
    const config={businessType:'managed',revenueShare:[{partyId:partnerId,basisPoints:6000},{partyId:'platform',basisPoints:4000}]}
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:{...config,revenueShare:[{partyId:partnerId,basisPoints:9000}]}}})).statusCode).toBe(400)
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config:{...config,revenueShare:[{partyId:'missing',basisPoints:10000}]}}})).statusCode).toBe(400)
    const first=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config}})
    expect(first.statusCode,first.body).toBe(200);const managedRuleId=first.json().data.id as string;rules.push(managedRuleId)
    expect((await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix,config}})).json().data.id).toBe(managedRuleId)
    const approved=await app.inject({method:'POST',url:url+'/'+managedRuleId+'/approve',headers:headers(),payload:{reason:'分润比例核实通过'}})
    expect(approved.statusCode,approved.body).toBe(200);expect(approved.json().data.status).toBe('approved')
    const second=await app.inject({method:'POST',url,headers:headers(),payload:{name:prefix+'-2',config}})
    expect(second.statusCode).toBe(200);rules.push(second.json().data.id)
    expect(second.json().data.version).toBe(first.json().data.version+1)
    expect((await prisma.cooperationBusinessRule.findUniqueOrThrow({where:{id:managedRuleId}})).config).toMatchObject(config)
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
  it('代理商身份独立登记，通用资源不能添加或停用车辆来源', async () => {
    const partnerUrl = '/api/admin/v1/cooperation/partners/' + partnerId
    const agency = await app.inject({ method: 'POST', url: partnerUrl + '/roles', headers: headers(), payload: { role: 'agency' } })
    expect(agency.statusCode, agency.body).toBe(200)
    expect(await prisma.cooperationPartnerRole.findUnique({ where: { partnerId_role: { partnerId, role: 'distributor' } } })).toBeNull()
    await prisma.cooperationPartnerRole.upsert({ where: { partnerId_role: { partnerId, role: 'vehicle_source' } }, create: { partnerId, role: 'vehicle_source' }, update: { status: 'active' } })
    const vehicle = await prisma.vehicle.findFirstOrThrow({ select: { id: true, sourceType: true, sourceOwnerId: true } })
    originalVehicleSource = vehicle
    const rejected = await app.inject({ method: 'POST', url: partnerUrl + '/resources', headers: headers(), payload: { resourceType: 'vehicle', resourceId: vehicle.id, relationRole: 'vehicle_source' } })
    expect(rejected.statusCode, rejected.body).toBe(400)
    expect(await prisma.cooperationResourceBinding.count({ where: { partnerId, resourceType: 'vehicle', resourceId: vehicle.id, relationRole: 'vehicle_source' } })).toBe(0)
    const binding = await prisma.cooperationResourceBinding.create({ data: { partnerId, resourceType: 'vehicle', resourceId: vehicle.id, relationRole: 'vehicle_source' } })
    try {
      const stopped = await app.inject({ method: 'DELETE', url: partnerUrl + '/resources/' + binding.id, headers: headers() })
      expect(stopped.statusCode, stopped.body).toBe(400)
      expect(await prisma.cooperationResourceBinding.findUnique({ where: { id: binding.id }, select: { status: true } })).toEqual({ status: 'active' })
      // 即使历史关系有错误，也不能把非当前来源方计入新订单。
      const attribution = await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', vehicle.id))
      expect(attribution.partners.some(item => item.partnerId === partnerId)).toBe(false)
    } finally {
      await prisma.cooperationResourceBinding.delete({ where: { id: binding.id } })
    }
  })
  it('资源关联校验有效期，过期/未生效/停用关系不进入新订单归因',async()=>{
    const partnerUrl='/api/admin/v1/cooperation/partners/'+partnerId
    expect((await app.inject({method:'POST',url:partnerUrl+'/roles',headers:headers(),payload:{role:'vehicle_source'}})).statusCode).toBe(200)
    const vehicle=await prisma.vehicle.findFirst({select:{id:true}})
    expect(vehicle).toBeTruthy()
    const resourceUrl=partnerUrl+'/resources'
    for (const relationRole of ['supplier','unknown_role']) {
      const rejected=await app.inject({method:'POST',url:resourceUrl,headers:headers(),payload:{resourceType:'vehicle',resourceId:vehicle!.id,relationRole,basisPoints:1000}})
      expect(rejected.statusCode,rejected.body).toBe(400)
    }
    for (const role of ['supplier','operator']) expect((await app.inject({method:'POST',url:partnerUrl+'/roles',headers:headers(),payload:{role}})).statusCode).toBe(200)
    const wrongResource=await app.inject({method:'POST',url:resourceUrl,headers:headers(),payload:{resourceType:'store',resourceId:'store_hz_001',relationRole:'vehicle_source',basisPoints:1000}})
    expect(wrongResource.statusCode,wrongResource.body).toBe(400)
    const invalid=await app.inject({method:'POST',url:resourceUrl,headers:headers(),payload:{resourceType:'vehicle',resourceId:vehicle!.id,relationRole:'vehicle_source',basisPoints:1000,effectiveFrom:'2026-10-02T00:00:00.000Z',effectiveTo:'2026-10-01T00:00:00.000Z'}})
    expect(invalid.statusCode,invalid.body).toBe(400)
    const future=await app.inject({method:'POST',url:resourceUrl,headers:headers(),payload:{resourceType:'vehicle',resourceId:vehicle!.id,relationRole:'supplier',basisPoints:1000,effectiveFrom:'2099-01-01T00:00:00.000Z',effectiveTo:null}})
    expect(future.statusCode,future.body).toBe(200);bindingIds.push(future.json().data.id)
    const expired=await prisma.cooperationResourceBinding.create({data:{partnerId,resourceType:'vehicle',resourceId:vehicle!.id,relationRole:'operator',basisPoints:1000,effectiveFrom:new Date('2020-01-01T00:00:00.000Z'),effectiveTo:new Date('2020-12-31T23:59:59.000Z')}})
    bindingIds.push(expired.id)
    // 来源由车辆库维护；直接准备有效来源 fixture，不通过已取消的通用资源写入口。
    await prisma.vehicle.update({ where: { id: vehicle!.id }, data: { sourceType: 'partner', sourceOwnerId: partnerId } })
    const active = await prisma.cooperationResourceBinding.create({ data: { partnerId, resourceType: 'vehicle', resourceId: vehicle!.id, relationRole: 'vehicle_source', basisPoints: 1000, effectiveFrom: new Date('2026-01-01T00:00:00.000+08:00') } })
    bindingIds.push(active.id)
    const termsUrl = resourceUrl + '/' + active.id + '/source-terms'
    const terms = { basisPoints: 1200, effectiveFrom: '2026-01-01T00:00:00.000Z', effectiveTo: null, reason: '核实车辆来源分成约定' }
    const changedTerms = await app.inject({ method: 'PATCH', url: termsUrl, headers: headers(), payload: terms })
    expect(changedTerms.statusCode, changedTerms.body).toBe(200)
    expect(changedTerms.json().data).toMatchObject({ id: active.id, partnerId, resourceId: vehicle!.id, basisPoints: 1200 })
    expect((await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', vehicle!.id))).partners).toEqual([{ partnerId, relationRole: 'vehicle_source', basisPoints: 1200, config: {} }])
    await prisma.vehicle.update({ where: { id: vehicle!.id }, data: { sourceType: 'self_operated', sourceOwnerId: null } })
    expect((await app.inject({ method: 'PATCH', url: termsUrl, headers: headers(), payload: { ...terms, basisPoints: 9999 } })).statusCode).toBe(409)
    expect(await prisma.cooperationResourceBinding.findUnique({ where: { id: active.id }, select: { basisPoints: true } })).toEqual({ basisPoints: 1200 })
    await prisma.vehicle.update({ where: { id: vehicle!.id }, data: { sourceType: 'partner', sourceOwnerId: partnerId } })
    expect((await app.inject({ method: 'PATCH', url: termsUrl, headers: headers(), payload: { ...terms, basisPoints: 1000 } })).statusCode).toBe(200)
    const beforeDisable=await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))
    expect(beforeDisable.partners).toEqual([{partnerId,relationRole:'vehicle_source',basisPoints:1000,config:{}}])
    expect(beforeDisable.partners).not.toEqual(expect.arrayContaining([{partnerId,relationRole:'supplier',basisPoints:1000,config:{}}]))
    expect(beforeDisable.partners).not.toEqual(expect.arrayContaining([{partnerId,relationRole:'operator',basisPoints:1000,config:{}}]))
    await prisma.cooperationPartner.update({where:{id:partnerId},data:{status:'paused'}})
    const paused=await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))
    expect(paused.partners.some(item=>item.partnerId===partnerId)).toBe(false)
    await prisma.cooperationPartner.update({where:{id:partnerId},data:{status:'active'}})
    const restored=await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))
    expect(restored.partners).toEqual(beforeDisable.partners)
    expect((await app.inject({method:'DELETE',url:partnerUrl+'/roles/vehicle_source',headers:headers()})).statusCode).toBe(200)
    const roleDisabled=await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))
    expect(roleDisabled.partners).toHaveLength(0)
    // 停用身份不删除关系或改写已经取出的冻结内容。
    expect(await prisma.cooperationResourceBinding.count({where:{id:active.id,status:'active'}})).toBe(1)
    expect(beforeDisable.partners).toEqual([{partnerId,relationRole:'vehicle_source',basisPoints:1000,config:{}}])
    expect((await app.inject({method:'POST',url:partnerUrl+'/roles',headers:headers(),payload:{role:'vehicle_source'}})).statusCode).toBe(200)
    expect((await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))).partners).toEqual(beforeDisable.partners)
    await prisma.cooperationResourceBinding.update({ where: { id: active.id }, data: { status: 'inactive' } })
    const afterDisable=await prisma.$transaction(tx=>resolveResourceAttribution(tx,'vehicle',vehicle!.id))
    expect(afterDisable.partners).toHaveLength(0)
    const channelUrl=partnerUrl+'/channel-codes'
    const channelPayload={code:prefix+'-channel',basisPoints:1250}
    expect((await app.inject({method:'POST',url:channelUrl,headers:headers(),payload:channelPayload})).statusCode).toBe(400)
    expect((await app.inject({method:'POST',url:partnerUrl+'/roles',headers:headers(),payload:{role:'distributor'}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:channelUrl,headers:headers(),payload:channelPayload})).statusCode).toBe(200)
    expect(await prisma.$transaction(tx=>resolveDistributionChannel(tx,channelPayload.code))).toMatchObject({partnerId,basisPoints:1250})
    expect((await app.inject({method:'DELETE',url:partnerUrl+'/roles/distributor',headers:headers()})).statusCode).toBe(200)
    expect(await prisma.$transaction(tx=>resolveDistributionChannel(tx,channelPayload.code))).toBeNull()
    expect((await app.inject({method:'POST',url:partnerUrl+'/roles',headers:headers(),payload:{role:'store'}})).statusCode).toBe(200)
    expect(await prisma.$transaction(tx=>resolveDistributionChannel(tx,channelPayload.code))).toMatchObject({partnerId,basisPoints:1250})
  })
  it('通用资源写入口禁止新建和停用车辆经营关系，来源条款入口独立保留', async () => {
    const binding = await prisma.cooperationResourceBinding.findFirstOrThrow({ where: { partnerId, resourceType: 'vehicle', relationRole: 'operator' } })
    const url = `/api/admin/v1/cooperation/partners/${partnerId}/resources`
    const created = await app.inject({ method: 'POST', url, headers: headers(), payload: { resourceType: 'vehicle', resourceId: binding.resourceId, relationRole: 'operator' } })
    expect(created.statusCode, created.body).toBe(400)
    const stopped = await app.inject({ method: 'DELETE', url: `${url}/${binding.id}`, headers: headers() })
    expect(stopped.statusCode, stopped.body).toBe(400)
    expect((await prisma.cooperationResourceBinding.findUniqueOrThrow({ where: { id: binding.id } })).status).toBe('active')
  })
})
