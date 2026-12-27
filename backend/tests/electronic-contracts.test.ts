vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { memoryOss } from './fixtures/oss-config-mock.js'
import { contractHash } from '../src/services/electronic-contract-service.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { Prisma } from '@prisma/client'
import { contractTemplates, templateFields } from '../src/services/contract-templates.js'
import { sendContract, syncContract, cancelRentalOrderAfterContractRefusal } from '../src/services/electronic-contract-service.js'
import { JunziqianClient } from '../src/services/junziqian-client.js'
import * as templateRegistry from '../src/services/contract-template-registry.js'
let app: Awaited<ReturnType<typeof createApp>>, ownerId: string, adminId: string, storeId: string, adminToken: string, ownerToken: string
const ids: string[] = []
const archiveAssets: string[] = []
let assetId:string
const templateKey='private/contracts/template-rental-pdf-v1-1/template/template.pdf'
const pdfBytes=Buffer.from('%PDF-1.4 test')
beforeAll(async () => { app=await createApp()
 const database = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
 expect(database).toMatch(/^daodao_test_run_[a-z0-9]+$/)
 const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
 expect(identity.json().data.databaseName).toBe(database)
 console.info('合同测试首写前已核对临时库', database)
 await memoryOss.put(templateKey,pdfBytes,{mime:'application/pdf',headers:{'x-oss-object-acl':'private'}});assetId=(await prisma.fileAsset.create({data:{kind:'contract-template-private',url:'',path:templateKey,objectKey:templateKey,storageProvider:'oss',mirrorStatus:'synced',filename:'template.pdf',mimeType:'application/pdf',size:pdfBytes.length}})).id; for(const phone of ['13900000000','13800000000']){const login=await app.inject({method:'POST',url:'/api/v1/auth/login',payload:{phone,password:'Passw0rd!'}});const account=await prisma.account.findUniqueOrThrow({where:{phone}});if(phone==='13900000000'){adminId=account.id;adminToken=login.json().data.token}else{ownerId=account.id;ownerToken=login.json().data.token}} const vehicle=await prisma.vehicle.findFirstOrThrow();storeId=vehicle.storeId })
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks()})
afterAll(async()=>{if (!assetId) { await app?.close(); return } await prisma.electronicContractEvent.deleteMany({where:{contractId:{in:ids}}});await prisma.electronicContract.deleteMany({where:{id:{in:ids}}});await prisma.fileAsset.deleteMany({where:{id:{in:archiveAssets}}});await prisma.fileAsset.delete({where:{id:assetId}});await memoryOss.delete(templateKey);await app.close()})
async function fixture(status='draft'){const row=await prisma.electronicContract.create({data:{businessType:'rental',businessId:'TEST-JZQ-'+crypto.randomUUID(),accountId:ownerId,storeId,templateId:'rental-pdf-v1',version:1,title:'测试PDF合同',html:JSON.stringify({format:'pdf',fileAssetId:assetId,fileHash:contractHash(pdfBytes),templateVersion:1,templateNo:'TPL-1',templateParams:{orderNo:'TEST-1'}}),contentHash:'test',status,signers:[{accountId:ownerId,identityType:1,fullName:'测试',identityCard:'TEST-ID',mobile:'13800000000',searchKey:'承租方签署处'}],createdBy:adminId}});ids.push(row.id);return row}
describe('电子合同 PDF 模板流程',()=>{
 it('客户列表和签署链接按合同真实业务类型隔离，保留本人查阅和管理端权限', async () => {
  vi.stubEnv('JUNZIQIAN_APP_KEY', crypto.randomUUID())
  vi.stubEnv('JUNZIQIAN_APP_SECRET', crypto.randomUUID())
  vi.stubEnv('JUNZIQIAN_ENVIRONMENT', 'sandbox')
  const provider = vi.spyOn(JunziqianClient.prototype, 'signingLink').mockResolvedValue('https://sign.example.test/')
  const allowed = ['rental', 'rental_incident', 'hosting']
  const blocked = ['new_vehicle_sale', 'used_vehicle_sale', 'consignment']
  const headers = { authorization: 'Bearer ' + ownerToken }
  const other = { authorization: 'Bearer ' + adminToken }
  const base = '/api/v1/electronic-contracts'
  for (const businessType of [...allowed, ...blocked]) {
   const row = await fixture('pending')
   await prisma.electronicContract.update({ where: { id: row.id }, data: { businessType, applyNo: crypto.randomUUID() } })
   const path = base + '/' + row.id
   const link = path + '/signing-link?businessType=rental'
   const list = await app.inject({ url: base, headers })
   expect(list.json().data.some((item: { id: string }) => item.id === row.id)).toBe(allowed.includes(businessType))
   expect((await app.inject({ url: path, headers })).json().data.businessType).toBe(businessType)
   expect((await app.inject({ url: path, headers: other })).statusCode).toBe(404)
   expect((await app.inject({ method: 'POST', url: link, headers: other })).statusCode).toBe(404)
   expect((await app.inject({ url: '/api/admin/v1/electronic-contracts/' + row.id, headers: other })).statusCode).toBe(200)
   provider.mockClear()
   const response = await app.inject({ method: 'POST', url: link, headers, payload: { businessType: 'rental' } })
   expect(response.statusCode).toBe(allowed.includes(businessType) ? 200 : 403)
   expect(provider).toHaveBeenCalledTimes(allowed.includes(businessType) ? 1 : 0)
  }
 })
 it('主合同拒签按净费用比例退款，忽略旧版本及使用中订单', async () => {
  const vehicle = await prisma.vehicle.findFirstOrThrow({ where: { storeId } })
  const order = await prisma.order.create({ data: { orderNo: 'TEST-REFUSE-' + crypto.randomUUID(), accountId: ownerId, vehicleId: vehicle.id, pickupStoreId: storeId, returnStoreId: storeId, pickupTime: new Date(Date.now() + 7 * 86400000), returnTime: new Date(Date.now() + 9 * 86400000), status: 'ready', totalAmount: 10000, actualAmount: 9000, contactName: '测试承租人', contactPhone: '13800000000', pricingSnapshot: { couponDiscountCents: 1000 }, commissionFeeSnapshot: [{ id: 'rental_fee', amountCents: 10000 }] } })
  const first = await prisma.electronicContract.create({ data: { businessType: 'rental', businessId: order.id, accountId: ownerId, storeId, templateId: 'rental-pdf-v1', version: 1, title: '旧合同', html: '{}', contentHash: 'old', status: 'refused', signers: [], createdBy: adminId } })
  const latest = await prisma.electronicContract.create({ data: { businessType: 'rental', businessId: order.id, accountId: ownerId, storeId, templateId: 'rental-pdf-v1', version: 2, title: '新合同', html: '{}', contentHash: 'new', status: 'signed', signers: [], createdBy: adminId, createdAt: new Date(Date.now() + 1000) } })
  const payment = await prisma.payment.create({ data: { paymentNo: 'TEST-RF-' + crypto.randomUUID(), orderId: order.id, orderNo: order.orderNo, paymentMethod: 'wechat', amount: 9000, status: 'success' } })
  const coupon = await prisma.coupon.create({ data: { id: crypto.randomUUID(), name: '拒签退款测试日租券', type: 'discount', amount: 0, couponKind: 'daily_rental_day', unit: 'day', quantity: 3, scope: '房车租赁', categoryCode: 'vehicle', categoryName: '房车', applicableProducts: ['vehicle'] } })
  const owned = await prisma.userCoupon.create({ data: { accountId: ownerId, couponId: coupon.id, orderId: order.id, orderNo: order.orderNo, status: 'available', remainingUnits: 1, reservedUnits: 2 } })
  const lock = await prisma.vehicleLock.create({ data: { vehicleId: vehicle.id, accountId: ownerId, orderNo: order.orderNo, startDate: order.pickupTime, endDate: order.returnTime, expiresAt: order.returnTime, lockType: 'customer_order' } })
  const task = await prisma.fulfillmentTask.create({ data: { taskNo: 'TEST-REFUSE-' + crypto.randomUUID(), orderId: order.id, taskType: 'pickup', status: 'pending' } })
  try {
   await prisma.order.update({ where: { id: order.id }, data: { couponId: coupon.id, pricingSnapshot: { couponDiscountCents: 1000, dailyRentalRedeemedDays: 2 } } })
   expect(await cancelRentalOrderAfterContractRefusal(prisma, order.id, first.id)).toBe(false)
   await prisma.electronicContract.update({ where: { id: latest.id }, data: { status: 'refused' } })
   await prisma.order.update({ where: { id: order.id }, data: { status: 'in_use' } })
   expect(await cancelRentalOrderAfterContractRefusal(prisma, order.id, latest.id)).toBe(false)
   await prisma.order.update({ where: { id: order.id }, data: { status: 'ready' } })
   await prisma.electronicContract.update({ where: { id: latest.id }, data: { applyNo: 'TEST-REFUSAL-' + crypto.randomUUID() } })
   const failedClient = { status: vi.fn().mockRejectedValue(new Error('provider unavailable')) } as unknown as JunziqianClient
   await expect(syncContract(prisma, latest.id, failedClient)).rejects.toThrow('provider unavailable')
   expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('ready')
   expect(await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lock.id } })).toMatchObject({ releasedAt: null })
   expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: 'pending' })
   expect(await prisma.userCoupon.findUniqueOrThrow({ where: { id: owned.id } })).toMatchObject({ remainingUnits: 1, reservedUnits: 2 })
   const refusedClient = { status: vi.fn().mockResolvedValue('refused') } as unknown as JunziqianClient
   await syncContract(prisma, latest.id, refusedClient)
   const repeated = await Promise.all([
    cancelRentalOrderAfterContractRefusal(prisma, order.id, latest.id),
    cancelRentalOrderAfterContractRefusal(prisma, order.id, latest.id)
   ])
   expect(repeated).toEqual([false, false])
   expect(await prisma.orderCancellationSettlement.count({ where: { orderId: order.id } })).toBe(1)
   expect(await prisma.paymentRefund.findMany({ where: { paymentId: payment.id } })).toMatchObject([{ amount: 6300, status: 'pending' }])
   expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'cancelled' })
   expect(await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lock.id } })).toMatchObject({ releasedAt: expect.any(Date) })
   expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: 'cancelled' })
   expect(await prisma.userCoupon.findUniqueOrThrow({ where: { id: owned.id } })).toMatchObject({ remainingUnits: 3, reservedUnits: 0, orderId: null, orderNo: null })
   expect(await prisma.rentalBenefitRefund.findMany({ where: { orderId: order.id } })).toMatchObject([{ sourceId: coupon.id, quantity: 2, status: 'completed' }])
  } finally {
   await prisma.rentalBenefitRefund.deleteMany({ where: { orderId: order.id } })
   await prisma.fulfillmentTaskLog.deleteMany({ where: { taskId: task.id } })
   await prisma.fulfillmentTask.delete({ where: { id: task.id } })
   await prisma.vehicleLock.delete({ where: { id: lock.id } })
   await prisma.userCoupon.delete({ where: { id: owned.id } })
   await prisma.paymentRefund.deleteMany({ where: { orderId: order.id } })
   await prisma.orderCancellationSettlement.deleteMany({ where: { orderId: order.id } })
   await prisma.payment.delete({ where: { id: payment.id } })
   await prisma.orderStatusLog.deleteMany({ where: { orderId: order.id } })
   await prisma.electronicContract.deleteMany({ where: { businessId: order.id } })
   await prisma.order.delete({ where: { id: order.id } })
   await prisma.coupon.delete({ where: { id: coupon.id } })
  }
 })
 it('现场任务发起合同时由服务端选择发布模板及签署身份', async () => {
  vi.stubEnv('JUNZIQIAN_ORGANIZATION_EMAIL', 'company@example.test')
  const published = { id: 'rental-pdf-v1', title: '租赁主合同', businessType: 'rental', version: 3, fileAssetId: assetId, fileHash: contractHash(pdfBytes), status: 'published' as const, providerTemplateNo: 'TPL-3', updatedAt: new Date().toISOString() }
  const templates = vi.spyOn(templateRegistry, 'readPdfTemplates').mockResolvedValue([{ ...published, legalReviewReference: 'LEGAL-TEST-3' }])
  const vehicle = await prisma.vehicle.findFirstOrThrow({
   where: { licensePlate: { not: null } },
   orderBy: { id: 'asc' }
  })
  const storeId = vehicle.storeId
  const order = await prisma.order.create({ data: { orderNo: 'TEST-CONTRACT-' + crypto.randomUUID(), accountId: ownerId, vehicleId: vehicle.id, pickupStoreId: storeId, returnStoreId: storeId, pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000), status: 'ready', totalAmount: 10000, actualAmount: 10000, contactName: '测试承租人', contactPhone: '13800000000', contactIdCard: 'TEST-IDENTITY', contactDriverLicense: '11010519491231002X', driverLicenseSnapshot: { name: '测试承租人', licenseNo: '11010519491231002X', carClass: 'C1', validTo: '2035-12-31T00:00:00.000Z', verifiedAt: new Date().toISOString() }, pricingSnapshot: { guarantees: { vehicleDepositCents: 1000000, violationDepositCents: 500000 } } } })
  const ops = await prisma.account.findUniqueOrThrow({ where: { phone: '13700000000' } })
  const binding = await prisma.staffStoreBinding.createMany({ data: [{ accountId: ops.id, storeId }], skipDuplicates: true })
  const task = await prisma.fulfillmentTask.create({ data: { taskNo: 'TEST-TASK-' + crypto.randomUUID(), orderId: order.id, taskType: 'pickup', status: 'pending', assigneeId: ops.id } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: ops.phone, password: 'Passw0rd!' } })
  expect(login.statusCode, login.body).toBe(200)
  const token = login.json().data.token
  const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: 'Bearer ' + token }, payload: { storeId } })
  expect(workspace.statusCode, workspace.body).toBe(200)
  try {
   const url = '/api/ops/v1/tasks/' + task.id + '/electronic-contracts', headers = { authorization: 'Bearer ' + token }
   const outsiderToken = adminToken
   expect((await app.inject({ method: 'POST', url, headers: { authorization: 'Bearer ' + outsiderToken }, payload: { send: false } })).statusCode).toBe(404)
   templates.mockResolvedValueOnce([published])
   expect((await app.inject({ method: 'POST', url, headers, payload: { send: false } })).statusCode).toBe(409)
   await prisma.order.update({ where: { id: order.id }, data: { contactIdCard: null, contactDriverLicense: null, driverLicenseSnapshot: Prisma.JsonNull } })
   expect((await app.inject({ method: 'POST', url, headers, payload: { send: false } })).statusCode).toBe(409)
   await prisma.order.update({ where: { id: order.id }, data: { contactIdCard: 'TEST-IDENTITY', contactDriverLicense: '11010519491231002X', driverLicenseSnapshot: { name: '测试承租人', licenseNo: '11010519491231002X', carClass: 'C1', validTo: '2035-12-31T00:00:00.000Z', verifiedAt: new Date().toISOString() } } })
   const replies = await Promise.all([app.inject({ method: 'POST', url, headers, payload: { send: false } }), app.inject({ method: 'POST', url, headers, payload: { send: false } })])
   for (const reply of replies) expect(reply.statusCode, reply.body).toBe(200)
   expect(replies[0]!.json().data.id).toBe(replies[1]!.json().data.id)
   const record = await prisma.electronicContract.findUniqueOrThrow({ where: { id: replies[0]!.json().data.id } })
   expect(record.signers).toEqual(expect.arrayContaining([expect.objectContaining({ accountId: ownerId, identityCard: '11010519491231002X' }), expect.objectContaining({ fullName: '深圳市叨叨网络科技有限公司', identityCard: '91440300MA5GU5657U' })]))
   expect(JSON.parse(record.html)).toMatchObject({ templateVersion: 3, templateParams: { vehiclePlateNumber: vehicle.licensePlate, lessorName: '深圳市叨叨网络科技有限公司', lessorCreditCode: '91440300MA5GU5657U', payableAmount: '100.00', vehicleDepositAmount: '10000.00', violationDepositAmount: '5000.00' } })
   expect((await app.inject({ method: 'POST', url, headers, payload: { send: false, signers: [] } })).statusCode).toBe(400)
   await prisma.order.update({ where: { id: order.id }, data: { status: 'in_use' } })
   expect((await app.inject({ method: 'POST', url, headers, payload: { send: false } })).statusCode).toBe(409)
   await prisma.fulfillmentTask.update({ where: { id: task.id }, data: { taskType: 'incident_followup' } })
   const incident = await prisma.orderIncidentReport.create({ data: { orderId: order.id, reportNo: crypto.randomUUID(), reportType: 'accident', description: '验收异常', imageUrls: [], contactPhone: order.contactPhone, address: '测试门店', followUpTaskId: task.id } })
   const decision = await prisma.orderIncidentResolutionLedger.create({ data: { incidentId: incident.id, reportNo: incident.reportNo, resolutionNo: crypto.randomUUID(), orderId: order.id, orderNo: order.orderNo, accountId: ownerId, responsibility: 'customer', claimAmount: 80000, deductGuaranteeAmount: 25000, resolution: '按确认责任金额扣减保证金', attachments: [], status: 'confirmed' } })
   const incidentUrl = `/api/ops/v1/tasks/${task.id}/incident-agreement`
   const start = (authorization: string) => app.inject({ method: 'POST', url: incidentUrl, headers: { authorization }, payload: { send: false } })
   expect((await start('Bearer ' + outsiderToken)).statusCode).toBe(404)
   expect((await start(headers.authorization)).statusCode).toBe(409)
   templates.mockResolvedValue([{ ...published, id: 'rental-incident-pdf-v1', businessType: 'rental_incident', legalReviewReference: 'LEGAL-INCIDENT' }])
   const topUp = await prisma.orderIncidentTopUp.create({ data: { topUpNo: crypto.randomUUID(), orderId: order.id, resolutionId: decision.id, orderNo: order.orderNo, accountId: ownerId, amount: 25000, reason: '已执行结算' } })
   try {
    const rejected = await start(headers.authorization)
    expect(rejected.statusCode, rejected.body).toBe(409)
    expect(rejected.json().message).toContain('异常结算已执行')
    expect(await prisma.electronicContract.count({ where: { businessType: 'rental_incident', businessId: decision.id } })).toBe(0)
   } finally {
    await prisma.orderIncidentTopUp.delete({ where: { id: topUp.id } })
   }
   const drafts = await Promise.all([start(headers.authorization), start(headers.authorization)])
   for (const response of drafts) expect(response.statusCode, response.body).toBe(200)
   const agreementId = drafts[0]!.json().data.id
   ids.push(agreementId)
   expect(drafts[1]!.json().data.id).toBe(agreementId)
   const agreement = await prisma.electronicContract.update({ where: { id: agreementId }, data: { applyNo: 'INCIDENT-' + agreementId, status: 'pending' } })
   expect(JSON.parse(agreement.html).templateParams).toMatchObject({ resolutionNo: decision.resolutionNo, responsibilityLimitAmount: '800.00', settlementAmount: '250.00' })
   const orderContracts = `/api/v1/electronic-contracts?orderId=${order.id}`
   const customerList = await app.inject({ url: orderContracts, headers: { authorization: 'Bearer ' + ownerToken } })
   expect(customerList.json().data).toContainEqual(expect.objectContaining({ id: agreementId, status: 'pending' }))
   expect((await app.inject({ url: orderContracts, headers: { authorization: 'Bearer ' + adminToken } })).json().data).toEqual([])
   await syncContract(prisma, agreementId, { status: vi.fn().mockResolvedValue('pending') } as unknown as JunziqianClient)
   expect((await prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id: decision.id } })).agreementSignedAt).toBeNull()
   const signedClient = { status: vi.fn().mockResolvedValue('signed') } as unknown as JunziqianClient
   await syncContract(prisma, agreementId, signedClient)
   const signed = await prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id: decision.id } })
   expect(signed.agreementSignedAt).toBeInstanceOf(Date)
   expect(signed.agreementSignedById).toBe(ownerId)
   await syncContract(prisma, agreementId, signedClient)
   await expect(prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id: decision.id } })).resolves.toMatchObject({ agreementSignedAt: signed.agreementSignedAt, status: 'confirmed' })
  } finally {
   if (binding.count) await prisma.staffStoreBinding.deleteMany({ where: { accountId: ops.id, storeId } })
   await prisma.orderIncidentResolutionLedger.deleteMany({ where: { orderId: order.id } })
   await prisma.orderIncidentReport.deleteMany({ where: { orderId: order.id } })
   const records = await prisma.electronicContract.findMany({ where: { businessId: order.id } })
   await prisma.electronicContractEvent.deleteMany({ where: { contractId: { in: records.map(row => row.id) } } })
   await prisma.electronicContract.deleteMany({ where: { businessId: order.id } })
   await prisma.fulfillmentTask.delete({ where: { id: task.id } })
   await prisma.order.delete({ where: { id: order.id } })
  }
 })
 it('托管合同不以车辆 VIN 作为签约前置条件',async()=>{
  const binding=await prisma.hostingVehicleBinding.findFirstOrThrow({where:{accountId:ownerId},include:{vehicle:true}})
  const vehicle=binding.vehicle
  vi.spyOn(templateRegistry,'readPdfTemplates').mockResolvedValue([{id:'hosting-pdf-v1',title:'测试托管协议',businessType:'hosting',version:1,fileAssetId:assetId,fileHash:contractHash(pdfBytes),status:'published',providerTemplateNo:'TEST-HOSTING',updatedAt:new Date().toISOString()}])
   const response=await app.inject({method:'POST',url:'/api/admin/v1/electronic-contracts',headers:{authorization:`Bearer ${adminToken}`},payload:{businessType:'hosting',businessId:binding.id,templateId:'hosting-pdf-v1',version:1,templateVersion:1,fields:{},signers:[{accountId:ownerId,fullName:'测试车主',identityType:1,identityCard:'TEST-HOSTING-OWNER-ID',mobile:'13800000000',searchKey:'委托人签署处'},{accountId:adminId,fullName:'测试企业',identityType:11,identityCard:'TEST-HOSTING-ENTERPRISE-ID',email:'test@example.test',searchKey:'运营方签署处'}]}})
   expect(response.statusCode,response.body).toBe(200)
   ids.push(response.json().data.id)
   expect(response.json().data.status).toBe('draft')
 })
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
 it('模板仅声明 PDF 和订单自动带入字段',()=>{expect(contractTemplates.every(t=>t.format==='pdf')).toBe(true);const t=contractTemplates.find(t=>t.id==='rental-pdf-v1');expect(templateFields(t)).toEqual(['lessorName','lessorCreditCode','orderNo','tenantName','tenantIdentity','vehiclePlateNumber','rentalPeriod','payableAmount','vehicleDepositAmount','violationDepositAmount'])})
 it('模板列表和PDF详情权限正确',async()=>{const row=await fixture();expect((await app.inject({url:'/api/admin/v1/electronic-contracts/templates',headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(200);expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${ownerToken}`}})).json().data.format).toBe('pdf');expect((await app.inject({url:`/api/v1/electronic-contracts/${row.id}`,headers:{authorization:`Bearer ${adminToken}`}})).statusCode).toBe(404)})
 it('签署链接仅由当前合同的签署人获取，作废后停止调用供应商', async () => {
  vi.stubEnv('JUNZIQIAN_APP_KEY', crypto.randomUUID())
  vi.stubEnv('JUNZIQIAN_APP_SECRET', crypto.randomUUID())
  vi.stubEnv('JUNZIQIAN_ENVIRONMENT', 'sandbox')
  const signingLink = vi.spyOn(JunziqianClient.prototype, 'signingLink').mockResolvedValue('https://sign.example.test/')
  const row = await fixture('pending')
  const applyNo = crypto.randomUUID()
  await prisma.electronicContract.update({ where: { id: row.id }, data: { applyNo } })
  const requestLink = (token: string) => app.inject({
   method: 'POST',
   url: `/api/v1/electronic-contracts/${row.id}/signing-link`,
   headers: { authorization: `Bearer ${token}` }
  })

  expect((await requestLink(adminToken)).statusCode).toBe(404)
  const response = await requestLink(ownerToken)
  expect(response.statusCode).toBe(200)
  expect(response.headers['cache-control']).toBe('no-store')
  expect(response.json().data.url).toBe('https://sign.example.test/')
  expect(signingLink).toHaveBeenCalledWith(applyNo, expect.objectContaining({ accountId: ownerId }))
  await prisma.electronicContract.update({ where: { id: row.id }, data: { status: 'voided' } })
  expect((await requestLink(ownerToken)).statusCode).toBe(409)
  expect(signingLink).toHaveBeenCalledTimes(1)
 })
 it('已签主合同保留签署事实，仍接受供应商正式作废', async () => {
  const row = await fixture('pending')
  await prisma.electronicContract.update({ where: { id: row.id }, data: { applyNo: crypto.randomUUID() } })
  const status = vi.fn().mockResolvedValueOnce('signed').mockResolvedValueOnce('pending').mockResolvedValueOnce('refused').mockResolvedValueOnce('voided')
  const client = { status } as unknown as JunziqianClient
  await expect(syncContract(prisma, row.id, client)).resolves.toMatchObject({ status: 'signed' })
  await expect(syncContract(prisma, row.id, client)).resolves.toMatchObject({ status: 'signed' })
  await expect(syncContract(prisma, row.id, client)).resolves.toMatchObject({ status: 'signed' })
  await expect(syncContract(prisma, row.id, client)).resolves.toMatchObject({ status: 'voided' })
 })
 it('签署通知必须通过验签，重复的旧版本通知只入箱一次', async () => {
  const appKey = crypto.randomUUID()
  const appSecret = crypto.randomUUID()
  vi.stubEnv('JUNZIQIAN_APP_KEY', appKey)
  vi.stubEnv('JUNZIQIAN_APP_SECRET', appSecret)
  const older = await fixture('superseded')
  const latest = await fixture('pending')
  const applyNo = crypto.randomUUID()
  await prisma.electronicContract.update({ where: { id: older.id }, data: { applyNo } })
  await prisma.electronicContract.update({ where: { id: latest.id }, data: { businessId: older.businessId, version: 2 } })
  const data = JSON.stringify({ applyNo, signStatus: 1 })
  const method = 'sign.status'
  const version = '1.0.0'
  const timestamp = String(Date.now())
  const signature = createHash('sha1').update(
   `data${data}method${method}version${version}timestamp${timestamp}appKey${appKey}appSecret${appSecret}`
  ).digest('hex')
  const notify = (sign: string) => app.inject({
   method: 'POST',
   url: '/api/integrations/junziqian/callback',
   headers: { 'content-type': 'application/x-www-form-urlencoded' },
   payload: new URLSearchParams({ data, method, version, timestamp, appkey: appKey, sign }).toString()
  })

  expect((await notify('0'.repeat(40))).statusCode).toBe(401)
  expect(await prisma.electronicContractEvent.count({ where: { contractId: older.id } })).toBe(0)
  for (const response of [await notify(signature), await notify(signature)]) {
   expect(response.statusCode).toBe(200)
   expect(response.json()).toEqual({ success: true })
  }
  expect(await prisma.electronicContractEvent.count({ where: { contractId: older.id } })).toBe(1)
  expect(await prisma.electronicContractEvent.count({ where: { contractId: latest.id } })).toBe(0)
  const client = { status: vi.fn().mockResolvedValue('signed') } as unknown as JunziqianClient
  await expect(syncContract(prisma, older.id, client)).resolves.toMatchObject({ status: 'superseded' })
  expect(await prisma.electronicContract.findUniqueOrThrow({ where: { id: latest.id } })).toMatchObject({ status: 'pending' })
 })
 it('并发PDF发起只调用供应商一次',async()=>{vi.stubEnv('JUNZIQIAN_SIGNING_ENABLED','true');vi.stubEnv('JUNZIQIAN_CALLBACK_URL','https://callback.example.test');const row=await fixture();const createPdfTemplateContract=vi.fn().mockRejectedValue(new Error('timeout'));const client={createPdfTemplateContract} as unknown as JunziqianClient;await Promise.allSettled([sendContract(prisma,row.id,client),sendContract(prisma,row.id,client)]);expect(createPdfTemplateContract).toHaveBeenCalledTimes(1);expect((await prisma.electronicContract.findUniqueOrThrow({where:{id:row.id}})).status).toBe('uncertain')})
 it('已归档合同文件通过账号归属和私有 OSS 读取',async()=>{
  const id='TEST-ARCHIVE-'+crypto.randomUUID(),bytes=Buffer.from('%PDF-1.7 archived')
  const row=await prisma.electronicContract.create({data:{businessType:'rental',businessId:id,accountId:ownerId,storeId,templateId:'rental-pdf-v1',version:1,title:'已归档合同',html:'{}',contentHash:'archive-test',status:'preserved',archiveStatus:'pending',archiveAssetId:null,archiveHash:null,evidenceAssetId:null,evidenceHash:null,signers:[],createdBy:adminId}});ids.push(row.id)
  const key=`private/contracts/${row.id}/signed/archive.pdf`
  await memoryOss.put(key,bytes,{mime:'application/pdf',headers:{'x-oss-object-acl':'private'}})
  const asset=await prisma.fileAsset.create({data:{kind:`electronic-contract:${id}:signed`,url:'',path:key,objectKey:key,storageProvider:'oss',mirrorStatus:'synced',filename:'archive.pdf',mimeType:'application/pdf',size:bytes.length,uploadedBy:adminId}});archiveAssets.push(asset.id)
  await prisma.electronicContract.update({where:{id:row.id},data:{archiveStatus:'archived',archiveAssetId:asset.id,archiveHash:contractHash(bytes)}})
  await prisma.fileAssetReference.create({data:{assetId:asset.id,ownerType:'electronic-contract',ownerId:row.id,field:'archive',purpose:'signed',visibility:'private'}})
  const userRead=await app.inject({url:`/api/v1/electronic-contracts/${row.id}/file`,headers:{authorization:`Bearer ${ownerToken}`}});expect(userRead.statusCode,userRead.body).toBe(200);expect(userRead.rawPayload).toEqual(bytes)
  const adminRead=await app.inject({url:`/api/admin/v1/electronic-contracts/${row.id}/file`,headers:{authorization:`Bearer ${adminToken}`}});expect(adminRead.statusCode,adminRead.body).toBe(200);expect(adminRead.rawPayload).toEqual(bytes)
 })
})
