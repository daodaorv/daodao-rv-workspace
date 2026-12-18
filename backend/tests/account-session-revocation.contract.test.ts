import { createHmac, randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { hashPassword } from '../src/lib/auth.js'
import { getConfig } from '../src/config.js'
import { buildTestApp } from './helpers/test-app.js'

const cases = [
  { name: '客户', phone: '13800138840', resource: '/api/v1/users/profile', route: '/api/ops/v1/users', status: 'disabled', action: 'users.account.status.update' },
  { name: '合作方', phone: '13800138841', resource: '/api/v1/users/profile', route: '/api/admin/v1/users', status: 'frozen', action: 'users.account.status.update' },
  { name: '企业客户', phone: '13800138842', resource: '/api/v1/enterprise-bookings', route: '/api/admin/v1/users', status: 'disabled', action: 'users.account.status.update' },
  { name: '员工', phone: '13800138843', resource: '/api/v1/auth/workspace', route: '/api/admin/v1/system/accounts', status: 'frozen', action: 'system.account.status.update' }
] as const

const headers = (token: string) => ({ authorization: `Bearer ${token}` })

describe('账号状态与会话吊销', () => {
  it.each(cases)('$name 被限制后全部会话失效，恢复后可重新登录', async ({ name, phone, resource, route, status, action }) => {
    vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
    vi.stubEnv('COOPERATION_MANAGEMENT_ENABLED', 'true')
    vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'true')
    const app = await buildTestApp()
    try {
      const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
      const testDatabase = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
      expect(testDatabase).toMatch(/^daodao_test_run_/)
      expect(identity.statusCode).toBe(200)
      expect(identity.json().data.databaseName).toBe(testDatabase)

      const password = 'SessionTest1!'
      const account = await app.prisma.account.create({ data: {
        phone, passwordHash: await hashPassword(password), nickname: name, roles: [],
        userType: name === '员工' ? 'staff' : 'customer',
        staffScope: name === '员工' ? 'headquarters' : null
      } })
      const partner = name === '合作方'
        ? await app.prisma.cooperationPartner.create({ data: {
          partnerNo: randomUUID(), name, entityType: 'company', entityName: name, contactName: name, contactPhone: phone,
          status: 'active', createdById: account.id, updatedById: account.id,
          accountBindings: { create: { accountId: account.id, createdById: account.id, updatedById: account.id } }
        } })
        : null
      const signIn = async (loginPhone: string = phone, secret = password) => {
        const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: loginPhone, password: secret } })
        expect(response.statusCode, response.body).toBe(200)
        return response.json().data as { token: string; refreshToken: string }
      }
      const admin = await signIn('13900000000', 'Passw0rd!')
      const setStatus = (next: string) => app.inject({
        method: 'PATCH', url: `${route}/${account.id}/status`, headers: headers(admin.token), payload: { status: next, reason: '会话吊销验收' }
      })
      const read = (token: string) => app.inject({ url: resource, headers: headers(token) })
      const refresh = (refreshToken: string) => app.inject({ method: 'POST', url: '/api/v1/auth/refresh-token', payload: { refreshToken } })
      const portal = '/api/v1/handoff-services/partner'
      const readPortal = (token: string) => app.inject({ url: portal + '/order-options', headers: headers(token) })
      const portalLogin = async (url: string) => {
        const result = await app.inject({ method: 'POST', url, payload: { phone, password } })
        expect(result.statusCode, result.body).toBe(200)
        return result.json().data.accessToken as string
      }
      const [first, second] = await Promise.all([signIn(), signIn()])
      const portalTokens: string[] = []
      if (partner) {
        const jwtPart = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
        const encoded = jwtPart({ alg: 'HS256', typ: 'JWT' }) + '.' + jwtPart({ sub: account.id, partnerId: partner.id, exp: Math.floor(Date.now() / 1000) + 60 })
        const secret = createHmac('sha256', getConfig().jwtSecret).update('cooperation-partner-portal').digest()
        const legacyPortal = encoded + '.' + createHmac('sha256', secret).update(encoded).digest('base64url')
        const rejected = await readPortal(legacyPortal)
        expect(rejected.statusCode).toBe(401)
        expect(rejected.json().message).toBe('会话已失效，请重新登录')
        portalTokens.push(await portalLogin(portal + '/login'), await portalLogin('/api/v1/cooperation/partner-portal/login'))
        const exchange = await app.inject({ method: 'POST', url: portal + '/session', headers: headers(first.token) })
        expect(exchange.statusCode, exchange.body).toBe(200)
        portalTokens.push(exchange.json().data.accessToken)
        for (const token of portalTokens) expect((await readPortal(token)).statusCode).toBe(200)
      }
      expect((await read(first.token)).statusCode).toBe(200)
      const [changed, racingRefresh] = await Promise.all([setStatus(status), refresh(second.refreshToken)])
      expect(changed.statusCode, changed.body).toBe(200)
      expect([200, 401]).toContain(racingRefresh.statusCode)
      expect(await app.prisma.session.count({ where: { accountId: account.id, revokedAt: null } })).toBe(0)
      const inactive = status === 'disabled' ? '账号已停用，请联系管理员' : '账号已冻结，请联系管理员'
      const expectUnauthorized = (response: Awaited<ReturnType<typeof read>>, message?: string) => {
        expect(response.statusCode, response.body).toBe(401)
        if (message) expect(response.json().message).toBe(message)
      }
      const tokens = [first, second, ...(racingRefresh.statusCode === 200 ? [racingRefresh.json().data as typeof first] : [])]
      for (const token of tokens) {
        expectUnauthorized(await read(token.token), inactive)
        expectUnauthorized(await refresh(token.refreshToken), inactive)
      }
      for (const token of portalTokens) expectUnauthorized(await readPortal(token), inactive)
      const loginUrls = ['/api/v1/auth/login']
      if (partner) {
        loginUrls.push(portal + '/login', '/api/v1/cooperation/partner-portal/login')
        expectUnauthorized(await app.inject({ method: 'POST', url: portal + '/session', headers: headers(first.token) }), inactive)
      }
      for (const url of loginUrls) {
        const denied = await app.inject({ method: 'POST', url, payload: { phone, password } })
        expect(denied.statusCode, denied.body).toBe(403)
      }
      expect(await app.prisma.session.count({ where: { accountId: account.id, revokedAt: null } })).toBe(0)
      expect(await app.prisma.adminAuditLog.findFirst({ where: { action, targetId: account.id } })).toMatchObject({
        before: { status: 'active' }, after: { status }, reason: '会话吊销验收'
      })

      // Simulate an unrevoked session left by the previous implementation.
      const previousSession = await app.prisma.session.findFirstOrThrow({ where: { accountId: account.id } })
      await app.prisma.session.update({ where: { id: previousSession.id }, data: { revokedAt: null } })
      const restored = await setStatus('active')
      expect(restored.statusCode, restored.body).toBe(200)
      expect(await app.prisma.session.count({ where: { accountId: account.id, revokedAt: null } })).toBe(0)
      for (const token of tokens) {
        expectUnauthorized(await read(token.token))
        expectUnauthorized(await refresh(token.refreshToken))
      }
      for (const token of portalTokens) expectUnauthorized(await readPortal(token))
      const legacy = app.jwt.sign({ sub: account.id, phone, userType: account.userType, roles: [] })
      expectUnauthorized(await read(legacy))
      const newSession = await signIn()
      expect((await read(newSession.token)).statusCode).toBe(200)
      expect((await refresh(newSession.refreshToken)).statusCode).toBe(200)
      if (name === '合作方') expect((await readPortal(await portalLogin(portal + '/login'))).statusCode).toBe(200)
    } finally {
      await app.close()
      vi.unstubAllEnvs()
    }
  })
})
