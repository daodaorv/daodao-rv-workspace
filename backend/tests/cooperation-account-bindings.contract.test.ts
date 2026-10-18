import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let admin = ''
const partners: string[] = [], accounts: string[] = []
const prefix = `BIND-${randomUUID()}`
const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
const headers = () => ({ authorization: `Bearer ${admin}` })
const url = (index = 0) => `/api/admin/v1/cooperation/partners/${partners[index]}`
beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  admin = login.json().data.token
  for (let i = 0; i < 3; i++) {
    accounts.push((await prisma.account.create({ data: { phone: `${prefix}-${i}`, nickname: prefix, passwordHash: 'unused', userType: 'customer', roles: [], balance: 12345 } })).id)
  }
  for (let i = 0; i < 2; i++) {
    partners.push((await prisma.cooperationPartner.create({ data: { partnerNo: `${prefix}-${i}`, name: prefix, entityType: 'company', entityName: prefix, contactName: '测试', contactPhone: '13800000000', status: 'active', createdById: 'test', updatedById: 'test' } })).id)
  }
})
afterAll(async () => {
  // Cleanup only this run's rows, through the temporary database orchestrator.
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: partners } } })
  await prisma.cooperationPartner.deleteMany({ where: { id: { in: partners } } })
  await prisma.account.deleteMany({ where: { id: { in: accounts } } })
  await app?.close()
  await prisma.$disconnect()
  if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
  else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
})

describe('合作方登录账号绑定', () => {
  it('批量原子绑定、同主体幂等、异主体冲突，回显最小账号摘要', async () => {
    const bind = (index: number, ids: string[]) => app.inject({ method: 'POST', url: url(index) + '/account-bindings/batch', headers: headers(), payload: { accountIds: ids } })
    const result = await bind(0, accounts.slice(0, 2))
    expect(result.statusCode, result.body).toBe(200)
    expect((await bind(0, accounts.slice(0, 2))).statusCode).toBe(200)
    const conflict = await bind(1, [accounts[2]!, accounts[0]!])
    expect(conflict.statusCode).toBe(409)
    expect((await app.inject({ method: 'GET', url: url(1) + '/account-bindings', headers: headers() })).json().data).toEqual([])
    const list = await app.inject({ method: 'GET', url: url() + '/account-bindings', headers: headers() })
    expect(list.json().data).toHaveLength(2)
    expect(list.json().data[0].account).toEqual({ id: expect.any(String), nickname: prefix, phone: expect.any(String), status: 'active' })
    const options = await app.inject({ method: 'GET', url: url() + '/account-options?keyword=' + encodeURIComponent(prefix) + '&page=1&pageSize=2', headers: headers() })
    expect(options.statusCode, options.body).toBe(200)
    expect(options.json().data).toMatchObject({ total: 3, page: 1, pageSize: 2 })
    expect(options.json().data.items[0]).toEqual({ id: expect.any(String), nickname: prefix, phone: expect.any(String), status: 'active', boundPartnerId: expect.any(String) })
  })
  it('停用、主体停用和Account停用立即拒绝旧token，恢复及解绑不改角色钱包', async () => {
    const token = app.jwt.sign({ sub: accounts[0]!, phone: '13800000000', userType: 'customer', roles: [] })
    const own = () => app.inject({ method: 'GET', url: '/api/v1/cooperation/my-vehicles', headers: { authorization: `Bearer ${token}` } })
    expect((await own()).statusCode).toBe(200)
    const selfPaths = ['/api/v1/cooperation/my-service-quotes', '/api/v1/cooperation/my-services', '/api/v1/cooperation/my-service-inquiries', '/api/v1/cooperation/my-vehicles', '/api/v1/commission/my-settlement-batches', '/api/v1/commission/my-earnings/export']
    for (const path of selfPaths) {
      const result = await app.inject({ method: 'GET', url: path, headers: { authorization: `Bearer ${token}` } })
      expect(result.statusCode, path + result.body).toBe(200)
    }
    expect((await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/partners', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(403)
    const bindings = (await app.inject({ method: 'GET', url: url() + '/account-bindings', headers: headers() })).json().data
    const binding = bindings.find((item: { accountId: string }) => item.accountId === accounts[0])
    const bindingUrl = url() + '/account-bindings/' + binding.id
    const patch = (status: string) => app.inject({ method: 'PATCH', url: bindingUrl, headers: headers(), payload: { status } })
    expect((await patch('inactive')).statusCode).toBe(200)
    expect((await own()).statusCode).toBe(403)
    for (const path of selfPaths) expect((await app.inject({ method: 'GET', url: path, headers: { authorization: `Bearer ${token}` } })).statusCode, path).toBe(403)
    const profile = await app.inject({ method: 'GET', url: '/api/v1/users/profile', headers: { authorization: `Bearer ${token}` } })
    expect(profile.statusCode, profile.body).toBe(200)
    expect(profile.json().data.permissions).not.toContain('cooperation.vehicles.self')
    expect(profile.json().data.roles).toEqual([])
    expect(profile.json().data.userType).toBe('customer')
    const earningsOrderId = prefix + '-earnings'
    try {
      await prisma.commissionAllocation.createMany({ data: [accounts[0]!, partners[0]!].map((partyId, index) => ({ orderId: earningsOrderId, planId: prefix, planVersion: 1, partyId, partyRole: index ? 'partner' : 'user', basisCents: 1000, basisPoints: 10000, amountCents: 1000, feeSnapshot: {}, planSnapshot: {} })) })
      const earnings = await app.inject({ method: 'GET', url: '/api/v1/commission/my-earnings', headers: { authorization: `Bearer ${token}` } })
      expect(earnings.statusCode, earnings.body).toBe(200)
      expect(earnings.json().data.items).toHaveLength(1)
      expect(earnings.json().data.items[0]).toMatchObject({ orderId: earningsOrderId, partyRole: 'user' })
    } finally {
      await prisma.commissionAllocation.deleteMany({ where: { orderId: earningsOrderId } })
    }
    // Repeating batch must not silently restore an inactive binding.
    await app.inject({ method: 'POST', url: url() + '/account-bindings/batch', headers: headers(), payload: { accountIds: [accounts[0]] } })
    expect((await own()).statusCode).toBe(403)
    expect((await patch('active')).statusCode).toBe(200)
    expect((await own()).statusCode).toBe(200)
    await prisma.cooperationPartner.update({ where: { id: partners[0] }, data: { status: 'paused' } })
    expect((await own()).statusCode).toBe(403)
    await prisma.cooperationPartner.update({ where: { id: partners[0] }, data: { status: 'active' } })
    await prisma.account.update({ where: { id: accounts[0] }, data: { status: 'inactive' } })
    expect((await own()).statusCode).toBe(403)
    expect((await patch('active')).statusCode).toBe(400)
    await prisma.account.update({ where: { id: accounts[0] }, data: { status: 'active' } })
    expect((await app.inject({ method: 'DELETE', url: bindingUrl, headers: headers() })).statusCode).toBe(200)
    expect((await own()).statusCode).toBe(403)
    expect(await prisma.account.findUnique({ where: { id: accounts[0] }, select: { roles: true, balance: true, userType: true } })).toEqual({ roles: [], balance: 12345, userType: 'customer' })
  })
  it('禁止越主体修改、未授权访问和功能关闭访问', async () => {
    const binding = (await app.inject({ method: 'GET', url: url() + '/account-bindings', headers: headers() })).json().data[0]
    expect((await app.inject({ method: 'DELETE', url: url(1) + '/account-bindings/' + binding.id, headers: headers() })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: url() + '/account-options' })).statusCode).toBe(401)
    delete process.env.COOPERATION_MANAGEMENT_ENABLED
    expect((await app.inject({ method: 'GET', url: url() + '/account-options', headers: headers() })).statusCode).toBe(503)
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
    expect(await prisma.adminAuditLog.count({ where: { targetId: partners[0], action: 'cooperation.account_binding.batch' } })).toBeGreaterThan(0)
  })
  it('停用Account不能新增绑定，整批回滚', async () => {
    const inactive = await prisma.account.create({ data: { phone: `${prefix}-inactive`, nickname: prefix, passwordHash: 'unused', userType: 'customer', roles: [], status: 'inactive' } })
    const result = await app.inject({ method: 'POST', url: url(1) + '/account-bindings/batch', headers: headers(), payload: { accountIds: [inactive.id] } })
    expect(result.statusCode, result.body).toBe(400)
    expect((await app.inject({ method: 'GET', url: url(1) + '/account-bindings', headers: headers() })).json().data).toEqual([])
    await prisma.account.delete({ where: { id: inactive.id } })
  })
})
