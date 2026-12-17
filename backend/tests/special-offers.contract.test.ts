import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as offers from '../src/services/special-offer-service.js'
import * as terms from '../src/services/special-offer-terms.js'
import * as driving from '../src/services/driving-route-distance.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { settleOnlinePayment } from '../src/services/online-payment-service.js'
import { cancelExpiredRentalOrders } from '../src/services/order-timeout-worker.js'

let app: Awaited<ReturnType<typeof createApp>>
let accessToken = ''
let customerAccountId = ''
let adminToken = ''
const priceRuleIds = ['special-offer-contract-replacement', 'special-offer-contract-vehicle']
async function createOcrToken(name = '张三', accountId = customerAccountId) {
  const ids = await Promise.all(['front', 'back'].map(async side => (await prisma.fileAsset.create({ data: { kind: 'image', url: `https://example.com/${side}.jpg`, path: `${side}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 100, uploadedBy: accountId, storageProvider: 'oss', objectKey: `private/users/${accountId}/driver-license/${side}.jpg` } })).id))
  const session = await prisma.driverLicenseOcrSession.create({ data: { accountId, frontAssetId: ids[0]!, backAssetId: ids[1]!, licenseNo: '330102199001011234', name, carClass: 'C1', validTo: new Date('2030-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}

const SPECIAL_OFFER_COUPON_ID = 'coupon_special_offer_contract_50'

async function login(phone = '13800000000') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function cleanupSpecialOfferOrders(accountId: string) {
  const orders = await prisma.order.findMany({
    where: {
      accountId,
      specialOfferId: { not: null }
    },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)

  await prisma.orderCancellationSettlement.deleteMany({ where: { orderId: { in: orderIds } } })

  await prisma.orderStatusLog.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })

  await prisma.vehicleLock.deleteMany({
    where: {
      orderNo: {
        in: orderNos
      }
    }
  })

  await prisma.order.deleteMany({
    where: {
      id: {
        in: orderIds
      }
    }
  })
}

async function resetSpecialOfferCoupon(accountId: string) {
  await prisma.userCoupon.deleteMany({
    where: {
      OR: [{ couponId: SPECIAL_OFFER_COUPON_ID }, { accountId, couponId: SPECIAL_OFFER_COUPON_ID }]
    }
  })
  await prisma.coupon.deleteMany({ where: { id: SPECIAL_OFFER_COUPON_ID } })

  await prisma.coupon.create({
    data: {
      id: SPECIAL_OFFER_COUPON_ID,
      name: '特惠套餐满1000减50券',
      type: 'discount',
      amount: 50_00,
      minAmount: 1000_00,
      scope: '适用于特惠套餐订单',
      description: '特惠套餐订单满1000元可减50元。',
      stackRule: '不可叠加',
      specialLimit: '',
      price: 0,
      stock: 20,
      limitPerUser: 1,
      claimedCount: 1,
      validFrom: new Date('2026-05-01T00:00:00.000Z'),
      validTo: new Date('2030-12-31T23:59:59.000Z'),
      badge: '特惠',
      isNew: true,
      isVip: false,
      isHot: true,
      categoryCode: 'discount',
      categoryName: '满减券',
      applicableProducts: ['special-offer'],
      status: 'active'
    }
  })

  await prisma.userCoupon.create({
    data: {
      accountId,
      couponId: SPECIAL_OFFER_COUPON_ID,
      status: 'available',
      claimedAt: new Date('2028-05-02T09:00:00.000Z')
    }
  })
}

async function resetCustomerRisk(accountId: string) {
  await prisma.account.update({
    where: { id: accountId },
    data: {
      status: 'active',
    }
  })
}

async function cleanupTestAccountByPhone(phone: string) {
  const account = await prisma.account.findUnique({
    where: { phone },
    select: { id: true }
  })

  if (!account) {
    return
  }

  await cleanupSpecialOfferOrders(account.id)
  await prisma.session.deleteMany({ where: { accountId: account.id } })
  await prisma.userCoupon.deleteMany({ where: { accountId: account.id } })
  await prisma.account.delete({ where: { id: account.id } })
}

async function registerTestCustomer(phone: string) {
  await cleanupTestAccountByPhone(phone)

  const codeResponse = await app.inject({ method: 'POST', url: '/api/v1/auth/send-code', payload: { phone, type: 'register' } })
  const code = codeResponse.json().data.code

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      code,
      password: 'Passw0rd!',
      nickname: `特惠测试用户${phone.slice(-4)}`
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      token: expect.any(String)
    }
  })

  const account = await prisma.account.findUniqueOrThrow({
    where: { phone },
    select: { id: true }
  })

  return {
    accountId: account.id,
    token: response.json().data.token as string
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
  if (!vehicle.brandModelProfileId) throw new Error('special offer fixture requires a brand model')
  const priceRule = { active: true, reason: '特惠订单契约测试', createdById: 'test', startDate: '2028-05-20', endDate: '2028-05-31' }
  await prisma.vehicleRentalPriceRule.create({ data: {
    ...priceRule, id: priceRuleIds[0], name: '特惠测试门店替换价', kind: 'replacement', amountCents: 50000,
    targets: { create: [
      { targetKey: priceRuleIds[0], storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId },
      { targetKey: 'offer-sh-replacement', storeId: 'store_sh_001', brandModelProfileId: 'seed-brand-price-2' }
    ] }
  } })
  await prisma.vehicleRentalPriceRule.create({ data: {
    ...priceRule, id: priceRuleIds[1], name: '特惠测试车辆差额', kind: 'vehicle_add', amountCents: 0,
    targets: { create: [
      { targetKey: priceRuleIds[1], vehicleId: vehicle.id },
      { targetKey: 'offer-sh-vehicle', vehicleId: 'vehicle_002' }
    ] }
  } })
  accessToken = await login()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupSpecialOfferOrders(customerAccountId)
  await resetSpecialOfferCoupon(customerAccountId)
  await resetCustomerRisk(customerAccountId)
})

afterAll(async () => {
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: priceRuleIds } } })
  await cleanupSpecialOfferOrders(customerAccountId)
  await resetCustomerRisk(customerAccountId)
  await prisma.userCoupon.deleteMany({ where: { couponId: SPECIAL_OFFER_COUPON_ID } })
  await prisma.coupon.deleteMany({ where: { id: SPECIAL_OFFER_COUPON_ID } })
  await app.close()
})

async function prepareSubmission(returnStoreId = 'store_hz_002', offerId = 'offer_hz_qdh_3d') {
  const headers = { authorization: `Bearer ${accessToken}` }
  const selection = { offerId, returnStoreId, pickupDate: '2028-05-20', pickupTime: '09:00' }
  const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
  expect(quote.statusCode, quote.body).toBe(200)
  const payload = {
    ...selection, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion,
    rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
    contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
  }
  const submit = () => app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload })
  return { payload, submit }
}

describe('special offers contract', () => {
  it('重试首查为空，原单随后占用库存，按本人尝试编号恢复且不重复落单', async () => {
    const { payload, submit } = await prepareSubmission()
    const availability = offers.getPublicSpecialOfferAvailability
    let originalId = ''
    const paused = vi.spyOn(offers, 'getPublicSpecialOfferAvailability').mockImplementationOnce(async (...args) => {
      const original = await submit()
      expect(original.statusCode, original.body).toBe(200)
      originalId = original.json().data.orderId
      const sold = await availability(...args)
      expect(sold?.available).toBe(false)
      return sold
    })
    try {
      const retry = await submit()
      expect(retry.statusCode, retry.body).toBe(200)
      expect(retry.json().data).toEqual({ orderId: originalId, recovered: true })
      expect(await prisma.order.count({ where: { accountId: customerAccountId, specialOfferAttemptId: payload.attemptId } })).toBe(1)
      const original = await prisma.order.findUniqueOrThrow({ where: { id: originalId } })
      expect(await prisma.vehicleLock.count({ where: { orderNo: original.orderNo } })).toBe(1)
    } finally { paused.mockRestore() }
  })

  it('报价携带实际计价车辆，换绑后旧版本不能创建另一辆车的订单', async () => {
    const { payload, submit } = await prepareSubmission()
    const where = { id: payload.offerId }
    const original = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price',
      headers: { authorization: 'Bearer ' + accessToken }, payload })
    expect(quote.json().data.vehicleId).toBe(original.vehicleId)
    const other = await prisma.specialOfferProduct.findFirstOrThrow({ where: { vehicleId: { not: original.vehicleId } } })
    try {
      await prisma.specialOfferProduct.update({ where, data: { vehicleId: other.vehicleId } })
      const changedQuote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price',
        headers: { authorization: 'Bearer ' + accessToken }, payload: { ...payload, expectedVehicleId: original.vehicleId } })
      expect(changedQuote.statusCode, changedQuote.body).toBe(409)
      expect(changedQuote.json().data.reason).toBe('vehicle_changed')
      const availability = await app.inject({ url: `/api/v1/special-offers/${payload.offerId}/availability?pickupDate=${payload.pickupDate}` })
      expect(availability.json().data.vehicleId).toBe(other.vehicleId)
      const result = await submit()
      expect(result.statusCode, result.body).toBe(409)
      expect(await prisma.order.count({ where: { accountId: customerAccountId, specialOfferAttemptId: payload.attemptId } })).toBe(0)
    } finally { await prisma.specialOfferProduct.update({ where, data: { vehicleId: original.vehicleId, updatedAt: original.updatedAt } }) }
  })

  it('同一账户并发用同一尝试编号提交不同车辆，仅成功方消耗识别结果', async () => {
    const binding = { offerId: 'offer_sh_hz_4d', storeId: 'store_sh_001' }
    await prisma.specialOfferReturnStore.create({ data: binding })
    try {
      const first = await prepareSubmission()
      const second = await prepareSubmission(binding.storeId, binding.offerId)
      second.payload.attemptId = first.payload.attemptId
      const requests = [first, second]
      const results = await Promise.all(requests.map(request => request.submit()))
      expect(results.map(result => result.statusCode).sort(), results.map(r => r.body).join('\n')).toEqual([200, 409])
      const rejected = results.findIndex(result => result.statusCode === 409)
      expect(results[rejected]!.json().message).toContain('本次提交已生成订单')
      const tokens = requests.map(request => request.payload.contactInfo.ocrToken)
      expect(await prisma.driverLicenseOcrSession.findMany({ where: { id: { in: tokens } }, select: { id: true } })).toEqual([{ id: tokens[rejected] }])
      expect(await prisma.order.count({ where: { accountId: customerAccountId, specialOfferAttemptId: first.payload.attemptId } })).toBe(1)
    } finally { await prisma.specialOfferReturnStore.deleteMany({ where: binding }) }
  })

  it('并发重试同一提交只创建一单，尝试编号只允许本人查询', async () => {
    const { payload, submit } = await prepareSubmission()
    const lookup = async (id: string, token = accessToken) => {
      const result = await app.inject({ url: '/api/v1/special-offers/orders/attempts/' + id, headers: { authorization: 'Bearer ' + token } })
      expect(result.statusCode, result.body).toBe(200)
      return result.json().data.orderId
    }
    const responses = await Promise.all([submit(), submit()])
    expect(responses.map(result => result.statusCode)).toEqual([200, 200])
    expect(responses.filter(result => result.json().data.recovered)).toHaveLength(1)
    const orderId = responses.find(result => result.statusCode === 200)!.json().data.orderId
    expect(await lookup(payload.attemptId)).toBe(orderId)
    expect(await lookup(crypto.randomUUID())).toBeNull()
    expect(await lookup(payload.attemptId, adminToken)).toBeNull()
    expect(await prisma.order.count({ where: { accountId: customerAccountId, specialOfferAttemptId: payload.attemptId } })).toBe(1)
    expect((await submit()).json().data).toEqual({ orderId, recovered: true })
  })

  it('同城还车店坐标在试算后变更使原报价失效', async () => {
    const { payload, submit } = await prepareSubmission()
    const where = { id: payload.returnStoreId }
    const original = await prisma.store.findUniqueOrThrow({ where })
    try {
      await prisma.store.update({ where, data: { latitude: original.latitude + 0.001 } })
      expect((await submit()).statusCode).toBe(409)
    } finally {
      await prisma.store.update({ where, data: { latitude: original.latitude } })
    }
  })

  it('跨市单价在取到路线后、下单事务前变更时拒绝旧报价且不消耗识别凭证', async () => {
    const where = { category: 'store_fee' }
    const original = await prisma.systemConfig.findUnique({ where })
    const store = await prisma.store.findUniqueOrThrow({ where: { id: 'store_sh_001' } })
    const binding = { offerId: 'offer_hz_qdh_3d', storeId: store.id }
    const distance = vi.spyOn(driving, 'resolveDrivingRouteDistanceKm').mockResolvedValue({ distanceKm: 100, provider: 'tencent' })
    const resolve = terms.routeTerms
    const route = vi.spyOn(terms, 'routeTerms')
    try {
      const value = { perKmFeeCents: 100 }
      const config = await prisma.systemConfig.upsert({ where, create: { ...where, value }, update: { value } })
      await prisma.store.update({ where: { id: store.id }, data: { supportsCrossStoreReturn: true } })
      await prisma.specialOfferReturnStore.create({ data: binding })
      const { payload, submit } = await prepareSubmission(store.id)
      route.mockImplementationOnce(async (...args) => {
        const result = await resolve(...args)
        // 同一毫秒内更新时，保证金配置的时间戳无法证明跨市单价相同。
        await prisma.systemConfig.update({ where, data: { value: { perKmFeeCents: 200 }, updatedAt: config.updatedAt } })
        return result
      })
      const response = await submit()
      expect(response.statusCode, response.body).toBe(409)
      expect(response.json().message).toContain('报价已变化')
      expect(await prisma.order.count({ where: { specialOfferAttemptId: payload.attemptId } })).toBe(0)
      expect(await prisma.driverLicenseOcrSession.count({ where: { id: payload.contactInfo.ocrToken } })).toBe(1)
      const retry = await prepareSubmission(store.id)
      const result = await retry.submit()
      expect(result.statusCode, result.body).toBe(200)
      const order = await prisma.order.findUniqueOrThrow({ where: { id: result.json().data.orderId } })
      expect(order.pricingSnapshot).toMatchObject({ specialOffer: { originalRouteFeeCents: 20000, originalRouteFee: { perKmFeeCents: 200 } } })
    } finally {
      route.mockRestore()
      distance.mockRestore()
      await prisma.specialOfferReturnStore.deleteMany({ where: binding })
      await prisma.store.update({ where: { id: store.id }, data: { supportsCrossStoreReturn: store.supportsCrossStoreReturn } })
      if (original) await prisma.systemConfig.update({ where, data: { value: original.value as Record<string, number> } })
      else await prisma.systemConfig.deleteMany({ where })
    }
  })

  it('车型基础价为零时按门店替代价估价和下单，保险仍按封顶天数冻结', async () => {
    const fee = await prisma.valueFee.findUniqueOrThrow({ where: { code: 'rental-insurance-standard' } })
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, include: { brandModelProfile: true } })
    const profile = vehicle.brandModelProfile!
    try {
      await prisma.brandModelProfile.update({ where: { id: profile.id }, data: { rentalBasePriceCents: 0 } })
      const estimate = await app.inject({ method: 'POST', url: '/api/admin/v1/special-offers/estimate',
        headers: { authorization: 'Bearer ' + adminToken }, payload: { vehicleId: vehicle.id, pickupStoreId: vehicle.storeId,
          availableStartDate: '2028-05-20', availableEndDate: '2028-05-20', rentalDays: 3 } })
      expect(estimate.json().data).toMatchObject({ originalPrice: 1500 })
      await prisma.valueFee.update({ where: { id: fee.id }, data: { priceCents: 5000, maxDays: 1 } })
      const input = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00', insuranceType: 'standard' }
      const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` }, payload: input })
      expect(quote.statusCode).toBe(200)
      expect(quote.json().data.insuranceFee).toBe(50)
      const orderPayload = { ...input, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion as string, rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true, contactInfo: { name: '封顶测试', phone: '13800000000', ocrToken: await createOcrToken('封顶测试') } }
      const submit = (payload: typeof orderPayload) => app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers: { authorization: `Bearer ${accessToken}` }, payload })
      expect((await submit({ ...orderPayload, rentalNoticeAccepted: false })).statusCode).toBe(400)
      const stale = await submit({ ...orderPayload, rentalNoticeVersion: 'stale' })
      expect(stale.statusCode).toBe(409)
      expect(stale.json().message).toContain('须知版本已更新')
      const created = await submit(orderPayload)
      expect(created.statusCode, created.body).toBe(200)
      expect(created.json().data.amount.insuranceFee).toBe(50)
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: created.json().data.orderId } })
      expect(stored).toMatchObject({ rentalNoticeVersion: '2026.04.17', rentalNoticeAcceptedById: stored.accountId, rentalNoticeAcceptedAt: expect.any(Date) })
      expect(stored.pricingSnapshot).toMatchObject({ valueFees: { insurance: { maxDays: 1, rentalDays: 3, billableDays: 1, amountCents: 5000 } } })
    } finally {
      await prisma.brandModelProfile.update({ where: { id: profile.id }, data: { rentalBasePriceCents: profile.rentalBasePriceCents } })
      await prisma.valueFee.update({ where: { id: fee.id }, data: { priceCents: fee.priceCents, maxDays: fee.maxDays } })
    }
  })

  it('lists special offers with miniprogram-compatible payload', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers?cityId=330100&page=1&limit=20'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        cities: expect.arrayContaining([{ id: '330100', name: '杭州' }]),
        list: expect.arrayContaining([
          expect.objectContaining({
            id: 'offer_hz_qdh_3d',
            route: {
              from: '杭州',
              to: '杭州'
            },
            packagePrice: 1280,
            originalPrice: null,
            rentalDays: 3,
            totalQuota: 10
          })
        ]),
        pagination: {
          page: 1,
          limit: 20,
          total: expect.any(Number),
          totalPages: expect.any(Number)
        }
      }
    })
  })

  it('returns the persisted display price in yuan and keeps the sale price distinct', async () => {
    const where = { id: 'offer_hz_qdh_3d' }
    const offer = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
    try {
      await prisma.specialOfferProduct.update({ where, data: { originalPriceCents: 165012 } })
      const response = await app.inject({ method: 'GET', url: `/api/v1/special-offers/${offer.id}` })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).toMatchObject({ packagePrice: 1280, originalPrice: 1650.12 })
    } finally {
      await prisma.specialOfferProduct.update({ where, data: { originalPriceCents: offer.originalPriceCents } })
    }
  })

  it('新增出发城市自动进入筛选，同城多店去重，同排序同时间跨页按编号稳定展示', async () => {
    const cityId = 'offer-test-ningbo'
    const storeIds = ['offer-nb-east', 'offer-nb-west']
    const vehicleId = 'offer-nb-car'
    const ids = ['offer-nb-b', 'offer-nb-a']
    await prisma.city.create({ data: { id: cityId, name: '宁波' } })
    try {
      await prisma.store.createMany({ data: storeIds.map(id => ({ id, cityId, name: id, address: '宁波测试店', phone: '000',
        latitude: 29.87, longitude: 121.55, businessHours: '09:00-18:00', images: [], facilities: [], services: [], supportsCrossStoreReturn: true })) })
      await prisma.vehicle.create({ data: { id: vehicleId, storeId: storeIds[0]!, name: '城市筛选测试车', brand: '测试', model: '测试',
        vehicleType: 'motorhome_c', status: 'available', seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel',
        image: '', images: [], features: [], tags: [], businessForms: ['rental'] } })
      for (const id of ids) await prisma.specialOfferProduct.create({ data: {
        id, vehicleId, pickupStoreId: storeIds[0]!, packagePriceCents: 188000, rentalDays: 4, totalQuota: 1,
        availableStartDate: '2028-05-01', availableEndDate: '2028-06-30', sort: 1, createdAt: new Date('2026-12-01T00:00:00Z'),
        returnStores: { create: [...storeIds, 'store_hz_001'].map(storeId => ({ storeId })) }
      } })
      for (const page of [1, 2, 1]) {
        const response = await app.inject({ method: 'GET', url: `/api/v1/special-offers?cityId=${cityId}&page=${page}&limit=1` })
        expect(response.statusCode, response.body).toBe(200)
        const data = response.json().data
        expect(data.cities.filter((city: { id: string }) => city.id === cityId)).toEqual([{ id: cityId, name: '宁波' }])
        expect(data.cities).toContainEqual({ id: '330100', name: '杭州' })
        expect(data.pagination.total).toBe(2)
        expect(data.list).toMatchObject([{ id: ids[2 - page], route: { from: '宁波', to: '宁波、杭州' } }])
      }
    } finally {
      await prisma.specialOfferProduct.deleteMany({ where: { id: { in: ids } } })
      await prisma.vehicle.deleteMany({ where: { id: vehicleId } })
      await prisma.store.deleteMany({ where: { id: { in: storeIds } } })
      await prisma.city.delete({ where: { id: cityId } })
    }
  })

  it('拒绝非营业时间，保留活动余量并按候选还车店分别校验', async () => {
    const url = '/api/v1/special-offers/offer_hz_qdh_3d/availability?pickupDate=2028-05-20&pickupTime='
    const closed = await app.inject({ method: 'GET', url: url + '06:00' })
    expect(closed.json().data).toMatchObject({ available: false, reason: 'pickup_closed', remainingQuota: 10 })
    const where = { id: 'store_hz_002' }
    const { businessHours } = await prisma.store.findUniqueOrThrow({ where })
    try {
      await prisma.store.update({ where, data: { businessHours: '10:00-18:00' } })
      const response = await app.inject({ method: 'GET', url: url + '09:00&returnStoreId=store_hz_002' })
      expect(response.json().data).toMatchObject({ available: false, reason: 'return_closed', returnOptions: expect.arrayContaining([
        expect.objectContaining({ storeId: 'store_hz_001', available: true })
      ]) })
    } finally {
      await prisma.store.update({ where, data: { businessHours } })
    }
  })

  it('returns offer detail and per-date availability', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers/offer_hz_qdh_3d'
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: 'offer_hz_qdh_3d',
        route: {
          from: '杭州',
          to: '杭州'
        },
        vehicle: {
          id: 'vehicle_001',
          images: expect.any(Array),
          specifications: expect.any(Array)
        },
        pickupStore: {
          id: 'store_hz_001',
          name: '杭州西湖门店'
        },
        returnStores: expect.arrayContaining([
          expect.objectContaining({ id: 'store_hz_001', name: '杭州西湖门店' }),
          expect.objectContaining({ id: 'store_hz_002', name: '千岛湖景区门店' })
        ]),
        packageIncludes: expect.any(Array),
        bookingNotices: expect.any(Array),
        cancellationPolicy: expect.any(Array)
      }
    })

    const availabilityResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/special-offers/offer_hz_qdh_3d/availability?pickupDate=2028-05-20'
    })

    expect(availabilityResponse.statusCode).toBe(200)
    expect(availabilityResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        available: true,
        remainingQuota: expect.any(Number),
        message: '该时段可预订'
      }
    })
  })

  it('rejects a stale special-offer quote after the vehicle is taken offline', async () => {
    const offerId = 'offer_hz_qdh_3d'
    const offer = await prisma.specialOfferProduct.findUniqueOrThrow({ where: { id: offerId }, include: { vehicle: true } })
    const headers = { authorization: `Bearer ${accessToken}` }
    const selection = { offerId, returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
    expect(quote.statusCode, quote.body).toBe(200)
    await prisma.vehicle.update({ where: { id: offer.vehicleId }, data: { status: 'offline' } })
    try {
      const result = await app.inject({
        method: 'POST', url: '/api/v1/special-offers/orders', headers,
        payload: {
          ...selection, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion,
          rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
          contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
        }
      })
      expect(result.statusCode, result.body).toBe(404)
      const detail = await app.inject({ method: 'GET', url: `/api/v1/special-offers/${offerId}` })
      expect(detail.statusCode, detail.body).toBe(404)
      expect(await prisma.order.count({ where: { specialOfferId: offerId } })).toBe(0)
    } finally {
      await prisma.vehicle.update({ where: { id: offer.vehicleId }, data: { status: offer.vehicle.status } })
    }
  })

  it('模板发布后旧报价失效，重新确认后锁定条款，后续模板不改原单', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const selection = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const calculate = () => app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
    const template = await prisma.specialOfferTemplate.findFirstOrThrow({ orderBy: { version: 'desc' } })
    const publish = (offset: number) => prisma.specialOfferTemplate.create({ data: {
      version: template.version + offset, announcement: `公告第${offset}版`, turnaroundMinutes: template.turnaroundMinutes,
      packageIncludes: [{ name: '租金', description: '{租期天数}天' }], bookingNotices: ['请按时还车']
    } })
    const contactInfo = { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
    const create = (quoteVersion: string) => app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
      ...selection, attemptId: crypto.randomUUID(), quoteVersion, contactInfo, rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true
    } })
    try {
      const old = await calculate()
      expect(old.statusCode).toBe(200)
      await publish(1)
      expect((await create(old.json().data.quoteVersion)).statusCode).toBe(409)
      const fresh = await calculate()
      const created = await create(fresh.json().data.quoteVersion)
      expect(created.statusCode, created.body).toBe(200)
      await publish(2)
      const order = await prisma.order.findUniqueOrThrow({ where: { id: created.json().data.orderId } })
      expect(order.pricingSnapshot).toMatchObject({ specialOffer: { templateVersion: template.version + 1, announcement: '公告第1版' } })
    } finally {
      await prisma.specialOfferTemplate.deleteMany({ where: { version: { in: [template.version + 1, template.version + 2] } } })
    }
  })

  it('rejects non-candidate stores and binds a confirmed quote to the chosen store', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const payload = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const invalid = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: { ...payload, returnStoreId: 'store_sh_001' } })
    expect(invalid.statusCode).toBe(400)
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload })
    expect(quote.statusCode).toBe(200)
    const order = await app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
      ...payload, returnStoreId: 'store_hz_001', attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion,
      rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
      contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() }
    } })
    expect(order.statusCode).toBe(409)
  })

  it('calculates special-offer price and creates a real order using existing order tables', async () => {
    const priceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-20',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: []
      }
    })

    expect(priceResponse.statusCode).toBe(200)
    expect(priceResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        packageFee: 1280,
        insuranceFee: 240,
        serviceFee: 0,
        discount: 0,
        totalAmount: 1520,
        breakdown: expect.any(Array),
        rentalDays: 3,
        returnTime: expect.any(String)
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        attemptId: crypto.randomUUID(), quoteVersion: priceResponse.json().data.quoteVersion,

        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-20',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: '',
        remarks: '取车前请联系',
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          ocrToken: await createOcrToken()
        }
      }
    })

    expect(createResponse.statusCode, createResponse.body).toBe(200)
    const createPayload = createResponse.json()
    expect(createPayload).toMatchObject({
      code: 0,
      message: '订单创建成功',
      data: {
        orderId: expect.any(String),
        orderNo: expect.stringMatching(/^DD\d{8}[A-Z0-9]{6}$/),
        status: 'pending',
        amount: {
          packageFee: 1280,
          insuranceFee: 240,
          serviceFee: 0,
          discount: 0,
          totalAmount: 1520
        },
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_002',
        pickupTime: expect.any(String),
        returnTime: expect.any(String),
        expireTime: expect.any(String)
      }
    })

    const createdOrderId = createPayload.data.orderId as string
    const createdOrderNo = createPayload.data.orderNo as string

    const persistedOrder = await prisma.order.findUnique({
      where: { id: createdOrderId }
    })

    expect(persistedOrder).toMatchObject({
      orderNo: createdOrderNo,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002',
      status: 'pending',
      specialOfferId: 'offer_hz_qdh_3d',
      paymentDeadline: expect.any(Date),
      pricingSnapshot: expect.objectContaining({
        rentalFeeCents: 128000,
        specialOffer: expect.objectContaining({ offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', originalRouteFeeCents: 0, ordinaryPricingBasis: expect.any(Object) })
      }),
      totalAmount: 152000,
      actualAmount: 152000,
      remarks: '取车前请联系'
    })
    expect(persistedOrder?.commissionFeeSnapshot).toEqual(expect.arrayContaining([
      expect.objectContaining({ feeType: 'rental_fee', amountCents: 128000 }),
      expect.objectContaining({ feeType: 'insurance_fee', amountCents: 24000 }),
    ]))

    const createdLock = await prisma.vehicleLock.findFirst({
      where: {
        orderNo: createdOrderNo,
        releasedAt: null
      }
    })

    expect(createdLock).toMatchObject({
      vehicleId: 'vehicle_001',
      orderNo: createdOrderNo,
      expiresAt: persistedOrder!.paymentDeadline
    })

    const overlapping = await app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    expect(overlapping.statusCode).toBe(409)

    const deadline = persistedOrder!.paymentDeadline!
    await cancelExpiredRentalOrders(prisma, new Date(deadline.getTime() - 1))
    expect(await prisma.order.findUnique({ where: { id: createdOrderId } })).toMatchObject({ status: 'pending' })
    await cancelExpiredRentalOrders(prisma, deadline)
    await cancelExpiredRentalOrders(prisma, deadline)
    expect(await prisma.order.findUnique({ where: { id: createdOrderId } })).toMatchObject({ status: 'cancelled' })
    expect(await prisma.vehicleLock.count({ where: { orderNo: createdOrderNo, releasedAt: null } })).toBe(0)
    expect(await prisma.paymentRefund.count({ where: { orderId: createdOrderId } })).toBe(0)
    const reopened = await app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    expect(reopened.statusCode, reopened.body).toBe(200)

    await prisma.order.update({ where: { id: createdOrderId }, data: { status: 'completed' } })
    const cleaning = await prisma.fulfillmentTask.create({ data: {
      orderId: createdOrderId, taskNo: `${createdOrderNo}-cleaning`, taskType: 'cleaning', status: 'pending'
    } })
    const quoteAfterReturn = () => app.inject({
      method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: `Bearer ${accessToken}` },
      payload: { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-21', pickupTime: '09:00' }
    })
    try {
      expect((await quoteAfterReturn()).statusCode).toBe(409)
      const ordinary = await app.inject({ method: 'POST', url: '/api/v1/orders', headers: { authorization: `Bearer ${accessToken}` }, payload: {
        vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
        pickupTime: '2028-05-20T09:00:00+08:00', returnTime: '2028-05-23T09:00:00+08:00',
        insuranceType: 'basic', rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        contactInfo: { name: '张三', phone: '13800000000', idCard: '330102199001011234', ocrToken: await createOcrToken() }
      } })
      expect(ordinary.statusCode, ordinary.body).toBe(409)
      expect(ordinary.json().message).toContain('尚未完成整备入库')
      await prisma.fulfillmentTask.update({ where: { id: cleaning.id }, data: { status: 'completed' } })
      const ready = await quoteAfterReturn()
      expect(ready.statusCode, ready.body).toBe(200)
    } finally {
      await prisma.fulfillmentTask.delete({ where: { id: cleaning.id } })
    }
  })


  it('最后可取日跨月还车，套餐区间原价与选定租期参考价各自按日期计算', async () => {
    const offerId = 'offer-month-end'
    const vehicleId = 'vehicle_001'
    const pickupStoreId = 'store_hz_001'
    const returnStoreId = pickupStoreId
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } })
    const rule = { active: true, reason: '跨月价格对照', createdById: 'test', startDate: '2028-06-01', endDate: '2028-06-04' }
    const post = (url: string, payload: Record<string, unknown>, token = accessToken) =>
      app.inject({ method: 'POST', url, payload, headers: { authorization: 'Bearer ' + token } })
    const selection = { pickupDate: '2028-05-31', pickupTime: '10:00', returnStoreId }
    try {
      await prisma.specialOfferProduct.create({ data: { id: offerId, vehicleId, pickupStoreId,
        returnStores: { create: [{ storeId: returnStoreId }] }, packagePriceCents: 188000, rentalDays: 4,
        availableStartDate: '2028-05-01', availableEndDate: selection.pickupDate, totalQuota: 1 } })
      const quote = () => post('/api/v1/special-offers/calculate-price', { offerId, ...selection })
      const missing = await quote()
      expect(missing.statusCode).toBe(409)
      expect(missing.json().message).toContain('2028-06-01')
      await prisma.vehicleRentalPriceRule.create({ data: { ...rule, id: 'month-store', name: '六月门店价', kind: 'replacement', amountCents: 60000,
        targets: { create: { targetKey: 'month-store', storeId: pickupStoreId, brandModelProfileId: vehicle.brandModelProfileId } } } })
      await prisma.vehicleRentalPriceRule.create({ data: { ...rule, id: 'month-car', name: '六月车辆差额', kind: 'vehicle_add', amountCents: 10000,
        targets: { create: { targetKey: 'month-car', vehicleId } } } })
      const ordinary = await post('/api/v1/orders/calculate-price', { vehicleId, pickupStoreId, returnStoreId,
        pickupTime: '2028-05-31T10:00:00+08:00', returnTime: '2028-06-04T10:00:00+08:00', insuranceType: 'basic' })
      const estimate = await post('/api/admin/v1/special-offers/estimate', { vehicleId, pickupStoreId,
        availableStartDate: selection.pickupDate, availableEndDate: selection.pickupDate, rentalDays: 4 }, adminToken)
      const special = await quote()
      for (const result of [ordinary, estimate, special]) expect(result.statusCode, result.body).toBe(200)
      expect(ordinary.json().data.rentalFee).toBe(500 + 3 * (600 + 100))
      expect(estimate.json().data).toMatchObject({ averageDailyPrice: 500, originalPrice: 2000 })
      expect(special.json().data).toMatchObject({ packageFee: 1880, ordinaryReferencePrice: 2600,
        rentalDays: 4, returnTime: '2028-06-04T02:00:00.000Z' })
      const expired = await post('/api/v1/special-offers/calculate-price', { ...selection, offerId, pickupDate: '2028-06-01' })
      expect(expired.statusCode).toBe(400)
    } finally {
      await prisma.specialOfferProduct.deleteMany({ where: { id: offerId } })
      await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['month-store', 'month-car'] } } })
    }
  })

  it.each([false, true])('超时关单后原档期重新成交，重复迟到到账仅生成一笔待核查流水，跨账号 %s', async crossAccount => {
    const secondPhone = '13800007891'
    const selection = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-20', pickupTime: '09:00' }
    async function book(token = accessToken, accountId = customerAccountId, phone = '13800000000') {
      const headers = { authorization: `Bearer ${token}` }
      const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
      expect(quote.statusCode, quote.body).toBe(200)
      const created = await app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
        ...selection, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion, rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        contactInfo: { name: '张三', phone, ocrToken: await createOcrToken('张三', accountId) }
      } })
      expect(created.statusCode, created.body).toBe(200)
      return prisma.order.findUniqueOrThrow({ where: { id: created.json().data.orderId } })
    }
    const first = await book()
    const identity = { appId: 'fixture-app', merchantId: 'fixture-merchant', payerId: 'fixture-user' }
    const payment = await prisma.payment.create({ data: {
      orderId: first.id, orderNo: first.orderNo, paymentNo: 'late-' + first.orderNo, paymentMethod: 'wechat',
      amount: first.actualAmount, status: 'failed', paymentParams: { mode: 'online', ...identity }
    } })
    try {
      await cancelExpiredRentalOrders(prisma, first.paymentDeadline!)
      const buyer = crossAccount ? await registerTestCustomer(secondPhone) : { token: accessToken, accountId: customerAccountId }
      const replacement = await book(buyer.token, buyer.accountId, crossAccount ? secondPhone : '13800000000')
      expect(replacement.accountId === first.accountId).toBe(!crossAccount)
      const notice = { ...identity, provider: 'wechat' as const, paymentNo: payment.paymentNo, transactionId: 'tx-' + first.id,
        amount: first.actualAmount, paidAt: new Date(first.paymentDeadline!.getTime() - 1000) }
      await Promise.all([settleOnlinePayment(notice), settleOnlinePayment(notice)])
      expect(await prisma.financialPostingLedger.findMany({ where: { relatedId: payment.id } })).toMatchObject([
        { status: 'pending_review', amount: first.actualAmount, orderId: first.id, accountId: first.accountId }
      ])
      expect(await prisma.paymentRefund.findMany({ where: { paymentId: payment.id } })).toMatchObject([
        { orderId: first.id, amount: first.actualAmount, status: 'pending', commissionableAmount: 0 }
      ])
      expect(await prisma.order.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: 'cancelled' })
      expect(await prisma.order.findUniqueOrThrow({ where: { id: replacement.id } })).toMatchObject({ status: 'pending' })
      expect(await prisma.vehicleLock.findMany({ where: { orderNo: { in: [first.orderNo, replacement.orderNo] }, releasedAt: null } })).toMatchObject([{ orderNo: replacement.orderNo, accountId: buyer.accountId }])
    } finally {
      await prisma.financialPostingLedger.deleteMany({ where: { relatedId: payment.id } })
      await prisma.payment.delete({ where: { id: payment.id } })
      if (crossAccount) await cleanupTestAccountByPhone(secondPhone)
    }
  })

  it('不同日期并发争最后名额，失败方收到售罄原因且不占车', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const where = { id: 'offer_hz_qdh_3d' }
    const { totalQuota } = await prisma.specialOfferProduct.findUniqueOrThrow({ where })
    await prisma.specialOfferProduct.update({ where, data: { totalQuota: 1 } })
    try {
      const payloads = await Promise.all(['2028-05-20', '2028-05-28'].map(async pickupDate => {
        const selection = { offerId: where.id, pickupDate, pickupTime: '09:00', returnStoreId: 'store_hz_001' }
        const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: selection })
        expect(quote.statusCode, quote.body).toBe(200)
        return { ...selection, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion, rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
          contactInfo: { name: '张三', phone: '13800000000', ocrToken: await createOcrToken() } }
      }))
      const results = await Promise.all(payloads.map(payload => app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload })))
      expect(results.map(r => r.statusCode).sort()).toEqual([200, 409])
      expect(results.find(r => r.statusCode === 409)?.json().message).toContain('名额已满')
      const orders = await prisma.order.findMany({ where: { specialOfferId: where.id, accountId: customerAccountId } })
      expect(orders).toHaveLength(1)
      expect(await prisma.vehicleLock.count({ where: { orderNo: orders[0]!.orderNo, releasedAt: null } })).toBe(1)
      expect(await prisma.driverLicenseOcrSession.count({ where: { id: { in: payloads.map(p => p.contactInfo.ocrToken) } } })).toBe(1)
    } finally {
      await prisma.specialOfferProduct.update({ where, data: { totalQuota } })
    }
  })

  it('allows only one overlapping booking when ordinary and special rental submit concurrently', async () => {
    const headers = { authorization: `Bearer ${accessToken}` }
    const specialSelection = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_002', pickupDate: '2028-05-20', pickupTime: '09:00' }
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers, payload: specialSelection })
    expect(quote.statusCode, quote.body).toBe(200)
    const [specialOcr, ordinaryOcr] = await Promise.all([createOcrToken(), createOcrToken()])
    const notice = { rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true }
    const contact = { name: '张三', phone: '13800000000', idCard: '330102199001011234' }
    const ordinaryRemark = '特惠与普通抢订契约用例'
    try {
      const responses = await Promise.all([
        app.inject({ method: 'POST', url: '/api/v1/special-offers/orders', headers, payload: {
          ...notice, ...specialSelection, attemptId: crypto.randomUUID(), quoteVersion: quote.json().data.quoteVersion,
          contactInfo: { ...contact, ocrToken: specialOcr }
        } }),
        app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
          ...notice, vehicleId: 'vehicle_001', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
          pickupTime: '2028-05-20T09:00:00+08:00', returnTime: '2028-05-23T09:00:00+08:00',
          insuranceType: 'basic', remarks: ordinaryRemark, contactInfo: { ...contact, ocrToken: ordinaryOcr }
        } })
      ])
      expect(responses.map(response => response.statusCode).sort(), responses.map(response => response.body).join('\n')).toEqual([200, 409])
      const bookings = await prisma.order.findMany({ where: {
        accountId: customerAccountId,
        vehicleId: 'vehicle_001',
        pickupTime: new Date('2028-05-20T09:00:00+08:00'),
        status: 'pending'
      }, select: { orderNo: true, specialOfferId: true } })
      expect(bookings).toHaveLength(1)
      if (bookings[0]?.specialOfferId) {
        expect(await prisma.vehicleLock.count({ where: { orderNo: bookings[0].orderNo, releasedAt: null } })).toBe(1)
      }
    } finally {
      const ordinaryOrder = await prisma.order.findFirst({ where: { accountId: customerAccountId, remarks: ordinaryRemark } })
      if (ordinaryOrder) {
        await prisma.orderStatusLog.deleteMany({ where: { orderId: ordinaryOrder.id } })
        await prisma.vehicleLock.deleteMany({ where: { orderNo: ordinaryOrder.orderNo } })
        await prisma.order.delete({ where: { id: ordinaryOrder.id } })
      }
    }
  })

  it('applies special-offer coupons in cents and marks the user coupon used after order creation', async () => {
    const priceResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/calculate-price',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID
      }
    })

    expect(priceResponse.statusCode).toBe(200)
    expect(priceResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        packageFee: 1280,
        insuranceFee: 240,
        serviceFee: 0,
        discount: 50,
        originalAmount: 1520,
        totalAmount: 1470,
        coupon: {
          id: SPECIAL_OFFER_COUPON_ID,
          name: '特惠套餐满1000减50券',
          amount: 50
        }
      }
    })

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/special-offers/orders',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        rentalNoticeVersion: '2026.04.17', rentalNoticeAccepted: true,
        attemptId: crypto.randomUUID(), quoteVersion: priceResponse.json().data.quoteVersion,

        offerId: 'offer_hz_qdh_3d',
        returnStoreId: 'store_hz_002',
        pickupDate: '2028-05-21',
        pickupTime: '09:00',
        insuranceType: 'standard',
        selectedServices: [],
        couponCode: SPECIAL_OFFER_COUPON_ID,
        contactInfo: {
          name: '张三',
          phone: '13800000000',
          idCard: '330102199001011234',
          ocrToken: await createOcrToken()
        }
      }
    })

    expect(createResponse.statusCode, createResponse.body).toBe(200)
    const createPayload = createResponse.json()
    expect(createPayload).toMatchObject({
      code: 0,
      message: '订单创建成功',
      data: {
        orderId: expect.any(String),
        amount: {
          packageFee: 1280,
          insuranceFee: 240,
          serviceFee: 0,
          discount: 50,
          originalAmount: 1520,
          totalAmount: 1470
        },
        coupon: {
          id: SPECIAL_OFFER_COUPON_ID,
          name: '特惠套餐满1000减50券',
          amount: 50
        }
      }
    })

    const createdOrderId = createPayload.data.orderId as string
    const createdOrderNo = createPayload.data.orderNo as string
    const persistedOrder = await prisma.order.findUnique({ where: { id: createdOrderId } })
    expect(persistedOrder).toMatchObject({
      couponId: SPECIAL_OFFER_COUPON_ID,
      totalAmount: 152000,
      actualAmount: 147000
    })

    const userCoupon = await prisma.userCoupon.findUnique({
      where: {
        accountId_couponId: {
          accountId: customerAccountId,
          couponId: SPECIAL_OFFER_COUPON_ID
        }
      }
    })
    expect(userCoupon).toMatchObject({
      status: 'used',
      orderId: createdOrderId,
      orderNo: createdOrderNo
    })
    expect(userCoupon?.usedAt).toBeInstanceOf(Date)
  })
})
