import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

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
const settings = 'system.settings.manage', ratings = 'content.ratings.review', rental = 'content.rental_rules'
const edit = 'content.reception_channels.edit', activate = 'content.reception_channels.activate'
const notifications = 'notifications.manage', offers = 'special-offer.products.manage'
const marketing = 'marketing.share_invite.manage', service = 'content.customer_service.manage'
const reason = '总部权限验证', where = { id: key }, actors = { in: accounts }
const vehicleRule = `vehicle-${key}`, storeRule = `store-${key}`
const estimate = { vehicleId: key, pickupStoreId: store, rentalDays: 2, availableStartDate: '2031-06-01', availableEndDate: '2031-06-03' }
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
  await db.brandModelProfile.create({ data: { id: key, brand: key, model: key, vehicleType: 'motorhome_c', rentalBasePriceCents: 12000, images: [], features: [] } })
  await db.vehicle.create({ data: { id: key, storeId: store, name: key, brand: key, model: key, brandModelProfileId: key, image: '', images: [],
    features: [], tags: [], status: 'available', businessForms: ['rental'], sourceType: 'self_operated', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油' } })
  const price = { reason, createdById: hq, startDate: estimate.availableStartDate, endDate: estimate.availableEndDate }
  await db.vehicleRentalPriceRule.create({ data: { ...price, id: vehicleRule, name: '车辆差额', kind: 'vehicle_add', amountCents: 0,
    targets: { create: { targetKey: vehicleRule, vehicleId: key } } } })
  await db.vehicleRentalPriceRule.create({ data: { ...price, id: storeRule, name: '门店型号价', kind: 'replacement', amountCents: 12000,
    targets: { create: { targetKey: storeRule, storeId: store, brandModelProfileId: key } } } })
  await db.ratingReview.create({ data: { id: key, accountId: buyer, orderId: key, type: 'VEHICLE', targetId: key,
    targetName: key, rating: 5, content: reason, images: [], tags: [], status: 'PENDING' } })
  await db.receptionChannelAccount.create({ data: { id: key, channel: 'wechat', appId: key, environment: 'test',
    displayName: key, mode: 'inbox', lastOutboundAt: new Date() } })
  await db.customerIdentity.create({ data: { id: key, channel: 'wechat', externalId: key, accountId: buyer } })
  await db.conversation.create({ data: { id: key, customerIdentityId: key, channelAccountId: key, replyMode: 'inbox',
    messages: { create: { id: key, direction: 'outbound', authorType: 'staff', content: reason, sendStatus: 'sent' } } } })
  await db.notificationTemplate.create({ data: { id: key, code: key, name: key, type: 'system', title: key, content: reason, active: false } })
  await db.notificationMessage.create({ data: { id: key, templateId: key, recipientAccountId: buyer, type: 'system',
    title: key, content: reason, status: 'failed' } })
  await db.specialOfferProduct.create({ data: { ...estimate, id: key, totalQuota: 1, packagePriceCents: 10000,
    active: false, returnStores: { create: { storeId: store } } } })
  await db.fileAsset.create({ data: { id: key, kind: 'image', filename: 'image.png', mimeType: 'image/png', size: png.length,
    path: key, url: 'https://media.test/' + key, uploadedBy: hq, references: { create: {
      ownerType: 'special_offer', ownerId: key, field: 'media', purpose: 'gallery' } } } })
  await db.inviteRewardLedger.create({ data: { id: key, inviterAccountId: hq, invitedAccountId: buyer, rewardAmount: 100 } })
}, 30000)

async function snapshot(permission: string) {
  const external = { calls: [...calls], objects: await memoryOss.list() }
  const audits = await db.adminAuditLog.findMany({ where: { actorId: actors }, orderBy })
  const business = async () => {
    if (permission === ratings) return db.ratingReview.findUnique({ where })
    if (permission === notifications) return [await db.notificationTemplate.findUnique({ where }),
      await db.notificationMessage.findMany({ where: { OR: [{ templateId: key }, { recipientAccountId: buyer }] }, orderBy })]
    if (permission === marketing) return [await db.inviteRewardLedger.findUnique({ where }), await db.inviteRewardRule.findUnique({ where })]
    if (permission === rental || permission === offers) return [
      await db.mediaUploadSession.findMany({ orderBy }), await db.mediaAssetFolder.findMany({ orderBy }),
      await db.fileAsset.findMany({ orderBy, include: { references: { orderBy } } }),
      await db.specialOfferProduct.findMany({ where: { vehicleId: key }, orderBy, include: { returnStores: { orderBy: { storeId: 'asc' } } } })]
    return [await db.receptionChannelAccount.findUnique({ where }),
      await db.conversation.findUnique({ where, include: { messages: { orderBy }, inquiry: true } })]
  }
  return { external, audits, business: await business() }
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
  const grant = (roleCode: string, action: string) => db.adminRolePermission.update({ where: { roleCode }, data: { permissions: [action] } })
  await grant(local, permission)
  await grant(hq, settings)
  const swapped = permission === edit ? activate : permission === activate ? edit : undefined
  const statuses: number[] = []
  for (const actor of ['', buyer, local, hq, ...(swapped ? [hq] : [])]) {
    if (statuses.length === 4 && swapped) await grant(hq, swapped)
    const before = method === 'GET' ? undefined : await snapshot(permission)
    const response = await request(actor)
    statuses.push(response.statusCode)
    if (before) expect(await snapshot(permission), label + ' 拒写 ' + actor).toStrictEqual(before)
    expect(response.statusCode, label + ' ' + actor).toBe(actor ? 403 : 401)
  }
  await grant(hq, permission)
  const response = await request(hq)
  expect(response.statusCode, label).toBe(200)
  expect(response.json().code, label).toBe(0)
  expect(calls, label).toEqual([])
  if (process.env.OPS_RUN?.startsWith('target-')) {
    const unchanged = method === 'GET' ? 0 : statuses.length
    process.stdout.write('HQ_RECORD ' + JSON.stringify({ number, method, permission, statuses, unchanged, allowed: response.statusCode }) + '\n')
  }
  return response.json().data
}

it('01–06 评价审核、租赁素材与接待渠道编辑和启停分权', async () => {
  expect(await check('01', ratings, 'PATCH', `ratings/${key}/review`, { action: 'publish' })).toEqual({ id: key, status: 'PUBLISHED' })
  const draft = await check('02', rental, 'POST', 'rules/rental/assets/draft', png)
  expect(draft).toMatchObject({ assetId: expect.any(String), url: expect.stringContaining('/public/draft/') })
  expect(await db.mediaUploadSession.count({ where: { createdBy: hq, domain: 'rental-rules', assets: { some: { id: draft.assetId } } } })).toBe(1)
  const channel = `reception-channels/${key}`
  expect(await check('03', edit, 'POST', `${channel}/confirm-delivery`, { version: 1, messageId: key }))
    .toMatchObject({ id: key, version: 2, deliveredAt: expect.any(String) })
  expect(await check('04', edit, 'PATCH', channel, { version: 2, displayName: reason }))
    .toMatchObject({ version: 3, displayName: reason, verifiedAt: null })
  // 编辑会清除验证状态，直接准备启停前置条件，避免调用额外的验证接口。
  await db.receptionChannelAccount.update({ where, data: { verifiedAt: new Date() } })
  expect(await check('05', activate, 'POST', `${channel}/enable`, { version: 3 })).toMatchObject({ version: 4, enabled: true })
  expect(await check('06', activate, 'POST', `${channel}/disable`, { version: 4 })).toMatchObject({ version: 5, enabled: false })
}, 30000)

it('07–12 通知模板、站内消息与顾客导出', async () => {
  const templates = 'notifications/templates', messages = 'notifications/messages'
  expect((await check('07', notifications, 'GET', templates)).templates).toContainEqual(expect.objectContaining({ id: key }))
  expect(await check('08', notifications, 'PATCH', `${templates}/${key}`, { title: reason, reason })).toMatchObject({ id: key, title: reason })
  expect(await check('09', notifications, 'PATCH', `${templates}/${key}/status`, { active: true, reason })).toMatchObject({ id: key, active: true })
  expect(await check('10', notifications, 'POST', `${messages}/test-send`, { templateId: key, recipientAccountId: buyer, reason }))
    .toMatchObject({ recipientAccountId: buyer, status: 'sent', channel: 'in_app' })
  expect(await check('11', notifications, 'POST', `${messages}/${key}/retry`, { reason })).toMatchObject({ id: key, status: 'sent', retryCount: 1 })
  const customer = await db.account.findUniqueOrThrow({ where: { id: buyer } })
  expect((await check('12', 'users.manage', 'GET', `users/export?keyword=${customer.phone}`)).rows)
    .toContainEqual(expect.objectContaining({ id: buyer, userType: 'customer' }))
}, 30000)

it('13–20 特惠模板、档期、估价、素材与套餐', async () => {
  const root = 'special-offers', product = `${root}/${key}`, assets = `${product}/assets`
  expect(await check('13', offers, 'GET', `${root}/template`)).toMatchObject({ version: expect.any(Number), history: expect.any(Array) })
  expect(await check('14', offers, 'GET', `${product}/schedule`)).toMatchObject({ vehicleId: key, items: [] })
  expect((await check('15', offers, 'POST', `${root}/estimate`, estimate)).originalPrice).toBe(240)
  expect(await check('16', offers, 'GET', assets)).toContainEqual(expect.objectContaining({ assetId: key, purpose: 'gallery' }))
  expect(await check('17', offers, 'DELETE', `${assets}/${key}?purpose=gallery`)).toEqual({ removed: true })
  expect(await db.fileAssetReference.count({ where: { ownerId: key, assetId: key } })).toBe(0)
  const uploaded = await check('18', offers, 'POST', `${assets}/upload`, png)
  expect(uploaded).toMatchObject({ assetId: expect.any(String), referenceId: expect.any(String), purpose: 'gallery' })
  expect(await db.fileAssetReference.count({ where: { id: uploaded.referenceId, ownerId: key, assetId: uploaded.assetId } })).toBe(1)
  expect(await check('19', offers, 'GET', product)).toMatchObject({ id: key, returnStoreIds: [store] })
  const created = await check('20', offers, 'POST', root, { ...estimate, returnStoreIds: [store], packagePrice: 100, totalQuota: 1, active: false })
  expect(created).toMatchObject({ id: expect.stringMatching(/^offer_/), active: false, returnStoreIds: [store] })
}, 30000)

it('21–28 营销分享邀请、奖励与规则', async () => {
  const rules = 'marketing/invite-reward-rules', rewards = 'marketing/invite-rewards'
  expect((await check('21', marketing, 'GET', 'marketing/share-invite/summary')).totalShares).toBeGreaterThanOrEqual(0)
  expect((await check('22', marketing, 'GET', 'marketing/share-records')).records).toEqual(expect.any(Array))
  expect((await check('23', marketing, 'GET', rewards)).rewards).toEqual(expect.any(Array))
  expect((await check('24', marketing, 'GET', 'marketing/share-invite/operation-logs')).logs).toEqual(expect.any(Array))
  expect(await check('25', marketing, 'PATCH', `${rewards}/${key}/status`, { status: 'approved', reason }))
    .toMatchObject({ id: key, previousStatus: 'pending', rewardStatus: 'approved' })
  expect((await check('26', marketing, 'GET', rules)).rules).toEqual(expect.any(Array))
  expect(await check('27', marketing, 'POST', rules, { id: key, name: key, triggerEvent: 'register', rewardType: 'cash',
    rewardAmount: 1, active: false, reason })).toMatchObject({ id: key, active: false })
  expect(await check('28', marketing, 'PATCH', `${rules}/${key}`, { name: reason, reason })).toMatchObject({ id: key, name: reason })
}, 30000)

it('29–32 客服会话、上下文、关闭与询单', async () => {
  const conversation = `conversations/${key}`
  expect((await check('29', service, 'GET', `conversations?channelAccountId=${key}`)).conversations)
    .toContainEqual(expect.objectContaining({ id: key }))
  expect(await check('30', service, 'GET', `${conversation}/context`)).toMatchObject({ conversationId: key, customerIdentity: { id: key } })
  expect(await check('31', service, 'POST', `${conversation}/close`, { reason })).toMatchObject({ id: key, status: 'closed' })
  expect(await check('32', service, 'PATCH', `${conversation}/inquiry`, { summary: reason }))
    .toMatchObject({ conversationId: key, summary: reason, updatedById: hq })
}, 30000)

afterAll(async () => {
  try {
    if (!verified) return
    await db.$transaction(async tx => {
      await tx.conversation.deleteMany({ where })
      await tx.customerIdentity.deleteMany({ where })
      await tx.receptionChannelAccount.deleteMany({ where })
      await tx.inviteRewardLedger.deleteMany({ where })
      await tx.inviteRewardRule.deleteMany({ where })
      await tx.notificationMessage.deleteMany({ where: { templateId: key } })
      await tx.notificationTemplate.deleteMany({ where })
      await tx.ratingReview.deleteMany({ where })
      await tx.fileAssetReference.deleteMany({ where: { ownerType: 'special_offer', ownerId: key } })
      await tx.fileAsset.deleteMany({ where: { uploadedBy: actors } })
      await tx.mediaUploadSession.deleteMany({ where: { createdBy: actors } })
      await tx.mediaAssetFolder.deleteMany({ where: { name: key, assets: { none: {} } } })
      await tx.specialOfferProduct.deleteMany({ where: { vehicleId: key } })
      await tx.vehicleRentalPriceRule.deleteMany({ where: { id: { in: [vehicleRule, storeRule] }, createdById: hq } })
      await tx.vehicle.deleteMany({ where })
      await tx.brandModelProfile.deleteMany({ where })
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
    }
  }
}, 30000)
