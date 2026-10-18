import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>, admin = ''
const suffix = randomUUID(), partners: string[] = [], accounts: string[] = [], tokens: string[] = [], inquiryIds: string[] = []
const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
const adminBase = '/api/admin/v1/cooperation/service-inquiries'
const partnerBase = '/api/v1/cooperation/my-service-inquiries'
const headers = (token = admin) => ({ authorization: `Bearer ${token}` })
const input = () => ({ businessType: 'service', serviceType: 'repair', serviceName: '车辆维修询价', storeIds: ['store_hz_001'], requirement: { description: '检查空调及供电，分别说明工时与材料' }, partnerIds: partners.slice(0, 2), responseDueAt: new Date(Date.now() + 3600_000).toISOString() })
async function createInquiry() {
  const response = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: input() })
  expect(response.statusCode, response.body).toBe(200)
  inquiryIds.push(response.json().data.id)
  return response.json().data as { id: string; responses: Array<{ id: string; partnerId: string }> }
}

beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  admin = login.json().data.token
  for (let i = 0; i < 3; i++) {
    const account = await prisma.account.create({ data: { phone: `inquiry-${suffix}-${i}`, nickname: '供应商报价测试', passwordHash: 'not-a-login-hash', userType: 'customer', roles: [] } })
    accounts.push(account.id)
    tokens.push(app.jwt.sign({ sub: account.id, phone: account.phone, userType: 'customer', roles: [] }))
    const partner = await prisma.cooperationPartner.create({ data: { partnerNo: `INQ-${suffix}-${i}`, name: `测试维修供应商${i}`, entityType: 'company', entityName: '测试供应主体', contactName: '测试人', contactPhone: '13800000000', status: 'active', accountBindings: { create: { accountId: account.id, createdById: 'test', updatedById: 'test' } }, createdById: 'test', updatedById: 'test', stores: { create: { storeId: 'store_hz_001' } }, serviceCapabilities: { create: { serviceCatalogItemId: 'svc_repair', storeScopeMode: 'all_stores' } } } })
    partners.push(partner.id)
  }
})

afterAll(async () => {
  await prisma.cooperationServiceInquiry.deleteMany({ where: { id: { in: inquiryIds } } })
  await prisma.cooperationPartnerServiceCapability.deleteMany({ where: { partnerId: { in: partners } } })
  await prisma.cooperationSupplierProduct.deleteMany({ where: { partnerId: { in: partners } } })
  await prisma.cooperationPartnerStore.deleteMany({ where: { partnerId: { in: partners } } })
  await prisma.cooperationPartner.deleteMany({ where: { id: { in: partners } } })
  await prisma.account.deleteMany({ where: { id: { in: accounts } } })
  if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
  await app?.close()
})

describe('平台采购供应商询报价', () => {
  it('询价与采购列表按门店及关联单号过滤，不能默默忽略过滤条件', async () => {
    const inquiry = await createInquiry()
    const saved = await prisma.cooperationServiceInquiry.findUniqueOrThrow({ where: { id: inquiry.id } })
    const found = await app.inject({ method: 'GET', url: `${adminBase}?storeId=store_hz_001&sourceNo=${encodeURIComponent(saved.inquiryNo)}`, headers: headers() })
    expect(found.statusCode, found.body).toBe(200)
    expect(found.json().data.items.map((row: { id: string }) => row.id)).toEqual([inquiry.id])
    const absent = await app.inject({ method: 'GET', url: `${adminBase}?storeId=missing-store`, headers: headers() })
    expect(absent.statusCode, absent.body).toBe(200)
    expect(absent.json().data.total).toBe(0)
    const procurement = await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/procurement-orders?storeId=missing-store&sourceNo=missing-no', headers: headers() })
    expect(procurement.statusCode, procurement.body).toBe(200)
    expect(procurement.json().data.total).toBe(0)
  })
  it('仅有效合作方获得本人询价工作台权限，不授予平台管理权限，停用即时撤销', async () => {
    const profile = () => app.inject({ method: 'GET', url: '/api/v1/users/profile', headers: headers(tokens[0]) })
    const active = await profile()
    expect(active.statusCode, active.body).toBe(200)
    expect(active.json().data.permissions).toContain('cooperation.inquiries.self')
    expect(active.json().data.permissions).not.toContain('cooperation.services.manage')
    await prisma.cooperationPartner.update({ where: { id: partners[0] }, data: { status: 'paused' } })
    try {
      const paused = await profile()
      expect(paused.statusCode, paused.body).toBe(200)
      expect(paused.json().data.permissions).not.toContain('cooperation.inquiries.self')
      expect((await app.inject({ method: 'GET', url: partnerBase, headers: headers(tokens[0]) })).statusCode).toBe(403)
    } finally {
      await prisma.cooperationPartner.update({ where: { id: partners[0] }, data: { status: 'active' } })
    }
  })

  it('指定门店服务能力默认沿用合作方范围，显式子范围不能越权或被忽略', async () => {
    const capability = await prisma.cooperationPartnerServiceCapability.findFirstOrThrow({ where: { partnerId: partners[0] } })
    const foreignStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } } })
    const candidateIds = async (storeId: string) => {
      const response = await app.inject({ method: 'GET', url: `${adminBase}/options?serviceType=repair&storeIds=${storeId}`, headers: headers() })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.partners.map((row: { id: string }) => row.id) as string[]
    }
    try {
      await prisma.cooperationPartnerServiceCapability.update({ where: { id: capability.id }, data: { storeScopeMode: 'selected_stores', configSnapshot: {} } })
      expect(await candidateIds('store_hz_001')).toContain(partners[0])
      expect(await candidateIds(foreignStore.id)).not.toContain(partners[0])
      const inquiry = await createInquiry()
      const reply = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 12000 } })
      expect(reply.statusCode, reply.body).toBe(200)
      const select = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId: reply.json().data.id, reason: '沿用合作方指定门店' } })
      expect(select.statusCode, select.body).toBe(200)
      for (const storeIds of [[], [foreignStore.id], 'store_hz_001', null, ['store_hz_001', null]]) {
        await prisma.cooperationPartnerServiceCapability.update({ where: { id: capability.id }, data: { configSnapshot: { storeIds } } })
        expect(await candidateIds('store_hz_001')).not.toContain(partners[0])
        const rejected = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: input() })
        expect(rejected.statusCode, rejected.body).toBe(400)
      }
      await prisma.cooperationPartnerServiceCapability.update({ where: { id: capability.id }, data: { configSnapshot: { storeIds: ['store_hz_001', foreignStore.id] } } })
      expect(await candidateIds('store_hz_001')).toContain(partners[0])
      expect(await candidateIds(foreignStore.id)).not.toContain(partners[0])
    } finally {
      await prisma.cooperationPartnerServiceCapability.update({ where: { id: capability.id }, data: { storeScopeMode: 'all_stores', configSnapshot: {} } })
    }
  })

  it.each(['campsite', 'tour'] as const)('支持%s供应商定向询价，不要求客户服务目录对外可见', async serviceType => {
    await prisma.cooperationSupplierProduct.create({ data: { partnerId: partners[0], code: `test-${serviceType}`, name: '测试采购服务', serviceType, businessType: serviceType, pricingUnit: 'fixed' } })
    const created = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: { ...input(), businessType: serviceType, serviceType, partnerIds: [partners[0]] } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id
    inquiryIds.push(id)
    const replied = await app.inject({ method: 'POST', url: `${partnerBase}/${id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 8800 } })
    expect(replied.statusCode, replied.body).toBe(200)
    const selected = await app.inject({ method: 'POST', url: `${adminBase}/${id}/select`, headers: headers(), payload: { responseId: replied.json().data.id, reason: '确认采购服务范围' } })
    expect(selected.statusCode, selected.body).toBe(200)
    expect(selected.json().data.selectionSnapshot.priceCents).toBe(8800)
  })

  it('两份报价并发选定只能成功一份，且选定记录不可被其他供应商覆盖', async () => {
    const inquiry = await createInquiry()
    const replies = await Promise.all(tokens.slice(0, 2).map((token, index) => app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(token), payload: { priceCents: 10000 + index * 2000 } })))
    replies.forEach(reply => expect(reply.statusCode, reply.body).toBe(200))
    const choices = await Promise.all(replies.map(reply => app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId: reply.json().data.id, reason: '并发采购确认测试' } })))
    expect(choices.map(choice => choice.statusCode).sort()).toEqual([200, 409])
    expect(await prisma.cooperationServiceInquiryResponse.count({ where: { inquiryId: inquiry.id, status: 'selected' } })).toBe(1)
    expect(await prisma.adminAuditLog.count({ where: { targetId: inquiry.id, action: 'cooperation.inquiry.select' } })).toBe(1)
  })

  it('未登录及关闭业务开关时不开放询报价，回复拒绝负数和冒用合作方字段', async () => {
    expect((await app.inject({ method: 'GET', url: partnerBase })).statusCode).toBe(401)
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'false'
    try {
      expect((await app.inject({ method: 'GET', url: partnerBase, headers: headers(tokens[0]) })).statusCode).toBe(503)
      expect((await app.inject({ method: 'GET', url: adminBase, headers: headers() })).statusCode).toBe(503)
    } finally { process.env.COOPERATION_MANAGEMENT_ENABLED = 'true' }
    const inquiry = await createInquiry()
    for (const body of [{ priceCents: -1 }, { priceCents: 100, partnerId: partners[1] }, { priceCents: 1.5 }]) {
      const response = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: body })
      expect(response.statusCode, response.body).toBe(400)
    }
  })

  it('仅被邀请的有效供应商可查看和回复，彼此报价不可见', async () => {
    const options = await app.inject({ method: 'GET', url: `${adminBase}/options?serviceType=repair&storeIds=store_hz_001`, headers: headers() })
    expect(options.statusCode, options.body).toBe(200)
    expect(options.json().data.partners.map((row: { id: string }) => row.id)).toEqual(expect.arrayContaining(partners))
    const inquiry = await createInquiry()
    expect(inquiry.responses).toHaveLength(2)
    const foreignList = await app.inject({ method: 'GET', url: partnerBase, headers: headers(tokens[2]) })
    expect(foreignList.statusCode, foreignList.body).toBe(200)
    expect(foreignList.json().data.items.map((row: { id: string }) => row.id)).not.toContain(inquiry.id)
    const foreignReply = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[2]), payload: { priceCents: 12000 } })
    expect(foreignReply.statusCode, foreignReply.body).toBe(404)
    const reply = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 12000, pricingUnit: 'fixed', note: '含工时及材料' } })
    expect(reply.statusCode, reply.body).toBe(200)
    expect(reply.json().data).toMatchObject({ partnerId: partners[0], priceCents: 12000, status: 'submitted' })
    const own = await app.inject({ method: 'GET', url: partnerBase, headers: headers(tokens[1]) })
    expect(own.statusCode, own.body).toBe(200)
    const row = own.json().data.items.find((item: { id: string }) => item.id === inquiry.id)
    expect(row.responses).toHaveLength(1)
    expect(row.responses[0].partnerId).toBe(partners[1])
    expect(row.responses[0].priceCents).toBeNull()
    expect(row).not.toHaveProperty('selectionSnapshot')
  })

  it('选定报价冻结价格，重复选择幂等，不允许后续供应商改价', async () => {
    const inquiry = await createInquiry()
    const reply = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 15600, note: '包工包料' } })
    expect(reply.statusCode, reply.body).toBe(200)
    const responseId = reply.json().data.id
    const selection = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId, reason: '确认服务内容和价格' } })
    expect(selection.statusCode, selection.body).toBe(200)
    expect(selection.json().data).toMatchObject({ status: 'awarded', selectionSnapshot: { responseId, partnerId: partners[0], priceCents: 15600, note: '包工包料' } })
    const repeat = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId, reason: '重复操作' } })
    expect(repeat.statusCode, repeat.body).toBe(200)
    const changed = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 20000 } })
    expect(changed.statusCode, changed.body).toBe(409)
    expect(await prisma.adminAuditLog.count({ where: { targetId: inquiry.id, action: 'cooperation.inquiry.select' } })).toBe(1)
  })

  it('选定后生成采购履约单，供应商提交完工并验收后才生成应付', async () => {
    const inquiry = await createInquiry()
    const reply = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 15600, note: '包工包料' } })
    expect(reply.statusCode, reply.body).toBe(200)
    const selected = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId: reply.json().data.id, reason: '确认采购供应商' } })
    expect(selected.statusCode, selected.body).toBe(200)
    const list = await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/procurement-orders', headers: headers() })
    expect(list.statusCode, list.body).toBe(200)
    const order = list.json().data.items.find((item: { inquiryId: string }) => item.inquiryId === inquiry.id)
    expect(order).toMatchObject({ partnerId: partners[0], status: 'pending_fulfillment', quotedCents: 15600, fulfillmentTaskId: expect.any(String), fulfillmentTaskStatus: 'pending_source' })
    const task = await prisma.serviceWorkOrder.findFirst({ where: { sourceType: 'supplier_procurement', sourceId: order.id } })
    expect(task).toMatchObject({ id: expect.any(String), serviceCode: 'repair', status: 'pending_source', executorSnapshot: { partnerId: partners[0] } })
    expect(order.workOrderId).toBe(task!.id)
    const replay = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId: reply.json().data.id, reason: '重复确认不生成新工单' } })
    expect(replay.statusCode, replay.body).toBe(200)
    expect(await prisma.serviceWorkOrder.count({ where: { sourceType: 'supplier_procurement', sourceId: order.id } })).toBe(1)
    for (const query of ['storeId=missing-store', 'sourceNo=does-not-exist-task3']) {
      const filtered = await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/procurement-orders?' + query, headers: headers() })
      expect(filtered.statusCode, filtered.body).toBe(200)
      expect(filtered.json().data.total).toBe(0)
    }
    const matched = await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/procurement-orders?storeId=store_hz_001&sourceNo=' + encodeURIComponent(order.procurementNo), headers: headers() })
    expect(matched.json().data.items.map((row: { id: string }) => row.id)).toEqual([order.id])
    const own = await app.inject({ method: 'GET', url: '/api/v1/cooperation/my-procurement-orders', headers: headers(tokens[0]) })
    expect(own.statusCode, own.body).toBe(200)
    expect(own.json().data.items.map((item: { id: string }) => item.id)).toContain(order.id)
    await prisma.fileAsset.create({ data: { id: 'asset-repair-1', kind: 'procurement-evidence', url: '/private/asset-repair-1', path: 'private/asset-repair-1', filename: 'repair.jpg', mimeType: 'image/jpeg', size: 10, uploadedBy: accounts[0], storageProvider: 'oss', objectKey: `private/cooperation-procurement-orders/${order.id}/completion-evidence/asset-repair-1.jpg` } })
    const completed = await app.inject({ method: 'POST', url: `/api/v1/cooperation/my-procurement-orders/${order.id}/complete`, headers: headers(tokens[0]), payload: { completionNote: '已完成维修并上传现场记录', evidenceAssetIds: ['asset-repair-1'] } })
    expect(completed.statusCode, completed.body).toBe(200)
    expect(completed.json().data.status).toBe('pending_acceptance')
    expect(await prisma.serviceWorkOrder.findUnique({ where: { id: task!.id } })).toMatchObject({ status: 'pending_acceptance' })
    const rejectUrl = `/api/admin/v1/cooperation/procurement-orders/${order.id}/return`
    expect((await app.inject({ method: 'POST', url: rejectUrl, headers: headers(tokens[1]), payload: { note: '越权退回' } })).statusCode).toBe(403)
    const returned = await app.inject({ method: 'POST', url: rejectUrl, headers: headers(), payload: { note: '维修结果不合格，原单整改' } })
    expect(returned.statusCode, returned.body).toBe(200)
    expect(returned.json().data.status).toBe('returned_for_rework')
    expect(await prisma.serviceWorkOrder.findUnique({ where: { id: task!.id } })).toMatchObject({ status: 'returned_for_rework' })
    expect((await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/procurement-orders/${order.id}/accept`, headers: headers(), payload: {} })).statusCode).toBe(409)
    const reworked = await app.inject({ method: 'POST', url: `/api/v1/cooperation/my-procurement-orders/${order.id}/complete`, headers: headers(tokens[0]), payload: { completionNote: '原单整改完成', evidenceAssetIds: ['asset-repair-1'] } })
    expect(reworked.statusCode, reworked.body).toBe(200)
    expect(await prisma.supplierSettlement.findFirst({ where: { sourceType: 'supplier_procurement', sourceId: order.id } })).toBeNull()
    const accepted = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/procurement-orders/${order.id}/accept`, headers: headers(), payload: { note: '已核验供应商完工记录' } })
    expect(accepted.statusCode, accepted.body).toBe(200)
    expect(accepted.json().data.status).toBe('completed')
    expect(await prisma.serviceWorkOrder.findUnique({ where: { id: task!.id } })).toMatchObject({ status: 'completed' })
    expect(await prisma.serviceWorkOrder.count({ where: { sourceType: 'supplier_procurement', sourceId: order.id } })).toBe(1)
    expect(await prisma.supplierSettlement.findUnique({ where: { subjectId_sourceType_sourceId: { subjectId: partners[0], sourceType: 'supplier_procurement', sourceId: order.id } } })).toMatchObject({ approvedCents: 15600, status: 'pending' })
  })

  it('截止和取消后禁止回复，未报价不能被选中', async () => {
    const inquiry = await createInquiry()
    const premature = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/select`, headers: headers(), payload: { responseId: inquiry.responses[0].id, reason: '不能选定尚未报价' } })
    expect(premature.statusCode, premature.body).toBe(409)
    await prisma.cooperationServiceInquiry.update({ where: { id: inquiry.id }, data: { responseDueAt: new Date(Date.now() - 1000) } })
    const expired = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 10000 } })
    expect(expired.statusCode, expired.body).toBe(409)
    const cancelled = await app.inject({ method: 'POST', url: `${adminBase}/${inquiry.id}/cancel`, headers: headers(), payload: { reason: '取消此次采购需求' } })
    expect(cancelled.statusCode, cancelled.body).toBe(200)
    const afterCancel = await app.inject({ method: 'POST', url: `${partnerBase}/${inquiry.id}/responses`, headers: headers(tokens[0]), payload: { priceCents: 10000 } })
    expect(afterCancel.statusCode, afterCancel.body).toBe(409)
  })

  it('拒绝整备询价、超出合作门店、停用供应商及越权平台操作', async () => {
    const cleaning = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: { ...input(), serviceType: 'cleaning' } })
    expect(cleaning.statusCode, cleaning.body).toBe(400)
    const foreignStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } } })
    const outside = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: { ...input(), storeIds: [foreignStore.id] } })
    expect(outside.statusCode, outside.body).toBe(400)
    await prisma.cooperationPartner.update({ where: { id: partners[1] }, data: { status: 'paused' } })
    try {
      const inactive = await app.inject({ method: 'POST', url: adminBase, headers: headers(), payload: input() })
      expect(inactive.statusCode, inactive.body).toBe(400)
    } finally { await prisma.cooperationPartner.update({ where: { id: partners[1] }, data: { status: 'active' } }) }
    const denied = await app.inject({ method: 'POST', url: adminBase, headers: headers(tokens[0]), payload: input() })
    expect(denied.statusCode, denied.body).toBe(403)
  })
})
