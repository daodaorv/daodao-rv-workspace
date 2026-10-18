import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { acceptanceContentHash, emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'
import { acceptanceMediaKind, acceptancePaperKind } from '../src/services/acceptance-media.js'
import { financeMediaKind } from '../src/services/cooperation-finance-media.js'

const mark = 'TEST-PARK-' + randomUUID(), partnerId = mark + '-P', ruleId = mark + '-R', quoteId = mark + '-Q', handoverQuoteId = mark + '-HQ'
const testPlate = '浙A' + randomUUID().replaceAll('-', '').slice(0, 5).toUpperCase()
const previous = { cooperation: process.env.COOPERATION_MANAGEMENT_ENABLED, acceptance: process.env.UNIFIED_ACCEPTANCE_ENABLED }
let app: Awaited<ReturnType<typeof createApp>>, admin = '', ops = '', customer = '', serviceId = '', intakeId = '', exitId = '', entryRequestId = '', exitRequestId = ''
const services: string[] = []
let secondParkingServiceId = ''
let pairServiceId='',billId='',proofId='',reviewer='',reviewerId='',storeFinance='',storeFinanceId=''
const financeRole=mark+'-finance-role'
const financeApi='/api/admin/v1/finance/cooperation'
const financeBill=()=>financeApi+'/bills/'+billId
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64')
let intakeSign: { expectedVersion: number; contentHash: string; confirmed: boolean; strokes: Array<Array<{ x: number; y: number }>> }
const headers = (token = admin) => ({ authorization: 'Bearer ' + token })
const api = '/api/admin/v1/cooperation', opsApi = '/api/ops/v1/cooperation', userApi = '/api/v1/cooperation'
async function createService(selectedServices: string[] = ['parking']) {
  const response = await app.inject({ method: 'POST', url: api + '/services', headers: headers(), payload: { requestId: randomUUID(), orderType: 'external', externalOrderNo: `PARK-${randomUUID()}`, vehicleId: 'vehicle_001', partnerId, ruleId, quoteId: selectedServices.some(service => ['handover', 'pickup', 'return'].includes(service)) ? handoverQuoteId : quoteId, storeId: 'store_hz_001', vehicleName: '停车闭环测试房车', licensePlate: testPlate, vehicleType: 'motorhome_c', contactName: '测试联系人', contactPhone: '13800000000', services: selectedServices, expectedStartAt: '2026-10-02T15:00:00+08:00', expectedEndAt: '2026-10-16T09:00:00+08:00', payer: { kind: 'partner', partnerId } } })
  expect(response.statusCode, response.body).toBe(200)
  services.push(response.json().data.id)
  return response.json().data
}
const confirm = (id: string, extra = {}) => app.inject({ method: 'POST', url: api + '/services/' + id + '/confirm-parking', headers: headers(), payload: { expectedVersion: 1, signerPhone: '13800000000', assigneePhone: '13700000000', authorizationRef: '测试停车委托与签署授权档案柜A01', checkedAuthorization: true, ...extra } })
async function draftAndFreeze(taskId: string) {
  expect(taskId).not.toBe('')
  const content = emptyAcceptanceContent()
  content.mileage = 100; content.conclusion = 'normal'; content.checks.forEach(check => { check.result = 'normal' })
  for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard'] as const) {
    const asset = await prisma.fileAsset.create({ data: { kind: acceptanceMediaKind(taskId), path: 'isolated-test-no-file', url: '', filename: 'test.png', mimeType: 'image/png', size: 1 } })
    content.photos.push({ assetId: asset.id, position, remark: '' })
  }
  const path = '/api/ops/v1/tasks/' + taskId + '/acceptance'
  const saved = await app.inject({ method: 'PUT', url: path, headers: headers(ops), payload: { expectedVersion: 0, content } })
  expect(saved.statusCode, saved.body).toBe(200)
  const frozen = await app.inject({ method: 'POST', url: path + '/freeze', headers: headers(ops), payload: { expectedVersion: 1 } })
  expect(frozen.statusCode, frozen.body).toBe(200)
  return { expectedVersion: 1, contentHash: acceptanceContentHash(content), confirmed: true, strokes: [Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: (i % 3) / 3 }))] }
}
beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'; process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
  app = await createApp()
  for (const phone of ['13900000000', '13700000000', '13800000000']) {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    if (phone === '13900000000') admin = response.json().data.token
    else if (phone === '13700000000') ops = response.json().data.token
    else customer = response.json().data.token
  }
  const adminAccount=await prisma.account.findUniqueOrThrow({where:{phone:'13900000000'}})
  const reviewerAccount=await prisma.account.create({data:{phone:mark+'-reviewer',passwordHash:adminAccount.passwordHash,nickname:'隔离财务复核人员',userType:'pc_admin',roles:[{id:1,code:'pc_admin',name:'平台管理员',type:'admin'}]}})
  reviewerId=reviewerAccount.id;reviewer=app.jwt.sign({sub:reviewerId,phone:reviewerAccount.phone,userType:'pc_admin',roles:reviewerAccount.roles as any})
  await prisma.adminRolePermission.create({data:{roleCode:financeRole,roleName:'隔离门店财务',roleType:'admin',permissions:['cooperation.finance.view','cooperation.finance.manage','cooperation.finance.review']}})
  const otherStore=await prisma.store.findFirstOrThrow({where:{id:{not:'store_hz_001'}}})
  const storeAccount=await prisma.account.create({data:{phone:mark+'-store',passwordHash:adminAccount.passwordHash,nickname:'隔离异店财务',userType:'pc_admin',adminStoreId:otherStore.id,roles:[{id:99,code:financeRole,name:'隔离门店财务',type:'admin'}]}})
  storeFinanceId=storeAccount.id;storeFinance=app.jwt.sign({sub:storeFinanceId,phone:storeAccount.phone,userType:'pc_admin',roles:storeAccount.roles as any})
  await prisma.cooperationPartner.create({ data: { id: partnerId, partnerNo: partnerId, name: '停车测试合作方', entityType: 'company', entityName: '停车测试主体', contactName: '测试联系人', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test', stores: { create: { storeId: 'store_hz_001' } } } })
  await prisma.cooperationPartnerServiceCapability.createMany({ data: ['svc_parking', 'svc_handover'].map(serviceCatalogItemId => ({ partnerId, serviceCatalogItemId, storeScopeMode: 'selected_stores', configSnapshot: { storeIds: ['store_hz_001'] }, status: 'active' })) })
  await prisma.cooperationPartnerServiceQuote.create({ data: { id: handoverQuoteId, partnerId, serviceCatalogItemId: 'svc_handover', version: 1, storeScopeMode: 'selected_stores', storeIdsSnapshot: ['store_hz_001'], priceCents: 35000, pricingUnit: 'per_service', status: 'approved', reviewedAt: new Date(), createdById: 'test' } })
  const last = await prisma.cooperationBusinessRule.findFirst({ where: { businessType: 'temporary' }, orderBy: { version: 'desc' } })
  await prisma.cooperationBusinessRule.create({ data: { id: ruleId, version: (last?.version ?? 0) + 1, businessType: 'temporary', status: 'approved', name: '停车测试收费', createdById: 'test', config: { businessType: 'temporary', handoverPairCents: 35000, parkingDayCents: 1000, longStayRule: 'calendar_boundary_eight_hours', revenueShare: [] } } })
  await prisma.cooperationPartnerServiceQuote.create({ data: { id: quoteId, partnerId, serviceCatalogItemId: 'svc_parking', version: 1, storeScopeMode: 'selected_stores', storeIdsSnapshot: ['store_hz_001'], priceCents: 1000, pricingUnit: 'per_day', status: 'approved', reviewedAt: new Date(), createdById: 'test' } })
})
afterAll(async () => {
  for (const [name, value] of [['COOPERATION_MANAGEMENT_ENABLED', previous.cooperation], ['UNIFIED_ACCEPTANCE_ENABLED', previous.acceptance]]) { if (value === undefined) delete process.env[name!]; else process.env[name!] = value }
  const tasks = await prisma.fulfillmentTask.findMany({ where: { cooperationServiceId: { in: services } }, select: { id: true } })
  const taskIds = tasks.map(task => task.id)
  const bills=await prisma.cooperationBill.findMany({where:{serviceId:{in:services}}})
  const billIds=bills.map(b=>b.id)
  const media=await prisma.fileAsset.findMany({where:{kind:{in:billIds.map(financeMediaKind)}}})
  for(const asset of media)if(asset.objectKey)await memoryOss.delete(asset.objectKey).catch(()=>undefined)
  await prisma.fileAsset.deleteMany({where:{id:{in:media.map(a=>a.id)}}})
  await prisma.cooperationBillRequest.deleteMany({where:{billId:{in:billIds},sourceRequestId:{not:null}}})
  await prisma.cooperationBillRequest.deleteMany({where:{billId:{in:billIds}}})
  await prisma.cooperationBill.deleteMany({where:{id:{in:billIds}}})
  await prisma.adminAuditLog.deleteMany({where:{OR:[{targetId:{in:billIds}},{actorId:{in:[reviewerId,storeFinanceId]}}]}})
  const acceptances = await prisma.vehicleAcceptance.findMany({ where: { taskId: { in: taskIds } }, select: { id: true } })
  const acceptanceIds = acceptances.map(item => item.id)
  await prisma.vehicleAcceptanceSignature.deleteMany({ where: { acceptanceId: { in: acceptanceIds } } })
  await prisma.vehicleAcceptancePaper.deleteMany({ where: { acceptanceId: { in: acceptanceIds } } })
  await prisma.vehicleAcceptanceRevision.deleteMany({ where: { acceptanceId: { in: acceptanceIds } } })
  await prisma.vehicleAcceptance.deleteMany({ where: { id: { in: acceptanceIds } } })
  await prisma.cooperationParkingInterval.deleteMany({ where: { serviceId: { in: services } } })
  await prisma.fulfillmentTask.deleteMany({ where: { id: { in: taskIds } } })
  await prisma.fileAsset.deleteMany({ where: { kind: { in: taskIds.flatMap(id => [acceptanceMediaKind(id), acceptancePaperKind(id)]) } } })
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: services } } })
  await prisma.cooperationServiceOrder.deleteMany({ where: { id: { in: services } } })
  await prisma.cooperationBusinessRule.delete({ where: { id: ruleId } })
  await prisma.cooperationPartnerServiceQuote.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartnerServiceCapability.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartnerStore.deleteMany({ where: { partnerId } }); await prisma.cooperationPartner.delete({ where: { id: partnerId } })
  await prisma.account.deleteMany({where:{id:{in:[reviewerId,storeFinanceId]}}})
  await prisma.adminRolePermission.deleteMany({where:{roleCode:financeRole}})
  await app?.close(); await prisma.$disconnect()
})

describe('合作停车：实际进出场、统一验收与停车明细', () => {
  it('取还车必须成组确认，顺序验收且仅整组完成按冻结规则计350元；并发及重签不重复计费', async () => {
    const service = await createService(['pickup','return'])
    pairServiceId=service.id
    expect((await confirm(service.id)).statusCode).toBe(409)
    const confirmed = await app.inject({ method: 'POST', url: api + '/services/' + service.id + '/confirm-handover', headers: headers(), payload: { expectedVersion: 1, signerPhone: '13800000000', assigneePhone: '13700000000', authorizationRef: '测试一组取还车服务授权档案', checkedAuthorization: true } })
    expect(confirmed.statusCode, confirmed.body).toBe(200)
    expect(confirmed.json().data).toMatchObject({ serviceMode: 'handover_pair', handover: { amountCents: null } })
    const actionUrl = opsApi + '/parking-services/' + service.id + '/handover-actions'
    const pickupBody = { expectedVersion: 2, requestId: randomUUID(), action: 'pickup', confirmedOnSite: true }
    expect((await app.inject({ method:'POST',url:actionUrl,headers:headers(ops),payload:{...pickupBody,action:'return'} })).statusCode).toBe(409)
    expect((await app.inject({ method:'POST',url:actionUrl,headers:headers(ops),payload:{...pickupBody,amountCents:35000} })).statusCode).toBe(400)
    expect((await app.inject({ method:'POST',url:actionUrl,headers:headers(customer),payload:pickupBody })).statusCode).toBe(403)
    expect((await app.inject({ method:'POST',url:opsApi+'/parking-services/'+service.id+'/movements',headers:headers(ops),payload:{expectedVersion:2,requestId:randomUUID(),action:'entry',confirmedPhysicalMovement:true} })).statusCode).toBe(409)
    const opened = await Promise.all([1,2].map(()=>app.inject({method:'POST',url:actionUrl,headers:headers(ops),payload:pickupBody})))
    for(const response of opened) expect(response.statusCode,response.body).toBe(200)
    const pickupId=opened[0]!.json().data.tasks[0].id
    expect(await prisma.fulfillmentTask.count({where:{cooperationServiceId:service.id}})).toBe(1)
    expect((await app.inject({method:'POST',url:actionUrl,headers:headers(ops),payload:{expectedVersion:3,requestId:randomUUID(),action:'return',confirmedOnSite:true}})).statusCode).toBe(409)
    const pickupSign=await draftAndFreeze(pickupId)
    for(const [url,token] of [[`/api/ops/v1/tasks/${pickupId}/acceptance/sign`,ops],[`/api/v1/vehicle-acceptances/${pickupId}/sign`,customer]]) expect((await app.inject({method:'POST',url:url!,headers:headers(token),payload:pickupSign})).statusCode).toBe(200)
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:service.id}})).handoverAmountCents).toBeNull()
    const returnBody={expectedVersion:3,requestId:randomUUID(),action:'return',confirmedOnSite:true}
    const returned=await app.inject({method:'POST',url:actionUrl,headers:headers(ops),payload:returnBody})
    expect(returned.statusCode,returned.body).toBe(200)
    const returnId=returned.json().data.tasks.find((task:{action:string})=>task.action==='cooperation_return').id
    const returnSign=await draftAndFreeze(returnId)
    expect((await app.inject({method:'POST',url:`/api/ops/v1/tasks/${returnId}/acceptance/sign`,headers:headers(ops),payload:returnSign})).statusCode).toBe(200)
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:service.id}})).handoverAmountCents).toBeNull()
    expect((await app.inject({method:'POST',url:`/api/v1/vehicle-acceptances/${returnId}/sign`,headers:headers(customer),payload:returnSign})).statusCode).toBe(200)
    const charged=await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:service.id}})
    expect(charged.status).toBe('completed');expect(charged.handoverAmountCents).toBe(35000);expect(charged.handoverChargedAt).not.toBeNull()
    expect((await app.inject({method:'POST',url:actionUrl,headers:headers(ops),payload:returnBody})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:`/api/v1/vehicle-acceptances/${returnId}/sign`,headers:headers(customer),payload:returnSign})).statusCode).toBe(200)
    expect(await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:service.id}})).toEqual(charged)
    expect(await prisma.adminAuditLog.count({where:{targetId:service.id,action:'cooperation.handover.charge'}})).toBe(1)
    expect(await prisma.cooperationParkingInterval.count({where:{serviceId:service.id}})).toBe(0)
    const customerView=await app.inject({method:'GET',url:userApi+'/parking-services/'+service.id,headers:headers(customer)})
    expect(customerView.json().data).not.toHaveProperty('handover')
    const print=await app.inject({method:'GET',url:`/api/admin/v1/fulfillment/tasks/${returnId}/acceptance/print?format=thermal80&version=1`,headers:headers()})
    expect(print.statusCode).toBe(200);expect(print.json().data.html).toContain('合作车辆还车接收')
  })
  it('确认必须核验授权和人员，不修改账号身份；未确认不能入场', async () => {
    const service = await createService(); serviceId = service.id
    expect((await app.inject({ method: 'POST', url: api + '/parking-services/' + serviceId + '/movements', headers: headers(), payload: { requestId: randomUUID(), expectedVersion: 1, action: 'entry', confirmedPhysicalMovement: true } })).statusCode).toBe(409)
    expect((await confirm(serviceId, { checkedAuthorization: false })).statusCode).toBe(400)
    expect((await confirm(serviceId, { signerPhone: '13900000000' })).statusCode).toBe(400)
    const response = await confirm(serviceId); expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toMatchObject({ status: 'confirmed', version: 2, parking: null, tasks: [] })
    expect((await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).userType).toBe('customer')
    expect((await confirm(serviceId)).statusCode).toBe(409)
  })
  it('拒绝越权和前端指定时间；现场入场并发重试只生成一个区间和节点', async () => {
    const url = opsApi + '/parking-services/' + serviceId + '/movements'
    entryRequestId = randomUUID()
    const body = { requestId: entryRequestId, expectedVersion: 2, action: 'entry', confirmedPhysicalMovement: true }
    expect((await app.inject({ method: 'POST', url, headers: headers(customer), payload: body })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url, headers: headers(ops), payload: { ...body, enteredAt: '2026-09-01T15:00:00+08:00' } })).statusCode).toBe(400)
    const before = Date.now()
    const results = await Promise.all([0, 1].map(() => app.inject({ method: 'POST', url, headers: headers(ops), payload: body })))
    for (const result of results) expect(result.statusCode, result.body).toBe(200)
    const detail = results[0]!.json().data; intakeId = detail.tasks[0].id
    expect(new Date(detail.parking.enteredAt).getTime()).toBeGreaterThanOrEqual(before)
    expect(detail.parking.exitedAt).toBeNull()
    expect(detail.parking).not.toHaveProperty('amountCents')
    expect(await prisma.cooperationParkingInterval.count({ where: { serviceId } })).toBe(1)
    expect(await prisma.fulfillmentTask.count({ where: { cooperationServiceId: serviceId } })).toBe(1)
    const adminView = await app.inject({ method: 'GET', url: api + '/parking-services/' + serviceId, headers: headers() })
    expect(adminView.json().data.parking).toMatchObject({ amountCents: null, days: null, billingStatus: 'accruing' })
    expect((await app.inject({ method: 'PUT', url: '/api/admin/v1/fulfillment/tasks/' + intakeId + '/status', headers: headers(), payload: { status: 'completed' } })).statusCode).toBe(409)
    for (const url of ['/api/admin/v1/workbench', '/api/ops/v1/workbench', '/api/admin/v1/fulfillment/tasks', '/api/ops/v1/tasks']) expect((await app.inject({ method: 'GET', url, headers: headers(url.includes('/ops/') ? ops : admin) })).statusCode).toBe(200)
  })
  it('重复车牌在场拦截但不自动合并车辆；客户只能看被授权服务', async () => {
    const other = await createService()
    secondParkingServiceId = other.id
    expect((await app.inject({ method: 'GET', url: userApi + '/parking-services/' + other.id, headers: headers(customer) })).statusCode).toBe(404)
    expect((await confirm(other.id)).statusCode).toBe(200)
    const entry = await app.inject({ method: 'POST', url: api + '/parking-services/' + other.id + '/movements', headers: headers(), payload: { requestId: randomUUID(), expectedVersion: 2, action: 'entry', confirmedPhysicalMovement: true } })
    expect(entry.statusCode).toBe(409)
    expect(await prisma.fulfillmentTask.count({ where: { cooperationServiceId: other.id } })).toBe(0)
  })
  it('拒签不抹除实际离场，不因待确认继续计费，不允许追加取还费用', async () => {
    intakeSign = await draftAndFreeze(intakeId)
    const refused = await app.inject({ method: 'POST', url: '/api/v1/vehicle-acceptances/' + intakeId + '/refuse', headers: headers(customer), payload: { expectedVersion: 1, contentHash: intakeSign.contentHash, reason: '需要重新核实车况说明' } })
    expect(refused.statusCode, refused.body).toBe(200)
    const disputedView = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks/${intakeId}/acceptance`, headers: headers(ops) })
    expect(disputedView.statusCode).toBe(200)
    expect(disputedView.json().data.disputeReason).toBe('需要重新核实车况说明')
    exitRequestId = randomUUID()
    const exited = await app.inject({ method: 'POST', url: opsApi + '/parking-services/' + serviceId + '/movements', headers: headers(ops), payload: { requestId: exitRequestId, expectedVersion: 3, action: 'exit', confirmedPhysicalMovement: true } })
    expect(exited.statusCode, exited.body).toBe(200)
    exitId = exited.json().data.tasks.find((task: { action: string }) => task.action === 'cooperation_exit').id
    const ledger = await prisma.cooperationParkingInterval.findUniqueOrThrow({ where: { serviceId } })
    expect(ledger.exitedAt).not.toBeNull(); expect(ledger.days).toBe(0); expect(ledger.amountCents).toBe(0)
    const view = await app.inject({ method: 'GET', url: api + '/parking-services/' + serviceId, headers: headers() })
    expect(view.json().data).toMatchObject({ status: 'in_progress', parking: { billingStatus: 'awaiting_acceptance', amountCents: 0 } })
    const userView = await app.inject({ method: 'GET', url: userApi + '/parking-services/' + serviceId, headers: headers(customer) })
    expect(userView.json().data).not.toHaveProperty('ruleSnapshot')
    expect(userView.json().data.parking).not.toHaveProperty('amountCents')
  })
  it('两节点双角色签署后才完成服务，重试不改时间或重复生成费用', async () => {
    const exitSign = await draftAndFreeze(exitId)
    for (const [url, token] of [[`/api/ops/v1/tasks/${exitId}/acceptance/sign`, ops], [`/api/v1/vehicle-acceptances/${exitId}/sign`, customer]]) expect((await app.inject({ method: 'POST', url: url!, headers: headers(token), payload: exitSign })).statusCode).toBe(200)
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id: serviceId } })).status).toBe('in_progress')
    const reopen = await app.inject({ method: 'POST', url: `/api/admin/v1/fulfillment/tasks/${intakeId}/acceptance/reopen`, headers: headers(), payload: { expectedVersion: 1, reason: '经双方复核车况一致' } })
    expect(reopen.statusCode, reopen.body).toBe(200)
    expect((await app.inject({ method: 'POST', url: `/api/ops/v1/tasks/${intakeId}/acceptance/freeze`, headers: headers(ops), payload: { expectedVersion: 2 } })).statusCode).toBe(200)
    const sign = { ...intakeSign, expectedVersion: 2 }
    for (const [url, token] of [[`/api/ops/v1/tasks/${intakeId}/acceptance/sign`, ops], [`/api/v1/vehicle-acceptances/${intakeId}/sign`, customer]]) {
      const response = await app.inject({ method: 'POST', url: url!, headers: headers(token), payload: sign }); expect(response.statusCode, response.body).toBe(200)
    }
    const before = await prisma.cooperationParkingInterval.findUniqueOrThrow({ where: { serviceId } })
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id: serviceId } })).status).toBe('completed')
    expect((await app.inject({ method: 'POST', url: `/api/v1/vehicle-acceptances/${intakeId}/sign`, headers: headers(customer), payload: sign })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: opsApi + '/parking-services/' + serviceId + '/movements', headers: headers(ops), payload: { requestId: exitRequestId, expectedVersion: 3, action: 'exit', confirmedPhysicalMovement: true } })).statusCode).toBe(200)
    expect(await prisma.cooperationParkingInterval.findUniqueOrThrow({ where: { serviceId } })).toEqual(before)
    expect(await prisma.fulfillmentTask.count({ where: { cooperationServiceId: serviceId } })).toBe(2)
    expect((await app.inject({ method: 'GET', url: api + '/parking-services/' + serviceId, headers: headers() })).json().data.parking.billingStatus).toBe('pending_reconciliation')
    const printed = await app.inject({ method: 'GET', url: `/api/admin/v1/fulfillment/tasks/${exitId}/acceptance/print?format=thermal80&version=1`, headers: headers() })
    expect(printed.statusCode).toBe(200); expect(printed.json().data.html).toContain('合作停车离场交付')
  })
  it('合作纸签沿用相同复核流程；跨日区间按冻结单价生成非零明细而非预约天数', async () => {
    const id = secondParkingServiceId
    const entered = await app.inject({ method: 'POST', url: opsApi + '/parking-services/' + id + '/movements', headers: headers(ops), payload: { expectedVersion: 2, requestId: randomUUID(), action: 'entry', confirmedPhysicalMovement: true } })
    expect(entered.statusCode, entered.body).toBe(200)
    const taskId = entered.json().data.tasks[0].id
    const sign = await draftAndFreeze(taskId)
    // 仅构造隔离库历史区间，用于校验真实出场接口；正式接口没有直接回写时间能力。
    const day = 86400000, offset = 8 * 3600000
    const enteredAt = new Date(Math.floor((Date.now() + offset) / day) * day - offset - 2 * day)
    await prisma.cooperationParkingInterval.update({ where: { serviceId: id }, data: { enteredAt } })
    const paperAsset = await prisma.fileAsset.create({ data: { kind: acceptancePaperKind(taskId), path: 'isolated-test-no-file', filename: 'paper.png', mimeType: 'image/png', size: 1, url: '' } })
    const submitted = await app.inject({ method: 'POST', url: `/api/ops/v1/tasks/${taskId}/acceptance/paper`, headers: headers(ops), payload: { expectedVersion: 1, contentHash: sign.contentHash, roles: ['staff', 'customer'], assetIds: [paperAsset.id], pageCount: 1, signedAt: new Date().toISOString(), originalLocation: '隔离测试纸签原件保管位置' } })
    expect(submitted.statusCode, submitted.body).toBe(200)
    const review = await app.inject({ method: 'POST', url: `/api/admin/v1/fulfillment/tasks/${taskId}/acceptance/paper/${submitted.json().data.id}/review`, headers: headers(), payload: { approved: true, note: '已核验双方签署及全部页面', checkedAllPages: true, checkedSigners: true, checkedVersion: true, noHandwrittenChanges: true } })
    expect(review.statusCode, review.body).toBe(200)
    expect(await prisma.vehicleAcceptanceSignature.count({ where: { acceptance: { taskId }, mode: 'paper' } })).toBe(2)
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id } })).status).toBe('in_progress')
    const exited = await app.inject({ method: 'POST', url: api + '/parking-services/' + id + '/movements', headers: headers(), payload: { expectedVersion: 3, requestId: randomUUID(), action: 'exit', confirmedPhysicalMovement: true } })
    expect(exited.statusCode, exited.body).toBe(200)
    const parking = exited.json().data.parking
    const tail = (Date.parse(parking.exitedAt) + offset) % day
    const chargedDays = 2 + (tail > offset ? 1 : 0)
    expect(parking.days).toBe(chargedDays)
    expect(parking.amountCents).toBe(chargedDays * 1000)
    expect(parking.dateDetails).toHaveLength(tail ? 3 : 2)
    expect(parking.billingStatus).toBe('awaiting_acceptance')
  })
  it('停用账号即使持有未过期凭证也不能继续读取交接记录；非法分页返回400', async () => {
    const actor = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    try {
      await prisma.account.update({ where: { id: actor.id }, data: { status: 'disabled' } })
      expect((await app.inject({ method: 'GET', url: userApi + '/parking-services', headers: headers(customer) })).statusCode).toBe(403)
      expect((await app.inject({ method: 'GET', url: `/api/v1/vehicle-acceptances/${intakeId}`, headers: headers(customer) })).statusCode).toBe(403)
    } finally { await prisma.account.update({ where: { id: actor.id }, data: { status: actor.status } }) }
    expect((await app.inject({ method: 'GET', url: api + '/parking-services?page=-1', headers: headers() })).statusCode).toBe(400)
  })
  it('财务仅从完整服务出账，同单并发只出一张；原始快照不变，零费用不假记收款',async()=>{
    delete process.env.COOPERATION_MANAGEMENT_ENABLED
    try{expect((await app.inject({method:'GET',url:financeApi+'/bills',headers:headers()})).statusCode).toBe(503)}finally{process.env.COOPERATION_MANAGEMENT_ENABLED='true'}
    for(const token of [ops,customer])expect((await app.inject({method:'GET',url:financeApi+'/bills',headers:headers(token)})).statusCode).toBe(403)
    const pending=await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:secondParkingServiceId}})
    expect((await app.inject({method:'POST',url:financeApi+'/bills',headers:headers(),payload:{serviceId:pending.id,expectedVersion:pending.version,checkedReconciliation:true}})).statusCode).toBe(409)
    const pair=await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:pairServiceId}})
    const body={serviceId:pair.id,expectedVersion:pair.version,checkedReconciliation:true}
    expect((await app.inject({method:'POST',url:financeApi+'/bills',headers:headers(),payload:{...body,grossCents:1}})).statusCode).toBe(400)
    const issued=await Promise.all([1,2].map(()=>app.inject({method:'POST',url:financeApi+'/bills',headers:headers(),payload:body})))
    for(const response of issued)expect(response.statusCode,response.body).toBe(200)
    billId=issued[0]!.json().data.id
    expect(issued[1]!.json().data.id).toBe(billId)
    expect(issued[0]!.json().data).toMatchObject({grossCents:35000,paidCents:0,waivedCents:0,outstandingCents:35000,status:'unpaid'})
    expect((await app.inject({method:'GET',url:financeBill(),headers:headers(storeFinance)})).statusCode).toBe(404)
    expect((await app.inject({method:'GET',url:financeApi+'/bills',headers:headers(storeFinance)})).json().data.items).toHaveLength(0)
    const parked=await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:serviceId}})
    const zero=await app.inject({method:'POST',url:financeApi+'/bills',headers:headers(),payload:{serviceId,expectedVersion:parked.version,checkedReconciliation:true}})
    expect(zero.statusCode,zero.body).toBe(200);expect(zero.json().data).toMatchObject({grossCents:0,paidCents:0,status:'no_payment_due'})
    const stored=await prisma.cooperationBill.findUniqueOrThrow({where:{id:billId}})
    expect(stored.snapshot).toMatchObject({payer:pair.payer,rule:pair.ruleSnapshot,serviceNo:pair.serviceNo})
    await prisma.adminRolePermission.update({where:{roleCode:financeRole},data:{permissions:['cooperation.finance.view']}})
    try{expect((await app.inject({method:'POST',url:financeApi+'/bills',headers:headers(storeFinance),payload:body})).statusCode).toBe(403)}finally{await prisma.adminRolePermission.update({where:{roleCode:financeRole},data:{permissions:['cooperation.finance.view','cooperation.finance.manage','cooperation.finance.review']}})}
  })
  it('财务凭证私有且按账单和提交人隔离；申请不改变余额，禁止自审和流水重复',async()=>{
    const boundary='finance-test-'+randomUUID()
    const uploaded=await app.inject({method:'POST',url:financeBill()+'/proofs',headers:{...headers(),'content-type':'multipart/form-data; boundary='+boundary},payload:Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`),png,Buffer.from(`\r\n--${boundary}--\r\n`)])})
    expect(uploaded.statusCode,uploaded.body).toBe(200);proofId=uploaded.json().data.id
    const asset=await prisma.fileAsset.findUniqueOrThrow({where:{id:proofId}});expect(asset.url).toBe('')
    expect((await app.inject({method:'GET',url:financeBill()+'/proofs/'+proofId})).statusCode).toBe(401)
    expect((await app.inject({method:'GET',url:financeBill()+'/proofs/'+proofId,headers:headers(reviewer)})).statusCode).toBe(404)
    const body={requestId:randomUUID(),expectedVersion:1,kind:'receipt',amountCents:20000,receiptReference:mark+'-R1',receivedAt:new Date(Date.now()-1000).toISOString(),reason:'隔离测试收到部分转账款项',assetIds:[proofId]}
    expect((await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(reviewer),payload:body})).statusCode).toBe(400)
    const response=await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:body})
    expect(response.statusCode,response.body).toBe(200)
    const id=response.json().data.id
    const retried=await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:body})
    expect(retried.statusCode).toBe(200);expect(retried.json().data.id).toBe(id)
    expect((await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:{...body,amountCents:100}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:{...body,requestId:randomUUID(),expectedVersion:2}})).statusCode).toBe(409)
    expect((await prisma.cooperationBill.findUniqueOrThrow({where:{id:billId}})).paidCents).toBe(0)
    const read=await app.inject({method:'GET',url:financeBill()+'/proofs/'+proofId,headers:headers(reviewer)})
    expect(read.statusCode).toBe(200);expect(read.headers['cache-control']).toBe('private, no-store');expect(read.rawPayload).toEqual(png)
    expect((await app.inject({method:'GET',url:financeBill()+'/proofs/'+proofId,headers:headers(storeFinance)})).statusCode).toBe(404)
    expect((await app.inject({method:'POST',url:financeBill()+'/requests/'+id+'/review',headers:headers(),payload:{expectedVersion:2,approved:true,note:'不能由申请人自行批准',checkedEvidence:true}})).statusCode).toBe(403)
  })
  it('异议冻结复核、并发防超额、减免独立审批；已批准重试不重复入账且保留审计',async()=>{
    const receipt=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'receipt'}})
    const dispute=await app.inject({method:'POST',url:financeBill()+'/dispute',headers:headers(reviewer),payload:{expectedVersion:2,disputed:true,reason:'到账凭证需要重新核实'}})
    expect(dispute.statusCode).toBe(200)
    const reviewPath=financeBill()+'/requests/'+receipt.id+'/review'
    expect((await app.inject({method:'POST',url:reviewPath,headers:headers(reviewer),payload:{expectedVersion:3,approved:true,note:'核查确认全部到账凭证',checkedEvidence:true}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/dispute',headers:headers(reviewer),payload:{expectedVersion:3,disputed:false,reason:'已核查到账记录解除异议'}})).statusCode).toBe(200)
    const second=await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:{requestId:randomUUID(),expectedVersion:4,kind:'receipt',amountCents:20000,receiptReference:mark+'-R2',receivedAt:new Date(Date.now()-1000).toISOString(),reason:'另一笔待核查到账款项',assetIds:[proofId]}})
    expect(second.statusCode,second.body).toBe(200)
    const reviewBody={expectedVersion:5,approved:true,note:'复核到账流水与凭证一致',checkedEvidence:true}
    const results=await Promise.all([receipt.id,second.json().data.id].map(id=>app.inject({method:'POST',url:financeBill()+'/requests/'+id+'/review',headers:headers(reviewer),payload:reviewBody})))
    expect(results.map(r=>r.statusCode).sort()).toEqual([200,409])
    const pending=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,status:'pending'}})
    expect((await app.inject({method:'POST',url:financeBill()+'/requests/'+pending.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:6}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/requests/'+pending.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:6,approved:false,note:'超出本单余额请核查后重新提交'}})).statusCode).toBe(200)
    const waiver=await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:{requestId:randomUUID(),expectedVersion:7,kind:'waiver',amountCents:15000,reason:'依据双方确认优惠协议申请减免',assetIds:[proofId]}})
    expect(waiver.statusCode,waiver.body).toBe(200)
    const path=financeBill()+'/requests/'+waiver.json().data.id+'/review',body={expectedVersion:8,approved:true,note:'已核实减免协议及适用条件',checkedEvidence:true}
    const approved=await app.inject({method:'POST',url:path,headers:headers(reviewer),payload:body})
    expect(approved.statusCode,approved.body).toBe(200)
    expect(approved.json().data).toMatchObject({grossCents:35000,paidCents:20000,waivedCents:15000,outstandingCents:0,status:'paid',version:9})
    const retry=await app.inject({method:'POST',url:path,headers:headers(reviewer),payload:body})
    expect(retry.statusCode).toBe(200);expect(retry.json().data.version).toBe(9)
    expect(await prisma.adminAuditLog.count({where:{targetId:billId,action:'cooperation.finance.review'}})).toBe(3)
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({where:{id:pairServiceId}})).handoverAmountCents).toBe(35000)
    const execution=await app.inject({method:'GET',url:api+'/parking-services/'+pairServiceId,headers:headers()})
    expect(execution.json().data.handover.billingStatus).toBe('paid')
    const customerExecution=await app.inject({method:'GET',url:userApi+'/parking-services/'+pairServiceId,headers:headers(customer)})
    expect(customerExecution.json().data).not.toHaveProperty('bill')
    expect(customerExecution.json().data).not.toHaveProperty('handover')
  })
  it('退款与冲销独立授权，禁止普通复核绕过、跨账单关联和自审；退款流水幂等',async()=>{
    const receipt=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'receipt',status:'approved'}})
    const waiver=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'waiver',status:'approved'}})
    const body={requestId:randomUUID(),expectedVersion:9,kind:'refund',sourceRequestId:receipt.id,amountCents:5000,receiptReference:mark+'-REFUND',receivedAt:new Date().toISOString(),reason:'已核对银行实际退款凭证',assetIds:[proofId]}
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(storeFinance),payload:body})).statusCode).toBe(403)
    expect((await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:body})).statusCode).toBe(400)
    for(const sourceRequestId of [waiver.id,'other-bill-record'])expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...body,sourceRequestId}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...body,receivedAt:'2000-01-01T00:00:00Z'}})).statusCode).toBe(400)
    const result=await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:body})
    expect(result.statusCode,result.body).toBe(200)
    const item=result.json().data
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:body})).json().data.id).toBe(item.id)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...body,amountCents:4000}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...body,requestId:randomUUID(),expectedVersion:10}})).statusCode).toBe(409)
    const reviewBody={expectedVersion:10,approved:true,note:'已独立核对原收款与退款流水',checkedEvidence:true}
    expect((await app.inject({method:'POST',url:financeBill()+'/requests/'+item.id+'/review',headers:headers(reviewer),payload:reviewBody})).statusCode).toBe(403)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/'+item.id+'/review',headers:headers(),payload:reviewBody})).statusCode).toBe(403)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/'+item.id+'/review',headers:headers(storeFinance),payload:reviewBody})).statusCode).toBe(403)
    const approved=await app.inject({method:'POST',url:financeBill()+'/adjustments/'+item.id+'/review',headers:headers(reviewer),payload:reviewBody})
    expect(approved.statusCode,approved.body).toBe(200)
    expect(approved.json().data).toMatchObject({paidCents:20000,refundedCents:5000,netPaidCents:15000,netWaivedCents:15000,outstandingCents:5000,status:'partial'})
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/'+item.id+'/review',headers:headers(reviewer),payload:reviewBody})).json().data.version).toBe(11)
    expect(await prisma.cooperationBillRequest.findUnique({where:{id:receipt.id}})).toEqual(receipt)
    expect((await app.inject({method:'GET',url:api+'/parking-services/'+pairServiceId,headers:headers()})).json().data.handover.billingStatus).toBe('partial')
  })
  it('退款与收款冲销共用原单额度，并发不得重复调整；减免撤销恢复待收且能重新收款',async()=>{
    const receipt=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'receipt',status:'approved'}})
    const waiver=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'waiver',status:'approved'}})
    const baseBody={kind:'receipt_reversal',sourceRequestId:receipt.id,amountCents:15000,reason:'原到账录入错误核查后冲销',assetIds:[proofId]}
    const ids:string[]=[]
    for(const expectedVersion of [11,12]){
      const res=await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...baseBody,requestId:randomUUID(),expectedVersion}})
      expect(res.statusCode,res.body).toBe(200);ids.push(res.json().data.id)
    }
    const reviewBody={expectedVersion:13,approved:true,note:'核对错误入账记录批准冲销',checkedEvidence:true}
    const results=await Promise.all(ids.map(id=>app.inject({method:'POST',url:financeBill()+'/adjustments/'+id+'/review',headers:headers(reviewer),payload:reviewBody})))
    expect(results.map(r=>r.statusCode).sort()).toEqual([200,409])
    const pending=await prisma.cooperationBillRequest.findFirstOrThrow({where:{billId,kind:'receipt_reversal',status:'pending'}})
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/'+pending.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:14}})).statusCode).toBe(409)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/'+pending.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:14,approved:false}})).statusCode).toBe(200)
    expect((await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...baseBody,requestId:randomUUID(),expectedVersion:15,amountCents:1}})).statusCode).toBe(409)
    const reversal=await app.inject({method:'POST',url:financeBill()+'/adjustments',headers:headers(),payload:{...baseBody,requestId:randomUUID(),expectedVersion:15,kind:'waiver_reversal',sourceRequestId:waiver.id,amountCents:15000}})
    expect(reversal.statusCode,reversal.body).toBe(200)
    const reviewed=await app.inject({method:'POST',url:financeBill()+'/adjustments/'+reversal.json().data.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:16}})
    expect(reviewed.statusCode,reviewed.body).toBe(200)
    expect(reviewed.json().data).toMatchObject({grossCents:35000,paidCents:20000,waivedCents:15000,refundedCents:5000,reversedReceiptCents:15000,reversedWaiverCents:15000,netPaidCents:0,netWaivedCents:0,outstandingCents:35000,status:'unpaid'})
    const repay=await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(),payload:{requestId:randomUUID(),expectedVersion:17,kind:'receipt',amountCents:35000,receiptReference:mark+'-REPAY',receivedAt:new Date().toISOString(),reason:'核实后收到实际应收全部款项',assetIds:[proofId]}})
    expect(repay.statusCode,repay.body).toBe(200)
    const paid=await app.inject({method:'POST',url:financeBill()+'/requests/'+repay.json().data.id+'/review',headers:headers(reviewer),payload:{...reviewBody,expectedVersion:18}})
    expect(paid.statusCode,paid.body).toBe(200)
    expect(paid.json().data).toMatchObject({paidCents:55000,netPaidCents:35000,outstandingCents:0,status:'paid'})
    expect(await prisma.cooperationBillRequest.findUnique({where:{id:receipt.id}})).toEqual(receipt)
    expect(await prisma.cooperationBillRequest.findUnique({where:{id:waiver.id}})).toEqual(waiver)
  })
  it('期间汇总按出账时间且保留净额，隔离门店及客户访问',async()=>{
    const bill=await prisma.cooperationBill.findUniqueOrThrow({where:{id:billId}})
    const query=new URLSearchParams({from:bill.createdAt.toISOString(),to:new Date(bill.createdAt.getTime()+1).toISOString(),partnerId})
    const url=financeApi+'/statements?'+query.toString()
    const response=await app.inject({method:'GET',url,headers:headers()})
    expect(response.statusCode,response.body).toBe(200)
    expect(response.json().data.items).toEqual([expect.objectContaining({partnerId,billCount:1,grossCents:35000,netPaidCents:35000,netWaivedCents:0,outstandingCents:0})])
    expect((await app.inject({method:'GET',url,headers:headers(storeFinance)})).json().data.totalBills).toBe(0)
    for(const token of [ops,customer])expect((await app.inject({method:'GET',url,headers:headers(token)})).statusCode).toBe(403)
    query.set('to',bill.createdAt.toISOString())
    expect((await app.inject({method:'GET',url:financeApi+'/statements?'+query,headers:headers()})).statusCode).toBe(400)
    query.set('from',new Date(bill.createdAt.getTime()-1).toISOString())
    expect((await app.inject({method:'GET',url:financeApi+'/statements?'+query,headers:headers()})).json().data.totalBills).toBe(0)
  })
  it('只授予调整申请权限也可上传凭证；不能借普通接口登记收款或独立复核',async()=>{
    const account=await prisma.account.findUniqueOrThrow({where:{id:storeFinanceId}})
    await prisma.account.update({where:{id:storeFinanceId},data:{adminStoreId:'store_hz_001'}})
    await prisma.adminRolePermission.update({where:{roleCode:financeRole},data:{permissions:['cooperation.finance.view','cooperation.finance.adjustment.manage']}})
    try{
      const boundary='adjustment-proof-'+randomUUID()
      const res=await app.inject({method:'POST',url:financeBill()+'/adjustments/proofs',headers:{...headers(storeFinance),'content-type':'multipart/form-data; boundary='+boundary},payload:Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`),png,Buffer.from(`\r\n--${boundary}--\r\n`)])})
      expect(res.statusCode,res.body).toBe(200)
      expect((await app.inject({method:'POST',url:financeBill()+'/proofs',headers:headers(storeFinance)})).statusCode).toBe(403)
      expect((await app.inject({method:'POST',url:financeBill()+'/requests',headers:headers(storeFinance),payload:{}})).statusCode).toBe(403)
      expect((await app.inject({method:'POST',url:financeBill()+'/adjustments/any/review',headers:headers(storeFinance),payload:{}})).statusCode).toBe(403)
    }finally{
      await prisma.account.update({where:{id:storeFinanceId},data:{adminStoreId:account.adminStoreId}})
      await prisma.adminRolePermission.update({where:{roleCode:financeRole},data:{permissions:['cooperation.finance.view','cooperation.finance.manage','cooperation.finance.review']}})
    }
  })
})
