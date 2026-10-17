import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const suffix = randomUUID()
const partnerId = `TEST-CAP-${suffix}`
let app: Awaited<ReturnType<typeof createApp>>, admin = ''
const capabilityUrl = `/api/admin/v1/cooperation/partners/${partnerId}/service-capabilities`
const previous = process.env.COOPERATION_MANAGEMENT_ENABLED

beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const databaseName = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  const identity = await app.inject({ method: 'GET', url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN! } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(databaseName)
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  admin = login.json().data.token
  await prisma.cooperationPartner.create({ data: { id: partnerId, partnerNo: partnerId, name: '服务能力测试合作方', entityType: 'company', entityName: '服务能力测试主体', contactName: '测试联系人', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test' } })
})

afterAll(async () => {
  await prisma.cooperationPartnerServiceCapability.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartnerServiceQuote.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartner.delete({ where: { id: partnerId } })
  if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
  await app?.close()
})

beforeEach(async () => {
  await prisma.cooperationPartnerServiceCapability.deleteMany({ where: { partnerId } })
})

describe('合作方服务能力契约', () => {
  it('creates a draft quote and prevents it from being used before approval', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const created = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-quotes`, headers, payload: { serviceCode: 'repair', storeScopeMode: 'all_stores', priceCents: 6800, pricingUnit: 'per_service' } })
    expect(created.statusCode, created.body).toBe(200)
    expect(created.json().data).toMatchObject({ status: 'draft', priceCents: 6800, pricingUnit: 'per_service' })
    const list = await app.inject({ method: 'GET', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-quotes`, headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data).toHaveLength(1)
    const review = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-quotes/${created.json().data.id}/review`, headers, payload: { decision: 'approve', reason: '测试审核通过' } })
    expect(review.statusCode, review.body).toBe(200)
    expect(review.json().data.status).toBe('approved')
  })

  it('saves a catalog-backed capability and returns it in the partner profile', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const response = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [{ serviceCode: 'cleaning', storeScopeMode: 'all_stores' }] } })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.items[0].serviceCatalogItem).toMatchObject({ serviceCode: 'cleaning', name: '整备清洁' })
    const profile = await app.inject({ method: 'GET', url: `/api/admin/v1/cooperation/partners/${partnerId}/profile`, headers })
    expect(profile.statusCode).toBe(200)
    expect(profile.json().data.serviceCapabilities).toHaveLength(1)
  })

  it('拒绝整备报价，整备只能按固定套餐发布任务', async () => {
    const result = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-quotes`, headers: { authorization: `Bearer ${admin}` }, payload: { serviceCode: 'cleaning', storeScopeMode: 'all_stores', priceCents: 6800 } })
    expect(result.statusCode, result.body).toBe(400)
    expect(await prisma.cooperationPartnerServiceQuote.count({ where: { partnerId, serviceCatalogItem: { serviceCode: 'cleaning' } } })).toBe(0)
  })

  it('rejects unknown services and invalid validity ranges', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const unknown = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [{ serviceCode: 'unknown_service' }] } })
    expect(unknown.statusCode).toBe(400)
    const invalid = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [{ serviceCode: 'repair', validFrom: '2026-10-02T00:00:00+08:00', validTo: '2026-10-01T00:00:00+08:00' }] } })
    expect(invalid.statusCode).toBe(400)
  })

  it('批量新增更新保持未提交项及未提交配置，重复保存不产生重复能力', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const first = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [
      { serviceCode: 'repair', storeScopeMode: 'all_stores', configSnapshot: { note: '保留配置' }, validTo: '2030-01-01T00:00:00Z' },
      { serviceCode: 'maintenance', storeScopeMode: 'all_stores' }
    ] } })
    expect(first.statusCode, first.body).toBe(200)
    expect(first.json().data.items).toHaveLength(2)
    for (let repeat = 0; repeat < 2; repeat++) {
      const saved = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [{ serviceCode: 'repair', status: 'inactive' }] } })
      expect(saved.statusCode, saved.body).toBe(200)
      expect(saved.json().data.items[0]).toMatchObject({ status: 'inactive', storeScopeMode: 'all_stores', configSnapshot: { note: '保留配置' }, validTo: '2030-01-01T00:00:00.000Z' })
    }
    const rows = await prisma.cooperationPartnerServiceCapability.findMany({ where: { partnerId } })
    expect(rows).toHaveLength(2)
    expect(rows.filter(item => item.status === 'active')).toHaveLength(1)
  })

  it('批量任一项无效不新增也不覆盖已有能力', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const catalog = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    const initial = await prisma.cooperationPartnerServiceCapability.create({ data: { partnerId, serviceCatalogItemId: catalog.id, configSnapshot: { note: '原值' } } })
    for (const badItem of [
      { serviceCode: 'unknown-service' },
      { serviceCode: 'parking', validFrom: '2031-01-01T00:00:00Z', validTo: '2030-01-01T00:00:00Z' },
      { serviceCode: 'parking', configSnapshot: { storeIds: ['missing-store'] } },
      { serviceCode: 'parking', configSnapshot: { storeIds: [123] } }
    ]) {
      const result = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items: [{ serviceCode: 'repair', status: 'inactive' }, { serviceCode: 'maintenance' }, badItem] } })
      expect(result.statusCode, result.body).toBe(400)
      expect(await prisma.cooperationPartnerServiceCapability.findMany({ where: { partnerId } })).toEqual([initial])
    }
  })

  it('拒绝空批次和重复服务编码，并按合并后有效期校验更新', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const catalog = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    await prisma.cooperationPartnerServiceCapability.create({ data: { partnerId, serviceCatalogItemId: catalog.id, validTo: new Date('2030-01-01T00:00:00Z') } })
    for (const items of [[], [{ serviceCode: 'repair' }, { serviceCode: 'repair' }], [{ serviceCode: 'repair', validFrom: '2031-01-01T00:00:00Z' }]]) {
      const result = await app.inject({ method: 'POST', url: `${capabilityUrl}/batch`, headers, payload: { items } })
      expect(result.statusCode, result.body).toBe(400)
    }
  })

  it('PATCH可停用恢复，DELETE删除能力且不修改目录、报价或其他合作方', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const catalog = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    const row = await prisma.cooperationPartnerServiceCapability.create({ data: { partnerId, serviceCatalogItemId: catalog.id } })
    const quotesBefore = await prisma.cooperationPartnerServiceQuote.count({ where: { partnerId } })
    for (const method of ['PATCH', 'DELETE'] as const) {
      const foreign = await app.inject({ method, url: `/api/admin/v1/cooperation/partners/other-partner/service-capabilities/${row.id}`, headers, ...(method === 'PATCH' ? { payload: { status: 'inactive' } } : {}) })
      expect(foreign.statusCode).toBe(404)
      expect((await prisma.cooperationPartnerServiceCapability.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('active')
    }
    for (const status of ['inactive', 'active']) {
      const changed = await app.inject({ method: 'PATCH', url: `${capabilityUrl}/${row.id}`, headers, payload: { status } })
      expect(changed.statusCode, changed.body).toBe(200)
      expect((await prisma.cooperationPartnerServiceCapability.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(status)
      const profile = await app.inject({ method: 'GET', url: `/api/admin/v1/cooperation/partners/${partnerId}/profile`, headers })
      expect(profile.json().data.serviceCapabilities).toEqual([expect.objectContaining({ id: row.id, status })])
    }
    const removed = await app.inject({ method: 'DELETE', url: `${capabilityUrl}/${row.id}`, headers })
    expect(removed.statusCode, removed.body).toBe(200)
    expect(removed.json().data).toEqual({ deleted: true })
    expect(await prisma.cooperationPartnerServiceCapability.findUnique({ where: { id: row.id } })).toBeNull()
    expect(await prisma.serviceCatalogItem.findUnique({ where: { id: catalog.id } })).not.toBeNull()
    expect(await prisma.cooperationPartnerServiceQuote.count({ where: { partnerId } })).toBe(quotesBefore)
  })

  it('能力写入受认证、平台权限及开关限制，旧单项保存入口不再写入', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13800000000', password: 'Passw0rd!' } })
    const customerHeaders = { authorization: `Bearer ${login.json().data.token}` }
    for (const operation of [
      { method: 'POST' as const, url: `${capabilityUrl}/batch`, payload: { items: [{ serviceCode: 'repair' }] } },
      { method: 'PATCH' as const, url: `${capabilityUrl}/unknown`, payload: { status: 'inactive' } },
      { method: 'DELETE' as const, url: `${capabilityUrl}/unknown` }
    ]) {
      expect((await app.inject(operation)).statusCode).toBe(401)
      expect((await app.inject({ ...operation, headers: customerHeaders })).statusCode).toBe(403)
      process.env.COOPERATION_MANAGEMENT_ENABLED = 'false'
      try { expect((await app.inject({ ...operation, headers })).statusCode).toBe(503) }
      finally { process.env.COOPERATION_MANAGEMENT_ENABLED = 'true' }
    }
    const old = await app.inject({ method: 'POST', url: capabilityUrl, headers, payload: { serviceCode: 'repair' } })
    expect(old.statusCode).toBe(404)
    expect(await prisma.cooperationPartnerServiceCapability.count({ where: { partnerId } })).toBe(0)
  })
})
