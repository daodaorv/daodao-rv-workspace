import { afterEach,describe,expect,it,vi } from 'vitest'
import { createOrderCooperationService, updatePartnerVehicleSourceTerms } from '../src/api/cooperation'
import { approveCooperationRule,changePartnerStatus,createCooperationRule,deletePartner,listCooperationRules,listPartners,savePartner,createCooperationService,fetchCooperationServiceOptions,changeCooperationServiceStatus } from '../src/api/cooperation'
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear()})
describe('合作业务PC接口',()=>{
  it('订单预约提交订单身份和目录服务，不伪造旧付款方或车辆来源',async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({code:0,data:{id:'s1'}})))
    vi.stubGlobal('fetch',fetch)
    const input={requestId:'request-1',orderId:'o1',orderType:'platform' as const,vehicleId:'v1',storeId:'s1',serviceCode:'parking',expectedStartAt:'2026-10-18T10:00:00+08:00',expectedEndAt:null,remark:'按订单预约'}
    await createOrderCooperationService(input)
    expect(fetch.mock.calls[0][0]).toContain('/admin/v1/cooperation/services')
    expect(fetch.mock.calls[0][1].method).toBe('POST')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(input)
  })
  it('来源分成PATCH编码主体与关联编号且仅提交四个允许字段',async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({code:0,data:{id:'binding-1'}})))
    vi.stubGlobal('fetch',fetch)
    const input={basisPoints:null,effectiveFrom:null,effectiveTo:null,reason:'双方确认',resourceId:'不得提交',relationRole:'不得提交'}
    await updatePartnerVehicleSourceTerms('p/1','b/1',input)
    expect(fetch.mock.calls[0][0]).toContain('/admin/v1/cooperation/partners/p%2F1/resources/b%2F1/source-terms')
    expect(fetch.mock.calls[0][1].method).toBe('PATCH')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({basisPoints:null,effectiveFrom:null,effectiveTo:null,reason:'双方确认'})
  })
  it('合作预约保留提交编号与付款方式，预计时间不转换成金额',async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({code:0,data:{id:'s1'}}),{status:200})))
    vi.stubGlobal('fetch',fetch)
    await createCooperationService({requestId:'stable-id',partnerId:'p1',quoteId:'q1',ruleId:'r1',storeId:'store1',externalOrderNo:'',vehicleName:'测试车',licensePlate:'浙A12345',vehicleType:'motorhome_c',contactName:'测试联系人',contactPhone:'13800000000',services:['parking'],expectedStartAt:'2026-09-18T10:00:00+08:00',expectedEndAt:null,payer:{kind:'other',name:'临时付款人'},remark:''})
    const body=JSON.parse(fetch.mock.calls[0]![1].body)
    expect(body).toMatchObject({requestId:'stable-id',expectedEndAt:null,payer:{kind:'other',name:'临时付款人'}})
    expect(body).not.toHaveProperty('amountCents');expect(body.payer).not.toHaveProperty('partnerId')
    await fetchCooperationServiceOptions('A&B');expect(fetch.mock.calls[1]![0]).toContain('keyword=A%26B')
    await changeCooperationServiceStatus('s/1',2,'withdrawn','合作方取消预约')
    expect(fetch.mock.calls[2]![0]).toContain('/services/s%2F1/status')
    expect(JSON.parse(fetch.mock.calls[2]![1].body)).toEqual({expectedVersion:2,status:'withdrawn',reason:'合作方取消预约'})
  })
  it('创建固定提交编号，编辑提交版本，错误响应不当作保存成功',async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({code:0,data:{id:'p1'}}),{status:200,headers:{'content-type':'application/json'}}))
    vi.stubGlobal('fetch',fetch)
    const input={name:'测试合作方',entityType:'company' as const,entityName:'测试主体',contactName:'张先生',contactPhone:'13800000000',storeIds:['s1'],remark:''}
    await savePartner(input,undefined,undefined,'fixed-request-id')
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({requestId:'fixed-request-id',storeIds:['s1']})
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({code:409,message:'版本冲突',data:null}),{status:409}))
    await expect(savePartner(input,'p/1',2)).rejects.toThrow('版本冲突')
    expect(fetch.mock.calls[1]![0]).toContain('/partners/p%2F1')
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toMatchObject({expectedVersion:2})
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).not.toHaveProperty('requestId')
  })
  it('列表筛选编码，状态及批准原因传至后端',async()=>{
    const fetch=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({code:0,data:{items:[],total:0}}),{status:200})))
    vi.stubGlobal('fetch',fetch)
    await listPartners('A&B',3);expect(fetch.mock.calls[0]![0]).toContain('keyword=A%26B&page=3')
    await changePartnerStatus('p1',4,'paused','协议待重新核验');expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({expectedVersion:4,status:'paused',reason:'协议待重新核验'})
    await listCooperationRules('consignment',2);expect(fetch.mock.calls[2]![0]).toContain('businessType=consignment&page=2')
    const config={businessType:'consignment',parkingWaived:true,payer:'consignor'}
    await createCooperationRule('寄售规则',config);expect(JSON.parse(fetch.mock.calls[3]![1].body)).toEqual({name:'寄售规则',config})
    await approveCooperationRule('r1','核实比例后批准');expect(JSON.parse(fetch.mock.calls[4]![1].body)).toEqual({reason:'核实比例后批准'})
  })
  it('删除合作方使用DELETE并编码主体编号',async()=>{
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({code:0,data:{deleted:true}}),{status:200}))
    vi.stubGlobal('fetch',fetch)
    await deletePartner('p/1')
    expect(fetch.mock.calls[0]![0]).toContain('/admin/v1/cooperation/partners/p%2F1')
    expect(fetch.mock.calls[0]![1].method).toBe('DELETE')
  })
})
