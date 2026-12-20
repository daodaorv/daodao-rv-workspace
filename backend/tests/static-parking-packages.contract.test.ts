import { sellableStaticParkingPlan } from '../src/lib/static-parking-pricing.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'

let app: Awaited<ReturnType<typeof createApp>>
const id = randomUUID()
let adminToken = ''
let customerToken = ''
let planId = ''
let applicationId = ''
let storeId = ''
beforeAll(async () => {
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  adminToken = login.json().data.token
  await prisma.account.create({ data: { id, phone: `test-${id}`, passwordHash: 'unused', paymentPasswordHash: await hashPassword('123456'), nickname: '套餐合同测试', userType: 'customer', roles: ['customer'], balance: 1000000 } })
  customerToken = await issueTestCustomerToken(app, id)
  const template = await prisma.store.findFirstOrThrow()
  storeId = `parking-store-${id}`
  await prisma.store.create({ data: { id: storeId, cityId: template.cityId, name: '套餐测试交付门店', address: '测试地址', phone: '13800000000', latitude: 31, longitude: 121, businessHours: '全天', images: [], facilities: [], services: [], staticParkingIndoor: true } })
})
afterAll(async () => {
  await prisma.walletTransaction.deleteMany({ where: { accountId: id } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId: id } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId: id } })
  await prisma.staticParkingApplication.deleteMany({ where: { accountId: id } })
  if (planId) await prisma.staticParkingPlan.delete({ where: { id: planId } })
  if (storeId) await prisma.store.delete({ where: { id: storeId } })
  await prisma.account.deleteMany({ where: { id } })
  await app.close()
})
const headers = (token: string) => ({ authorization: `Bearer ${token}` })
it('rejects free text and broad legacy types without creating a package', async () => {
  const name = `invalid-type-${id}`
  for (const vehicleType of ['motorhome', '皮卡', '任意车型', '']) {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: {
      name, vehicleType, parkingType: 'indoor', months: 1, packageFee: 10000, active: true, benefits: []
    } })
    expect(response.statusCode).toBe(400)
  }
  expect(await prisma.staticParkingPlan.count({ where: { name } })).toBe(0)
})
it('requires one explicit integer package price and rejects legacy price inputs', async () => {
  const name = `price-contract-${id}`
  const missingPackageFee = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: {
    name, vehicleType: 'motorhome_c', parkingType: 'indoor', months: 1, active: true, benefits: []
  } })
  expect(missingPackageFee.statusCode).toBe(400)
  const legacyPrice = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: {
    name, vehicleType: 'motorhome_c', parkingType: 'indoor', months: 1, baseMonthlyFee: 10000, periodDiscountBps: 9000, active: true, benefits: []
  } })
  expect(legacyPrice.statusCode).toBe(400)
  const mixedPrice = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: {
    name, vehicleType: 'motorhome_c', parkingType: 'indoor', months: 1, packageFee: 10000, baseMonthlyFee: 9000, active: true, benefits: []
  } })
  expect(mixedPrice.statusCode).toBe(400)
})
it('sells configured monthly prices and rejects invalid prices, periods and duplicate combinations', async () => {
  const name = `duplicate-contract-${id}`
  const body = { name, parkingType: 'outdoor', vehicleType: 'motorhome_c', months: 1, packageFee: 59800, active: true, benefits: [] }
  const save = (payload: object) => app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload })
  for (const packageFee of [0, -1, 2.5]) {
    expect((await save({ ...body, packageFee })).statusCode).toBe(400)
  }
  expect((await save({ ...body, months: 2 })).statusCode).toBe(400)
  const indoor = await save({ ...body, name: `${name}-indoor`, parkingType: 'indoor', packageFee: 87250 })
  expect(indoor.statusCode, indoor.body).toBe(200)
  const indoorId = indoor.json().data.id
  try {
    const plans = () => app.inject({ url: '/api/v1/hosting/static-parking/plans' })
    expect((await plans()).json().data.plans).toContainEqual(expect.objectContaining({ id: indoorId, packageFee: 87250 }))
    expect(sellableStaticParkingPlan.parkingType).toEqual({ in: ['outdoor', 'indoor'] })
    expect((await save({ ...body, parkingType: 'unknown' })).statusCode).toBe(400)
    await prisma.staticParkingPlan.update({ where: { id: indoorId }, data: { packageFee: 100000001 } })
    expect((await plans()).json().data.plans).not.toContainEqual(expect.objectContaining({ id: indoorId }))
    await prisma.staticParkingPlan.update({ where: { id: indoorId }, data: { packageFee: 87250 } })
    const applied = await app.inject({ method: 'POST', url: '/api/v1/hosting/static-parking/apply', headers: headers(customerToken), payload: {
      planId: indoorId, storeId, ownerName: '测试车主', contactPhone: '13800000000', licensePlate: '测A12345', vehicleName: '测试房车'
    } })
    expect(applied.statusCode, applied.body).toBe(200)
    expect(applied.json().data).toMatchObject({ months: 1, totalFee: 87250 })
  } finally {
    await prisma.staticParkingApplication.deleteMany({ where: { planId: indoorId, accountId: id } })
    await prisma.staticParkingPlan.delete({ where: { id: indoorId } })
  }
  expect((await save({ ...body, packageFee: 59799 })).statusCode).toBe(200)
  const duplicate = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: { ...body, name: `${name}-again` } })
  expect(duplicate.statusCode).toBe(409)
  const created = await prisma.staticParkingPlan.findFirstOrThrow({ where: { name } })
  await prisma.staticParkingPlan.delete({ where: { id: created.id } })
})
it('configures packages, snapshots price, requires review and debits exactly once', async () => {
  const body = { name: '测试季度套餐', parkingType: 'indoor', vehicleType: 'motorhome_c', months: 3, packageFee: 250000, active: true, benefits: ['电瓶养护'] }
  const forbidden = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(customerToken), payload: body })
  expect(forbidden.statusCode).toBe(403)
  const created = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: body })
  expect(created.statusCode).toBe(200)
  planId = created.json().data.id
  const visible = await app.inject({ method: 'GET', url: '/api/v1/hosting/static-parking/plans' })
  expect(visible.json().data.plans).toEqual(expect.arrayContaining([expect.objectContaining({ id: planId, months: 3, vehicleType: body.vehicleType })]))
  const delivery = { storeId, ownerName: '测试车主', contactPhone: '13800000000', licensePlate: '测A12345', vehicleName: '测试房车' }
  const applied = await app.inject({ method: 'POST', url: '/api/v1/hosting/static-parking/apply', headers: headers(customerToken), payload: { planId, ...delivery, totalFee: 1, months: 12 } })
  expect(applied.statusCode).toBe(200)
  applicationId = applied.json().data.id
  expect(applied.json().data).toMatchObject({ months: 3, totalFee: 250000 })
  const changedDimensions = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: headers(adminToken), payload: {
    ...body, id: planId, parkingType: 'outdoor'
  } })
  expect(changedDimensions.statusCode).toBe(409)
  expect((await prisma.staticParkingPlan.findUniqueOrThrow({ where: { id: planId } })).parkingType).toBe('indoor')
  const applications = await app.inject({ method: 'GET', url: '/api/v1/hosting/static-parking/applications?page=1&pageSize=1', headers: headers(customerToken) })
  expect(applications.statusCode).toBe(200)
  expect(applications.json().data).toMatchObject({ applications: [expect.objectContaining({ id: applicationId })], pagination: { current: 1, pageSize: 1, total: 1, pages: 1 } })
  const pay = () => app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/pay`, headers: headers(customerToken), payload: { method: 'balance', paymentPassword: '123456' } })
  expect((await pay()).statusCode).toBe(409)
  await prisma.staticParkingPlan.update({ where: { id: planId }, data: { packageFee: 300000 } })
  const reviewed = await app.inject({ method: 'POST', url: `/api/admin/v1/hosting/static-parking/${applicationId}/review`, headers: headers(adminToken), payload: { decision: 'APPROVED' } })
  expect(reviewed.statusCode).toBe(200)
  const other = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/pay`, headers: headers(adminToken), payload: { method: 'wechat' } })
  expect(other.statusCode).toBe(404)
  expect((await pay()).statusCode).toBe(200)
  expect((await pay()).statusCode).toBe(200)
  const refund = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/refund`,
    headers: { ...headers(customerToken), 'idempotency-key': `wallet-refund-${id}` }, payload: { amount: 100, reason: '停放退款核验' } })
  expect(refund.statusCode, refund.body).toBe(409)
  expect(await prisma.staticParkingRefund.count({ where: { applicationId } })).toBe(0)
  await prisma.staticParkingPlan.update({ where: { id: planId }, data: { packageFee: 330000 } })
  const renewalHeaders = { ...headers(customerToken), 'idempotency-key': `renew-${id}` }
  const balanceBeforeStaleConfirmation = (await prisma.account.findUniqueOrThrow({ where: { id } })).balance
  const renewalsBeforeStaleConfirmation = await prisma.staticParkingRenewal.count({ where: { applicationId } })
  const paymentsBeforeStaleConfirmation = await prisma.staticParkingPayment.count({ where: { applicationId } })
  const staleConfirmation = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 3, confirmedAmount: 329999 } })
  expect(staleConfirmation.statusCode).toBe(409)
  expect((await prisma.account.findUniqueOrThrow({ where: { id } })).balance).toBe(balanceBeforeStaleConfirmation)
  expect(await prisma.staticParkingRenewal.count({ where: { applicationId } })).toBe(renewalsBeforeStaleConfirmation)
  expect(await prisma.staticParkingPayment.count({ where: { applicationId } })).toBe(paymentsBeforeStaleConfirmation)
  const staleChannelConfirmation = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: { ...headers(customerToken), 'idempotency-key': `renew-channel-stale-${id}` }, payload: { method: 'wechat', months: 3, confirmedAmount: 329999 } })
  expect(staleChannelConfirmation.statusCode).toBe(409)
  expect(await prisma.staticParkingRenewal.count({ where: { applicationId } })).toBe(renewalsBeforeStaleConfirmation)
  expect(await prisma.businessOnlinePayment.count({ where: { accountId: id, businessType: 'static_parking_renewal' } })).toBe(0)
  const renewal = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 3, confirmedAmount: 330000 } })
  expect(renewal.statusCode).toBe(200)
  expect(renewal.json().data).toMatchObject({ months: 3, amount: 330000, status: 'PAID' })
  const replay = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 3, confirmedAmount: 330000 } })
  expect(replay.statusCode).toBe(200)
  expect(replay.json().data.id).toBe(renewal.json().data.id)
  const mismatchedAmountReplay = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 3, confirmedAmount: 330001 } })
  expect(mismatchedAmountReplay.statusCode).toBe(409)
  const channelReplay = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'wechat', months: 3, confirmedAmount: 330000 } })
  expect(channelReplay.statusCode).toBe(200)
  expect(channelReplay.json().data.id).toBe(renewal.json().data.id)
  const wrongPeriodReplay = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: renewalHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 1, confirmedAmount: 330000 } })
  expect(wrongPeriodReplay.statusCode).toBe(409)
  const concurrentHeaders = { ...headers(customerToken), 'idempotency-key': `renew-concurrent-${id}` }
  const concurrent = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: concurrentHeaders, payload: { method: 'balance', paymentPassword: '123456', months: 3, confirmedAmount: 330000 } })))
  expect(concurrent.map(result => result.statusCode)).toEqual([200, 200])
  expect(concurrent[0].json().data.id).toBe(concurrent[1].json().data.id)
  const missingPlan = await app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${applicationId}/renew`, headers: { ...headers(customerToken), 'idempotency-key': `renew-missing-${id}` }, payload: { method: 'balance', paymentPassword: '123456', months: 12, confirmedAmount: 120000 } })
  expect(missingPlan.statusCode).toBe(409)
  expect((await prisma.account.findUniqueOrThrow({ where: { id } })).balance).toBe(90000)
  expect(await prisma.staticParkingPayment.count({ where: { applicationId } })).toBe(3)
  expect(await prisma.walletTransaction.count({ where: { accountId: id } })).toBe(3)
  const callback = await app.inject({ method: 'POST', url: '/api/v1/hosting/static-parking/payments/fake/callback' })
  expect(callback.statusCode).toBe(403)
  await prisma.staticParkingPlan.update({ where: { id: planId }, data: { active: false } })
  expect((await app.inject({ method: 'POST', url: '/api/v1/hosting/static-parking/apply', headers: headers(customerToken), payload: { planId, ...delivery } })).statusCode).toBe(404)
})

it('isolates the custody catalog and freezes selected prices on application and renewal', async () => {
  const base = '/api/v1/hosting/static-parking'
  const category = { businessLine: 'static_parking', feeType: 'static_parking_custody', pricingUnit: 'per_order' }
  const configure = (data: object) => app.inject({
    method: 'POST', url: '/api/admin/v1/value-fees', headers: headers(adminToken),
    payload: { ...category, code: `custody-${id}`, name: '测试保管选项', priceCents: 1200, ...data }
  })
  expect((await configure({ businessLine: 'hosting' })).statusCode).toBe(400)
  expect((await configure({ required: true })).statusCode).toBe(400)
  const published = await configure({})
  expect(published.statusCode, published.body).toBe(200)
  const fees = await Promise.all([
    prisma.valueFee.findUniqueOrThrow({ where: { id: published.json().data.id } }),
    prisma.valueFee.create({ data: { ...category, code: `inactive-custody-${id}`, name: '测试已下架选项', priceCents: 1200, status: 'inactive' } }),
    prisma.valueFee.create({ data: { ...category, businessLine: 'hosting', code: `other-custody-${id}`, name: '测试其他类目选项', priceCents: 1200 } })
  ])
  const plan = await prisma.staticParkingPlan.create({ data: {
    id: `custody-plan-${id}`, code: `custody-plan-${id}`, name: '测试保管增值季度套餐', parkingType: 'indoor', vehicleType: 'motorhome_b', months: 3, packageFee: 182000, active: true, benefits: []
  } })
  try {
    const catalog = await app.inject({ url: `${base}/addons` })
    expect(catalog.statusCode).toBe(200)
    expect(catalog.json().data.items.map((item: { id: string }) => item.id)).toContain(fees[0].id)
    for (const fee of fees.slice(1)) {
      expect(catalog.json().data.items.map((item: { id: string }) => item.id)).not.toContain(fee.id)
    }
    const selections = (fee: typeof fees[number]) => [{ feeId: fee.id, version: fee.version }]
    const apply = (feeSelections: ReturnType<typeof selections>, confirmedAmount: number) => app.inject({
      method: 'POST', url: `${base}/apply`, headers: headers(customerToken),
      payload: { planId: plan.id, storeId, ownerName: '测试车主', contactPhone: '13800000000', licensePlate: '测A54321',
        vehicleName: '测试房车', feeSelections, confirmedAmount }
    })
    for (const fee of fees.slice(1)) expect((await apply(selections(fee), plan.packageFee + 1200)).statusCode).toBe(409)
    expect((await apply(selections(fees[0]), plan.packageFee)).statusCode).toBe(409)
    const created = await apply(selections(fees[0]), plan.packageFee + 1200)
    expect(created.statusCode, created.body).toBe(200)
    expect(created.json().data).toMatchObject({ totalFee: plan.packageFee + 1200, feeSnapshot: {
      packageFee: plan.packageFee, items: [expect.objectContaining({ feeId: fees[0].id, amountCents: 1200 })]
    } })
    const newFee = await prisma.valueFee.update({ where: { id: fees[0].id }, data: { version: { increment: 1 }, priceCents: 1500 } })
    expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: created.json().data.id } })).totalFee).toBe(plan.packageFee + 1200)
    expect((await apply(selections(fees[0]), plan.packageFee + 1200)).statusCode).toBe(409)
    const paidApplicationId = created.json().data.id
    await prisma.staticParkingApplication.update({
      where: { id: paidApplicationId }, data: { status: 'ACTIVE', paymentStatus: 'PAID' }
    })
    const renew = (feeSelections: ReturnType<typeof selections>) => app.inject({
      method: 'POST', url: `${base}/${paidApplicationId}/renew`,
      headers: { ...headers(customerToken), 'idempotency-key': `addons-${id}` },
      payload: { months: 3, method: 'balance', paymentPassword: '123456', confirmedAmount: plan.packageFee + 1500, feeSelections }
    })
    await prisma.account.update({ where: { id }, data: { balance: { increment: 1000000 } } })
    const paid = await renew(selections(newFee))
    expect(paid.statusCode, paid.body).toBe(200)
    expect(paid.json().data).toMatchObject({ status: 'PAID', amount: plan.packageFee + 1500, feeSnapshot: {
      packageFee: plan.packageFee, items: [expect.objectContaining({ feeId: newFee.id, version: newFee.version, amountCents: 1500 })]
    } })
    expect((await renew(selections(newFee))).json().data.id).toBe(paid.json().data.id)
    expect((await renew(selections(fees[0]))).statusCode).toBe(409)
  } finally {
    await prisma.staticParkingApplication.deleteMany({ where: { planId: plan.id, accountId: id } })
    await prisma.staticParkingPlan.delete({ where: { id: plan.id } })
    await prisma.valueFee.deleteMany({ where: { id: { in: fees.map(fee => fee.id) } } })
  }
})
