import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
const calls = vi.hoisted(() => [] as string[])
vi.mock('../src/services/test-data-service.js', async original => ({
  ...await original<typeof import('../src/services/test-data-service.js')>(),
  seedManualVerificationTestData: async () => {
    calls.push('seed')
    return { orders: 1, payments: 1, fulfillmentTasks: 0, accounts: 1, domainsReady: 0, domainsTotal: 0, totalRecords: 3, domains: [] }
  }
}))
vi.mock('../src/services/online-payment-gateway.js', async original => ({
  ...await original<typeof import('../src/services/online-payment-gateway.js')>(),
  checkAlipayConnection: async () => {
    calls.push('alipay')
    return { available: true, message: '模拟连接成功', checkedAt: new Date().toISOString() }
  },
  queryOnlineRefund: async () => { calls.push('refund'); throw new Error('禁止渠道查询') }
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const hq = `hq${key}`, local = `local${key}`, buyer = `buyer${key}`, store = `store${key}`
const accounts = [hq, local, buyer], tokens = new Map<string, string>()
const settings = 'system.settings.manage', roles = 'system.roles.manage', manage = 'system.accounts.manage'
const tour = 'tour.resources.manage', decorate = 'content.page_decoration.manage'
const view = 'membership.view', inspect = 'membership.entitlements.view', adjust = 'membership.growth.adjust'
const create = 'membership.refunds.create', review = 'membership.refunds.review', grant = 'membership.packages.manage'
const consume = 'membership.entitlements.consume', freeze = 'membership.entitlements.freeze', revoke = 'membership.entitlements.revoke'
const neighbors = new Map([
  [create, review], [review, create], [view, inspect], [inspect, view], [adjust, grant], [grant, adjust],
  [consume, freeze], [freeze, revoke], [revoke, consume], [tour, 'tour.bookings.view'],
  [settings, roles], [roles, manage], [manage, settings]
])
const reason = '总部权限验证', where = { id: key }, actors = { in: accounts }
const phone = `138${randomInt(10000000, 100000000)}`, orderNo = `MO${key}`, routeId = `route${key}`
const member = { accountId: buyer }, cover = `https://media.test/public/media-library/${key}.png`
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const orderBy = { id: 'asc' } as const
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
  vi.stubGlobal('fetch', async () => { calls.push('fetch'); throw new Error('禁止外联') })
  app = await createApp()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(url.pathname.slice(1))
  verified = true
  await db.store.create({ data: { id: store, cityId: '310000', name: key, address: '测试路', phone: '13800000000',
    latitude: 31, longitude: 121, businessHours: '09:00-18:00', images: [], facilities: [], services: [] } })
  await login()
  await db.membershipBenefit.create({ data: { id: key, name: key, description: reason, icon: 'support', type: 'FREE_SERVICE', grantQuantity: 2, validityDays: 30 } })
  await db.membershipPackage.create({ data: { id: key, name: key, price: 30, originalPrice: 30, durationMonths: 1,
    packageBenefits: { create: { benefitId: key } } } })
  await db.membershipOrder.create({ data: { ...member, orderNo, packageId: key, orderType: 'purchase', paymentMethod: 'balance', amount: 30, paidAt: new Date() } })
  await db.membershipGrowthLedger.create({ data: { ...member, id: key, points: 2, balanceAfter: 2, eventType: 'adjust', sourceType: 'admin', reason } })
  await db.membershipEntitlement.create({ data: { ...member, id: key, benefitId: key, sourceType: 'contract_test', reason,
    totalQuantity: 2, remainingQuantity: 2, validFrom: new Date(Date.now() - 1000), expiresAt: new Date(Date.now() + 86400000) } })
  await db.fileAsset.create({ data: { id: key, kind: 'media-library', filename: `${key}.png`, mimeType: 'image/png', size: png.length,
    path: key, objectKey: `public/media-library/${key}.png`, url: cover, uploadedBy: hq } })
  await db.tour.create({ data: { id: key, title: key, destination: '上海', coverImage: cover, images: [cover], tags: [], days: 1,
    minPeople: 1, maxPeople: 5, pricePerPerson: 3000, childPrice: 0, itinerary: [], priceIncludes: [], priceExcludes: [],
    bookingNotices: [], cancellationPolicy: [], batches: { create: { id: key, departureDate: new Date(), maxPeople: 5 } } } })
  await db.tourBooking.create({ data: { ...member, id: key, orderNo: key, tourId: key, batchId: key, adults: 1, children: 0, guests: 1,
    contactName: reason, contactPhone: phone, idCard: key, emergencyContact: reason, emergencyPhone: phone, additionalServices: [],
    adultFee: 3000, childFee: 0, totalAmount: 3000, actualAmount: 3000, paymentDeadline: new Date(), status: 'paid' } })
  await db.tourBookingPayment.create({ data: { id: key, bookingId: key, paymentNo: key, orderNo: key, paymentMethod: 'balance', amount: 3000, status: 'success' } })
  await db.tourBookingRefund.create({ data: { ...member, bookingId: key, paymentId: key, paymentNo: key, refundNo: key, orderNo: key, amount: 3000, reason, status: 'pending' } })
}, 30000)

async function snapshot(path: string) {
  if (path.startsWith('membership/')) return Promise.all([
    db.account.findUnique({ where: { id: buyer } }), db.membershipOrder.findMany({ where: member, orderBy }),
    db.membershipRefund.findMany({ where: member, orderBy }), db.membershipGrowthLedger.findMany({ where: member, orderBy }),
    db.membershipEntitlement.findMany({ where: member, orderBy, include: { events: { orderBy } } })
  ])
  if (path.startsWith('tours')) return Promise.all([
    db.tour.findMany({ where: { id: { in: [key, routeId] } }, orderBy }), db.tourBooking.findUnique({ where }),
    db.tourBookingPayment.findUnique({ where }), db.tourBookingRefund.findMany({ where: member, orderBy }),
    db.mediaUploadSession.findMany({ where: { createdBy: hq }, orderBy }), db.mediaAssetFolder.findMany({ orderBy }),
    db.fileAsset.findMany({ orderBy, include: { references: { orderBy } } }), memoryOss.list()
  ])
  return Promise.all([
    db.account.findMany({ where: { phone }, include: { headquartersRoleGrants: true, staffStores: { include: { roleGrants: true } } } }),
    db.session.findMany({ where: { account: { phone } }, orderBy }), db.customStaffRole.findMany({ orderBy }),
    db.adminRolePermission.findMany({ orderBy: { roleCode: 'asc' } })
  ])
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
async function check(number: string, permission: string, method: Method, path: string, body?: Record<string, unknown> | Buffer) {
  const label = `${number} ${method} ${path}`
  const file = ['image.png', 'image/png']
  const multipart = Buffer.isBuffer(body)
  const payload = multipart ? Buffer.concat([
    Buffer.from(`--${key}\r\nContent-Disposition: form-data; name="file"; filename="${file[0]}"\r\nContent-Type: ${file[1]}\r\n\r\n`),
    body, Buffer.from(`\r\n--${key}--\r\n`)
  ]) : body
  const request = (actor: string) => app.inject({ method, url: `/api/ops/v1/${path}`,
    headers: { 'x-contract-test': key, ...(actor ? { authorization: `Bearer ${tokens.get(actor)}` } : {}),
      ...(multipart ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) }, ...(payload ? { payload } : {}) })
  const required = path === 'tours/cover-options' ? [tour, decorate] : [permission]
  const set = (roleCode: string, permissions: string[]) => db.adminRolePermission.update({ where: { roleCode }, data: { permissions } })
  await set(local, required)
  const wrong = neighbors.get(permission)
  if (!wrong) throw new Error(`缺少相邻权限 ${permission}`)
  const denied: [string, string[]][] = [['', []], [buyer, []], [local, required], [hq, []], [hq, [wrong]]]
  if (required.length === 2) denied.push([hq, [tour]], [hq, [decorate]])
  const audit = () => db.adminAuditLog.findMany({ where: { actorId: actors }, orderBy })
  const statuses: number[] = []
  for (const [actor, permissions] of denied) {
    if (actor === hq) await set(hq, permissions)
    const detail = `${label} ${actor || '未认证'} ${permissions.join(',')}`
    const before = method === 'GET' ? undefined : await snapshot(path)
    const logs = await audit(), effects = [...calls]
    const response = await request(actor)
    expect(response.statusCode, detail).toBe(actor ? 403 : 401)
    if (before) expect(await snapshot(path), detail).toStrictEqual(before)
    // 平台鉴权直接抛错，拒绝不应新增成功操作审计，也不应调用外部服务或播种。
    expect(await audit(), detail).toStrictEqual(logs)
    expect(calls, detail).toEqual(effects)
    statuses.push(response.statusCode)
  }
  await set(hq, required)
  const effects = [...calls]
  if (path === 'system/test-data/seed') effects.push('seed')
  if (path === 'system/settings/alipay/connection/check') effects.push('alipay')
  const response = await request(hq)
  expect(response.statusCode, label).toBe(200)
  expect(response.json().code, label).toBe(0)
  expect(calls, label).toEqual(effects)
  if (process.env.OPS_RUN?.startsWith('target-')) {
    process.stdout.write('HQ_RECORD ' + JSON.stringify({ number, method, permission: required.join(' + '), statuses,
      unchanged: method === 'GET' ? 0 : statuses.length, auditUnchanged: statuses.length, allowed: response.statusCode }) + '\n')
  }
  return response.json().data
}

it('01–11 会员退款、台账、发放和权益操作分别授权', async () => {
  const refund = await check('01', create, 'POST', 'membership/refunds', { orderNo, amount: 10, reason })
  expect(refund).toMatchObject({ id: expect.any(String), orderNo, amount: 10, status: 'pending' })
  expect(await check('02', review, 'PATCH', `membership/refunds/${refund.id}/review`, { action: 'reject', remark: reason }))
    .toMatchObject({ id: refund.id, orderNo, status: 'rejected', reviewRemark: reason })
  expect(await check('03', view, 'GET', `membership/orders?keyword=${orderNo}`))
    .toMatchObject({ orders: [{ orderNo, accountId: buyer, amount: 30 }] })
  expect(await check('04', view, 'GET', `membership/refunds?keyword=${orderNo}`))
    .toMatchObject({ refunds: [{ id: refund.id, orderNo, status: 'rejected' }] })
  expect(await check('05', view, 'GET', `membership/growth-ledgers?accountId=${buyer}`))
    .toMatchObject({ ledgers: [{ id: key, points: 2, balanceAfter: 2 }] })
  expect(await check('06', inspect, 'GET', `membership/user-entitlements?keyword=${buyer}`))
    .toMatchObject({ account: { id: buyer }, entitlements: [{ id: key, remainingQuantity: 2 }] })
  expect(await check('07', adjust, 'POST', 'membership/growth-ledgers/adjust', { ...member, points: 3, sourceId: key, reason }))
    .toMatchObject({ ...member, points: 3, balanceAfter: 5 })
  const issued = await check('08', grant, 'POST', 'membership/manual-grants', { ...member, packageId: key, reason, idempotencyKey: key })
  expect(issued).toMatchObject({ ...member, packageId: key, entitlementIds: [expect.any(String)], memberEndsAt: expect.any(String) })
  const target = { ...member, reason, expectedVersion: 0 }
  expect(await check('09', consume, 'POST', `membership/entitlements/${key}/consume`, { ...target, quantity: 1, idempotencyKey: `use${key}` }))
    .toMatchObject({ id: key, remainingQuantity: 1, usedQuantity: 1, status: 'active' })
  expect(await check('10', freeze, 'POST', `membership/entitlements/${key}/freeze`, { ...target, expectedVersion: 1, idempotencyKey: `hold${key}` }))
    .toMatchObject({ id: key, status: 'frozen' })
  const issuedId = issued.entitlementIds[0]
  expect(await check('11', revoke, 'POST', `membership/entitlements/${issuedId}/revoke`, { ...target, idempotencyKey: `end${key}` }))
    .toMatchObject({ id: issuedId, status: 'revoked', remainingQuantity: 0 })
}, 60000)

it('12–19 旅游退款、双权封面选项和线路相册', async () => {
  expect(await check('12', tour, 'POST', `tours/refunds/${key}/query`))
    .toMatchObject({ refundNo: key, paymentNo: key, orderNo: key, amount: 30, status: 'pending' })
  expect(await check('13', tour, 'GET', 'tours/cover-options')).toContainEqual({ filename: `${key}.png`, url: cover })
  expect(await check('14', tour, 'PATCH', `tours/${key}`, { announcement: reason })).toMatchObject({ id: key, announcement: reason })
  const draft = await check('15', tour, 'POST', 'tours/assets/draft', png)
  expect(draft).toMatchObject({ assetId: expect.any(String), url: expect.stringContaining('/public/draft/') })
  const created = await check('16', tour, 'POST', 'tours', { id: routeId, title: routeId, destination: '上海', coverImage: draft.url,
    images: [draft.url], days: 1, minPeople: 1, maxPeople: 5, pricePerPerson: 30, childPrice: 0 })
  expect(created).toMatchObject({ id: routeId, title: routeId, coverImage: expect.stringContaining('/public/tours/'), images: [created.coverImage] })
  const gallery = `tours/${routeId}/images`
  const upload = await check('17', tour, 'POST', `${gallery}/upload`, png)
  expect(upload).toMatchObject({ assetId: expect.any(String), url: expect.stringContaining('/public/tours/'),
    tour: { id: routeId, images: [created.coverImage, upload.url] } })
  const images = [upload.url, created.coverImage]
  expect(await check('18', tour, 'PATCH', `${gallery}/order`, { images })).toMatchObject({ id: routeId, images })
  expect(await check('19', tour, 'DELETE', gallery, { url: upload.url })).toMatchObject({ id: routeId, images: [created.coverImage] })
}, 60000)

it('20–26 系统设置、角色与员工账号分别授权', async () => {
  expect(await check('20', settings, 'POST', 'system/test-data/seed', { reason })).toMatchObject({ status: 'seeded', summary: { totalRecords: 3 } })
  expect(await check('21', settings, 'POST', 'system/settings/alipay/connection/check'))
    .toMatchObject({ available: true, message: '模拟连接成功', checkedAt: expect.any(String) })
  const role = await check('22', roles, 'POST', 'system/roles', { name: key, permissions: [view], reason })
  expect(role).toMatchObject({ code: expect.stringMatching(/^custom_/), name: key, permissions: [view] })
  const invite = await check('23', manage, 'POST', 'system/account-invitations', { phone, nickname: key, password: `Invite-${key}`,
    assignments: { headquartersRoleCodes: [role.code], stores: [] }, reason })
  expect(invite.account).toMatchObject({ id: expect.any(String), phone, userType: 'staff', roles: [{ code: role.code }] })
  const id = invite.account.id, path = `system/accounts/${id}`
  const prior = await db.account.findUniqueOrThrow({ where: { id } })
  expect(await check('24', manage, 'POST', `${path}/password-reset`, { password: `Reset-${key}`, reason }))
    .toMatchObject({ accountId: id, phone, sessionInvalidatedCount: 0 })
  expect((await db.account.findUniqueOrThrow({ where: { id } })).passwordHash).not.toBe(prior.passwordHash)
  expect(await check('25', manage, 'GET', `${path}/permissions`))
    .toMatchObject({ account: { id }, permissions: [{ actionCode: view, sourceRoles: [{ code: role.code }] }] })
  const assignments = { headquartersRoleCodes: [], stores: [{ storeId: store, roleCodes: [role.code] }] }
  expect(await check('26', manage, 'PATCH', `${path}/roles`, { assignments, reason })).toMatchObject({ id, assignments, roles: [{ code: role.code }] })
}, 60000)

afterAll(async () => {
  try {
    if (!verified) return
    await db.$transaction(async tx => {
      await tx.fileAssetReference.deleteMany({ where: { ownerType: 'tour', ownerId: { in: [key, routeId] } } })
      await tx.fileAsset.deleteMany({ where: { uploadedBy: hq } })
      await tx.mediaUploadSession.deleteMany({ where: { createdBy: hq } })
      await tx.mediaAssetFolder.deleteMany({ where: { name: routeId, assets: { none: {} } } })
      await tx.tourBooking.deleteMany({ where })
      await tx.tour.deleteMany({ where: { id: { in: [key, routeId] } } })
      await tx.adminAuditLog.deleteMany({ where: { actorId: actors } })
      await tx.session.deleteMany({ where: { accountId: actors } })
      await tx.account.deleteMany({ where: { phone, nickname: key } })
      await tx.account.deleteMany({ where: { id: actors } })
      await tx.membershipPackage.deleteMany({ where })
      await tx.membershipBenefit.deleteMany({ where })
      await tx.store.deleteMany({ where: { id: store } })
      const custom = await tx.customStaffRole.findMany({ where: { name: key } })
      await tx.adminRolePermission.deleteMany({ where: { roleCode: { in: [local, hq, ...custom.map(row => row.code)] } } })
      await tx.customStaffRole.deleteMany({ where: { name: key } })
    })
  } finally {
    try { await app?.close() } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
    }
  }
}, 30000)
