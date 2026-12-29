import { randomInt, randomUUID } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma as db } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

const key = randomUUID().replaceAll('-', '').slice(0, 16)
const local = `local${key}`, away = `away${key}`, hq = `hq${key}`, buyer = `buyer${key}`
const reviewer = `review${key}`
const actors = [local, away, hq, reviewer], accounts = [...actors, buyer]
const phone = `138${randomInt(10000000, 100000000)}`
const original = `car${key}`, swap = `swap${key}`, next = `next${key}`, foreign = `other${key}`
const cars = [original, swap, next, foreign]
const ready = `ready${key}`, pending = `pending${key}`, remote = `remote${key}`, paid = `paid${key}`
const inUse = `use${key}`
const orders = [key, ready, pending, remote, paid, inUse]
const decision = 'orders.decision.review', adjust = 'orders.amount.adjust', manage = 'vehicles.manage'
const parking = 'hosting.operations.manage', handle = 'orders.aftersale.incidents.handle'
const tokens = new Map<string, string>()
const internal: string[] = []
let app: Awaited<ReturnType<typeof createApp>>
let verified = false
let store: string, other: string, image: Buffer, originalFlags: { staticParkingOutdoor: boolean; staticParkingIndoor: boolean }

async function login() {
  const password = 'Scope29-Test!', passwordHash = await hashPassword(password)
  for (const [i, id] of accounts.entries()) {
    const role = { id: 970 + i, code: id, name: `范围验证${i}`, type: 'admin' }
    const number = id === buyer ? phone : `139${randomInt(10000000, 100000000)}`
    if (id !== buyer) await db.adminRolePermission.create({ data: { roleCode: id, roleName: role.name, roleType: role.type, permissions: [manage] } })
    await db.account.create({ data: { id, phone: number, passwordHash, nickname: role.name,
      ...(id === buyer ? { userType: 'customer', roles: [] } : { userType: 'staff', roles: [role], staffScope: id === hq ? 'headquarters' : 'store',
        ...(id === hq ? {} : { staffStores: { create: { storeId: id === away ? other : store } } }) }) } })
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'x-contract-test': key }, payload: { phone: number, password } })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().data.token).toBeTruthy()
    tokens.set(id, res.json().data.token)
    if (id === local || id === away || id === reviewer) {
      const storeId = id === away ? other : store
      const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${tokens.get(id)}` }, payload: { storeId } })
      expect(workspace.json().data.currentStoreId).toBe(storeId)
    }
  }
}

async function seed() {
  await db.brandModelProfile.create({ data: { id: key, brand: key, model: key, vehicleType: 'motorhome_c', rentalBasePriceCents: 12000, images: [], features: [] } })
  await db.vehicle.createMany({ data: cars.map(id => ({ id, storeId: id === foreign ? other : store, name: id, brand: key, model: key,
    brandModelProfileId: key, image: '', images: [], features: [], tags: [], status: 'available', businessForms: ['rental'], sourceType: 'self_operated', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油' })) })
  for (const kind of ['vehicle_add', 'replacement']) {
    await db.vehicleRentalPriceRule.create({ data: { name: key, kind, reason: key, createdById: hq, amountCents: kind === 'vehicle_add' ? 0 : 12000,
      targets: { create: { targetKey: key, ...(kind === 'vehicle_add' ? { vehicleId: next } : { storeId: store, brandModelProfileId: key }) } } } })
  }
  for (const id of orders) {
    const storeId = id === remote ? other : store
    const pickupTime = new Date(Date.now() + ([key, inUse].includes(id) ? -3600000 : 86400000))
    await db.order.create({ data: { id, orderNo: id, accountId: buyer, vehicleId: id === remote ? foreign : original,
      pickupStoreId: storeId, returnStoreId: storeId, pickupTime, returnTime: new Date(+pickupTime + 86400000), totalAmount: 12000, actualAmount: 12000,
      status: id === pending ? 'pending' : id === paid ? 'paid' : id === ready ? 'ready' : 'in_use', contactName: '租客', contactPhone: phone,
      inventoryDecisionStatus: id === pending ? 'pending' : 'confirmed', pricingSnapshot: { rentalFeeCents: 12000 },
      attributionSnapshot: { rentalFulfillmentSegments: [{ vehicleId: original, startedAt: pickupTime.toISOString(), sourceType: 'self_operated' }] } } })
  }
  await db.fulfillmentTask.create({ data: { id: key, taskNo: key, orderId: key, taskType: 'return', status: 'accepted', assigneeId: local } })
  for (const id of [key, remote]) {
    const common = { orderId: id, reportNo: id }
    await db.orderIncidentReport.create({ data: { ...common, id, reportType: 'damage', description: '车身划痕', imageUrls: [], contactPhone: phone, address: '接车区' } })
    const ledger = { ...common, incidentId: id, orderNo: id, accountId: buyer, attachments: [] }
    const expense = { ...ledger, expenseNo: id, expenseType: 'repair', vendorName: key }
    await db.orderIncidentExpenseReview.create({ data: { ...expense, id, amount: 100 } })
    await db.orderIncidentVendorSettlementLedger.create({ data: { ...expense, id, settlementNo: id, expenseId: id, payableAmount: 100 } })
    if (id === key) await db.orderIncidentResolutionLedger.create({ data: { ...ledger, id, resolutionNo: id, responsibility: 'customer', resolution: '维修' } })
  }
  const fee = { name: key, businessLine: 'rental', pricingUnit: 'fixed', priceCents: 1200 }
  await db.valueFee.create({ data: { ...fee, id: key, code: key, feeType: '附属产品包', excludeFromCommission: true } })
  for (const [id, storeId] of [[local, store], [away, other]]) await db.valueFee.create({ data: { ...fee, id, code: id, feeType: '', scopeType: 'store', scope: { storeIds: [storeId] } } })
  await db.cooperationPartner.create({ data: { id: key, partnerNo: key, name: key, entityType: 'company', entityName: key, contactName: '供车方', contactPhone: phone,
    status: 'active', storeScopeMode: 'selected_stores', stores: { create: { storeId: store } }, createdById: hq, updatedById: hq, roles: { create: [{ role: 'vehicle_source' }, { role: 'store' }] } } })
  await db.cooperationPartnerAccountBinding.create({ data: { accountId: buyer, partnerId: key, createdById: hq, updatedById: hq } })
  await db.staticParkingPlan.create({ data: { id: key, code: key, name: key, vehicleType: key, packageFee: 100, benefits: [] } })
  await db.staticParkingApplication.create({ data: { id: key, applicationNo: key, accountId: buyer, planId: key, months: 1, totalFee: 100, storeId: store } })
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
  for (const flag of ['UNIFIED_ACCEPTANCE_ENABLED', 'COOPERATION_MANAGEMENT_ENABLED']) vi.stubEnv(flag, 'true')
  vi.stubEnv('HANDOFF_SERVICES_ENABLED', 'false')
  vi.stubGlobal('fetch', vi.fn(async () => { internal.push('禁止外联'); throw new Error('禁止外联') }))
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
  vi.stubEnv('VEHICLE_INTAKE_PAUSED_SCENES', '')
  app = await createApp()
  app.addHook('onRequest', async req => {
    // 托管路由也会用 error 记录正常的 403/404。保留内部错误和响应后重复发送的证据。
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
  const stores = await db.store.findMany({ where: { status: 'active' }, orderBy: { id: 'asc' }, take: 2 })
  expect(stores).toHaveLength(2)
  store = stores[0].id
  other = stores[1].id
  originalFlags = { staticParkingIndoor: stores[0].staticParkingIndoor, staticParkingOutdoor: stores[0].staticParkingOutdoor }
  image = multipart('photo.png', 'image/png', await sharp({ create: { width: 64, height: 64, channels: 3, background: 'white' } }).png().toBuffer())
  await login()
  await seed()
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

function invoice() {
  let pdf = '%PDF-1.4\n'
  const offsets = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>'].map((obj, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  return multipart('invoice.pdf', 'application/pdf', Buffer.from(`${pdf}xref\n0 4\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`))
}

// 拒绝审计日志允许新增。业务表比较总量及本批原始记录，附件还比较内存对象键。
async function snapshot() {
  const orderId = { in: orders }, id = { in: orders }, byId = { id: 'asc' as const }
  return [memoryOss.keys().sort(), ...await db.$transaction([
    db.order.count(), db.order.findMany({ where: { id }, orderBy: byId }),
    db.orderStatusLog.count(), db.orderStatusLog.findMany({ where: { orderId }, orderBy: byId }),
    db.fulfillmentTask.count(), db.fulfillmentTask.findMany({ where: { OR: [{ orderId }, { createdById: local }] }, orderBy: byId }),
    db.fulfillmentTaskLog.count(), db.fulfillmentTaskLog.findMany({ where: { taskId: key }, orderBy: byId }),
    db.rentalAdditionalCharge.count(), db.rentalAdditionalCharge.findMany({ where: { orderId }, orderBy: byId }),
    db.orderIncidentReport.count(), db.orderIncidentReport.findMany({ where: { orderId }, orderBy: byId }),
    db.orderIncidentExpenseReview.count(), db.orderIncidentExpenseReview.findMany({ where: { orderId }, orderBy: byId }),
    db.orderIncidentResolutionLedger.count(), db.orderIncidentResolutionLedger.findMany({ where: { orderId }, orderBy: byId }),
    db.orderIncidentVendorSettlementLedger.count(), db.orderIncidentVendorSettlementLedger.findMany({ where: { orderId }, orderBy: byId }),
    db.vehicle.count(), db.vehicle.findMany({ where: { id: { in: cars } }, orderBy: byId }),
    db.vehicleLock.count(), db.vehicleLock.findMany({ where: { orderNo: orderId }, orderBy: byId }),
    db.vehicleIntake.count(), db.vehicleIntake.findMany({ where: { sourceId: key }, orderBy: byId }),
    db.brandModelProfile.count(), db.brandModelProfile.findMany({ where: { brand: key }, orderBy: byId }),
    db.fileAsset.count(), db.fileAsset.findMany({ where: { uploadedBy: { in: accounts } }, orderBy: byId }),
    db.fileAssetReference.count(), db.fileAssetReference.findMany({ where: { ownerId: key }, orderBy: byId }),
    db.mediaAssetFolder.count(), db.mediaAssetFolder.findMany({ where: { name: key } }),
    db.staticParkingApplication.count(), db.staticParkingApplication.findUnique({ where: { id: key } }),
    db.store.count(), db.store.findMany({ where: { id: { in: [store, other] } }, orderBy: byId })
  ])]
}

type Route = { method: 'GET' | 'POST' | 'PUT'; path: string; right: string; body?: Buffer | Record<string, unknown> }
async function grant(id: string, right?: string) {
  await db.adminRolePermission.update({ where: { roleCode: id }, data: { permissions: right ? [right] : [] } })
}
async function request(route: Route, actor: string, status: number, prefix = 'ops') {
  const { method, path, body } = route
  const before = status >= 400 && method !== 'GET' ? await snapshot() : undefined
  const res = await app.inject({ method, url: `/api/${prefix}/v1/${path}`, headers: { 'x-contract-test': key,
    ...(actor ? { authorization: `Bearer ${tokens.get(actor)}` } : {}), ...(Buffer.isBuffer(body) ? { 'content-type': `multipart/form-data; boundary=${key}` } : {}) },
    ...(body ? { payload: body } : {}) })
  if (before) expect(await snapshot(), `${method} ${path} 拒写`).toEqual(before)
  await drain()
  expect(res.statusCode, `${method} ${path} ${actor} ${res.body}`).toBe(status)
  if (status === 200) {
    expect(res.json().code).toBe(0)
    return res.json().data
  }
  return res.json().message
}
async function denied(route: Route, actor: string, prefix: string) {
  await grant(actor)
  const where = { actorId: actor, action: 'system.permission.denied' }
  const before = await db.adminAuditLog.findMany({ where, select: { id: true } })
  await request(route, actor, 403, prefix)
  const rows = await db.adminAuditLog.findMany({ where: { ...where, id: { notIn: before.map(row => row.id) } } })
  expect(rows).toHaveLength(1)
  expect(rows[0].metadata).toMatchObject({ actionCode: route.right, method: route.method, path: '/api/' + prefix + '/v1/' + route.path.split('?')[0] })
}
async function guards(route: Route, actor: string) {
  await request(route, '', 401)
  await request(route, buyer, 403)
  await grant(actor)
  await request(route, actor, 403)
  await grant(actor, route.right)
}
async function exercise(route: Route, scope: 'platform' | 'store' | 'intake' = 'store') {
  const actor = scope === 'platform' ? hq : local
  await guards(route, actor)
  const outsider = scope === 'platform' ? local : away
  await grant(outsider, route.right)
  await request(route, outsider, scope === 'store' ? 404 : 403)
  return request(route, actor, 200)
}
async function lists(path: string, right: string) {
  const route: Route = { method: 'GET', path, right }
  await guards(route, local)
  await grant(away, right)
  return [await request(route, local, 200), await request(route, away, 200)]
}
const ids = (rows: { id: string }[]) => rows.map(row => row.id)
const incidents = 'orders/incidents', base = 'hosting/static-parking'

it('01–06 售后费用、供应商、现场证据与理赔附件', async () => {
  const path = `${incidents}/expenses/${key}/assets/upload`
  const ordinary = await exercise({ method: 'POST', path: `${path}?purpose=invoice`, right: 'orders.aftersale.expenses.create', body: invoice() })
  const tax = await exercise({ method: 'POST', path: `${path}?purpose=evidence`, right: 'orders.aftersale.tax_invoices.validate', body: invoice() }, 'platform')
  expect(await db.orderIncidentExpenseReview.findUniqueOrThrow({ where: { id: key } })).toMatchObject({ attachments: [ordinary.id], taxValidationAttachments: [tax.id] })
  const [mine, theirs] = await lists(`${incidents}/vendor-settlements?orderNo=${key}`, 'orders.aftersale.view') // 02
  expect(ids(mine.settlements)).toEqual([key])
  expect(ids(theirs.settlements)).toEqual([remote])
  expect([mine.pagination.total, theirs.pagination.total]).toEqual([1, 1])
  expect((await exercise({ method: 'POST', path: `${incidents}/vendor-settlements/${key}/assets/upload`, right: 'orders.aftersale.vendor_payments.proof', body: image }, 'platform')).id).toBeTruthy() // 03
  const asset = await exercise({ method: 'POST', path: `${incidents}/${key}/assets/upload`, right: handle, body: image }) // 04
  expect(asset.id).toBeTruthy()
  await exercise({ method: 'POST', path: `${incidents}/${key}/assets`, right: handle, body: { assetIds: [asset.id] } }) // 05
  expect((await db.orderIncidentReport.findUniqueOrThrow({ where: { id: key } })).imageUrls).toEqual([asset.id])
  // 06 两端仅总部有权人员可上传方案附件。
  const resolution: Route = { method: 'POST', path: `${incidents}/resolutions/${key}/assets/upload`, right: 'orders.aftersale.resolutions.manage', body: image }
  for (const prefix of ['ops', 'admin']) {
    await denied(resolution, hq, prefix)
    for (const actor of [local, away]) {
      await grant(actor, resolution.right)
      await request(resolution, actor, 403, prefix)
    }
    await grant(hq, resolution.right)
    expect((await request(resolution, hq, 200, prefix)).id).toBeTruthy()
  }
}, 60000)

it('07–14 库存、还车和交车费用按业务门店隔离', async () => {
  expect((await exercise({ method: 'POST', path: `orders/${pending}/decision`, right: decision, body: { action: 'approve' } })).action).toBe('approve') // 07
  const receipt = `orders/${key}/return-receipt`
  await exercise({ method: 'POST', path: receipt, right: decision, body: { taskId: key, vehicleId: original, note: '车辆已接收' } }) // 09
  expect((await exercise({ method: 'GET', path: receipt, right: decision })).taskId).toBe(key) // 08
  expect((await exercise({ method: 'GET', path: `orders/${key}/return-charge-options`, right: adjust }))).toContainEqual(expect.objectContaining({ feeId: key })) // 10
  const charge = await exercise({ method: 'POST', path: `orders/${key}/return-charges`, right: adjust, body: { taskId: key, differenceKey: key, reason: '清洁费用', quantity: 1, unitPriceCents: 500 } }) // 11
  expect(charge.status).toBe('pending_review')
  // 12 权限来自独立角色也不能审核本人创建的费用。
  const review: Route = { method: 'POST', path: `orders/${key}/return-charges/${charge.id}/review`, right: 'orders.aftersale.expenses.review', body: { approve: true, reason: '核对通过' } }
  await grant(reviewer, review.right)
  expect((await request(review, reviewer, 200)).status).toBe('pending_confirmation')
  await db.rentalAdditionalCharge.update({ where: { id: charge.id }, data: { status: 'pending_review' } })
  await grant(local, review.right)
  expect(await request(review, local, 403)).toBe('请由其他有权限的人员审核')
  await grant(local, adjust)
  const account = await db.account.findUniqueOrThrow({ where: { id: local } })
  await db.account.update({ where: { id: local }, data: { roles: [...account.roles as { id: number; code: string; name: string; type: string }[], { id: 989, code: reviewer, name: '审核员', type: 'admin' }] } })
  for (const prefix of ['ops', 'admin']) {
    for (const actor of [reviewer, hq]) {
      await denied(review, actor, prefix)
      await grant(actor, review.right)
    }
    await grant(away, review.right)
    await request(review, away, 404, prefix)
    expect(await request(review, local, 403, prefix)).toBe('请由其他有权限的人员审核')
    for (const actor of [reviewer, hq]) {
      expect((await request(review, actor, 200, prefix)).status).toBe('pending_confirmation')
      await request(review, actor, 409, prefix)
      if (prefix !== 'admin' || actor !== hq) await db.rentalAdditionalCharge.update({ where: { id: charge.id }, data: { status: 'pending_review' } })
    }
  }
  await db.account.update({ where: { id: local }, data: { roles: account.roles as { id: number; code: string; name: string; type: string }[] } })
  expect((await exercise({ method: 'GET', path: `orders/${ready}/additional-charge-options`, right: adjust }))).toContainEqual(expect.objectContaining({ feeId: key })) // 13
  expect(await exercise({ method: 'POST', path: `orders/${ready}/delivery-additional-charges`, right: adjust, body: { feeId: key, version: 1, quantity: 1 } })).toMatchObject({ amount: 1200 }) // 14
}, 60000)

it('15–18 候选车辆、租期中换车与交付换车', async () => {
  const path = `orders/${paid}/fulfillment-vehicle`
  const candidates = ids(await exercise({ method: 'GET', path: `${path}/candidates`, right: decision })) // 15
  expect(candidates).toContain(next)
  expect(candidates).not.toContain(foreign)
  expect((await exercise({ method: 'PUT', path: `orders/${inUse}/in-use-vehicle`, right: decision, body: { previousVehicleId: original, vehicleId: swap, reason: '现场更换' } })).vehicleId).toBe(swap) // 16
  const quote = await exercise({ method: 'POST', path: `${path}/quote`, right: decision, body: { vehicleId: next } }) // 17
  expect(quote.quoteVersion).toMatch(/^[a-f0-9]{64}$/)
  expect((await exercise({ method: 'PUT', path, right: decision, body: { vehicleId: next, quoteVersion: quote.quoteVersion } })).vehicleId).toBe(next) // 18
}, 60000)

it('19–21 待配置费用隔离与平台车型维护', async () => {
  const [mine, theirs] = await lists('value-fees/rental/pending-config', 'value-fees.view') // 19
  for (const [data, own, outside] of [[mine, local, away], [theirs, away, local]]) {
    expect(ids(data.items)).toContain(own)
    expect(ids(data.items)).not.toContain(outside)
    expect(data.total).toBe(data.items.length)
  }
  const upload = await exercise({ method: 'POST', path: `brand-models/${key}/assets/upload`, right: manage, body: image }, 'platform') // 20
  expect(upload.profile.images).toContain(upload.url)
  const csv = Buffer.from(`品牌,型号,车型,日租基础价（元/日）\r\n${key},导入${key},motorhome_c,120\r\n`)
  expect(await exercise({ method: 'POST', path: 'brand-models/import-csv', right: manage, body: multipart('models.csv', 'text/csv', csv) }, 'platform')).toEqual({ created: 1, updated: 0, errors: [] }) // 21
}, 60000)

it('22–26 来源主体、车辆入场、门店合作方与运营附件', async () => {
  // 22 精确手机号也不能绕过有效托管关系，合作方必须绑定当前店。
  const hosting = { method: 'GET', path: 'vehicles/intake-source-owners?type=hosting&keyword=' + phone, right: manage } as const
  const partner = { ...hosting, path: 'vehicles/intake-source-owners?type=partner&keyword=' + key }
  for (const prefix of ['ops', 'admin']) {
    await grant(local, manage)
    expect(await request(hosting, local, 200, prefix)).toEqual({ owners: [], hasMore: false })
    await denied(hosting, local, prefix)
    await db.hostingVehicleBinding.create({ data: { accountId: buyer, vehicleId: original, sourceType: 'hosting', plateNumber: key } })
    for (const actor of [local, away, hq]) await grant(actor, manage)
    for (const [route, id] of [[hosting, buyer], [partner, key]] as const) {
      expect(await request(route, away, 200, prefix)).toEqual({ owners: [], hasMore: false })
      for (const actor of [local, hq]) {
        const data = await request(route, actor, 200, prefix)
        expect(data).toEqual({ owners: [{ id, label: expect.any(String) }], hasMore: false })
        expect(data.owners[0].label).not.toContain(key)
        expect(data.owners[0].label).not.toContain(phone)
      }
    }
    await db.hostingVehicleBinding.deleteMany({ where: { accountId: buyer } })
    expect(ids((await request(hosting, hq, 200, prefix)).owners)).toEqual([buyer])
  }
  const intake = await exercise({ method: 'POST', path: 'vehicle-intakes', right: manage, body: { scene: 'partner_supply', sourceId: key, storeId: store, partnerId: key, signerAccountId: buyer, vehicleId: original } }, 'intake') // 24
  expect(intake.storeId).toBe(store)
  const [entries, outside] = await lists(`vehicle-intakes?sourceId=${key}`, manage) // 23
  expect(ids(entries.items)).toEqual([intake.id])
  expect(outside.items).toEqual([])
  expect(ids((await exercise({ method: 'GET', path: `stores/owner-partners?storeType=partner&keyword=${key}`, right: 'stores.view' }, 'platform')).items)).toEqual([key]) // 25
  expect((await exercise({ method: 'POST', path: `vehicles/${original}/operation-assets/upload`, right: manage, body: image })).assetId).toBeTruthy() // 26
}, 60000)

it('27–29 静态停放仅平台可配置门店及修改交车资料', async () => {
  const flags = { staticParkingOutdoor: true, staticParkingIndoor: !originalFlags.staticParkingIndoor }
  expect(await exercise({ method: 'PUT', path: `${base}/stores/${store}`, right: parking, body: flags }, 'platform')).toMatchObject(flags) // 29
  const stores = await exercise({ method: 'GET', path: `${base}/stores`, right: parking }, 'platform') // 28
  expect(stores).toContainEqual(expect.objectContaining({ id: store, ...flags }))
  expect(ids(stores)).toContain(other)
  const application = await db.staticParkingApplication.findUniqueOrThrow({ where: { id: key } })
  const delivery = { storeId: store, ownerName: '测试车主', contactPhone: phone, licensePlate: '沪A12345', vehicleName: '测试房车' }
  expect(await exercise({ method: 'PUT', path: `${base}/${key}/delivery`, right: parking, body: { ...delivery, expectedUpdatedAt: application.updatedAt.toISOString() } }, 'platform')).toMatchObject(delivery) // 27
}, 60000)

afterAll(async () => {
  try {
    if (!verified) return
    const orderId = { in: orders }
    await db.$transaction([
      db.adminAuditLog.deleteMany({ where: { actorId: { in: accounts } } }),
      db.staticParkingApplication.deleteMany({ where: { id: key } }), db.staticParkingPlan.deleteMany({ where: { id: key } }),
      ...(originalFlags ? [db.store.update({ where: { id: store }, data: originalFlags })] : []),
      db.fileAssetReference.deleteMany({ where: { asset: { uploadedBy: { in: actors } } } }),
      db.fileAsset.deleteMany({ where: { uploadedBy: { in: actors } } }), db.mediaAssetFolder.deleteMany({ where: { name: key } }),
      db.vehicleIntake.deleteMany({ where: { sourceId: key } }),
      db.cooperationPartnerAccountBinding.deleteMany({ where: { partnerId: key } }), db.cooperationPartnerRole.deleteMany({ where: { partnerId: key } }),
      db.cooperationPartnerStore.deleteMany({ where: { partnerId: key } }),
      db.cooperationPartner.deleteMany({ where: { id: key } }),
      db.orderIncidentVendorSettlementLedger.deleteMany({ where: { orderId } }), db.orderIncidentExpenseReview.deleteMany({ where: { orderId } }),
      db.orderIncidentResolutionLedger.deleteMany({ where: { orderId } }), db.orderIncidentReport.deleteMany({ where: { orderId } }),
      db.rentalAdditionalCharge.deleteMany({ where: { orderId } }), db.orderStatusLog.deleteMany({ where: { orderId } }),
      db.fulfillmentTaskLog.deleteMany({ where: { task: { orderId } } }), db.fulfillmentTask.deleteMany({ where: { OR: [{ orderId }, { createdById: local }] } }),
      db.vehicleLock.deleteMany({ where: { orderNo: orderId } }), db.order.deleteMany({ where: { id: orderId } }),
      db.hostingVehicleBinding.deleteMany({ where: { accountId: buyer } }),
      db.vehicleRentalPriceRule.deleteMany({ where: { createdById: hq } }), db.vehicle.deleteMany({ where: { id: { in: cars } } }),
      db.brandModelProfile.deleteMany({ where: { brand: key } }), db.valueFee.deleteMany({ where: { id: { in: [key, local, away] } } }),
      db.session.deleteMany({ where: { accountId: { in: accounts } } }), db.account.deleteMany({ where: { id: { in: accounts } } }),
      db.adminRolePermission.deleteMany({ where: { roleCode: { in: actors } } })
    ])
    expect(await db.order.count({ where: { id: orderId } })).toBe(0)
    expect(await db.fileAsset.count({ where: { uploadedBy: { in: actors } } })).toBe(0)
  } finally {
    try {
      await app?.close()
      await drain()
    } finally {
      memoryOss.clear()
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  }
}, 30000)
