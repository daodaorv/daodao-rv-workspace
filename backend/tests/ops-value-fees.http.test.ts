import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let pcToken: string
let mobileToken: string
async function sessionFor(accountId: string, currentStoreId: string | null = 'store_sh_001') {
  const session = await prisma.session.create({ data: { accountId, currentStoreId, refreshTokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}

describe('PC 与移动费用中心权限一致性', () => {
  beforeAll(async () => {
    app = await createApp()
    await app.ready()
    await assertIsolatedContractApp(app)
    const pc = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const mobile = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    expect(pc.statusCode).toBe(200)
    expect(mobile.statusCode).toBe(200)
    pcToken = pc.json().data.token
    mobileToken = mobile.json().data.token
  })
  afterAll(async () => { await app.close() })

  it('rejects unauthenticated and no-action requests', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental' })).statusCode).toBe(401)
    const limited = await prisma.account.create({ data: { phone: `limited-fee-${Date.now()}`, passwordHash: 'unused', nickname: '无费用权限', userType: 'staff', staffScope: 'headquarters', roles: [{ id: 99, code: 'content_admin', name: '内容管理员', type: 'admin' }] } })
    const token = app.jwt.sign({ sub: limited.id, userType: 'staff', sessionId: await sessionFor(limited.id, null), roles: limited.roles as any, phone: limited.phone })
    expect((await app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(403)
    await prisma.account.delete({ where: { id: limited.id } })
  })

  it('returns the same catalog for equivalent PC and mobile permissions', async () => {
    const [pc, mobile] = await Promise.all([
      app.inject({ method: 'GET', url: '/api/admin/v1/value-fees?businessLine=rental&page=1&pageSize=20', headers: { authorization: `Bearer ${pcToken}` } }),
      app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental&page=1&pageSize=20', headers: { authorization: `Bearer ${mobileToken}` } })
    ])
    expect(pc.statusCode).toBe(200)
    expect(mobile.statusCode).toBe(200)
    const catalog = (items: Array<{ actions: string[] }>) => items.map(({ actions, ...item }) => item)
    expect(catalog(mobile.json().data.items)).toEqual(catalog(pc.json().data.items))
  })

  it('filters store scoped fees to the operator store', async () => {
    const keyword = `page-scope-${Date.now()}`
    const [own, other] = await Promise.all([
      prisma.valueFee.create({ data: { code: `${keyword}-own`, name: '本店费用', sort: 2, businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'store', scope: { storeIds: ['store_sh_001'] }, excludeFromCommission: true } }),
      prisma.valueFee.create({ data: { code: `${keyword}-other`, name: '异店费用', sort: 0, businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'store', scope: { storeIds: ['store_hz_001'] }, excludeFromCommission: true } })
    ])
    const platform = await prisma.valueFee.create({ data: { code: `${keyword}-platform`, name: '全国费用', sort: 1, businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'platform', scope: {} } })
    const nested = await prisma.valueFee.create({ data: { code: `${keyword}-nested`, name: '错误的门店范围', sort: 3, businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'store', scope: { storeIds: [['store_sh_001']] } } })
    const account = await prisma.account.create({ data: { phone: `scope-admin-${Date.now()}`, passwordHash: 'unused', nickname: '门店范围管理员', userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: 'store_sh_001' } }, roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
    const pcAccount = await prisma.account.create({ data: { phone: `scope-pc-${Date.now()}`, passwordHash: 'unused', nickname: 'PC门店范围管理员', userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: 'store_sh_001' } }, roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
    try {
      const token = app.jwt.sign({ sub: account.id, userType: 'staff', sessionId: await sessionFor(account.id), roles: account.roles as any, phone: account.phone })
      const storePcToken = app.jwt.sign({ sub: pcAccount.id, userType: 'staff', sessionId: await sessionFor(pcAccount.id), roles: pcAccount.roles as any, phone: pcAccount.phone })
      const response = await app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental&page=1&pageSize=50', headers: { authorization: `Bearer ${token}` } })
      const pcResponse = await app.inject({ method: 'GET', url: '/api/admin/v1/value-fees?businessLine=rental&page=1&pageSize=50', headers: { authorization: `Bearer ${storePcToken}` } })
      expect(response.statusCode).toBe(200)
      expect(pcResponse.statusCode).toBe(200)
      expect(response.json().data.items.map((item: any) => item.id)).toContain(own.id)
      expect(response.json().data.items.map((item: any) => item.id)).not.toContain(other.id)
      expect(pcResponse.json().data.items.map((item: any) => item.id)).toContain(own.id)
      expect(pcResponse.json().data.items.map((item: any) => item.id)).not.toContain(other.id)
      const deniedWrite = await app.inject({ method: 'POST', url: `/api/ops/v1/value-fees/${other.id}/disable`, headers: { authorization: `Bearer ${token}` }, payload: { version: 1, reason: '越权测试' } })
      expect(deniedWrite.statusCode).toBe(403)
      const deniedPcWrite = await app.inject({ method: 'POST', url: `/api/admin/v1/value-fees/${other.id}/disable`, headers: { authorization: `Bearer ${storePcToken}` }, payload: { version: 1, reason: 'PC越权测试' } })
      expect(deniedPcWrite.statusCode).toBe(403)
      const ownBody = { name: '测试门店专用', businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, excludeFromCommission: true, scopeType: 'store', scope: { storeIds: ['store_sh_001'] } }
      for (const [prefix, bearer] of [['ops', token], ['admin', storePcToken]]) {
        const path = `/api/${prefix}/v1/value-fees`
        const headers = { authorization: `Bearer ${bearer}` }
        const listData = (await app.inject({ method: 'GET', url: `${path}?keyword=${keyword}`, headers })).json().data
        expect(listData).toMatchObject({ scopeType: 'store', storeId: 'store_sh_001' })
        expect(listData.items.find((row: { id: string }) => row.id === own.id).actions).toContain('value-fees.update')
        expect(listData.items.find((row: { id: string }) => row.id === platform.id).actions).toEqual([])
        expect((await app.inject({ method: 'GET', url: `${path}/${other.id}`, headers })).statusCode).toBe(403)
        expect((await app.inject({ method: 'POST', url: `${path}/${platform.id}/disable`, headers, payload: { version: 1, reason: '不能修改全国费用' } })).statusCode).toBe(403)
        const shared = { ...ownBody, scope: { storeIds: ['store_sh_001', 'store_hz_001'] } }
        expect((await app.inject({ method: 'POST', url: path, headers, payload: shared })).statusCode).toBe(403)
        expect((await app.inject({ method: 'PATCH', url: `${path}/${own.id}`, headers, payload: { ...shared, version: 1 } })).statusCode).toBe(403)
      }
      const path = '/api/ops/v1/value-fees'
      const headers = { authorization: `Bearer ${token}` }
      const created = await app.inject({ method: 'POST', url: path, headers, payload: ownBody })
      expect(created.statusCode, created.body).toBe(200)
      const id = created.json().data.id
      const url = `${path}/${id}`
      expect((await app.inject({ method: 'PATCH', url, headers, payload: { ...ownBody, name: '变更后名称', version: 1 } })).json().data.version).toBe(2)
      expect((await app.inject({ method: 'POST', url: `${url}/disable`, headers, payload: { version: 2, reason: '门店停用' } })).json().data.status).toBe('inactive')
      expect((await app.inject({ method: 'POST', url: `${url}/enable`, headers, payload: { version: 2 } })).statusCode).toBe(409)
      const detail = await app.inject({ method: 'GET', url, headers })
      expect(detail.statusCode, detail.body).toBe(200)
      expect(detail.json().data).toMatchObject({ id, name: '变更后名称', version: 3, status: 'inactive', scope: { storeIds: ['store_sh_001'] } })
      const feeState = async () => ({
        fee: await prisma.valueFee.findUniqueOrThrow({ where: { id } }),
        audits: await prisma.adminAuditLog.count({ where: { targetId: id, module: 'value-fees' } }),
      })
      const beforeEnable = await feeState()
      await prisma.account.update({ where: { id: account.id }, data: { roles: [] } })
      try {
        const deniedEnable = await app.inject({ method: 'POST', url: url + '/enable', headers, payload: { version: 3 } })
        expect(deniedEnable.statusCode, deniedEnable.body).toBe(403)
        expect(await feeState()).toEqual(beforeEnable)
      } finally {
        await prisma.account.update({ where: { id: account.id }, data: { roles: JSON.parse(JSON.stringify(account.roles)) } })
      }
      expect((await app.inject({ method: 'POST', url: `${url}/enable`, headers, payload: { version: 3 } })).json().data.status).toBe('active')
      expect((await app.inject({ method: 'DELETE', url, headers, payload: { version: 4 } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'DELETE', url, headers: { authorization: `Bearer ${pcToken}` }, payload: { version: 3 } })).statusCode).toBe(409)
      expect((await app.inject({ method: 'DELETE', url, headers: { authorization: `Bearer ${pcToken}` }, payload: { version: 4 } })).json().data).toEqual({ id, deleted: true })
      expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(404)
      expect(await prisma.adminAuditLog.count({ where: { targetId: id, module: 'value-fees' } })).toBe(5)
      async function expectPages(prefix: string, bearer: string, expectedIds: string[]) {
        for (let page = 1; page <= expectedIds.length + 1; page++) {
          const result = await app.inject({ method: 'GET', url: `/api/${prefix}/v1/value-fees?keyword=${keyword}&page=${page}&pageSize=1`, headers: { authorization: `Bearer ${bearer}` } })
          expect(result.statusCode, result.body).toBe(200)
          const { items, pagination } = result.json().data
          expect(pagination).toEqual({ current: page, pageSize: 1, total: expectedIds.length, pages: expectedIds.length })
          expect(items.map((item: { id: string }) => item.id)).toEqual(expectedIds.slice(page - 1, page))
        }
      }
      await expectPages('admin', pcToken, [other.id, platform.id, own.id, nested.id])
      await expectPages('admin', storePcToken, [platform.id, own.id])
      await expectPages('ops', token, [platform.id, own.id])
      await prisma.account.update({ where: { id: account.id }, data: { staffStores: { deleteMany: { storeId: 'store_sh_001' } } } })
      for (const prefix of ['ops', 'admin']) {
        const revoked = await app.inject({ method: 'GET', url: `/api/${prefix}/v1/value-fees?keyword=${keyword}`, headers: { authorization: `Bearer ${token}` } })
        expect(revoked.statusCode, revoked.body).toBe(403)
        expect(revoked.json().data).toBeNull()
      }
    } finally {
      await prisma.account.delete({ where: { id: account.id } })
      await prisma.account.delete({ where: { id: pcAccount.id } })
      await prisma.valueFee.deleteMany({ where: { id: { in: [own.id, other.id, platform.id, nested.id] } } })
    }
  })
})
