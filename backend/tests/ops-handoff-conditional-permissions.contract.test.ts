import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { accrueHandoffOrder } from '../src/services/handoff-finance.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
const calls = vi.hoisted(() => [] as string[])
vi.mock('../src/services/wechat-customer-channel.js', async original => ({
  ...await original<typeof import('../src/services/wechat-customer-channel.js')>(),
  accessToken: async () => { calls.push('token'); return 'memory' },
  sendWechatText: async () => { calls.push('wechat') }
}))
vi.mock('../src/services/notification-service.js', async original => ({
  ...await original<typeof import('../src/services/notification-service.js')>(),
  processNotificationMessage: async () => { calls.push('dispatch') }
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const hq = `hq${key}`, local = `local${key}`, buyer = `buyer${key}`, store = `store${key}`
const accounts = [hq, local, buyer], tokens = new Map<string, string>()
const settings = 'system.settings.manage', other = `other${key}`
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const orderBy = { id: 'asc' } as const
let verified = false
let app: Awaited<ReturnType<typeof createApp>>

async function login() {
  const password = `Test-${key}9!`, passwordHash = await hashPassword(password)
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
  vi.stubGlobal('fetch', async () => { calls.push('fetch'); throw new Error('禁止外联') })
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true')
  vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE', 'false')
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  for (const id of [store, other]) await db.store.create({ data: { id, cityId: '310000', name: id, address: '测试路', phone: '13800000000',
    latitude: 31, longitude: 121, businessHours: '09:00-18:00', images: [], facilities: [], services: [] } })
  await login()
  for (const [code, trigger] of [[key, 'on_demand'], [parking, 'parking_entry'], [returns, 'return']]) {
    await db.handoffProject.create({ data: { code, currentVersion: 1, revisions: { create: {
      version: 1, name: code, acceptance: '现场确认', trigger, actorId: hq,
      unit: code === parking ? 'day' : 'occurrence', externalCents: 10000, storeCents: 5000
    } } } })
  }
})

const parking = `park${key}`, returns = `return${key}`
const base = '/api/ops/v1/handoff-services/'
const routes = [
  ['POST', 'lines/:id/evidence/upload', 'handoff.orders.execute'],
  ['GET', 'finance/orders', 'handoff.finance.view'],
  ['GET', 'orders', 'handoff.orders.view'],
  ['PATCH', 'orders/:id/schedule', 'handoff.orders.create'],
  ['POST', 'orders/:id/cancel', 'handoff.orders.create'],
  ['GET', 'orders/:id/parking-projects', 'handoff.orders.execute'],
  ['GET', 'parking/:id/quote', 'handoff.orders.view'],
  ['POST', 'orders/:id/parking-entry', 'handoff.orders.execute'],
  ['GET', 'orders/:id/finance', 'handoff.finance.view'],
  ['POST', 'lines/:id/finance-movements', 'handoff.finance.record'],
  ['GET', 'finance/export', 'handoff.finance.view'],
  ['GET', 'discount-requests/pending', 'handoff.discount.review']
] as const

it('仅在启用取还车服务时注册十二条移动路由', async () => {
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'false')
  try {
    const disabled = await createApp()
    try {
      await disabled.ready()
      expect(disabled.hasRoute({ method: 'GET', url: '/api/ops/v1/finance/refunds' })).toBe(true)
      for (const [method, path] of routes) {
        expect(disabled.hasRoute({ method, url: base + path })).toBe(false)
        expect(app.hasRoute({ method, url: base + path })).toBe(true)
      }
    } finally { await disabled.close() }
  } finally { vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'true') }
})

const owned = { creatorId: local }
const related = { serviceOrder: owned }
async function order(status: string, projectCode = key, stores = [store]) {
  return db.handoffServiceOrder.create({ data: { ...owned, source: 'external', requestKey: randomUUID(),
    requestHash: 'a'.repeat(64), vehiclePlate: randomUUID().slice(0, 12), externalOrderNo: randomUUID(),
    lines: { create: stores.map((storeId, i) => ({ storeId, projectCode, projectVersion: 1, occurrence: i + 1,
      status, completedAt: status === 'completed' ? new Date() : null, executorId: status === 'in_progress' ? local : null })) }
  }, include: { lines: { orderBy: { occurrence: 'asc' } } } })
}

async function snapshot() {
  return Promise.all([
    db.handoffServiceOrder.findMany({ where: owned, orderBy }),
    db.handoffServiceLine.findMany({ where: related, orderBy }),
    db.handoffParkingInterval.findMany({ where: related, orderBy }),
    db.handoffFinanceEntry.findMany({ where: { line: related }, orderBy }),
    db.fileAsset.findMany({ where: { uploadedBy: { in: accounts } }, orderBy }),
    db.adminAuditLog.findMany({ where: { actorId: { in: accounts }, module: 'handoff' }, orderBy }),
    db.notificationMessage.findMany({ where: { storeId: { in: [store, other] } }, orderBy }),
    memoryOss.list()
  ])
}

async function check(index: number, id = '', body?: Record<string, unknown> | Buffer, query = '', outside?: string) {
  const [method, path, permission] = routes[index]
  const actor = permission === 'handoff.finance.record' || permission === 'handoff.discount.review' ? hq : local
  const grant = (roleCode: string, action: string) => db.adminRolePermission.update({ where: { roleCode }, data: { permissions: [action] } })
  const payload = Buffer.isBuffer(body) ? Buffer.concat([
    Buffer.from(`--${key}\r\nContent-Disposition: form-data; name="file"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`),
    body, Buffer.from(`\r\n--${key}--\r\n`)
  ]) : body
  const request = (user: string, target = id, suffix = query) => app.inject({ method, url: base + path.replace(':id', target) + suffix,
    headers: { 'x-contract-test': key, ...(user ? { authorization: `Bearer ${tokens.get(user)}` } : {}),
      ...(Buffer.isBuffer(body) ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) }, ...(payload ? { payload } : {}) })
  async function deny(user: string, status: number, target = id, suffix = query) {
    const before = method === 'GET' ? undefined : await snapshot()
    const response = await request(user, target, suffix)
    expect(response.statusCode, `${method} ${path} 拒绝`).toBe(status)
    if (before) expect(await snapshot()).toStrictEqual(before)
  }
  await grant(actor, permission === 'handoff.orders.view' ? 'handoff.orders.create' : 'handoff.orders.view')
  await deny('', 401)
  await deny(buyer, 403)
  await deny(actor, 403)
  await grant(actor, permission)
  if (actor === hq || permission === 'handoff.orders.execute') {
    const wrong = actor === hq ? local : hq
    await grant(wrong, permission)
    await deny(wrong, 403)
  }
  if (outside) await deny(actor, 404, outside)
  if (permission === 'handoff.orders.create') {
    await grant(hq, permission)
    await deny(hq, 404)
  }
  if (path === 'finance/orders' || path === 'orders') await deny(actor, 403, '', `?storeId=${other}`)
  const result = await request(actor)
  expect(result.statusCode, `${method} ${path} 允许`).toBe(200)
  return { result, replay: () => request(actor) }
}

it('办理门店仅能为本店办理中的项目上传私有凭证', async () => {
  const current = await order('in_progress'), away = await order('in_progress', key, [other])
  const line = current.lines[0].id
  const { result } = await check(0, line, png, '', away.lines[0].id)
  const asset = await db.fileAsset.findUniqueOrThrow({ where: { id: result.json().data.id } })
  expect(asset).toMatchObject({ uploadedBy: local, storageProvider: 'oss', mimeType: 'image/png', kind: 'handoff-evidence' })
  expect(asset.objectKey).toContain(`private/fulfillment/handoff-${line}/evidence/`)
  expect((await memoryOss.list()).objects).toHaveLength(1)
})

it('本人整单均在本店且未开工才可改期和撤销，撤销重试只记一次', async () => {
  const current = await order('pending', returns), mixed = await order('pending', returns, [store, other])
  const id = current.id, reason = '委托人调整计划', plannedReturnAt = new Date(Date.now() + 86400000)
  const changed = await check(3, id, { version: 1, vehiclePlate: current.vehiclePlate, plannedPickupAt: null,
    plannedReturnAt: plannedReturnAt.toISOString(), reason }, '', mixed.id)
  expect(changed.result.json().data).toEqual({ id, version: 2 })
  expect(await db.handoffServiceLine.findUniqueOrThrow({ where: { id: current.lines[0].id } })).toMatchObject({ dueAt: plannedReturnAt, status: 'scheduled' })
  const cancelled = await check(4, id, { reason }, '', mixed.id)
  expect(cancelled.result.json().data).toEqual({ id, cancelled: true })
  expect((await cancelled.replay()).statusCode).toBe(200)
  expect(await db.handoffServiceOrder.findUniqueOrThrow({ where: { id }, include: { lines: true } })).toMatchObject({ version: 3, lines: [{ status: 'cancelled' }] })
  for (const action of ['handoff.orders.schedule', 'handoff.orders.cancel']) {
    expect(await db.adminAuditLog.count({ where: { targetId: id, action, actorId: local, reason } })).toBe(1)
  }
})

it('本店选择日价项目，重复入场仅生成一段，估价不返回对外价', async () => {
  const current = await order('pending'), away = await order('pending', key, [other])
  const project = { code: parking, version: 1 }
  const options = await check(5, current.id, undefined, '', away.id)
  expect(options.result.json().data.projects).toContainEqual({ ...project, name: parking })
  const entered = await check(7, current.id, { requestKey: randomUUID(), billable: true, project }, '', away.id)
  const interval = entered.result.json().data
  expect(interval).toMatchObject({ serviceOrderId: current.id, storeId: store, billable: true })
  expect(interval).not.toHaveProperty('externalCents')
  expect((await entered.replay()).json().data.id).toBe(interval.id)
  expect(await db.handoffParkingInterval.count({ where: { serviceOrderId: current.id } })).toBe(1)
  const enteredAt = new Date(Date.now() - 9 * 3600000)
  await db.handoffParkingInterval.update({ where: { id: interval.id }, data: { enteredAt } })
  const foreign = await db.handoffParkingInterval.create({ data: { storeId: other, serviceOrderId: away.id, enteredAt, enteredBy: hq, entryKey: randomUUID() } })
  const quote = (await check(6, interval.id, undefined, '', foreign.id)).result.json().data
  expect(quote).toMatchObject({ id: interval.id, storeCents: 2500, exitedAt: null })
  expect(quote).not.toHaveProperty('externalCents')
})

it('服务与财务列表分别授权，门店只读本站明细和应结，只有总部财务能登记收款', async () => {
  const mixed = await order('completed', key, [store, other]), away = await order('completed', key, [other])
  for (const item of [mixed, away]) await db.$transaction(tx => accrueHandoffOrder(tx, item.id))
  const line = mixed.lines[0].id
  for (const index of [1, 2]) {
    const list = await check(index, '', undefined, `?externalOrderNo=${mixed.externalOrderNo}`)
    const items = list.result.json().data.items
    expect(items).toMatchObject([{ id: mixed.id, lines: [{ id: line, storeId: store, postedStoreCents: 5000 }] }])
    expect(items[0].lines[0].revision).not.toHaveProperty('externalCents')
  }
  const movement = await check(9, line, { kind: 'receipt', amountCents: 10000, requestKey: randomUUID(), reference: key })
  const receipt = movement.result.json().data.id
  expect((await movement.replay()).json().data.id).toBe(receipt)
  expect(await db.handoffFinanceEntry.findMany({ where: { lineId: line, kind: 'receipt' } })).toMatchObject([
    { id: receipt, actorId: hq, receivedDelta: 10000, paidDelta: 0, reference: key }
  ])
  const detail = (await check(8, mixed.id, undefined, '', away.id)).result.json().data
  expect(detail.lines).toMatchObject([{ id: line, storeCents: 5000, storeBalanceCents: 5000, posted: true }])
  expect(detail.lines[0]).not.toHaveProperty('payerCents')
  expect(detail.entries).toMatchObject([{ lineId: line, kind: 'accrual', storeDelta: 5000 }])
  expect(detail.entries[0]).not.toHaveProperty('payerDelta')
  const csv = (await check(10, '', undefined, '?from=2020-01-01T00:00:00Z&to=2099-01-01T00:00:00Z')).result.body
  expect(csv).toContain('门店应结变动')
  expect(csv).toContain(mixed.id)
  expect(csv).toContain(store)
  expect(csv).not.toContain(other)
  expect(csv).not.toContain(away.id)
  expect(csv).not.toContain('应收变动')
}, 30000)

it('总部待审减免排除本人和已处理记录，不改变申请状态', async () => {
  const current = await order('pending')
  const lineId = current.lines[0].id
  const create = (applicantId: string, status: string, day: number) => db.handoffDiscountRequest.create({ data: {
    lineId, applicantId, status, reason: '申请减免', discountBps: 0, requestKey: randomUUID(), createdAt: new Date(Date.UTC(2001, 0, day))
  } })
  const self = await create(hq, 'pending', 1), done = await create(local, 'rejected', 2)
  const first = await create(local, 'pending', 3), second = await create(local, 'pending', 4)
  const before = await db.handoffDiscountRequest.findMany({ where: { lineId }, orderBy })
  const items = (await check(11)).result.json().data.items
  expect(items.slice(0, 2)).toMatchObject([{ id: first.id, discountBps: 0 }, { id: second.id }])
  for (const record of [self, done]) expect(items).not.toContainEqual(expect.objectContaining({ id: record.id }))
  expect(await db.handoffDiscountRequest.findMany({ where: { lineId }, orderBy })).toEqual(before)
})

afterAll(async () => {
  try {
    expect(calls).toEqual([])
  } finally {
    try {
      if (verified) await db.$transaction(async tx => {
        const actors = { in: accounts }
        await tx.handoffDiscountRequest.deleteMany({ where: { line: related } })
        await tx.handoffFinanceEntry.deleteMany({ where: { line: related } })
        await tx.handoffParkingInterval.deleteMany({ where: related })
        await tx.handoffServiceLine.deleteMany({ where: related })
        await tx.handoffServiceOrder.deleteMany({ where: owned })
        const codes = { in: [key, parking, returns] }
        await tx.handoffProjectRevision.deleteMany({ where: { projectCode: codes } })
        await tx.handoffProject.deleteMany({ where: { code: codes } })
        await tx.fileAsset.deleteMany({ where: { uploadedBy: actors } })
        await tx.notificationMessage.deleteMany({ where: { recipientAccountId: actors } })
        await tx.adminAuditLog.deleteMany({ where: { actorId: actors } })
        await tx.session.deleteMany({ where: { accountId: actors } })
        await tx.account.deleteMany({ where: { id: actors } })
        await tx.store.deleteMany({ where: { id: { in: [store, other] } } })
        await tx.adminRolePermission.deleteMany({ where: { roleCode: { in: [local, hq] } } })
      })
    } finally {
      try { await app?.close() } finally {
        memoryOss.clear()
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
      }
    }
  }
}, 30000)
