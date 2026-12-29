import { randomInt, randomUUID } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import * as oss from '../src/services/oss-config-service.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
vi.mock('node:fs/promises', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs/promises')>(),
  readFile: async (path: string) => {
    if (path !== 'memory://scope-image') throw new Error('禁止读取磁盘素材')
    return Buffer.from('test')
  }
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const hq = `hq${key}`, local = `local${key}`, admin = `admin${key}`, buyer = `buyer${key}`, store = `store${key}`
const accounts = [hq, local, admin, buyer], tokens = new Map<string, string>()
const media = 'content.page_decoration.manage', vehicles = 'vehicles.manage', settings = 'system.settings.manage'
const pub = `pub${key}`, priv = `priv${key}`, source = `source${key}`
const publicKey = `public/media-library/${key}/image.png`, privateKey = `private/community/${key}/image.png`
const internal: string[] = []
const provider = vi.fn(async (): Promise<Response> => { internal.push('意外外联'); throw new Error('禁止外联') })
let app: Awaited<ReturnType<typeof createApp>>
let verified = false
let year = 0
const orderBy = { id: 'asc' } as const
const range = { startDate: '2096-03-01', endDate: '2096-03-01' }

async function login() {
  const password = 'Scope21-Test!', passwordHash = await hashPassword(password)
  for (const [i, id] of accounts.entries()) {
    const phone = `139${randomInt(10000000, 100000000)}`
    const role = id === admin ? { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
      : { id: 980 + i, code: id, name: `范围验证${i}`, type: 'admin' }
    if (id === local || id === hq) await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name,
      roleType: role.type, permissions: id === local ? [media, vehicles, settings] : [vehicles] } })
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

async function seedMedia() {
  const owner = { ownerType: 'community_post', ownerId: key }
  await db.communityPost.create({ data: { id: key, authorId: buyer, type: 'normal', title: key, images: [], tags: [], mediaStatus: 'failed', mediaOperationKey: key } })
  await db.mediaUploadSession.create({ data: { id: key, ...owner, createdBy: buyer, status: 'promoting', domain: 'community', purpose: 'gallery',
    visibility: 'private', expiresAt: new Date(Date.now() + 3600000) } })
  const sourceKey = `private/community/${key}/draft.png`
  for (const [id, objectKey] of [[pub, publicKey], [priv, privateKey], [source, sourceKey]]) {
    const url = `https://media.test/${objectKey}`, filename = `${id}.png`, mimeType = 'image/png'
    await memoryOss.put(objectKey, Buffer.from('test'))
    await db.fileAsset.create({ data: { id, objectKey, url, filename, mimeType, size: 4, kind: 'media-library',
      path: id === pub ? 'memory://scope-image' : objectKey, storageProvider: id === pub ? 'local' : 'oss',
      ...(id === source ? { uploadedBy: buyer, uploadSessionId: key } : { references: { create: { ...owner, field: 'images', visibility: id === pub ? 'public' : 'private' } } }) } })
    if (id === source) await db.mediaPromotionJob.create({ data: { id: key, ...owner, actorId: buyer, operationKey: key, status: 'failed', attempts: 8,
      plan: [{ ...owner, sessionId: key, visibility: 'private', purpose: 'gallery', field: 'images', assets: [{ assetId: id, filename, mimeType,
        sourceKey, sourceUrl: url, targetKey: `private/community/${key}/final.png`, sort: 0 }] }] } })
  }
  await db.adminAuditLog.create({ data: { id: key, module: 'media', action: 'media.upload_session.cleanup', actorId: admin, targetType: 'media_upload_session', reason: key } })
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
  vi.stubGlobal('fetch', provider)
  vi.stubEnv('JUMEI_HOLIDAY_APPCODE', 'test-only')
  app = await createApp()
  app.addHook('onRequest', async req => {
    req.log.error = (value: unknown) => {
      const item = value as { statusCode?: number; err?: { statusCode?: number; code?: string } } | null
      const status = item?.err?.statusCode ?? item?.statusCode
      if (!status || status >= 500 || item?.err?.code === 'FST_ERR_REP_ALREADY_SENT') internal.push(`${req.url} error ${status ?? ''}`)
    }
    req.log.warn = (...args: unknown[]) => {
      if (args.some(arg => {
        const item = arg as { err?: { code?: string; statusCode?: number }; code?: string; statusCode?: number } | null
        return item?.code === 'FST_ERR_REP_ALREADY_SENT' || item?.err?.code === 'FST_ERR_REP_ALREADY_SENT' || (item?.err?.statusCode ?? item?.statusCode ?? 0) >= 500 || String(arg).includes('FST_ERR_REP_ALREADY_SENT')
      })) internal.push(`${req.url} warn`)
    }
  })
  app.addHook('onError', async (req, _reply, error) => {
    if ((error.statusCode ?? 500) >= 500 || error.code === 'FST_ERR_REP_ALREADY_SENT') internal.push(`${req.url} ${error.statusCode} ${error.message}`)
  })
  app.addHook('onResponse', async (req, reply) => { if (reply.statusCode >= 500) internal.push(req.url) })
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  await db.store.create({ data: { id: store, cityId: '310000', name: key, address: '测试路', phone: '13800000000',
    latitude: 31, longitude: 121, businessHours: '09:00-18:00', images: [], facilities: [], services: [] } })
  await login()
  await seedMedia()
  await db.brandModelProfile.create({ data: { id: key, brand: key, model: key, vehicleType: 'motorhome_c', rentalBasePriceCents: 12000, images: [], features: [] } })
  await db.vehicle.create({ data: { id: key, storeId: store, name: key, brand: key, model: key, brandModelProfileId: key, image: '', images: [],
    features: [], tags: [], status: 'available', businessForms: ['rental'], sourceType: 'self_operated', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油' } })
  const used = await db.holidayCalendarYear.findMany({ select: { year: true } })
  year = Array.from({ length: 101 }, (_, i) => 2100 - i).find(y => !used.some(row => row.year === y)) ?? 0
  expect(year).toBeGreaterThanOrEqual(2000)
}, 30000)

async function drain() {
  await setImmediate()
  await setImmediate()
  expect(internal.splice(0)).toEqual([])
}
afterEach(drain)

type Route = { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; path: string; body?: Record<string, unknown> }
async function snapshot(path: string) {
  if (path.startsWith('holidays')) return db.holidayCalendarYear.findMany({ orderBy: { year: 'asc' } })
  if (path.startsWith('vehicle-price-strategy')) return db.$transaction([
    db.vehicleRentalPriceRule.findMany({ orderBy }), db.vehicleRentalPriceRuleTarget.findMany({ orderBy }), db.rentalCalendarMarker.findMany({ orderBy })
  ])
  return db.$transaction([
    db.mediaPromotionJob.findMany({ where: { id: key } }), db.communityPost.findMany({ where: { id: key } }),
    db.mediaUploadSession.findMany({ where: { id: key } }), db.fileAsset.findMany({ where: { id: { in: [pub, priv, source] } }, orderBy }),
    db.fileAssetReference.findMany({ where: { ownerId: key }, orderBy }), db.mediaDeletionObject.findMany({ orderBy }),
    db.adminAuditLog.findMany({ where: { module: 'media', targetId: key }, orderBy })
  ])
}
async function request({ method, path, body }: Route, actor: string, status: number) {
  const capture = process.env.OPS_RUN?.startsWith('target-') || process.env.OPS_RUN?.startsWith('retry')
  const deniedWrite = status !== 200 && method !== 'GET'
  const before = capture || deniedWrite ? await snapshot(path) : undefined
  const res = await app.inject({ method, url: `/api/ops/v1/${path}`, headers: { 'x-contract-test': key,
    ...(actor ? { authorization: `Bearer ${tokens.get(actor)}` } : {}) }, ...(body ? { payload: body } : {}) })
  const after = before ? await snapshot(path) : undefined
  if (capture) {
    const role = !actor ? '未登录' : actor === buyer ? '顾客' : actor === local ? '门店' : actor === admin ? '平台管理员' : '普通总部'
    const record = { method, path, role, expected: status, actual: res.statusCode, before, after }
    process.stdout.write(`SCOPE_RECORD ${JSON.stringify(record, (field, value) => /phone/i.test(field) ? '已隐藏' : value)}\n`)
  }
  if (deniedWrite) expect(after, `${method} ${path} 拒写`).toEqual(before)
  await drain()
  expect(res.statusCode, `${method} ${path} ${actor} ${res.body}`).toBe(status)
  if (status === 200) {
    expect(res.json().code).toBe(0)
    return res.json().data
  }
  return res.json().message
}
async function grant(...permissions: string[]) {
  await db.adminRolePermission.update({ where: { roleCode: hq }, data: { permissions } })
}
async function guards(route: Route) {
  await request(route, '', 401)
  await request(route, buyer, 403)
  const library = route.path.startsWith('media-library')
  await grant(library ? vehicles : media)
  expect(await request(route, hq, 403)).toBe(library ? 'admin action permission required' : '没有车辆档案权限')
  // 门店角色已显式写入三项权限，工作区过滤平台专权，保留车辆管理权。
  expect(await request(route, local, 403)).toBe(library ? 'admin action permission required'
    : route.path.startsWith('holidays') ? '没有系统设置管理权限' : '车辆价格策略仅允许平台管理员维护')
  await grant(library ? media : vehicles)
}

it('01 重试仅限平台管理员，恢复任务和业务记录并审计', async () => {
  const route = { method: 'POST', path: `media-library/promotions/${key}/retry`, body: { reason: '人工重试' } } as const
  await guards(route)
  expect(await request(route, hq, 403)).toBe('只有平台管理员可以重试媒体处理任务')
  expect(await request(route, admin, 200)).toMatchObject({ id: key, status: 'pending', attempts: 0 })
  expect(await db.communityPost.findUnique({ where: { id: key } })).toMatchObject({ mediaStatus: 'pending' })
  expect(await db.adminAuditLog.count({ where: { action: 'media.promotion.retry', targetId: key, actorId: admin } })).toBe(1)
}, 30000)

it('02 普通总部仅能查看公开引用，平台管理员可查看私有引用', async () => {
  const route = { method: 'GET', path: `media-library/assets/${pub}/references` } as const
  await guards(route)
  expect(await request(route, hq, 200)).toContainEqual(expect.objectContaining({ assetId: pub, ownerId: key, visibility: 'public' }))
  const restricted = { ...route, path: `media-library/assets/${priv}/references` }
  expect(await request(restricted, hq, 403)).toBe('无权查看私有媒体引用')
  expect(await request(restricted, admin, 200)).toContainEqual(expect.objectContaining({ assetId: priv, ownerId: key, visibility: 'private' }))
}, 30000)

it('03 目录按公开前缀过滤私有文件', async () => {
  const route = { method: 'GET', path: `media-library/directories?keyword=${key}` } as const
  await guards(route)
  expect((await request(route, hq, 200)).items).toEqual([expect.objectContaining({ id: pub })])
  expect((await request(route, admin, 200)).items).toEqual(expect.arrayContaining([pub, priv, source].map(id => expect.objectContaining({ id }))))
})

it('04 对象枚举按业务域及公开前缀授权', async () => {
  const route = { method: 'GET', path: `media-library/oss/objects?prefix=public/media-library/${key}` } as const
  await guards(route)
  expect((await request(route, hq, 200)).items).toEqual([expect.objectContaining({ key: publicKey })])
  const restricted = { ...route, path: `media-library/oss/objects?prefix=private/community/${key}` }
  expect(await request(restricted, hq, 403)).toBe('无权枚举私有媒体')
  expect((await request(restricted, admin, 200)).items).toContainEqual(expect.objectContaining({ key: privateKey }))
})

it('05 两端连接测试仅限总部系统设置管理权限，拒绝仅审计一次且不读取配置', async () => {
  const resolve = vi.spyOn(oss, 'resolveOssConfig')
  const list = vi.spyOn(memoryOss, 'list')
  try {
    for (const prefix of ['admin', 'ops']) {
      const path = `/api/${prefix}/v1/media-library/oss/test-connection`
      const post = (actor: string) => app.inject({ method: 'POST', url: `${path}?probe=ignored`,
        headers: actor ? { authorization: `Bearer ${tokens.get(actor)}` } : {} })
      await grant(media)
      resolve.mockClear()
      list.mockClear()
      expect((await post('')).statusCode).toBe(401)
      expect((await post(buyer)).statusCode).toBe(403)
      for (const actorId of [local, hq]) {
        const where = { actorId, action: 'system.permission.denied' }
        const previous = await db.adminAuditLog.findMany({ where, select: { id: true } })
        const denied = await post(actorId)
        expect(denied.statusCode).toBe(403)
        expect(denied.json()).toEqual({ code: 403, message: '没有系统设置管理权限', data: null })
        const audits = await db.adminAuditLog.findMany({ where: { ...where, id: { notIn: previous.map(row => row.id) } } })
        expect(audits).toHaveLength(1)
        expect(audits[0]).toMatchObject({ targetId: settings, metadata: { actionCode: settings, method: 'POST', path } })
      }
      expect(resolve).not.toHaveBeenCalled()
      expect(list).not.toHaveBeenCalled()
      await grant(settings)
      for (const actor of [hq, admin]) {
        const response = await post(actor)
        expect(response.statusCode).toBe(200)
        expect(response.json()).toEqual({ code: 0, message: '连接成功', data: { ok: true, code: 'OSS_CONNECTED', traceId: expect.any(String) } })
      }
      expect(list).toHaveBeenCalledTimes(2)
    }
  } finally {
    resolve.mockRestore()
    list.mockRestore()
    await grant(media)
  }
}, 30000)

it('06 公开素材同步写入内存，私有素材即使平台管理员也不能转公开', async () => {
  const route = { method: 'POST', path: `media-library/assets/${pub}/sync` } as const
  const put = vi.spyOn(memoryOss, 'put')
  try {
    await guards(route)
    expect(put).not.toHaveBeenCalled()
    expect(await request(route, hq, 200)).toMatchObject({ id: pub, objectKey: publicKey, mirrorStatus: 'synced', storageProvider: 'oss' })
    const restricted = { ...route, path: `media-library/assets/${priv}/sync` }
    expect(await request(restricted, hq, 403)).toBe('无权同步私有媒体')
    expect(await request(restricted, admin, 409)).toBe('私有媒体禁止同步为公开媒体')
    expect(put).toHaveBeenCalledTimes(1)
  } finally { put.mockRestore() }
}, 30000)

it('07 清理审计仅平台管理员可查', async () => {
  const route = { method: 'GET', path: 'media-library/cleanup/audit?limit=50' } as const
  await guards(route)
  expect(await request(route, hq, 403)).toBe('只有平台管理员可以查看媒体清理审计')
  expect(await request(route, admin, 200)).toContainEqual(expect.objectContaining({ id: key, actorId: admin, reason: key }))
})

// 移动管理端没有删除正例。通过动作鉴权后仍拒绝，不能将 PC 路由的成功计入本批。
it.each([
  { id: '08', method: 'POST', path: 'media-library/deletions/preview', body: { assetIds: [pub] } },
  { id: '09', method: 'POST', path: 'media-library/deletions/execute', body: { assetIds: [pub] } },
  { id: '10', method: 'GET', path: 'media-library/deletions/pending' }
] as const)('$id $path 通过鉴权后仍仅限 PC 管理端', async route => {
  await guards(route)
  for (const actor of [hq, admin]) expect(await request(route, actor, 403)).toBe('请在 PC 管理端管理素材删除')
}, 30000)

async function pricing(method: Route['method'], suffix: string, body?: Route['body']) {
  const route = { method, path: `vehicle-price-strategy/${suffix}`, body }
  await guards(route)
  return request(route, hq, 200)
}

it('11 总部可查看所有在租车型覆盖，门店即使持车辆管理权也被拒', async () => {
  const totalVehicles = await db.vehicle.count({ where: { status: 'available', businessForms: { array_contains: ['rental'] }, brandModelProfile: { is: { status: 'active' } } } })
  expect(totalVehicles).toBeGreaterThan(0)
  expect(await pricing('GET', 'coverage/all')).toMatchObject({ totalVehicles, covered: false, missingCount: expect.any(Number) })
}, 30000)

it('12–14 总部批量创建、按版本更新及删除规则，拒写时规则与目标不变', async () => {
  const rule = { ...range, name: key, kind: 'vehicle_add', active: true, amountCents: 0, reason: key, targets: [{ vehicleId: key }] }
  const batch = await pricing('POST', 'rules/batch', { create: [rule] })
  expect(batch.created).toMatchObject([{ ...rule, version: 1 }])
  const id = batch.created[0].id
  expect(await db.vehicleRentalPriceRule.findUnique({ where: { id } })).toMatchObject({ createdById: hq })
  const update = { ...rule, amountCents: 10000 }
  expect(await pricing('PUT', `rules/${id}`, { version: 1, rule: update })).toMatchObject({ ...update, id, version: 2 })
  expect(await db.vehicleRentalPriceRuleTarget.count({ where: { ruleId: id, vehicleId: key } })).toBe(1)
  expect(await pricing('DELETE', `rules/${id}`)).toEqual({ deleted: true })
  expect(await db.vehicleRentalPriceRule.findUnique({ where: { id } })).toBeNull()
  expect(await db.vehicleRentalPriceRuleTarget.count({ where: { ruleId: id } })).toBe(0)
}, 30000)

it('15–18 总部查看、新建、更新及删除日历标记，拒写时标记不变', async () => {
  const marker = { ...range, name: key }
  await db.rentalCalendarMarker.create({ data: { id: key, ...marker, createdById: hq } })
  expect((await pricing('GET', 'markers')).items).toContainEqual(expect.objectContaining({ id: key, ...marker }))
  const created = await pricing('POST', 'markers', { ...marker, note: '新增' })
  expect(created).toMatchObject({ ...marker, note: '新增', createdById: hq })
  const path = `markers/${created.id}`
  expect(await pricing('PUT', path, { ...marker, note: '变更', expectedUpdatedAt: created.updatedAt })).toMatchObject({ id: created.id, note: '变更' })
  expect(await db.rentalCalendarMarker.findUnique({ where: { id: created.id } })).toMatchObject({ note: '变更' })
  expect(await pricing('DELETE', path)).toEqual({ deleted: true })
  expect(await db.rentalCalendarMarker.findUnique({ where: { id: created.id } })).toBeNull()
}, 30000)

it('19–20 仅总部可预览本店车辆价格并核对逐日覆盖', async () => {
  for (const kind of ['vehicle_add', 'replacement']) {
    await db.vehicleRentalPriceRule.create({ data: { ...range, kind, name: key, reason: key, createdById: hq, amountCents: kind === 'vehicle_add' ? 10000 : 19900,
      targets: { create: { targetKey: key, ...(kind === 'vehicle_add' ? { vehicleId: key } : { storeId: store, brandModelProfileId: key }) } } } })
  }
  const query = new URLSearchParams({ vehicleId: key, ...range })
  expect(await pricing('GET', `preview?${query}`)).toMatchObject({ vehicleId: key, rentalDays: 1, rentalFeeCents: 29900 })
  expect(await pricing('GET', `coverage?${query}`)).toEqual({ covered: true, totalDays: 1, missingDates: [] })
}, 30000)

it('21 节假日同步要求总部同时持车辆管理和系统设置权，拒绝不发请求也不落库', async () => {
  const route = { method: 'POST', path: `holidays/sync?year=${year}` } as const
  await guards(route)
  expect(await request(route, hq, 403)).toBe('没有系统设置管理权限')
  await grant(settings)
  expect(await request(route, hq, 403)).toBe('没有车辆档案权限')
  expect(provider).not.toHaveBeenCalled()
  await grant(vehicles, settings)
  const items = [{ begin: `${year}0101`, end: `${year}0101`, holiday: '元旦', holiday_remark: '', inverse_days: [] }]
  provider.mockResolvedValueOnce(Response.json({ success: true, code: 200, data: { count: 1, items } }))
  expect(await request(route, hq, 200)).toEqual({ year, count: 1 })
  expect(provider).toHaveBeenCalledTimes(1)
  expect(provider).toHaveBeenCalledWith('https://jmhlysjjr.market.alicloudapi.com/holiday/list', expect.objectContaining({ method: 'POST', body: new URLSearchParams({ year: String(year) }) }))
  expect(await db.holidayCalendarYear.findUnique({ where: { year } })).toMatchObject({ year, items })
}, 30000)

afterAll(async () => {
  try {
    if (!verified) return
    await db.$transaction([
      ...(year ? [db.holidayCalendarYear.deleteMany({ where: { year } })] : []),
      db.rentalCalendarMarker.deleteMany({ where: { createdById: hq } }), db.vehicleRentalPriceRule.deleteMany({ where: { createdById: hq } }),
      db.vehicle.deleteMany({ where: { id: key } }), db.brandModelProfile.deleteMany({ where: { id: key } }),
      db.adminAuditLog.deleteMany({ where: { actorId: { in: accounts } } }), db.mediaPromotionJob.deleteMany({ where: { id: key } }),
      db.fileAsset.deleteMany({ where: { id: { in: [pub, priv, source] } } }), db.mediaUploadSession.deleteMany({ where: { id: key } }),
      db.communityPost.deleteMany({ where: { id: key } }), db.session.deleteMany({ where: { accountId: { in: accounts } } }),
      db.account.deleteMany({ where: { id: { in: accounts } } }), db.store.deleteMany({ where: { id: store } }),
      db.adminRolePermission.deleteMany({ where: { roleCode: { in: [hq, local] } } })
    ])
  } finally {
    try { await app?.close(); await drain() } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  }
}, 30000)
