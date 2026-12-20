import { issueTestCustomerToken } from './helpers/customer-session.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { hashPassword } from '../src/lib/auth.js'
import { settleUnifiedBusinessPayment } from '../src/services/unified-business-payment-service.js'

const key = randomUUID()
const accountId = `renew-owner-${key}`
const planId = `renew-plan-${key}`
const auth = (token: string) => ({ authorization: `Bearer ${token}`, 'idempotency-key': `renew-${randomUUID()}` })
let app: Awaited<ReturnType<typeof createApp>>
let token = ''

beforeAll(async () => {
  app = await createApp()
  await prisma.account.create({ data: { id: accountId, phone: accountId, passwordHash: 'unused', paymentPasswordHash: await hashPassword('123456'), nickname: '续费生命周期测试', userType: 'customer', roles: ['customer'], balance: 1000000 } })
  token = await issueTestCustomerToken(app, accountId)
  await prisma.staticParkingPlan.create({ data: { id: planId, code: planId, name: '续费月套餐', parkingType: 'indoor', vehicleType: `test-${key}`, months: 1, packageFee: 99800, benefits: [], active: true } })
})

afterAll(async () => {
  await prisma.financialPostingLedger.deleteMany({ where: { accountId } })
  await prisma.businessOnlinePayment.deleteMany({ where: { accountId } })
  await prisma.walletTransaction.deleteMany({ where: { accountId } })
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } })
  await prisma.walletFundingLot.deleteMany({ where: { accountId } })
  await prisma.staticParkingApplication.deleteMany({ where: { accountId } })
  await prisma.staticParkingPlan.delete({ where: { id: planId } })
  await prisma.account.delete({ where: { id: accountId } })
  await app.close()
})

async function application(status: 'APPROVED' | 'ACTIVE', endAt: string) {
  return prisma.staticParkingApplication.create({ data: {
    id: `renew-app-${randomUUID()}`, applicationNo: `R${randomUUID().replace(/-/g, '')}`,
    accountId, planId, months: 1, totalFee: 99800, status, paymentStatus: 'PAID',
    startAt: new Date('2028-01-01T12:00:00.000Z'), endAt: new Date(endAt)
  } })
}

it('extends an active parked application exactly once when balance renewal succeeds', async () => {
  const a = await application('ACTIVE', '2028-01-31T12:00:00.000Z')
  const before = (await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance
  const headers = auth(token)
  const request = () => app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${a.id}/renew`, headers, payload: { months: 1, confirmedAmount: 99800, method: 'balance', paymentPassword: '123456' } })
  const first = await request()
  expect(first.statusCode, first.body).toBe(200)
  expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: a.id } })).endAt?.toISOString()).toBe('2028-02-29T12:00:00.000Z')
  expect((await request()).statusCode).toBe(200)
  expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance).toBe(before - 99800)
  expect(await prisma.staticParkingRenewal.count({ where: { applicationId: a.id } })).toBe(1)
})

it('debits once when a lost balance renewal response is retried after repricing', async () => {
  const a = await application('ACTIVE', '2028-01-31T12:00:00.000Z')
  const before = (await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance
  const quarterly = await prisma.staticParkingPlan.create({ data: {
    id: `quarter-${key}`, code: `quarter-${key}`, name: '续费季套餐', parkingType: 'indoor', vehicleType: `test-${key}`, months: 3, packageFee: 99800, benefits: [], active: true
  } })
  const headers = auth(token)
  const request = () => app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${a.id}/renew`, headers, payload: { months: 3, confirmedAmount: 99800, method: 'balance', paymentPassword: '123456' } })
  const first = await request()
  expect(first.statusCode, first.body).toBe(200)
  expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: a.id } })).endAt?.toISOString()).toBe('2028-04-30T12:00:00.000Z')
  await prisma.staticParkingPlan.update({ where: { id: quarterly.id }, data: { packageFee: 109800 } })
  try {
    const retry = await request()
    expect(retry.statusCode, retry.body).toBe(200)
    expect(retry.json().data.id).toBe(first.json().data.id)
    expect(await prisma.staticParkingPayment.count({ where: { applicationId: a.id } })).toBe(1)
    expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: a.id } })).endAt?.toISOString()).toBe('2028-04-30T12:00:00.000Z')
  } finally {
    await prisma.staticParkingPlan.delete({ where: { id: quarterly.id } })
  }
  expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance).toBe(before - 99800)
  expect(await prisma.staticParkingRenewal.count({ where: { applicationId: a.id } })).toBe(1)
})

it('does not lose a month when two distinct balance renewals are submitted together', async () => {
  const a = await application('ACTIVE', '2028-01-31T12:00:00.000Z')
  const results = await Promise.all([auth(token), auth(token)].map(headers => app.inject({ method: 'POST', url: `/api/v1/hosting/static-parking/${a.id}/renew`, headers, payload: { months: 1, confirmedAmount: 99800, method: 'balance', paymentPassword: '123456' } })))
  expect(results.map(result => result.statusCode)).toEqual([200, 200])
  expect(await prisma.staticParkingRenewal.count({ where: { applicationId: a.id } })).toBe(2)
  expect((await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: a.id } })).endAt?.toISOString()).toBe('2028-03-29T12:00:00.000Z')
})

it('settles a renewal ordered before intake after the application becomes active, preserving leap-month end', async () => {
  const a = await application('APPROVED', '2028-01-31T12:00:00.000Z')
  const renewal = await prisma.staticParkingRenewal.create({ data: { applicationId: a.id, months: 1, amount: 99800, status: 'PENDING', idempotencyKey: `renew-callback-${key}` } })
  const paymentNo = `BP${randomUUID().replace(/-/g, '')}`
  await prisma.businessOnlinePayment.create({ data: { paymentNo, businessType: 'static_parking_renewal', businessId: renewal.id, accountId, provider: 'wechat', amount: 99800, status: 'pending', paymentParams: { appId: 'test-app', merchantId: 'test-merchant', payerId: accountId } } })
  await prisma.staticParkingApplication.update({ where: { id: a.id }, data: { status: 'ACTIVE' } })
  const notice = { provider: 'wechat' as const, paymentNo, transactionId: `test-transaction-${key}`, amount: 99800, appId: 'test-app', merchantId: 'test-merchant', payerId: accountId, paidAt: new Date('2028-01-20T12:00:00.000Z') }
  expect(await settleUnifiedBusinessPayment(notice)).toBe(true)
  expect(await settleUnifiedBusinessPayment(notice)).toBe(true)
  const updated = await prisma.staticParkingApplication.findUniqueOrThrow({ where: { id: a.id } })
  expect(updated.endAt?.toISOString()).toBe('2028-02-29T12:00:00.000Z')
  expect(updated.nextRenewalAt?.toISOString()).toBe('2028-02-29T12:00:00.000Z')
  expect((await prisma.staticParkingRenewal.findUniqueOrThrow({ where: { id: renewal.id } })).status).toBe('PAID')
  expect(await prisma.staticParkingPayment.count({ where: { applicationId: a.id } })).toBe(1)
})
