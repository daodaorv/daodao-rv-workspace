import { buildAuditCsv } from '../src/routes/admin-system.js'
import { buildUserExportCsv } from '../src/routes/admin-users.js'
import { buildCsv } from '../src/routes/finance/reconciliation.js'
import { buildIncidentReconciliationCsv } from '../src/routes/aftersale/reconciliation.js'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { buildTestApp } from './helpers/test-app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma } from '../src/lib/prisma.js'
import { csvCell, csvEscape, quotedCsvRow } from '../src/lib/csv.js'
import { buildProxyTrust } from '../src/config/trusted-proxy.js'

it('只撤销当前会话及同账号指定的刷新会话', async () => {
  const app = await buildTestApp()
  const password = 'AuthTest1234'
  const passwordHash = await hashPassword(password)
  const phones = ['13800138681', '13800138682']
  const login = async (phone = phones[0]) => (await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password } })).json().data
  const profile = async (token: string) => (await app.inject({ url: '/api/v1/users/profile', headers: { authorization: `Bearer ${token}` } })).statusCode
  try {
    await prisma.account.createMany({ data: phones.map(phone => ({ phone, passwordHash, nickname: '会话验证', userType: 'customer', roles: [] })) })
    const first = await login(), other = await login(phones[1]), second = await login(), third = await login()
    expect(await profile(first.token)).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: `Bearer ${first.token}` } })).statusCode).toBe(200)
    expect(await profile(first.token)).toBe(401)
    expect(await profile(second.token)).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: `Bearer ${second.token}`, 'x-refresh-token': third.refreshToken }, payload: { refreshToken: other.refreshToken } })).statusCode).toBe(200)
    expect(await profile(second.token)).toBe(401)
    expect(await profile(third.token)).toBe(401)
    expect(await profile(other.token)).toBe(200)
  } finally {
    await prisma.account.deleteMany({ where: { phone: { in: phones } } })
    await app.close()
  }
})

it('跨实例并发发码和消费只有一次成功，跨用途冷却，按北京时间自然日计数', async () => {
  const a = await buildTestApp(), b = await buildTestApp()
  const phone = '13800138683'
  const issue = (app: typeof a, type = 'login', bucket = 'a') => app.inject({ method: 'POST', url: '/api/v1/auth/send-code', headers: { 'x-contract-test': bucket }, payload: { phone, type } })
  try {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.parse('2026-12-26T23:49:30+08:00')
    vi.setSystemTime(start)
    const sent = await Promise.all([issue(a), issue(b)])
    expect(sent.map(r => r.statusCode).sort()).toEqual([200, 429])
    const code = sent.find(r => r.statusCode === 200)!.json().data.code
    expect((await issue(b, 'register')).statusCode).toBe(429)
    const consumed = await Promise.all([a, b].map(app => app.inject({ method: 'POST', url: '/api/v1/auth/login-with-code', payload: { phone, code } })))
    expect(consumed.map(r => r.statusCode).sort()).toEqual([400, 404])
    for (let n = 1; n <= 10; n++) {
      vi.setSystemTime(start + n * 60000)
      expect((await issue(b, 'reset_password', String(n))).statusCode).toBe(n === 10 ? 429 : 200)
    }
    vi.setSystemTime(start + 630000)
    expect((await issue(a)).statusCode).toBe(200)
  } finally { vi.useRealTimers(); await a.close(); await b.close() }
})

it('默认只信任环回，显式代理配置按地址族和首跳匹配', () => {
  const local = buildProxyTrust()
  for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) expect(local(ip, 0)).toBe(true)
  for (const ip of ['127.0.0.2', '172.20.0.1', '::ffff:172.20.0.1', '203.0.113.1']) expect(local(ip, 0)).toBe(false)
  const trust = buildProxyTrust('172.20.0.1, 192.0.2.4/30, 2001:db8::/126, ::ffff:198.51.100.8/127')
  for (const ip of ['::ffff:ac14:1', '192.0.2.7', '2001:db8::3', '198.51.100.9']) {
    expect(trust(ip, 0)).toBe(true)
    expect(trust(ip, 1)).toBe(false)
  }
  for (const ip of ['172.20.0.2', '192.0.2.8', '2001:db8::4', '198.51.100.10']) expect(trust(ip, 0)).toBe(false)
  for (const invalid of ['*', 'true', '0.0.0.0/0', '::/0', '::ffff:0.0.0.0/96', '::ffff:192.0.2.1/95', '::/129', '192.0.2.1/33', '127.1', 'host', 'fe80::1%eth0', '::1/', '::1/1/2', '::1,', '::1, *', ' ', '::1/1e2']) {
    expect(() => buildProxyTrust(invalid), invalid).toThrow('TRUST_PROXY_CIDRS')
  }
})

it('可信网桥按最右客户端独立计数，非可信直连忽略转发头', async () => {
  vi.stubEnv('TRUST_PROXY_CIDRS', '172.20.0.1/32')
  const app = await buildTestApp().finally(() => vi.unstubAllEnvs())
  try {
    for (const path of ['auth/wechat-login', 'auth/register', 'location/geocode', 'location/reverse-geocode']) {
      const send = async (remoteAddress: string, ip: string) => (await app.inject({
        method: path.startsWith('location/') ? 'GET' : 'POST', url: `/api/v1/${path}`,
        remoteAddress, headers: { 'x-forwarded-for': ip }
      })).statusCode
      for (let i = 0; i < 10; i++) {
        expect(await send('::ffff:172.20.0.1', `192.0.2.${i}, 198.51.100.1`), path).toBe(400)
        expect(await send('172.20.0.1', `192.0.2.${i}, 198.51.100.2`), path).toBe(400)
        expect(await send('203.0.113.1', `192.0.2.${i}`), path).toBe(400)
      }
      expect(await send('172.20.0.1', '::ffff:198.51.100.1'), path).toBe(429)
      expect(await send('172.20.0.1', '198.51.100.2'), path).toBe(429)
      expect(await send('172.20.0.1', '198.51.100.3'), path).toBe(400)
      expect(await send('203.0.113.1', '198.51.100.3'), path).toBe(429)
    }
  } finally { await app.close() }
})

it('各公开路由独立限流，默认仅直接环回代理传入的最近一跳可用于分桶', async () => {
  const app = await buildTestApp()
  try {
    for (const path of ['auth/register', 'auth/reset-password', 'auth/payment-password/reset', 'auth/wechat-login', 'auth/alipay-login', 'logs/error', 'location/geocode', 'location/reverse-geocode', 'share/view']) {
      const send = (remoteAddress: string, ip: string) => app.inject({ method: path.startsWith('location/') ? 'GET' : 'POST', url: `/api/v1/${path}`, remoteAddress, headers: { 'x-forwarded-for': ip } })
      for (let i = 0; i < 10; i++) {
        expect((await send('127.0.0.1', `192.0.2.${i}, 192.0.2.100`)).statusCode, path).toBe(400)
        expect((await send('203.0.113.1', `192.0.2.${i}`)).statusCode, path).toBe(400)
      }
      expect((await send('127.0.0.1', '192.0.2.100')).statusCode, path).toBe(429)
      expect((await send('127.0.0.1', '192.0.2.101')).statusCode, path).toBe(400)
      expect((await send('203.0.113.1', '192.0.2.101')).statusCode, path).toBe(429)
    }
    const log = (data: unknown) => app.inject({ method: 'POST', url: '/api/v1/logs/error', payload: { level: 'INFO', message: '测试', timestamp: new Date().toISOString(), data } })
    expect((await log({ ok: true })).statusCode).toBe(200)
    expect((await log({ text: '字'.repeat(3000) })).statusCode).toBe(400)
    for (const url of ['/health', '/api/v1/users/profile', '/api/v1/auth/login', '/v1/auth/login']) {
      const response = await app.inject({ url, method: url.endsWith('/login') ? 'POST' : 'GET' })
      expect(response.headers).toMatchObject({ 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self)' })
      if (url.endsWith('/login')) expect(response.headers['cache-control']).toBe('no-store')
    }
  } finally { await app.close() }
})

it.each(['nginx-routes.conf', 'h5-nginx-routes.conf'])('%s 的子路由保留安全头', file => {
  const config = readFileSync(`../deploy/${file}`, 'utf8')
  // PC 门店地图入口及鉴权、版本、边界 JSONP。H5 编辑器仅加载高亮和 Quill 两个固定版本。
  const scripts = file === 'nginx-routes.conf'
    ? 'https://map.qq.com/api/gljs https://apikey.map.qq.com/mkey/index.php/mkey/check https://confinfo.map.qq.com/confinfo https://overseactrl.map.qq.com/v4'
    : 'https://unpkg.com/@highlightjs/cdn-assets@11.11.1/highlight.min.js https://unpkg.com/quill@1.3.7/dist/quill.min.js'
  const policy = `default-src 'self'; script-src 'self' ${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss:; media-src 'self' blob: https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
  const [server, ...locations] = config.split(/^\s*location\s+/m)
  const blocks = [server, ...locations.filter(part => /^\s*add_header\s+/m.test(part))]
  for (const path of ['/index.html', '/version.txt']) {
    expect(blocks.some(block => block.startsWith('= ' + path + ' {'))).toBe(true)
  }
  for (const block of blocks) {
    for (const header of ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security']) expect(block).toContain(`add_header ${header} `)
    expect(block).toContain('max-age=31536000; includeSubDomains')
    const headers = block.split(/\r?\n/).map(line => line.trim()).filter(line => /^add_header\s+Content-Security-Policy\s/i.test(line))
    expect(headers).toEqual([`add_header Content-Security-Policy "${policy}" always;`])
  }
})

it.each(['admin-system', 'admin-users', 'finance/reconciliation', 'aftersale/reconciliation', 'admin-commission', 'v1/share', 'handoff-finance', 'rental-reconciliation'])('%s 使用公共 CSV 转义', file => {
  const source = readFileSync(`src/routes/${file}.ts`, 'utf8')
  const builders: Record<string, (rows: Record<string, unknown>[]) => string> = {
    'admin-system': buildAuditCsv, 'admin-users': buildUserExportCsv,
    'finance/reconciliation': buildCsv, 'aftersale/reconciliation': buildIncidentReconciliationCsv
  }
  const build = builders[file]
  if (!build) expect(source).toMatch(/\.map\(quotedCsvRow\)|quotedCsvRow\(cells\)/)
  for (const value of ['=SUM(1,2)', '+1+1', '-1+1', '@cmd', '\t=1', '\r+1', '  =1', '-10.25']) {
    const expected = `"'${value}"`
    expect(csvEscape(value)).toBe(expected)
    expect(csvCell(value)).toBe(expected)
    const output = build ? build([{ id: value, category: value }]) : quotedCsvRow([value])
    expect(output).toContain(expected)
  }
  expect(csvEscape('a,"b"')).toBe('"a,""b"""')
})
