import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { readFile } from 'node:fs/promises'
import { getConfig } from '../src/config.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp, createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import type { Prisma } from '@prisma/client'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
let app: Awaited<ReturnType<typeof createApp>>
let customer: string, other: string, staff: string, secondStaff: string
const category = 'contract_templates'
const assets: string[] = []
let database: string
const ids: string[] = []
let previous: Prisma.InputJsonValue | undefined
const agreement = 'user_agreement', privacy = 'privacy_policy'
const headers = (token: string) => ({ authorization: `Bearer ${token}` })
const route = (prefix: string) => `/api${prefix}/v1/agreements/me`
const read = (token: string, prefix = '') => app.inject({ url: route(prefix), headers: headers(token) })
const write = (token: string, businessType: string, version: number, prefix = '', extra = {}) => app.inject({
  method: 'POST', url: route(prefix), headers: headers(token), payload: { businessType, version, confirmed: true, ...extra }
})
async function login(phone: string) {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(r.statusCode).toBe(200)
  ids.push((await prisma.account.findUniqueOrThrow({ where: { phone } })).id)
  return r.json().data.token as string
}
async function draft(type: string, version: number) {
  const id = type === agreement ? 'user-agreement-pdf-v1' : 'privacy-policy-pdf-v1'
  const base = '/api/admin/v1/system/contract-templates'
  const upload = await app.inject({ method: 'POST', url: `${base}/upload?id=${id}&version=${version}`,
    headers: { ...headers(staff), 'content-type': 'multipart/form-data; boundary=testpdf' },
    payload: Buffer.from(`--testpdf\r\nContent-Disposition: form-data; name="file"; filename="test.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\n${version}\n%%EOF\r\n--testpdf--\r\n`) })
  expect(upload.statusCode, upload.body).toBe(200)
  assets.push(upload.json().data.fileAssetId)
  const release = (requiresReconfirmation: boolean) => app.inject({ method: 'POST', url: `${base}/publish`, headers: headers(staff),
    payload: { id, version, confirmed: true, requiresReconfirmation } })
  return release
}
async function publish(type: string, version: number, major = false) {
  const release = await draft(type, version)
  expect((await release(major)).statusCode).toBe(200)
  if (major) expect((await release(false)).statusCode).toBe(409)
}
beforeAll(async () => {
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT DATABASE() AS name`
  expect(db.name).toMatch(/^daodao_test_run_[a-z0-9_]+$/)
  expect(db.name).toBe(new URL(process.env.DATABASE_URL!).pathname.slice(1))
  console.log('协议测试库身份已核对', db.name)
  const target = new URL(process.env.DATABASE_URL!)
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(target.hostname)
  expect(process.env.NODE_ENV).toBe('test')
  expect(process.env.TEST_DATABASE_URL).toBe(target.href)
  database = db.name
  app = await createApp()
  await assertIsolatedContractApp(app)
  previous = (await prisma.systemConfig.findUnique({ where: { category } }))?.value as Prisma.InputJsonValue | undefined
  await prisma.systemConfig.deleteMany({ where: { category } })
  customer = await login('13800000000')
  other = await login('13600000000')
  staff = await login('13900000000')
  secondStaff = await login('13700000000')
})
afterAll(async () => {
  if (!app) return
  if (previous) await prisma.systemConfig.upsert({ where: { category }, create: { category, value: previous }, update: { value: previous } })
  else await prisma.systemConfig.deleteMany({ where: { category } })
  for (const id of assets) {
    const asset = await prisma.fileAsset.findUniqueOrThrow({ where: { id } })
    if (asset.objectKey) await memoryOss.delete(asset.objectKey)
    await prisma.fileAsset.delete({ where: { id } })
  }
  await app.close()
})

async function publicCatalog(server: typeof app, enabled: boolean) {
  const response = await server.inject({ url: '/api/v1/agreements/published' })
  expect(response.statusCode).toBe(200)
  const { data } = response.json()
  expect(data).toEqual({ consentRecordingEnabled: enabled, documents: expect.any(Array) })
  for (const document of data.documents) {
    expect(Object.keys(document).sort()).toEqual(['businessType', 'pdfPath', 'title', 'version'])
  }
  return data.documents
}

async function expectClosed(server: typeof app) {
  await publicCatalog(server, false)
  for (const prefix of ['', '/admin', '/ops']) {
    const auth = headers(prefix ? staff : customer)
    expect((await server.inject({ url: route(prefix), headers: auth })).statusCode).toBe(503)
    const result = await server.inject({ method: 'POST', url: route(prefix), headers: auth,
      payload: { businessType: agreement, version: 9103, confirmed: true } })
    expect(result.statusCode).toBe(503)
  }
}

it.each(['development', 'test'])('无草案表的 %s 装配拒绝三端本人读写并保留匿名目录', async nodeEnv => {
  const tables = await prisma.$queryRaw`SELECT TABLE_NAME FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'AgreementConsent'`
  expect(tables).toEqual([])
  const options = nodeEnv === 'test' ? { consentDraftDatabase: database } : undefined
  const server = await buildApp({ ...getConfig(), nodeEnv }, options)
  try {
    await expectClosed(server)
  } finally {
    await server.close()
  }
})

describe('仅本次测试库加载协议草案', () => {
  beforeAll(async () => {
    await app.close()
    const sql = await readFile(new URL('../../docs/modules/contracts/drafts/20261222000100_agreement_consent/migration.sql', import.meta.url), 'utf8')
    await prisma.$executeRawUnsafe(sql)
    app = await buildApp(getConfig(), { consentDraftDatabase: database })
    await assertIsolatedContractApp(app)
  })

  it.each(['production', 'development', 'default', 'wrong-database'])('有草案表时 %s 仍拒绝三端本人读写', async mode => {
    const nodeEnv = mode === 'production' || mode === 'development' ? mode : 'test'
    const options = mode === 'default' ? undefined : { consentDraftDatabase: mode === 'wrong-database' ? database + 'x' : database }
    const server = await buildApp({ ...getConfig(), nodeEnv, corsAllowedOrigins: ['https://test.invalid'] }, options)
    try {
      await expectClosed(server)
      expect(await prisma.$queryRaw`SELECT version FROM AgreementConsent`).toEqual([])
    } finally {
      await server.close()
    }
  })

  it('公开阅读不留痕，按文种首次确认，普通更新不补签，重大更新后再发普通版仍需重确认', async () => {
    const catalog = () => publicCatalog(app, true)
    expect(await catalog()).toMatchObject([{ version: null, pdfPath: null }, { version: null, pdfPath: null }])
    expect((await read(customer)).json().data.documents[0].status).toBe('unpublished')
    expect((await write(customer, agreement, 9101)).statusCode).toBe(409)
    const older = await draft(agreement, 9100)
    await publish(agreement, 9101)
    expect((await older(true)).statusCode).toBe(409)
    await publish(privacy, 9101)
    expect(await catalog()).toEqual([agreement, privacy].map(businessType => ({ businessType, title: expect.any(String), version: 9101, pdfPath: '/v1/agreements/' + businessType + '/pdf' })))
    expect((await app.inject({ url: '/api/v1/agreements/user_agreement/pdf' })).statusCode).toBe(200)
    expect((await read(customer)).json().data.records).toEqual([])
    for (const extra of [{ confirmed: false }, { accountId: ids[1] }, { source: 'admin' }, { organizationId: '1' }]) {
      expect((await write(customer, agreement, 9101, '', extra)).statusCode).toBe(400)
    }
    const repeated = await Promise.all([write(customer, agreement, 9101), write(customer, agreement, 9101)])
    expect(repeated.map(result => result.statusCode)).toEqual([200, 200])
    const first = repeated[0].json().data
    expect(repeated[1].json().data).toEqual(first)
    expect(first.documents).toMatchObject([{ status: 'confirmed' }, { status: 'required' }])
    expect(first.records).toEqual([{ businessType: agreement, version: 9101, source: 'miniprogram', action: 'confirm', confirmedAt: expect.any(String) }])
    expect((await write(customer, agreement, 9101)).json().data.records).toEqual(first.records)
    await write(customer, privacy, 9101)
    await publish(privacy, 9102)
    await publish(agreement, 9102, true)
    const promote = await draft(agreement, 9103)
    const [publication, racing] = await Promise.all([promote(false), write(other, agreement, 9102)])
    expect(publication.statusCode).toBe(200)
    expect([200, 409]).toContain(racing.statusCode)
    const otherRecords = (await read(other)).json().data.records
    expect(otherRecords).toHaveLength(racing.statusCode === 200 ? 1 : 0)
    if (racing.statusCode === 200) expect(otherRecords[0].version).toBe(9102)
    const latest = (await read(customer)).json().data
    expect(latest.documents).toMatchObject([{ version: 9103, status: 'reconfirm' }, { version: 9102, status: 'updated' }])
    expect(latest.records).toHaveLength(2)
    expect((await write(customer, agreement, 9102)).statusCode).toBe(409)
    expect((await write(customer, agreement, 9103)).json().data.documents).toMatchObject([{ status: 'confirmed' }, { status: 'updated' }])
    expect((await read(other)).json().data.records).toEqual(otherRecords)
  })
  it('员工两端共享本人记录，切换员工和跨身份访问隔离', async () => {
    await publish(privacy, 9104)
    expect((await app.inject({ url: route('') })).statusCode).toBe(401)
    expect((await read(staff)).statusCode).toBe(403)
    expect((await read(customer, '/admin')).statusCode).toBe(403)
    expect((await read(customer, '/ops')).statusCode).toBe(403)
    const pc = await write(staff, privacy, 9104, '/admin')
    expect(pc.statusCode, pc.body).toBe(200)
    expect((await read(staff, '/ops')).json().data.records).toMatchObject([{ source: 'admin' }])
    expect((await read(secondStaff, '/ops')).json().data.records).toEqual([])
    const prior = (await read(customer)).json().data.records
    expect((await write(customer, privacy, 9104, '/ops')).statusCode).toBe(403)
    expect((await read(customer)).json().data.records).toEqual(prior)
    const confirmed = await write(secondStaff, privacy, 9104, '/ops')
    expect(confirmed.statusCode, confirmed.body).toBe(200)
    expect(confirmed.json().data.records).toMatchObject([{ businessType: privacy, version: 9104, source: 'ops', action: 'confirm' }])
    const own = await read(secondStaff, '/ops')
    expect(own.statusCode).toBe(200)
    expect(own.json().data.records).toEqual(confirmed.json().data.records)
    expect((await read(secondStaff, '/admin')).json().data.records).toMatchObject([{ source: 'ops' }])
    expect((await app.inject({ url: `${route('/admin')}?accountId=${ids[3]}`, headers: headers(staff) })).statusCode).toBe(400)
  })
})
