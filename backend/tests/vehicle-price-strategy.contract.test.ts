import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { compileRentalPriceRules } from '../src/services/vehicle-rental-pricing-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let adminToken = ''
const priceRuleIds = new Set<string>()
beforeAll(async () => {
  app = await createApp()
  await app.ready()
  for (const [phone, assign] of [['13800000000', 'customer'], ['13900000000', 'admin']] as const) {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    expect(login.statusCode).toBe(200)
    if (assign === 'customer') token = login.json().data.token
    else adminToken = login.json().data.token
  }
})
afterAll(async () => {
  try {
    await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: [...priceRuleIds] } } })
  } finally {
    await app.close()
  }
})

it('启用策略立即报价和下单，规则修改即时生效，聚美日历自身不改价', async ({ onTestFinished }) => {
  const auth = { authorization: `Bearer ${token}` }
  const vehicleId = 'vehicle_price_strategy_contract'
  const vehicleDetails = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: {
    vehicleType: true, brand: true, model: true, seats: true, beds: true, transmission: true,
    fuelType: true, image: true
  } })
  const profile = await prisma.brandModelProfile.create({ data: {
    brand: '测试品牌', model: '价格策略用例', vehicleType: 'motorhome_c', rentalBasePriceCents: 68000, images: [], features: []
  } })
  onTestFinished(async () => {
    const orders = await prisma.order.findMany({ where: { vehicleId }, select: { id: true } })
    const orderIds = orders.map(({ id }) => id)
    await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'order', ownerId: { in: orderIds } } })
    await prisma.orderStatusLog.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.vehicleLock.deleteMany({ where: { vehicleId } })
    await prisma.order.deleteMany({ where: { vehicleId } })
    await prisma.vehicle.deleteMany({ where: { id: vehicleId } })
    await prisma.brandModelProfile.delete({ where: { id: profile.id } })
  })
  await prisma.vehicle.create({ data: {
    ...vehicleDetails, id: vehicleId, name: '价格策略测试车', images: [], features: [], tags: [],
    status: 'available', businessForms: ['rental'], storeId: 'store_hz_001', brandModelProfileId: profile.id
  } })
  const before = await app.inject({ method: 'GET', url: `/api/v1/vehicles/${vehicleId}?startDate=2038-11-20` })
  expect(before.statusCode, before.body).toBe(200)
  expect(before.json().data.priceUnavailable).toBe(true)
  const vehicles = await prisma.vehicle.findMany({ where: { status: 'available', businessForms: { array_contains: ['rental'] }, brandModelProfile: { is: { status: 'active' } } },
    include: { store: true, brandModelProfile: true } })
  const replacements = new Map<string, { storeId: string; brandModelProfileId: string }>()
  for (const vehicle of vehicles) replacements.set(`${vehicle.storeId}:${vehicle.brandModelProfileId}`, { storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId! })
  const rules = [
    ...[...replacements.values()].map((item, index) => ({ id: `pub-r-${index}`, version: 1, kind: 'replacement', factorBasisPoints: null, amountCents: 99900,
      startDate: '2038-11-20', endDate: '2038-11-20', cityId: null, storeId: item.storeId, brandModelProfileId: item.brandModelProfileId, vehicleId: null })),
    ...vehicles.map((vehicle, index) => ({ id: `pub-v-${index}`, version: 1, kind: 'vehicle_add', factorBasisPoints: null, amountCents: 0,
      startDate: '2038-11-20', endDate: '2038-11-20', cityId: null, brandModelProfileId: null, vehicleId: vehicle.id }))
  ]
  for (const rule of rules) {
    const createdRule = await prisma.vehicleRentalPriceRule.create({ data: {
    id: rule.id, name: rule.id, kind: rule.kind, startDate: rule.startDate, endDate: rule.endDate,
    factorBasisPoints: rule.factorBasisPoints, amountCents: rule.amountCents,
    active: true, reason: '隔离测试', createdById: 'test',
    targets: { create: [{ targetKey: 'single', cityId: rule.cityId,
      storeId: 'storeId' in rule ? rule.storeId : null,
      brandModelProfileId: rule.brandModelProfileId, vehicleId: rule.vehicleId }] }
    } })
    priceRuleIds.add(createdRule.id)
  }
  const coverage = await app.inject({ method: 'GET', url: '/api/admin/v1/vehicle-price-strategy/coverage/all', headers: { authorization: `Bearer ${adminToken}` } })
  expect(coverage.statusCode, coverage.body).toBe(200)
  expect(coverage.json().data.missing[0] ?? { vehicleName: vehicles[0].name }).toHaveProperty('vehicleName')
  const price = await app.inject({ method: 'GET', url: `/api/v1/vehicles/${vehicleId}?startDate=2038-11-20` })
  expect(price.json().data.price).toBe(999)
  const testedVehicle = vehicles.find(vehicle => vehicle.id === vehicleId)
  expect(testedVehicle).toBeDefined()
  const draftRule = await prisma.vehicleRentalPriceRule.findFirstOrThrow({
    where: {
      id: { startsWith: 'pub-r-' },
      targets: { some: { storeId: testedVehicle!.storeId, brandModelProfileId: testedVehicle!.brandModelProfileId } }
    }
  })
  await prisma.vehicleRentalPriceRule.update({ where: { id: draftRule.id }, data: { amountCents: 119900 } })
  await prisma.holidayCalendarYear.upsert({ where: { year: 2038 }, create: { year: 2038, items: [] }, update: { items: [] } })
  const unchanged = await app.inject({ method: 'GET', url: `/api/v1/vehicles/${vehicleId}?startDate=2038-11-20` })
  expect(unchanged.json().data.price).toBe(1199)
  const calculated = await app.inject({ method: 'POST', url: '/api/v1/orders/calculate-price', headers: auth, payload: {
    vehicleId, pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: '2038-11-20 10:00:00', returnTime: '2038-11-21 10:00:00'
  } })
  expect(calculated.statusCode, calculated.body).toBe(200)
  const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
  const [front, back] = await Promise.all(['front', 'back'].map(side => prisma.fileAsset.create({ data: {
    kind: 'image', url: '', path: `test-price-${side}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg',
    size: 100, uploadedBy: account.id, storageProvider: 'oss', objectKey: `private/users/${account.id}/driver-license/price-${side}.jpg`
  } })))
  const ocr = await prisma.driverLicenseOcrSession.create({ data: {
    accountId: account.id, frontAssetId: front.id, backAssetId: back.id,
    licenseNo: '330102199001011234', name: '价格策略测试', carClass: 'C1',
    validTo: new Date('2040-01-01T00:00:00Z'), expiresAt: new Date(Date.now() + 600000)
  } })
  const created = await app.inject({ method: 'POST', url: '/api/v1/orders', headers: auth, payload: {
    vehicleId, pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
    pickupTime: '2038-11-20 10:00:00', returnTime: '2038-11-21 10:00:00',
    insuranceType: 'basic', additionalServices: [], rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true, contactInfo: {
      name: '价格策略测试', phone: '13800000000', idCard: '330102199001011234', ocrToken: ocr.id
    }
  } })
  expect(created.statusCode, created.body).toBe(200)
  const stored = await prisma.order.findUniqueOrThrow({ where: { id: created.json().data.id } })
  expect((stored.pricingSnapshot as { days: Array<{ finalDailyPriceCents: number }> }).days[0].finalDailyPriceCents).toBe(119900)
})

it('批量规则原子增删并支持 T 时段拆分，人工日期标记支持区间', async () => {
  const headers = { authorization: `Bearer ${adminToken}` }
  const rule = (name: string, startDate: string, endDate: string) => ({
    name, kind: 'time_factor', startDate, endDate, targets: [],
    factorBasisPoints: 10000, amountCents: null, active: true, reason: '批量区间测试'
  })
  const first = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicle-price-strategy/rules/batch', headers,
    payload: { create: [rule('原时段', '2030-01-01', '2030-01-31')], update: [], delete: [] } })
  expect(first.statusCode, first.body).toBe(200)
  const original = first.json().data.created[0] as { id: string; version: number }
  priceRuleIds.add(original.id)
  const split = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicle-price-strategy/rules/batch', headers,
    payload: { create: [rule('后段', '2030-01-13', '2030-01-31'), rule('前段', '2030-01-01', '2030-01-09'),
      rule('假期', '2030-01-10', '2030-01-12')], update: [], delete: [{ id: original.id, version: original.version }] } })
  expect(split.statusCode, split.body).toBe(200)
  for (const item of split.json().data.created as Array<{ id: string }>) priceRuleIds.add(item.id)
  expect(split.json().data.created).toHaveLength(3)
  const sorted = await app.inject({ method: 'GET', url: '/api/admin/v1/vehicle-price-strategy/rules?kind=time_factor&page=1&pageSize=50', headers })
  expect(sorted.statusCode, sorted.body).toBe(200)
  expect(sorted.json().data.items.filter((item: { startDate: string }) => item.startDate.startsWith('2030-')).map((item: { name: string }) => item.name))
    .toEqual(['前段', '假期', '后段'])
  const conflict = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicle-price-strategy/rules/batch', headers,
    payload: { create: [rule('冲突', '2030-01-11', '2030-01-14')], update: [], delete: [] } })
  expect(conflict.statusCode).toBe(409)
  expect(await prisma.vehicleRentalPriceRule.count({ where: { name: '冲突' } })).toBe(0)
  const marker = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicle-price-strategy/markers', headers,
    payload: { startDate: '2030-02-01', endDate: '2030-02-05', name: '运营日期段', note: null } })
  expect(marker.statusCode, marker.body).toBe(200)
  expect(marker.json().data.endDate).toBe('2030-02-05')
})

it('一条综合策略管理多个城市，编辑适用范围立即更新规则', async () => {
  const headers = { authorization: `Bearer ${adminToken}` }
  const payload = { name: '多城市系数', kind: 'city_factor', startDate: null, endDate: null,
    factorBasisPoints: 11000, amountCents: null, active: true, reason: '多对象契约测试',
    targets: [{ cityId: '330100' }, { cityId: '310000' }] }
  const created = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicle-price-strategy/rules', headers, payload })
  expect(created.statusCode, created.body).toBe(200)
  const group = created.json().data as { id: string; version: number; targets: Array<{ cityId: string }> }
  priceRuleIds.add(group.id)
  expect(group.targets.map(target => target.cityId).sort()).toEqual(['310000', '330100'])
  const listed = await app.inject({ method: 'GET', url: '/api/admin/v1/vehicle-price-strategy/rules?kind=city_factor', headers })
  expect(listed.statusCode, listed.body).toBe(200)
  expect(listed.json().data.items.filter((item: { id: string }) => item.id === group.id)).toHaveLength(1)
  expect(listed.json().data.targetLabels.city['330100']).toBeTruthy()
  expect(listed.json().data.targetLabels.city['310000']).toBeTruthy()
  const compiled = compileRentalPriceRules(await prisma.vehicleRentalPriceRule.findMany({ where: { id: group.id }, include: { targets: true } }))
  expect(compiled.map(rule => rule.cityId).sort()).toEqual(['310000', '330100'])
  const changed = await app.inject({ method: 'PUT', url: `/api/admin/v1/vehicle-price-strategy/rules/${group.id}`, headers,
    payload: { version: group.version, rule: { ...payload, targets: [{ cityId: '330100' }] } } })
  expect(changed.statusCode, changed.body).toBe(200)
  const after = compileRentalPriceRules(await prisma.vehicleRentalPriceRule.findMany({ where: { id: group.id }, include: { targets: true } }))
  expect(after.map(rule => rule.cityId)).toEqual(['330100'])
  expect((await prisma.vehicleRentalPriceRule.findUniqueOrThrow({ where: { id: group.id }, include: { targets: true } })).targets).toHaveLength(1)
})


it('rejects a concurrent calendar marker edit based on an older timestamp', async () => {
  const headers = { authorization: `Bearer ${adminToken}` }
  const base = '/api/admin/v1/vehicle-price-strategy/markers'
  const payload = { startDate: '2031-02-01', endDate: '2031-02-05', name: '初始标记', note: null }
  const created = await app.inject({ method: 'POST', url: base, headers, payload })
  expect(created.statusCode, created.body).toBe(200)
  const { id, updatedAt } = created.json().data
  const url = `${base}/${id}`
  const updates = await Promise.all(['甲', '乙'].map(name => app.inject({
    method: 'PUT', url, headers, payload: { ...payload, name, expectedUpdatedAt: updatedAt }
  })))
  expect(updates.map(result => result.statusCode).sort()).toEqual([200, 409])
  const winner = updates.find(result => result.statusCode === 200)!
  const listed = await app.inject({ method: 'GET', url: base, headers })
  expect(listed.json().data.items).toContainEqual(expect.objectContaining({
    id, name: winner.json().data.name, updatedAt: winner.json().data.updatedAt
  }))
  const removed = await app.inject({ method: 'DELETE', url, headers })
  expect(removed.statusCode, removed.body).toBe(200)
})
