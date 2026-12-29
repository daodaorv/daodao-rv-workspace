import { Prisma } from '@prisma/client'
import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { readPdfTemplates } from '../src/services/contract-template-registry.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
const calls = vi.hoisted(() => [] as string[])
vi.mock('../src/services/junziqian-client.js', async original => ({
  ...await original<typeof import('../src/services/junziqian-client.js')>(),
  junziqianConfigFromEnv: () => ({}),
  probeJunziqian: async () => { calls.push('probe'); return { connectivity: 'ok' } },
  JunziqianClient: class {
    async organizationStatus() { calls.push('organization'); return 1 }
    async createPdfTemplateContract() { calls.push('send'); return `apply-${key}` }
    async status() { calls.push('sync'); return 'preserved' }
    async signingLink() { calls.push('sign'); return 'https://memory.invalid/sign' }
    async fileLink() { return 'https://memory.invalid/pdf' }
    async evidenceLink() { return 'https://memory.invalid/zip' }
  }
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const hq = `hq${key}`, local = `local${key}`, buyer = `buyer${key}`, store = `store${key}`
const accounts = [hq, local, buyer], tokens = new Map<string, string>()
const settings = 'system.settings.manage', view = 'coupon.templates.view', manage = 'coupon.templates.manage'
const help = 'content.help_articles.manage', posts = 'community.posts.review', reports = 'community.reports.handle'
const category = 'contract_templates', templateId = 'hosting-pdf-v1'
const pdf = Buffer.from('%PDF-1.7\n模板'), signed = Buffer.from('%PDF-1.7\n归档')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const orderBy = { id: 'asc' } as const
const config = () => db.systemConfig.findUnique({ where: { category } })
let previous: Awaited<ReturnType<typeof config>>
let version: number
let verified = false
let app: Awaited<ReturnType<typeof createApp>>

async function login() {
  const password = 'Scope31-Test!', passwordHash = await hashPassword(password)
  for (const [i, id] of accounts.entries()) {
    const phone = `139${randomInt(10000000, 100000000)}`
    const role = { id: 980 + i, code: id, name: `范围验证${i}`, type: 'admin' }
    if (id === local || id === hq) await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name,
      roleType: role.type, permissions: [settings] } })
    await db.account.create({ data: { id, phone, passwordHash, nickname: role.name,
      ...(id === buyer ? { userType: 'customer', roles: [] } : { userType: 'staff', roles: [role],
        staffScope: id === local ? 'store' : 'headquarters', ...(id === local ? { staffStores: { create: { storeId: store } } } : {}) }) } })
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-contract-test': key }, payload: { phone, password } })
    expect(res.statusCode, res.body).toBe(200)
    tokens.set(id, res.json().data.token)
    if (id === local) {
      const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${tokens.get(id)}` }, payload: { storeId: store } })
      expect(workspace.json().data.currentStoreId).toBe(store)
    }
  }
}


beforeAll(async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '')
  expect(process.env.NODE_ENV).toBe('test')
  expect(process.env.ALLOW_TEST_DATA_MUTATION).toBe('true')
  expect(url.protocol).toBe('mysql:')
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(url.hostname)
  expect(url.pathname).toMatch(/^\/daodao_test_run_[a-z0-9][a-z0-9-]{2,47}$/)
  expect(process.env.DATABASE_URL === process.env.TEST_DATABASE_URL).toBe(true)
  expect(process.env.ISOLATED_TEST_TOKEN?.trim()).toBeTruthy()
  vi.stubEnv('JUNZIQIAN_SIGNING_ENABLED', 'true')
  vi.stubEnv('JUNZIQIAN_CALLBACK_URL', 'https://memory.invalid/callback')
  vi.stubEnv('JUNZIQIAN_DOWNLOAD_HOSTS', 'memory.invalid')
  vi.stubEnv('JUNZIQIAN_ORGANIZATION_EMAIL', 'test@memory.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    calls.push(String(url))
    if (String(url) === 'https://memory.invalid/pdf') return new Response(new Uint8Array(signed))
    if (String(url) === 'https://memory.invalid/zip') return new Response('PK归档')
    throw new Error('禁止外联')
  })
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  await db.store.create({ data: { id: store, cityId: '310000', name: key, address: '测试路', phone: '13800000000',
    latitude: 31, longitude: 121, businessHours: '09:00-18:00', images: [], facilities: [], services: [] } })
  await login()
  await db.brandModelProfile.create({ data: { id: key, brand: key, model: key, vehicleType: 'motorhome_c', rentalBasePriceCents: 12000, images: [], features: [] } })
  await db.vehicle.create({ data: { id: key, storeId: store, name: key, brand: key, model: key, brandModelProfileId: key, image: '', images: [],
    features: [], tags: [], status: 'available', businessForms: ['rental'], sourceType: 'self_operated', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油' } })
  previous = await config()
  const used = (await readPdfTemplates(db)).filter(t => t.id === templateId).map(t => t.version)
  version = Array.from({ length: 10000 }, (_, i) => 10000 - i).find(v => !used.includes(v)) ?? 0
  expect(version).toBeGreaterThan(0)
  await db.hostingVehicleBinding.create({ data: { id: key, vehicleId: key, accountId: buyer, plateNumber: key, sourceType: 'hosting' } })
  await db.helpCategory.create({ data: { id: key, name: key } })
  const published = { authorId: buyer, status: 'PUBLISHED', checkVersion: 1, checkStatus: 'PASSED' }
  await db.communityPost.create({ data: { ...published, id: key, type: 'normal', title: key, images: [], tags: [], commentCount: 1 } })
  await db.communityComment.create({ data: { ...published, id: key, postId: key, content: key } })
  await db.communityReport.create({ data: { id: key, reporterId: buyer, targetType: 'post', targetId: key, reason: '测试举报' } })
}, 30000)

async function snapshot(permission: string) {
  const where = { id: key }
  const external = { calls: [...calls], objects: await memoryOss.list() }
  const assets = () => db.fileAsset.findMany({ orderBy, include: { references: { orderBy } } })
  if (permission === settings) return [external, await config(), await assets(),
    await db.electronicContract.findMany({ where: { businessId: key }, orderBy, include: { events: { orderBy } } }),
    await db.hostingVehicleBinding.findUnique({ where })]
  if (permission === manage) return db.coupon.findMany({ where, include: { userCoupons: { orderBy } } })
  if (permission === help) return [external, await assets(), await db.mediaAssetFolder.findMany({ orderBy }),
    await db.helpCategory.findUnique({ where, include: { articles: { orderBy } } })]
  return [await db.communityPost.findUnique({ where }), await db.communityComment.findUnique({ where }),
    await db.communityReport.findUnique({ where })]
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
async function check(number: string, permission: string, method: Method, path: string, body?: Record<string, unknown> | Buffer) {
  const label = `${number} ${method} ${path}`
  const file = body === pdf ? ['template.pdf', 'application/pdf'] : ['image.png', 'image/png']
  const multipart = Buffer.isBuffer(body)
  const payload = multipart ? Buffer.concat([
    Buffer.from(`--${key}\r\nContent-Disposition: form-data; name="file"; filename="${file[0]}"\r\nContent-Type: ${file[1]}\r\n\r\n`),
    body, Buffer.from(`\r\n--${key}--\r\n`)
  ]) : body
  const request = (actor: string) => app.inject({ method, url: `/api/ops/v1/${path}`,
    headers: { 'x-contract-test': key, ...(actor ? { authorization: `Bearer ${tokens.get(actor)}` } : {}),
      ...(multipart ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) }, ...(payload ? { payload } : {}) })
  const grant = (roleCode: string, action: string) => db.adminRolePermission.update({ where: { roleCode }, data: { permissions: [action] } })
  const statuses: number[] = []
  let unchanged = 0
  await grant(local, permission)
  await grant(hq, permission === settings ? view : settings)
  for (const actor of ['', buyer, local, hq]) {
    const before = method === 'GET' ? undefined : await snapshot(permission)
    const response = await request(actor)
    statuses.push(response.statusCode)
    if (before) {
      expect(await snapshot(permission), `${label} 拒写 ${actor}`).toStrictEqual(before)
      unchanged++
    }
    expect(response.statusCode, `${label} ${actor}`).toBe(actor ? 403 : 401)
  }
  await grant(hq, permission)
  const response = await request(hq)
  expect(response.statusCode, label).toBe(200)
  const audits: Record<string, string> = {
    '21': 'content.help_category.update', '22': 'content.help_article.create', '24': 'content.help_article.update',
    '25': 'content.help_article.delete', '28': 'community.posts.featured', '29': 'community.posts.review',
    '30': 'community.comments.hide', '31': 'community.reports.resolve'
  }
  const audit = audits[number]
  if (audit) expect(await db.adminAuditLog.count({ where: { targetId: key, action: audit, actorId: hq } }), label).toBe(1)
  if (number === '07') {
    const repeated = await request(hq)
    expect(repeated.statusCode).toBe(200)
    expect(repeated.json()).toMatchObject({ code: 0, data: response.json().data })
    expect(await db.electronicContract.count({ where: { businessId: key } })).toBe(1)
  }
  if (['07', '08', '09'].includes(number)) {
    const event = number === '07' ? 'created' : number === '08' ? 'send' : 'sync'
    expect(await db.electronicContractEvent.count({ where: { contractId: response.json().data.id, kind: `${event}:${hq}`, processed: true } })).toBe(1)
  }
  if (process.env.OPS_RUN?.startsWith('target-')) {
    process.stdout.write(`HQ_RECORD ${JSON.stringify({ number, method, permission, statuses, unchanged, allowed: response.statusCode, audit })}\n`)
  }
  if (path.includes('/file')) {
    expect(response.headers['content-type']).toContain('application/pdf')
    expect(response.headers['cache-control']).toContain('no-store')
    return response.rawPayload
  }
  expect(response.json().code, label).toBe(0)
  return response.json().data
}

it('01–13 总部合同模板、签署与归档权限', async () => {
  const templates = 'system/contract-templates', contracts = 'electronic-contracts'
  const query = `id=${templateId}&version=${version}`
  expect(await check('01', settings, 'GET', `${templates}/readiness`)).toMatchObject({ provider: '君子签', automaticSigning: false })
  expect(await check('02', settings, 'POST', `${templates}/upload?${query}`, pdf)).toMatchObject({ id: templateId, version, status: 'draft' })
  expect(await check('03', settings, 'POST', `${templates}/publish`, { id: templateId, version, confirmed: true, providerTemplateNo: key })).toEqual({ published: true })
  expect(await check('04', settings, 'GET', `${templates}/file?${query}`)).toEqual(pdf)
  expect(await check('05', settings, 'GET', `${contracts}/templates`)).toContainEqual(expect.objectContaining({ id: templateId, version, available: true }))
  const draft = await check('07', settings, 'POST', contracts, { businessType: 'hosting', businessId: key, templateId, templateVersion: version, version: 1, fields: {}, signers: [
    { accountId: buyer, identityType: 1, fullName: '测试车主', identityCard: 'test-owner', searchKey: '委托人签署处' },
    { accountId: hq, identityType: 11, fullName: '测试企业', identityCard: 'test-company', email: 'test@memory.invalid', searchKey: '运营方签署处' }
  ] })
  expect(draft).toMatchObject({ id: expect.any(String), businessId: key, status: 'draft' })
  expect(await check('06', settings, 'GET', contracts)).toContainEqual(draft)
  const id = draft.id, item = `${contracts}/${id}`
  expect(await check('08', settings, 'POST', `${item}/send`)).toMatchObject({ id, status: 'pending' })
  expect(await check('11', settings, 'POST', `${item}/signing-link`)).toEqual({ url: 'https://memory.invalid/sign' })
  expect(await check('09', settings, 'POST', `${item}/sync`)).toMatchObject({ id, status: 'preserved', archiveStatus: 'archived' })
  expect(await check('10', settings, 'GET', item)).toMatchObject({ id, businessId: key, format: 'pdf', archiveStatus: 'archived' })
  expect(await check('12', settings, 'GET', `${item}/file`)).toEqual(signed)
  expect(await check('13', settings, 'POST', 'system/settings/contract/junziqian-check')).toMatchObject({ connectivity: 'ok', environment: 'sandbox' })
  expect(calls).toEqual(['organization', 'send', 'sign', 'sync', 'https://memory.invalid/pdf', 'https://memory.invalid/zip', 'probe'])
}, 60000)

it('14–18 总部优惠券查看与管理分权', async () => {
  const item = `coupons/${key}`
  expect(await check('17', manage, 'POST', 'coupons', { id: key, name: key, type: 'discount', amount: 100, stock: 10, scope: '全场', categoryCode: 'discount', categoryName: '优惠' })).toMatchObject({ id: key, name: key })
  expect((await check('14', view, 'GET', `coupons?keyword=${key}`)).coupons).toContainEqual(expect.objectContaining({ id: key }))
  expect(await check('15', view, 'GET', item)).toMatchObject({ id: key, name: key })
  expect(await check('16', view, 'GET', `${item}/operations`)).toMatchObject({ couponId: key, stockSummary: { stock: 10 } })
  expect(await check('18', view, 'GET', `${item}/preview?orderAmount=100`)).toMatchObject({ couponId: key, available: expect.any(Boolean) })
}, 30000)

it('19–26 总部帮助文章和分类管理', async () => {
  const item = `help/articles/${key}`
  expect((await check('20', help, 'GET', 'help/categories')).categories).toContainEqual(expect.objectContaining({ id: key }))
  expect(await check('21', help, 'PATCH', `help/categories/${key}`, { sort: 12 })).toMatchObject({ id: key, sort: 12 })
  expect(await check('22', help, 'POST', 'help/articles', { id: key, categoryId: key, title: key, summary: key,
    richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>测试内容</p>' }], assets: [] }
  })).toMatchObject({ id: key, categoryId: key })
  expect(await check('19', help, 'POST', `${item}/assets/upload`, png)).toMatchObject({ assetId: expect.any(String), purpose: 'gallery' })
  expect(await check('23', help, 'GET', item)).toMatchObject({ id: key, title: key })
  expect(await check('24', help, 'PATCH', item, { title: '更新标题' })).toMatchObject({ id: key, title: '更新标题' })
  expect(await check('25', help, 'DELETE', item)).toEqual({ id: key, deleted: true })
  expect(await check('26', help, 'GET', 'help/agreements')).toMatchObject({ agreements: expect.any(Array), pagination: { total: expect.any(Number) } })
}, 40000)

it('27–31 总部帖子审核与举报处理分权', async () => {
  const item = `community/posts/${key}`
  expect(await check('27', posts, 'GET', item)).toMatchObject({ id: key, status: 'PUBLISHED' })
  expect(await check('28', posts, 'PATCH', `${item}/featured`, { isFeatured: true })).toMatchObject({ post: { id: key, isFeatured: true } })
  expect(await check('29', posts, 'PATCH', `${item}/review`, { action: 'reject' })).toMatchObject({ post: { id: key, status: 'REJECTED' } })
  expect(await check('30', reports, 'PATCH', `community/comments/${key}/review`, { action: 'hide' })).toMatchObject({ comment: { id: key, status: 'HIDDEN' } })
  expect(await check('31', reports, 'PATCH', `community/reports/${key}/handle`, { action: 'resolve' })).toMatchObject({ report: { id: key, handledAction: 'resolve' } })
}, 30000)

afterAll(async () => {
  try {
    if (!verified) return
    const where = { id: key }, actors = { in: accounts }
    await db.$transaction(async tx => {
      const owned = { category, updatedById: hq }
      if (previous) await tx.systemConfig.updateMany({ where: owned, data: {
        value: previous.value ?? Prisma.JsonNull, updatedById: previous.updatedById, updatedAt: previous.updatedAt
      } })
      else await tx.systemConfig.deleteMany({ where: owned })
      await tx.electronicContractEvent.deleteMany({ where: { contract: { businessId: key } } })
      await tx.electronicContract.deleteMany({ where: { businessId: key } })
      await tx.hostingVehicleBinding.deleteMany({ where })
      await tx.vehicle.deleteMany({ where })
      await tx.brandModelProfile.deleteMany({ where })
      await tx.coupon.deleteMany({ where })
      await tx.helpArticle.deleteMany({ where })
      await tx.helpCategory.deleteMany({ where })
      await tx.fileAsset.deleteMany({ where: { uploadedBy: actors } })
      await tx.mediaAssetFolder.deleteMany({ where: { name: key, assets: { none: {} } } })
      await tx.communityReport.deleteMany({ where })
      await tx.communityPost.deleteMany({ where })
      await tx.adminAuditLog.deleteMany({ where: { actorId: actors } })
      await tx.session.deleteMany({ where: { accountId: actors } })
      await tx.account.deleteMany({ where: { id: actors } })
      await tx.store.deleteMany({ where: { id: store } })
      await tx.adminRolePermission.deleteMany({ where: { roleCode: { in: [local, hq] } } })
    })
  } finally {
    try { await app?.close() } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  }
}, 30000)
