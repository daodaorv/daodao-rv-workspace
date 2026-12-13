import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let token: string
const input = { name: '封顶测试费用', businessLine: 'rental', feeType: 'service', quantityUnit: null, pricingUnit: 'per_day', priceCents: 5000, maxDays: 5, maxQuantity: null, excludeFromCommission: true,  }

describe('增值费用删除和封顶接口', () => {
  beforeAll(async () => {
    app = await createApp()
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    expect(response.statusCode).toBe(200)
    token = response.json().data.token
  })
  afterAll(async () => { await app.close() })

  async function createFee(code: string) {
    return prisma.valueFee.create({ data: { ...input, code, scopeType: 'platform', scope: {} } })
  }
  function remove(id: string, version = 1, authToken = token) {
    return app.inject({ method: 'DELETE', url: `/api/admin/v1/value-fees/${id}`, headers: { authorization: `Bearer ${authToken}` }, payload: { version } })
  }

  it('deletes an unused fee and retains its audit snapshot', async () => {
    const item = await createFee('test-delete-unused')
    const response = await remove(item.id)
    expect(response.statusCode).toBe(200)
    expect(await prisma.valueFee.findUnique({ where: { id: item.id } })).toBeNull()
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'value-fees.delete', targetId: item.id } })
    expect(audit?.before).toMatchObject({ code: item.code, priceCents: 5000, maxDays: 5 })
  })

  it('rejects stale versions, missing fees and unauthenticated deletes', async () => {
    const item = await createFee('test-delete-stale')
    expect((await remove(item.id, 2)).statusCode).toBe(409)
    expect(await prisma.valueFee.findUnique({ where: { id: item.id } })).not.toBeNull()
    expect((await remove('missing-value-fee')).statusCode).toBe(404)
    expect((await remove(item.id, 1, 'invalid')).statusCode).toBe(401)
  })

  it('deletes a formerly reserved service code and retains its audit snapshot', async () => {
    const item = await createFee('rental-service-delete-reference')
    expect((await remove(item.id)).statusCode).toBe(200)
    expect(await prisma.valueFee.findUnique({ where: { id: item.id } })).toBeNull()
    expect(await prisma.adminAuditLog.findFirst({ where: { action: 'value-fees.delete', targetId: item.id } })).toMatchObject({ before: { code: item.code } })
  })

  it('rejects an administrator without the delete action permission', async () => {
    const item = await createFee('test-delete-no-permission')
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const employee = await prisma.account.create({ data: { phone: '13900009999', passwordHash, nickname: '费用权限测试', userType: 'staff', staffScope: 'headquarters', roles: [{ id: 5, code: 'content_admin', name: '内容管理员', type: 'admin' }] } })
    try {
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: employee.phone, password: 'Passw0rd!' } })
      expect(login.statusCode).toBe(200)
      expect((await remove(item.id, 1, login.json().data.token)).statusCode).toBe(403)
      expect(await prisma.valueFee.findUnique({ where: { id: item.id } })).not.toBeNull()
    } finally {
      await prisma.account.delete({ where: { id: employee.id } })
      await prisma.valueFee.deleteMany({ where: { id: item.id } })
    }
  })

  it('rolls back deletion when persistence of the audit snapshot fails', async () => {
    const item = await createFee('test-delete-audit-rollback')
    const original = app.prisma
    app.prisma = prisma.$extends({ query: { adminAuditLog: { async create() { throw new Error('injected audit persistence failure') } } } }) as unknown as typeof prisma
    try {
      expect((await remove(item.id)).statusCode).toBe(500)
      expect(await prisma.valueFee.findUnique({ where: { id: item.id } })).not.toBeNull()
      expect(await prisma.adminAuditLog.findFirst({ where: { action: 'value-fees.delete', targetId: item.id } })).toBeNull()
    } finally {
      app.prisma = original
    }
  })

  it('rejects daily caps on non-daily units on update as on creation', async () => {
    const item = await createFee('test-update-invalid-cap')
    const response = await app.inject({ method: 'PATCH', url: `/api/admin/v1/value-fees/${item.id}`, headers: { authorization: `Bearer ${token}` }, payload: { ...input, pricingUnit: 'per_order', version: 1 } })
    expect(response.statusCode).toBe(400)
    expect((await prisma.valueFee.findUniqueOrThrow({ where: { id: item.id } })).pricingUnit).toBe('per_day')
  })

  it('keeps formatted fee instructions intact when a staff update omits both description fields', async () => {
    const headers = { authorization: `Bearer ${token}` }
    const descriptionContent = { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p><strong>儿童座椅</strong></p>' }], assets: [] }
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/value-fees', headers, payload: { ...input, code: 'rich-fee', descriptionContent } })
    expect(created.statusCode).toBe(200)
    const fee = created.json().data
    expect(fee).toMatchObject({ description: '儿童座椅', descriptionContent })
    const update = await app.inject({ method: 'PATCH', url: `/api/admin/v1/value-fees/${fee.id}`, headers, payload: { ...input, version: fee.version, sort: 2 } })
    expect(update.statusCode).toBe(200)
    expect(update.json().data).toMatchObject({ description: '儿童座椅', descriptionContent })
    const options = await app.inject({ method: 'GET', url: '/api/v1/value-fees/options?businessLine=rental&scene=rental' })
    expect(options.statusCode).toBe(200)
    expect(options.json().data.items).toContainEqual(expect.objectContaining({ id: fee.id, descriptionContent }))
  })

  it('rejects inline media URLs and missing assets', async () => {
    for (const node of [{ type: 'paragraph', html: '<img src="https://invalid.example/product.png">' }, { type: 'image', assetId: 'missing' }]) {
      const response = await app.inject({
        method: 'POST', url: '/api/admin/v1/value-fees', headers: { authorization: `Bearer ${token}` },
        payload: { ...input, descriptionContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [node], assets: [] } }
      })
      expect(response.statusCode).toBe(400)
    }
  })

  it('accepts the sort field sent by the admin create form', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/value-fees', headers: { authorization: `Bearer ${token}` }, payload: { ...input, sort: 2 } })
    expect(response.statusCode).toBe(200)
    expect(response.json().data).toMatchObject({ maxDays: 5, sort: 2 })
  })

  it('allows a formerly reserved insurance code to be renamed with versioned audit', async () => {
    const item = await createFee('rental-insurance-delete-bypass')
    const response = await app.inject({ method: 'PATCH', url: `/api/admin/v1/value-fees/${item.id}`, headers: { authorization: `Bearer ${token}` }, payload: { ...input, code: 'unreferenced-now', version: 1 } })
    expect(response.statusCode).toBe(200)
    expect(await prisma.valueFee.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ code: 'unreferenced-now', version: 2 })
    expect(await prisma.adminAuditLog.findFirst({ where: { action: 'value-fees.update', targetId: item.id } })).toMatchObject({ before: { code: item.code }, after: { code: 'unreferenced-now' } })
  })

  it('allows only one concurrent update using the same version', async () => {
    const item = await createFee('test-update-concurrent')
    const responses = await Promise.all([6000, 7000].map(priceCents => app.inject({ method: 'PATCH', url: `/api/admin/v1/value-fees/${item.id}`, headers: { authorization: `Bearer ${token}` }, payload: { ...input, priceCents, version: 1 } })))
    expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect((await prisma.valueFee.findUniqueOrThrow({ where: { id: item.id } })).version).toBe(2)
    expect(await prisma.adminAuditLog.count({ where: { action: 'value-fees.update', targetId: item.id } })).toBe(1)
  })

  it('rolls back update and disable when their audit cannot be persisted', async () => {
    const item = await createFee('test-update-disable-audit-rollback')
    const original = app.prisma
    app.prisma = prisma.$extends({ query: { adminAuditLog: { async create() { throw new Error('injected audit persistence failure') } } } }) as unknown as typeof prisma
    try {
      expect((await app.inject({ method: 'PATCH', url: `/api/admin/v1/value-fees/${item.id}`, headers: { authorization: `Bearer ${token}` }, payload: { ...input, priceCents: 8000, version: 1 } })).statusCode).toBe(500)
      expect((await app.inject({ method: 'POST', url: `/api/admin/v1/value-fees/${item.id}/disable`, headers: { authorization: `Bearer ${token}` }, payload: { version: 1, reason: '测试停用' } })).statusCode).toBe(500)
      expect(await prisma.valueFee.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ status: 'active', priceCents: 5000, version: 1 })
    } finally { app.prisma = original }
  })

  it('allows only one concurrent disable using the same version', async () => {
    const item = await createFee('test-disable-concurrent')
    const responses = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: `/api/admin/v1/value-fees/${item.id}/disable`, headers: { authorization: `Bearer ${token}` }, payload: { version: 1, reason: '不再使用' } })))
    expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect((await prisma.valueFee.findUniqueOrThrow({ where: { id: item.id } })).version).toBe(2)
    expect(await prisma.adminAuditLog.count({ where: { action: 'value-fees.disable', targetId: item.id } })).toBe(1)
  })
})
