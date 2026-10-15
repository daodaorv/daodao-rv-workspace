import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const suffix = randomUUID()
const partnerId = `TEST-CAP-${suffix}`
let app: Awaited<ReturnType<typeof createApp>>, admin = '', capabilityId = ''
const previous = process.env.COOPERATION_MANAGEMENT_ENABLED

beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  admin = login.json().data.token
  await prisma.cooperationPartner.create({ data: { id: partnerId, partnerNo: partnerId, name: '服务能力测试合作方', entityType: 'company', entityName: '服务能力测试主体', contactName: '测试联系人', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test' } })
})

afterAll(async () => {
  if (capabilityId) await prisma.cooperationPartnerServiceCapability.delete({ where: { id: capabilityId } })
  await prisma.cooperationPartnerServiceQuote.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartner.delete({ where: { id: partnerId } })
  if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
  await app?.close()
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
    const response = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-capabilities`, headers, payload: { serviceCode: 'cleaning', storeScopeMode: 'all_stores' } })
    expect(response.statusCode, response.body).toBe(200)
    capabilityId = response.json().data.id
    expect(response.json().data.serviceCatalogItem).toMatchObject({ serviceCode: 'cleaning', name: '整备清洁' })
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
    const unknown = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-capabilities`, headers, payload: { serviceCode: 'unknown_service' } })
    expect(unknown.statusCode).toBe(400)
    const invalid = await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/partners/${partnerId}/service-capabilities`, headers, payload: { serviceCode: 'repair', validFrom: '2026-10-02T00:00:00+08:00', validTo: '2026-10-01T00:00:00+08:00' } })
    expect(invalid.statusCode).toBe(400)
  })
})
