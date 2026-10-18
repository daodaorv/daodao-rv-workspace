import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>, admin = '', customer = '', platformOrderId = ''
const suffix = randomUUID(), partnerId = 'TEST-SERVICE-P-' + suffix, ruleId = 'TEST-SERVICE-R-' + suffix, quoteId = 'TEST-SERVICE-Q-' + suffix
const orderIds: string[] = []
const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
const headers = () => ({ authorization: 'Bearer ' + admin })
const base = '/api/admin/v1/cooperation/services'
const input = () => ({ requestId: randomUUID(), partnerId, ruleId, quoteId, orderType: 'external', externalOrderNo: `EXT-${randomUUID()}`, vehicleId: 'vehicle_001', storeId: 'store_hz_001', vehicleName: '测试合作车辆', licensePlate: '浙A临时测试', vehicleType: 'motorhome_c', contactName: '测试经办人', contactPhone: '13800000000', services: ['pickup', 'return', 'parking'], expectedStartAt: '2026-09-01T15:00:00+08:00', expectedEndAt: '2026-09-15T09:00:00+08:00', payer: { kind: 'partner', partnerId }, remark: '隔离测试预约' })
beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  for (const phone of ['13900000000', '13800000000']) {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    if (phone === '13900000000') admin = response.json().data.token
    else customer = response.json().data.token
  }
  const customerAccount = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const platformOrder = await prisma.order.create({ data: {
    orderNo: `TEST-SERVICE-ORDER-${suffix}`,
    accountId: customerAccount.id,
    vehicleId: 'vehicle_001',
    pickupStoreId: 'store_hz_001',
    returnStoreId: 'store_hz_001',
    pickupTime: new Date('2026-09-01T15:00:00+08:00'),
    returnTime: new Date('2026-09-15T09:00:00+08:00'),
    status: 'pending_payment',
    totalAmount: 100000,
    actualAmount: 100000,
    contactName: '测试经办人',
    contactPhone: '13800000000',
    contactIdCard: 'TEST-SERVICE-ORDER-ID',
  } })
  platformOrderId = platformOrder.id
  await prisma.cooperationPartner.create({ data: { id: partnerId, partnerNo: partnerId, name: '测试合作方', entityType: 'company', entityName: '测试付款主体', contactName: '测试经办人', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test', stores: { create: { storeId: 'store_hz_001' } } } })
  await prisma.cooperationPartnerServiceCapability.createMany({ data: [
    { partnerId, serviceCatalogItemId: 'svc_handover', storeScopeMode: 'selected_stores', configSnapshot: {}, status: 'active' },
    { partnerId, serviceCatalogItemId: 'svc_parking', storeScopeMode: 'selected_stores', configSnapshot: { storeIds: ['store_hz_001'] }, status: 'active' },
  ] })
  const last = await prisma.cooperationBusinessRule.findFirst({ where: { businessType: 'temporary' }, orderBy: { version: 'desc' } })
  await prisma.cooperationBusinessRule.create({ data: { id: ruleId, businessType: 'temporary', version: (last?.version ?? 0) + 1, name: '测试临时合作收费', status: 'approved', createdById: 'test', config: { businessType: 'temporary', handoverPairCents: 37500, parkingDayCents: 1000, longStayRule: 'calendar_boundary_eight_hours', revenueShare: [] } } })
  await prisma.cooperationPartnerServiceQuote.create({ data: { id: quoteId, partnerId, serviceCatalogItemId: 'svc_handover', version: 1, storeScopeMode: 'selected_stores', storeIdsSnapshot: ['store_hz_001'], priceCents: 37500, pricingUnit: 'per_service', status: 'approved', reviewedAt: new Date(), createdById: 'test' } })
})
afterAll(async () => {
  if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: orderIds } } })
  await prisma.cooperationServiceOrder.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartnerServiceQuote.deleteMany({ where: { partnerId } })
  await prisma.cooperationBusinessRule.deleteMany({ where: { id: ruleId } })
  await prisma.cooperationPartnerStore.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartnerServiceCapability.deleteMany({ where: { partnerId } })
  await prisma.store.updateMany({ where: { id: 'store_hz_001', ownerPartnerId: partnerId }, data: { ownerPartnerId: null } })
  await prisma.cooperationPartner.deleteMany({ where: { id: partnerId } })
  await prisma.order.deleteMany({ where: { id: platformOrderId } })
  await app?.close()
  await prisma.$disconnect()
})

describe('合作服务预约不虚构停车事实与收入', () => {
  it('新预约契约只提交订单、车辆和目录项目，平台订单自动形成合作方应付', async () => {
    const platform = await prisma.order.findUniqueOrThrow({ where: { id: platformOrderId } })
    const store = await prisma.store.findUniqueOrThrow({ where: { id: platform.pickupStoreId }, select: { ownerPartnerId: true } })
    if (!store.ownerPartnerId) await prisma.store.update({ where: { id: platform.pickupStoreId }, data: { ownerPartnerId: partnerId } })
    const response = await app.inject({ method: 'POST', url: base, headers: headers(), payload: { requestId: randomUUID(), orderType: 'platform', orderId: platform.id, vehicleId: platform.vehicleId, storeId: platform.pickupStoreId, serviceCode: 'parking', expectedStartAt: '2026-09-01T15:00:00+08:00', expectedEndAt: null, remark: '按平台订单预约' } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toMatchObject({ orderType: 'platform', orderId: platform.id, vehicleId: platform.vehicleId, settlementDirection: 'payable', quoteId: null })
  })
  it('以车辆ID关联订单来源，平台订单必须与车辆及门店一致', async () => {
    const platform = await prisma.order.findUniqueOrThrow({ where: { id: platformOrderId } })
    const body = { ...input(), orderType: 'platform', orderId: platform.id, vehicleId: platform.vehicleId, externalOrderNo: '' }
    const response = await app.inject({ method: 'POST', url: base, headers: headers(), payload: body })
    expect(response.statusCode, response.body).toBe(200)
    const saved = response.json().data
    orderIds.push(saved.id)
    expect(saved).toMatchObject({ orderType: 'platform', orderId: platform.id, vehicleId: platform.vehicleId, settlementDirection: 'payable' })
    expect(await prisma.serviceWorkOrder.findUnique({ where: { id: saved.workOrderId } })).toMatchObject({ vehicleId: platform.vehicleId })
    const wrong = await prisma.vehicle.findFirstOrThrow({ where: { id: { not: platform.vehicleId } } })
    for (const override of [{ vehicleId: wrong.id }, { orderId: 'missing' }, { externalOrderNo: '不可混入外部单号' }]) {
      const invalid = await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, requestId: randomUUID(), ...override } })
      expect(invalid.statusCode, invalid.body).toBe(400)
    }
  })
  it('外部订单必须指定真实车辆ID和外部单号，不按车牌猜测车辆', async () => {
    const vehicle = await prisma.vehicle.findFirstOrThrow()
    const body = { ...input(), orderType: 'external', vehicleId: vehicle.id, externalOrderNo: 'EXT-' + suffix }
    const response = await app.inject({ method: 'POST', url: base, headers: headers(), payload: body })
    expect(response.statusCode, response.body).toBe(200)
    const saved = response.json().data
    orderIds.push(saved.id)
    expect(saved).toMatchObject({ orderType: 'external', vehicleId: vehicle.id, orderId: null, settlementDirection: 'receivable' })
    for (const override of [{ vehicleId: 'missing' }, { vehicleId: undefined }, { externalOrderNo: '' }, { orderId: 'not-external' }]) {
      const invalid = await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, requestId: randomUUID(), ...override } })
      expect(invalid.statusCode, invalid.body).toBe(400)
    }
  })
  it('未登录、客户身份和关闭开关不能访问', async () => {
    expect((await app.inject({ method: 'GET', url: base })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: base, headers: { authorization: 'Bearer ' + customer } })).statusCode).toBe(403)
    delete process.env.COOPERATION_MANAGEMENT_ENABLED
    expect((await app.inject({ method: 'GET', url: base, headers: headers() })).statusCode).toBe(503)
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  })
  it('固定快照并发重试只建一次，不接受预计费用和未知车型', async () => {
    const body = { ...input(), externalOrderNo: `FIXED-${randomUUID()}` }
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, amountCents: 15000 } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, vehicleType: '自定义车型' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, expectedEndAt: '2026-08-01T00:00:00+08:00' } })).statusCode).toBe(400)
    const responses = await Promise.all([0, 1].map(() => app.inject({ method: 'POST', url: base, headers: headers(), payload: body })))
    for (const response of responses) expect(response.statusCode, response.body).toBe(200)
    const order = responses[0]!.json().data
    orderIds.push(order.id)
    expect(responses[1]!.json().data.id).toBe(order.id)
    expect(order).toMatchObject({ status: 'pending', version: 1, orderType: 'external', vehicleId: 'vehicle_001', serviceCode: 'handover', services: ['handover', 'parking'], workOrderId: expect.any(String), workOrderNo: expect.any(String), workOrderStatus: 'pending_source', payer: { kind: 'partner', partnerId, name: '测试付款主体' }, quoteId, ruleSnapshot: { quoteSnapshot: { id: quoteId, priceCents: 37500 }, legacyServices: ['parking', 'pickup', 'return'] } })
    for (const response of responses) expect(response.json().data).toMatchObject({ workOrderId: order.workOrderId, workOrderNo: expect.any(String), workOrderStatus: 'pending_source', workOrderServiceCode: 'handover' })
    const replay = await app.inject({ method: 'POST', url: base, headers: headers(), payload: body })
    expect(replay.statusCode, replay.body).toBe(200)
    expect(replay.json().data).toMatchObject({ id: order.id, workOrderId: order.workOrderId, workOrderNo: order.workOrderNo, workOrderStatus: 'pending_source', workOrderServiceCode: 'handover' })
    expect(order).not.toHaveProperty('amountCents')
    expect(order).not.toHaveProperty('enteredAt')
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, licensePlate: '浙A其他车辆' } })).statusCode).toBe(409)
    await prisma.cooperationPartner.update({ where: { id: partnerId }, data: { entityName: '更新后的主体' } })
    expect((await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id: order.id } })).payer).toMatchObject({ name: '测试付款主体' })
  })
  it('其他付款名称不创建合作方，外部订单不能重复，撤回受版本保护', async () => {
    const count = await prisma.cooperationPartner.count()
    const body = { ...input(), orderType: 'external', externalOrderNo: suffix, payer: { kind: 'other', name: '临时付款责任人' } }
    const response = await app.inject({ method: 'POST', url: base, headers: headers(), payload: body })
    expect(response.statusCode, response.body).toBe(200)
    const order = response.json().data
    orderIds.push(order.id)
    expect(await prisma.cooperationPartner.count()).toBe(count)
    expect(order.payer).toEqual(body.payer)
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, requestId: randomUUID() } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: base + '/' + order.id + '/status', headers: headers(), payload: { expectedVersion: 1, status: 'withdrawn', reason: '合作方取消预约' } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: base + '/' + order.id + '/status', headers: headers(), payload: { expectedVersion: 1, status: 'rejected', reason: '重复处理不得覆盖' } })).statusCode).toBe(409)
    const searched = (await app.inject({ method: 'GET', url: base + '?keyword=' + encodeURIComponent(body.externalOrderNo), headers: headers() })).json().data.items
    expect(searched.map((item: { id: string }) => item.id)).toContain(order.id)
    expect(await prisma.cooperationServiceOrder.count({ where: { externalOrderNo: body.externalOrderNo } })).toBe(1)
  })
  it('外部订单必须绑定真实车辆，车牌与 vehicleId 不一致时拒绝', async () => {
    const body = { ...input(), orderType: 'external', externalOrderNo: `vehicle-${randomUUID()}` }
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...body, vehicleId: 'missing-vehicle' } })).statusCode).toBe(400)
  })
  it('无效付款方、门店、规则以及暂停合作方不能创建新业务', async () => {
    for (const override of [{ payer: { kind: 'partner', partnerId: 'missing' } }, { storeId: 'missing' }, { quoteId: 'missing' }, { payer: { kind: 'partner', partnerId, name: '夹带其他名称' } }]) {
      expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: { ...input(), ...override } })).statusCode).toBe(400)
    }
    await prisma.cooperationPartner.update({ where: { id: partnerId }, data: { status: 'paused' } })
    expect((await app.inject({ method: 'POST', url: base, headers: headers(), payload: input() })).statusCode).toBe(400)
  })
})
