import { randomInt, randomUUID } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
import { createFinancialPosting } from '../src/services/financial-posting-service.js'
import { viewingIntervals } from '../src/services/mall-viewing-slot-service.js'
import { queryOnlineRefund, submitOnlineRefund } from '../src/services/online-payment-gateway.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
vi.mock('../src/services/online-payment-gateway.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/online-payment-gateway.js')>(),
  submitOnlineRefund: vi.fn(), queryOnlineRefund: vi.fn()
}))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const local = `local${key}`, away = `away${key}`, hq = `hq${key}`, buyer = `buyer${key}`
const actors = [local, away, hq], accounts = [...actors, buyer]
const phone = `138${randomInt(10000000, 100000000)}`
const tokens = new Map<string, string>()
const internal: string[] = []
let app: Awaited<ReturnType<typeof createApp>>
let verified = false
const store = `shop${key}`, other = `remote${key}`
let image: Buffer
const lead = 'mall.leads.manage', appointment = 'mall.appointments.manage', edit = 'mall.listings.edit'
const view = 'mall.consignments.view', manage = 'mall.consignments.manage', resource = 'campsite.resources.manage'
const reason = '客户确认办理', orderNo = `CS${key}`, paymentNo = `CP${key}`
const camp = `campsites/${key}`, site = `campsites/site-types/${key}`
const mandates = 'mall/consignment-mandates', listings = 'mall/listings', visits = 'mall/viewing-appointments'
const ids = { in: actors }, orderBy = { id: 'asc' } as const

async function login() {
  const password = 'Scope34-Test!', passwordHash = await hashPassword(password)
  for (const [i, id] of accounts.entries()) {
    const role = { id: 970 + i, code: id, name: `范围验证${i}`, type: 'admin' }
    const number = id === buyer ? phone : `139${randomInt(10000000, 100000000)}`
    if (id !== buyer) await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name, roleType: role.type, permissions: [lead] } })
    await db.account.create({ data: { id, phone: number, passwordHash, nickname: role.name,
      ...(id === buyer ? { userType: 'customer', roles: [] } : { userType: 'staff', roles: [role], staffScope: id === hq ? 'headquarters' : 'store',
        ...(id === hq ? {} : { staffStores: { create: { storeId: id === away ? other : store } } }) }) } })
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-contract-test': key }, payload: { phone: number, password } })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().data.token).toBeTruthy()
    tokens.set(id, res.json().data.token)
    if (id === local || id === away) {
      const storeId = id === away ? other : store
      const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${tokens.get(id)}` }, payload: { storeId } })
      expect(workspace.json().data.currentStoreId).toBe(storeId)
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
  vi.stubGlobal('fetch', vi.fn(async () => { internal.push('禁止外联'); throw new Error('禁止外联') }))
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
  // 独立门店固定营业时间和时段容量，避免依赖其他套件留下的门店及预约。
  await db.store.createMany({ data: [store, other].map(id => ({ id, cityId: '310000', name: id, address: '测试路', phone,
    latitude: 31, longitude: 121, businessHours: '09:00-18:00', mallViewingCapacity: 1, images: [], facilities: [], services: [] })) })
  image = multipart('photo.png', 'image/png', await sharp({ create: { width: 64, height: 64, channels: 3, background: 'white' } }).png().toBuffer())
  await login()
  await seedCampsites()
}, 30000)

async function drain() {
  await setImmediate()
  await setImmediate()
  expect(internal.splice(0)).toEqual([])
}
afterEach(drain)

function multipart(name: string, mime: string, content: Buffer) {
  return Buffer.concat([Buffer.from(`--${key}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${mime}\r\n\r\n`), content, Buffer.from(`\r\n--${key}--\r\n`)])
}

async function seedCampsites() {
  for (const [id, responsibleStoreId] of [[key, store], [away, other]]) {
    await db.campsite.create({ data: { id, responsibleStoreId, name: id, type: '湖畔', address: '湖边路', latitude: 31, longitude: 121,
      coverImage: `https://example.test/${id}.png`, minPrice: 10000, description: '营地说明', images: [], tags: [], features: [], facilities: [],
      checkInNotices: [], cancellationPolicy: [], reviews: [] } })
  }
  await db.campsiteSiteType.create({ data: { id: key, campsiteId: key, name: '标准营位', description: '临湖', area: 25, capacity: 2, price: 10000, totalStock: 4 } })
}

async function mallState() {
  const listingsByActor = { createdById: ids }
  return db.$transaction([
    db.salesLead.findMany({ where: { accountId: buyer }, orderBy }),
    db.vehicleViewingAppointment.findMany({ where: { accountId: buyer }, orderBy }),
    db.vehicleSaleApplication.findMany({ where: { accountId: buyer }, orderBy }),
    db.consignmentMandate.findMany({ where: { ownerAccountId: buyer }, orderBy }),
    db.consignmentSettlementRevision.findMany({ where: { mandateId: key }, orderBy }),
    db.salesTransactionOrder.findMany({ where: { consignmentMandateId: key }, orderBy }),
    db.salesListing.findMany({ where: listingsByActor, orderBy }),
    db.salesListingRevision.findMany({ where: listingsByActor, orderBy }),
    db.salesListingQuote.findMany({ where: listingsByActor, orderBy })
  ])
}

async function campState() {
  return [memoryOss.keys().sort(), vi.mocked(submitOnlineRefund).mock.calls.length, vi.mocked(queryOnlineRefund).mock.calls.length,
    ...await db.$transaction([
      db.campsite.findMany({ where: { id: { in: [key, away] } }, orderBy }),
      db.campsiteSiteType.findMany({ where: { campsiteId: key }, orderBy }),
      db.campsiteSiteCalendar.findMany({ where: { siteTypeId: key }, orderBy }),
      db.mediaUploadSession.findMany({ where: { createdBy: ids }, orderBy }),
      db.mediaAssetFolder.findMany({ where: { name: key }, orderBy }),
      db.fileAsset.findMany({ where: { uploadedBy: ids }, orderBy }),
      db.fileAssetReference.findMany({ where: { ownerId: key }, orderBy }),
      db.campsiteBooking.findMany({ where: { orderNo }, orderBy }),
      db.campsiteBookingPayment.findMany({ where: { orderNo }, orderBy }),
      db.campsiteBookingRefund.findMany({ where: { orderNo }, orderBy }),
      db.financialPostingLedger.findMany({ where: { accountId: buyer }, orderBy })
    ])]
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT'
type Body = Record<string, unknown> | Buffer
function grant(roleCode: string, ...permissions: string[]) {
  return db.adminRolePermission.update({ where: { roleCode }, data: { permissions } })
}

// 同一业务输入依次验证未登录、顾客、缺权员工、范围外员工和有权员工。审计记录不计入业务快照。
async function check(method: Method, path: string, right: string, scope: 'platform' | 'store' | 'filter', body?: Body) {
  const actor = scope === 'platform' ? hq : local
  const outsider = scope === 'platform' ? local : away
  const permissions = right === 'mall.listings.view' ? [right, edit] : [right]
  const snapshot = path.startsWith('mall/') ? mallState : campState
  async function send(id: string, status: number) {
    const capture = process.env.OPS_RUN?.startsWith('target-') || process.env.OPS_RUN?.startsWith('retry')
    const deniedWrite = method !== 'GET' && status !== 200
    const before = deniedWrite || capture ? await snapshot() : undefined
    const res = await app.inject({ method, url: `/api/ops/v1/${path}`, headers: { 'x-contract-test': key,
      ...(id ? { authorization: `Bearer ${tokens.get(id)}` } : {}), ...(Buffer.isBuffer(body) ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) },
      ...(body ? { payload: body } : {}) })
    const after = before ? await snapshot() : undefined
    if (capture) {
      const role = !id ? '未登录' : id === buyer ? '顾客' : id === hq ? '总部' : id === local ? '本店' : '异店'
      const record = { method, path, right, scope, role, expected: status, actual: res.statusCode, before, after }
      process.stdout.write(`SCOPE_RECORD ${JSON.stringify(record, (field, value) => /phone/i.test(field) ? '已隐藏' : value)}\n`)
    }
    if (deniedWrite) expect(after, `${method} ${path} 拒写`).toEqual(before)
    await drain()
    expect(res.statusCode, `${method} ${path} ${id} ${res.body}`).toBe(status)
    if (status === 200) {
      expect(res.json().code).toBe(0)
      return res.json().data
    }
  }
  await send('', 401)
  await send(buyer, 403)
  await grant(actor)
  await send(actor, 403)
  await grant(outsider, ...permissions)
  if (scope === 'filter') {
    await grant(hq, right)
    await grant(local, right)
    return [await send(local, 200), await send(away, 200), await send(hq, 200)]
  }
  await send(outsider, 403)
  await grant(actor, ...permissions)
  return send(actor, 200)
}

async function filtered(path: string, right: string, own: string, remote: string) {
  const [mine, theirs, platform] = await check('GET', path, right, 'filter')
  const idsOf = (data: { id: string }[] | { items: { id: string }[] }) => (Array.isArray(data) ? data : data.items).map(row => row.id)
  expect(idsOf(mine)).toContain(own)
  expect(idsOf(mine)).not.toContain(remote)
  expect(idsOf(theirs)).toContain(remote)
  expect(idsOf(theirs)).not.toContain(own)
  expect(idsOf(platform)).toEqual(expect.arrayContaining([own, remote]))
}

function listing(id: string, storeId: string, status = 'draft') {
  return db.salesListing.create({ data: { id, listingType: 'new_preorder', title: id, storeId, status, media: [], publicSnapshot: {}, createdById: hq } })
}

it('01–08 线索与预约仅由所属门店办理，平台列表可见两店', async () => {
  await listing(key, store, 'published')
  await listing(away, other, 'published')
  const own = await db.salesLead.create({ data: { accountId: buyer, listingId: key } })
  const remote = await db.salesLead.create({ data: { accountId: buyer, listingId: away } })
  // 01 线索分派
  const assigned = await check('POST', `mall/leads/${own.id}/assign`, lead, 'store', { expectedVersion: own.updatedAt.toISOString(), assigneeId: local, reason })
  expect(assigned).toMatchObject({ id: own.id, assigneeId: local })
  // 02 线索阶段
  expect(await check('POST', `mall/leads/${own.id}/stage`, lead, 'store', { expectedVersion: assigned.updatedAt, status: 'contacted', reason }))
    .toMatchObject({ id: own.id, status: 'contacted' })
  const { businessHours } = await db.store.findUniqueOrThrow({ where: { id: store } })
  const interval = viewingIntervals(businessHours).at(-1)!
  const slot = await db.mallViewingSlot.upsert({ where: { storeId_startsAt: { storeId: store, startsAt: interval.startsAt } }, update: {}, create: { id: key, storeId: store, ...interval } })
  const visit = (listingId: string, storeId: string, offset: number, status = 'requested') => db.vehicleViewingAppointment.create({ data: {
    accountId: buyer, listingId, storeId, startsAt: new Date(Date.now() + offset), endsAt: new Date(Date.now() + offset + 3600000), contact: {}, status } })
  const current = await visit(key, store, 86400000)
  const external = await visit(away, other, 86400000)
  const past = await visit(key, store, -7200000, 'confirmed')
  // 03 预约确认
  const confirmed = await check('POST', `${visits}/${current.id}/confirm`, appointment, 'store', { expectedVersion: current.updatedAt.toISOString(), reason })
  expect(confirmed).toMatchObject({ id: current.id, status: 'confirmed' })
  // 04 改期
  const moved = await check('POST', `${visits}/${current.id}/reschedule`, appointment, 'store', { expectedVersion: confirmed.updatedAt, slotId: slot.id, reason })
  expect(moved).toMatchObject({ id: current.id, slotId: slot.id, status: 'requested' })
  // 05 到店结果
  expect(await check('POST', `${visits}/${past.id}/result`, appointment, 'store', { expectedVersion: past.updatedAt.toISOString(), status: 'completed', reason }))
    .toMatchObject({ id: past.id, status: 'completed' })
  // 06 取消预约
  expect(await check('POST', `${visits}/${current.id}/cancel`, appointment, 'store', { expectedVersion: moved.updatedAt, reason }))
    .toMatchObject({ id: current.id, status: 'cancelled' })
  // 07 线索列表
  await filtered('mall/leads?pageSize=50', lead, own.id, remote.id)
  // 08 预约列表
  await filtered(`${visits}?pageSize=50`, appointment, current.id, external.id)
}, 60000)

it('09–15 总部办理卖车申请、寄售、评估和结算', async () => {
  await db.vehicleSaleApplication.create({ data: { id: key, accountId: buyer, storeId: store, contact: {}, vehicleInfo: {}, imageAssetIds: [] } })
  await db.consignmentMandate.create({ data: { id: key, ownerAccountId: buyer, storeId: store, status: 'sold', evaluation: {}, authorization: {}, settlement: {} } })
  // 09 卖车申请列表
  expect((await check('GET', 'mall/sell-applications', view, 'platform')).items).toContainEqual(expect.objectContaining({ id: key, accountId: buyer }))
  // 10 委托列表
  expect((await check('GET', mandates, view, 'platform')).items).toContainEqual(expect.objectContaining({ id: key, ownerAccountId: buyer }))
  // 11 创建委托
  const created = await check('POST', mandates, manage, 'platform', { ownerAccountId: buyer, storeId: store })
  expect(created).toMatchObject({ ownerAccountId: buyer, storeId: store, status: 'submitted' })
  // 12 申请转委托
  expect(await check('POST', `mall/sell-applications/${key}/consignment-mandate`, manage, 'platform', { storeId: store, reason }))
    .toMatchObject({ applicationId: key, ownerAccountId: buyer, storeId: store })
  expect(await db.vehicleSaleApplication.findUniqueOrThrow({ where: { id: key } })).toMatchObject({ status: 'reviewing' })
  const contract = await db.electronicContract.create({ data: { businessType: 'consignment', businessId: created.id, accountId: buyer, storeId: store,
    templateId: 'consignment-pdf-v1', version: 1, title: '寄售协议', html: '{}', contentHash: key, signers: [], createdBy: local, status: 'signed' } })
  // 13 已签合同
  expect(await check('GET', `${mandates}/${created.id}/signed-contracts`, 'mall.consignments.review', 'platform'))
    .toEqual([{ id: contract.id, title: contract.title, version: 1 }])
  // 14 评估
  expect(await check('POST', `${mandates}/${created.id}/assessment`, manage, 'platform', { conditionGrade: 'A', findings: '已核对车况', mileage: 42000, reason }))
    .toMatchObject({ id: created.id, status: 'evaluating', evaluation: { assessedById: hq, mileage: 42000 } })
  await db.salesTransactionOrder.create({ data: { orderNo: key, businessType: 'consignment_sale', consignmentMandateId: key, totalAmountCents: 100000,
    paidAmountCents: 100000, status: 'delivered', resourceSnapshot: {}, feeSnapshot: [], createdById: hq } })
  // 15 结算申请
  expect(await check('POST', `${mandates}/${key}/settlement`, 'mall.settlements.submit', 'platform', { commissionPercentBps: 1000, reason }))
    .toMatchObject({ id: key, status: 'settlement_pending', settlement: { calculatedById: hq, ownerCents: 90000, status: 'pending_review' } })
}, 60000)

it('16–19 车源变更限定授权门店', async () => {
  await listing(local, store)
  const revision = await listing(hq, store)
  const draft = await listing(buyer, store)
  // 16 车源状态，提交审核同时需要查看和编辑
  expect(await check('POST', `${listings}/${local}/status`, 'mall.listings.view', 'store', { status: 'pending_review', message: reason }))
    .toMatchObject({ id: local, status: 'pending_review' })
  // 17 修订
  expect(await check('POST', `${listings}/${hq}/revisions`, edit, 'store', { title: '新展示版本', expectedVersion: revision.updatedAt.toISOString(),
    newQuote: { amountCents: 12000000, depositCents: 100000 }, reason })).toMatchObject({ listingId: hq, createdById: local, status: 'pending_review' })
  // 18 编辑
  expect(await check('PATCH', `${listings}/${buyer}`, edit, 'store', { title: '新款房车', updatedAt: draft.updatedAt.toISOString(), reason }))
    .toMatchObject({ id: buyer, title: '新款房车' })
  // 19 报价
  expect(await check('POST', `${listings}/${buyer}/quotes`, edit, 'store', { amountCents: 12500000, reason }))
    .toMatchObject({ listingId: buyer, amountCents: 12500000, createdById: local })
}, 60000)

it('20–31 总部管理营地资源，预订选项按责任门店过滤', async () => {
  // 20 营地列表
  expect(await check('GET', 'campsites', resource, 'platform')).toEqual(expect.arrayContaining([expect.objectContaining({ id: key }), expect.objectContaining({ id: away })]))
  // 21 预订选项
  await filtered('campsites/booking-options', 'campsite.bookings.view', key, away)
  // 22 上传草稿
  const draft = await check('POST', 'campsites/assets/draft', resource, 'platform', image)
  expect(await db.fileAsset.findUniqueOrThrow({ where: { id: draft.assetId } })).toMatchObject({ uploadedBy: hq, url: draft.url })
  expect(memoryOss.keys().length).toBeGreaterThan(0)
  // 23 详情
  expect(await check('GET', camp, resource, 'platform')).toMatchObject({ id: key, responsibleStoreId: store })
  // 24 上传相册图片
  const uploaded = await check('POST', `${camp}/images/upload`, resource, 'platform', image)
  expect(uploaded.campsite).toMatchObject({ id: key, images: [uploaded.url] })
  expect(await db.fileAssetReference.count({ where: { ownerId: key, assetId: uploaded.assetId, field: 'images' } })).toBe(1)
  // 25 营地编辑
  expect(await check('PATCH', camp, resource, 'platform', { announcement: '湖畔营地开放' })).toMatchObject({ id: key, announcement: '湖畔营地开放' })
  // 26 营位类型编辑
  expect(await check('PATCH', site, resource, 'platform', { capacity: 3 })).toMatchObject({ siteTypes: [{ id: key, capacity: 3 }] })
  const url = `https://example.test/${key}-lake.png`
  // 27 新增图片
  expect(await check('POST', `${camp}/images`, resource, 'platform', { url })).toMatchObject({ images: [uploaded.url, url] })
  // 28 排序
  expect(await check('PATCH', `${camp}/images/order`, resource, 'platform', { images: [url, uploaded.url] })).toMatchObject({ images: [url, uploaded.url] })
  // 29 删除图片
  expect(await check('DELETE', `${camp}/images`, resource, 'platform', { url })).toMatchObject({ images: [uploaded.url] })
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  await db.campsiteSiteCalendar.create({ data: { siteTypeId: key, date: new Date(date), price: 10000, stock: 4, status: 'available' } })
  // 30 读取日历
  expect(await check('GET', `${site}/calendar`, resource, 'platform')).toMatchObject({ siteTypeId: key, items: [{ date, stock: 4, price: 100 }] })
  // 31 更新日历
  const items = [{ date, price: 150, stock: 2, status: 'available' }]
  expect(await check('PUT', `${site}/calendar`, resource, 'platform', { items })).toMatchObject({ siteTypeId: key, items })
}, 60000)

it('32–34 总部申请、审核和查询营地退款，渠道仅使用内存回执', async () => {
  const booking = await db.campsiteBooking.create({ data: { orderNo, campsiteId: key, siteTypeId: key, accountId: buyer,
    checkInDate: new Date(Date.now() + 86400000), checkOutDate: new Date(Date.now() + 172800000), guests: 2, contactName: '游客', contactPhone: phone,
    additionalServices: [], nights: 1, siteFee: 10000, cleaningFee: 0, totalAmount: 10000, actualAmount: 10000, status: 'paid', paymentDeadline: new Date() } })
  const payment = await db.campsiteBookingPayment.create({ data: { paymentNo, bookingId: booking.id, orderNo, paymentMethod: 'wechat', amount: 10000,
    status: 'success', paidAt: new Date(), paymentParams: { mode: 'online', transactionId: key } } })
  await db.$transaction((tx: Parameters<typeof createFinancialPosting>[0]) => createFinancialPosting(tx, { postingType: 'online_payment', direction: 'inbound', amount: payment.amount, accountId: buyer,
    orderNo, relatedType: 'campsite_payment', relatedId: payment.id, channel: 'wechat', channelTransactionNo: key,
    idempotencyKey: `online_payment:wechat:${key}`, description: '营地测试收款' }))
  const receipt = { provider: 'wechat', channelRefundNo: `mock${key}`, status: 'PROCESSING' } as const
  vi.mocked(submitOnlineRefund).mockResolvedValue(receipt)
  // 32 申请退款
  const refund = await check('POST', `campsites/bookings/${orderNo}/refunds`, resource, 'platform', { requestKey: key, amount: 5, reason })
  expect(refund).toMatchObject({ orderNo, paymentNo, amount: 5, status: 'pending', refundNo: expect.stringMatching(/^CR/) })
  expect(submitOnlineRefund).not.toHaveBeenCalled()
  const { refundNo } = refund
  vi.mocked(queryOnlineRefund).mockResolvedValue({ ...receipt, refundNo, paymentNo, amount: 500, totalAmount: 10000 })
  // 33 审核退款
  expect(await check('PATCH', `campsites/refunds/${refundNo}/review`, resource, 'platform', { action: 'approve' })).toMatchObject({ refundNo, status: 'processing' })
  expect(submitOnlineRefund).toHaveBeenCalledTimes(1)
  expect(submitOnlineRefund).toHaveBeenCalledWith(expect.objectContaining({ refundNo, paymentNo, amount: 500, totalAmount: 10000 }))
  // 34 渠道查询
  expect(await check('POST', `campsites/refunds/${refundNo}/query`, resource, 'platform')).toMatchObject({ refundNo, status: 'processing', amount: 5 })
  expect(queryOnlineRefund).toHaveBeenCalledTimes(1)
  expect(queryOnlineRefund).toHaveBeenCalledWith('wechat', refundNo, paymentNo)
  expect(submitOnlineRefund).toHaveBeenCalledTimes(1)
}, 60000)

afterAll(async () => {
  try {
    if (verified) await db.$transaction([
      db.adminAuditLog.deleteMany({ where: { actorId: { in: accounts } } }),
      db.financialPostingLedger.deleteMany({ where: { accountId: buyer, orderNo } }),
      db.campsiteBookingRefund.deleteMany({ where: { orderNo } }),
      db.campsiteBookingPayment.deleteMany({ where: { orderNo } }),
      db.campsiteBooking.deleteMany({ where: { orderNo } }),
      db.campsite.deleteMany({ where: { id: { in: [key, away] } } }),
      db.fileAssetReference.deleteMany({ where: { asset: { uploadedBy: ids } } }),
      db.fileAsset.deleteMany({ where: { uploadedBy: ids } }),
      db.mediaUploadSession.deleteMany({ where: { createdBy: ids } }),
      db.mediaAssetFolder.deleteMany({ where: { name: key } }),
      db.electronicContract.deleteMany({ where: { accountId: buyer, businessType: 'consignment' } }),
      db.salesTransactionOrder.deleteMany({ where: { consignmentMandateId: key } }),
      db.consignmentSettlementRevision.deleteMany({ where: { mandateId: key } }),
      db.consignmentMandate.deleteMany({ where: { ownerAccountId: buyer } }),
      db.vehicleSaleApplication.deleteMany({ where: { id: key } }),
      db.vehicleViewingAppointment.deleteMany({ where: { accountId: buyer } }),
      db.mallViewingSlot.deleteMany({ where: { id: key } }),
      db.salesLead.deleteMany({ where: { accountId: buyer } }),
      db.salesListing.updateMany({ where: { createdById: hq }, data: { currentQuoteId: null, pendingRevisionId: null } }),
      db.salesListingRevision.deleteMany({ where: { createdById: ids } }),
      db.salesListingQuote.deleteMany({ where: { createdById: ids } }),
      db.salesListing.deleteMany({ where: { createdById: hq } }),
      db.session.deleteMany({ where: { accountId: { in: accounts } } }),
      db.account.deleteMany({ where: { id: { in: accounts } } }),
      db.store.deleteMany({ where: { id: { in: [store, other] } } }),
      db.adminRolePermission.deleteMany({ where: { roleCode: ids } })
    ])
  } finally {
    try { await app?.close(); await drain() } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  }
}, 30000)
