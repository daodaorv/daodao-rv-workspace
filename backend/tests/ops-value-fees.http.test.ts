import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let pcToken: string
let mobileToken: string

describe('PC 与移动费用中心权限一致性', () => {
  beforeAll(async () => {
    app = await createApp()
    const pc = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const mobile = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13700000000', password: 'Passw0rd!' } })
    expect(pc.statusCode).toBe(200)
    expect(mobile.statusCode).toBe(200)
    pcToken = pc.json().data.token
    mobileToken = mobile.json().data.token
  })
  afterAll(async () => { await app.close() })

  it('rejects unauthenticated and no-action requests', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental' })).statusCode).toBe(401)
    const limited = await prisma.account.create({ data: { phone: `limited-fee-${Date.now()}`, passwordHash: 'unused', nickname: '无费用权限', userType: 'mobile_admin', roles: [{ id: 99, code: 'content_admin', name: '内容管理员', type: 'admin' }] } })
    const token = app.jwt.sign({ sub: limited.id, userType: 'mobile_admin', roles: limited.roles as any, phone: limited.phone })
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
    expect(mobile.json().data.items).toEqual(pc.json().data.items)
  })

  it('filters store scoped fees to the operator store', async () => {
    const [own, other] = await Promise.all([
      prisma.valueFee.create({ data: { code: `scope-own-${Date.now()}`, name: '本店费用', businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'store', scope: { storeIds: ['store_sh_001'] }, excludeFromCommission: true } }),
      prisma.valueFee.create({ data: { code: `scope-other-${Date.now()}`, name: '异店费用', businessLine: 'rental', feeType: 'service', pricingUnit: 'per_order', priceCents: 100, scopeType: 'store', scope: { storeIds: ['store_hz_001'] }, excludeFromCommission: true } })
    ])
    const account = await prisma.account.create({ data: { phone: `scope-admin-${Date.now()}`, passwordHash: 'unused', nickname: '门店范围管理员', userType: 'mobile_admin', adminStoreId: 'store_sh_001', roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
    const pcAccount = await prisma.account.create({ data: { phone: `scope-pc-${Date.now()}`, passwordHash: 'unused', nickname: 'PC门店范围管理员', userType: 'pc_admin', adminStoreId: 'store_sh_001', roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }] } })
    try {
      const token = app.jwt.sign({ sub: account.id, userType: 'mobile_admin', roles: account.roles as any, phone: account.phone })
      const pcToken = app.jwt.sign({ sub: pcAccount.id, userType: 'pc_admin', roles: pcAccount.roles as any, phone: pcAccount.phone })
      const response = await app.inject({ method: 'GET', url: '/api/ops/v1/value-fees?businessLine=rental&page=1&pageSize=50', headers: { authorization: `Bearer ${token}` } })
      const pcResponse = await app.inject({ method: 'GET', url: '/api/admin/v1/value-fees?businessLine=rental&page=1&pageSize=50', headers: { authorization: `Bearer ${pcToken}` } })
      expect(response.statusCode).toBe(200)
      expect(pcResponse.statusCode).toBe(200)
      expect(response.json().data.items.map((item: any) => item.id)).toContain(own.id)
      expect(response.json().data.items.map((item: any) => item.id)).not.toContain(other.id)
      expect(pcResponse.json().data.items.map((item: any) => item.id)).toContain(own.id)
      expect(pcResponse.json().data.items.map((item: any) => item.id)).not.toContain(other.id)
      const deniedWrite = await app.inject({ method: 'POST', url: `/api/ops/v1/value-fees/${other.id}/disable`, headers: { authorization: `Bearer ${token}` }, payload: { version: 1, reason: '越权测试' } })
      expect(deniedWrite.statusCode).toBe(403)
      const deniedPcWrite = await app.inject({ method: 'POST', url: `/api/admin/v1/value-fees/${other.id}/disable`, headers: { authorization: `Bearer ${pcToken}` }, payload: { version: 1, reason: 'PC越权测试' } })
      expect(deniedPcWrite.statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: account.id } })
      await prisma.account.delete({ where: { id: pcAccount.id } })
      await prisma.valueFee.deleteMany({ where: { id: { in: [own.id, other.id] } } })
    }
  })
})
