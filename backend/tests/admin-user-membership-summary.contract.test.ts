import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Prisma } from '@prisma/client'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let adminId = ''
let permissions: Prisma.JsonValue
let adminState: { roles: Prisma.JsonValue; staffScope: string | null; adminStoreId: string | null }
const ACCOUNT = 'membership-summary-account'
const BENEFIT = 'membership-summary-benefit'
const url = `/api/admin/v1/users/${ACCOUNT}/membership-summary`
const headers = () => ({ authorization: `Bearer ${token}` })

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  permissions = (await prisma.adminRolePermission.findUniqueOrThrow({ where: { roleCode: 'pc_admin' } })).permissions
  const admin = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
  adminId = admin.id
  adminState = { roles: admin.roles, staffScope: admin.staffScope, adminStoreId: admin.adminStoreId }
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: admin.phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  token = response.json().data.token
  await prisma.membershipBenefit.create({ data: { id: BENEFIT, name: '摘要权益', description: '摘要测试', icon: 'service', type: 'FREE_SERVICE' } })
  await prisma.account.create({ data: { id: ACCOUNT, phone: '13899990103', nickname: '会员摘要测试', passwordHash: 'not-a-login-fixture', userType: 'customer', roles: [] } })
})
beforeEach(async () => {
  await prisma.membershipEntitlement.deleteMany({ where: { accountId: ACCOUNT } })
  await prisma.account.update({ where: { id: ACCOUNT }, data: { memberTagName: 'PLUS会员', memberStartedAt: new Date(Date.now() - 86400000), memberEndsAt: new Date(Date.now() + 86400000 * 30) } })
  await prisma.account.update({ where: { id: adminId }, data: { roles: adminState.roles as Prisma.InputJsonValue, staffScope: adminState.staffScope, adminStoreId: adminState.adminStoreId } })
  await prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions: ['membership.entitlements.view'] } })
})
afterAll(async () => {
  await prisma.account.update({ where: { id: adminId }, data: { roles: adminState.roles as Prisma.InputJsonValue, staffScope: adminState.staffScope, adminStoreId: adminState.adminStoreId } })
  await prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions: permissions as Prisma.InputJsonValue } })
  await prisma.account.deleteMany({ where: { id: ACCOUNT } })
  await prisma.membershipBenefit.deleteMany({ where: { id: BENEFIT } })
  await app.close()
})

async function right(id: string, status = 'active', expiresAt = new Date(Date.now() + 86400000 * 3)) {
  return prisma.membershipEntitlement.create({ data: { id, accountId: ACCOUNT, benefitId: BENEFIT, sourceType: 'summary_test', reason: '摘要测试',
    status, totalQuantity: 1, remainingQuantity: 1, validFrom: new Date(Date.now() - 86400000), expiresAt } })
}

describe('user membership summary', () => {
  it('requires the dedicated action, validates pagination, and returns 404 for an exact missing account', async () => {
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: url.replace(ACCOUNT, 'missing-summary-user'), headers: headers() })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: `${url}?eventPageSize=51`, headers: headers() })).statusCode).toBe(400)
    await prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions: ['users.manage'] } })
    expect((await app.inject({ method: 'GET', url, headers: headers() })).statusCode).toBe(403)
  })

  it('returns an empty membership and rights for a non-member without synthesizing dates or a package', async () => {
    await prisma.account.update({ where: { id: ACCOUNT }, data: { memberTagName: null, memberStartedAt: null, memberEndsAt: null, memberPackageId: null } })
    const response = await app.inject({ method: 'GET', url, headers: headers() })
    expect(response.statusCode).toBe(200)
    expect(response.json().data).toMatchObject({ account: { id: ACCOUNT }, membership: null, entitlements: [], recentEvents: [],
      summary: { activeCount: 0, expiringCount: 0, expiredCount: 0, frozenCount: 0, abnormalCount: 0 },
      eventsPagination: { current: 1, pageSize: 20, total: 0, pages: 0 } })
  })

  it('organizes expiration once and returns account-scoped counts and deterministic event pages', async () => {
    await right('summary-active')
    await right('summary-expired', 'active', new Date(Date.now() - 1000))
    await right('summary-frozen', 'frozen')
    await right('summary-abnormal', 'needs_manual_review')
    const time = new Date(Date.now() + 1000)
    await prisma.membershipEntitlementEvent.createMany({ data: Array.from({ length: 25 }, (_, index) => ({
      id: `summary-event-${String(index).padStart(2, '0')}`, entitlementId: 'summary-active', action: 'issue', reason: '排序测试', createdAt: time
    })) })
    const response = await app.inject({ method: 'GET', url, headers: headers() })
    expect(response.statusCode).toBe(200)
    const data = response.json().data
    expect(data.summary).toMatchObject({ activeCount: 1, expiringCount: 1, expiredCount: 1, frozenCount: 1, abnormalCount: 1 })
    expect(data.entitlements.every((item: { accountId: string }) => item.accountId === ACCOUNT)).toBe(true)
    expect(data.entitlements.find((item: { id: string }) => item.id === 'summary-expired')).toMatchObject({ status: 'expired', remainingQuantity: 0, version: 1 })
    expect(data.recentEvents).toHaveLength(20)
    expect(data.recentEvents[0]).toMatchObject({ id: 'summary-event-00', entitlementId: 'summary-active' })
    expect(data.eventsPagination).toEqual({ current: 1, pageSize: 20, total: 26, pages: 2 })
    const page = await app.inject({ method: 'GET', url: `${url}?eventPage=2`, headers: headers() })
    expect(page.json().data.recentEvents.map((event: { id: string }) => event.id).slice(0, 5))
      .toEqual(['summary-event-20', 'summary-event-21', 'summary-event-22', 'summary-event-23', 'summary-event-24'])
    expect(await prisma.membershipEntitlementEvent.count({ where: { entitlementId: 'summary-expired', action: 'expire' } })).toBe(1)
  })

  it('denies store-scoped operators before reading or organizing global membership assets', async () => {
    await right('summary-store-expired', 'active', new Date(Date.now() - 1000))
    const store = await prisma.store.findFirstOrThrow()
    await prisma.account.update({ where: { id: adminId }, data: { roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }], staffScope: 'store', adminStoreId: store.id } })
    const saved = await prisma.adminRolePermission.findUniqueOrThrow({ where: { roleCode: 'store_operator' } })
    try {
      await prisma.adminRolePermission.update({ where: { roleCode: 'store_operator' }, data: { permissions: ['membership.entitlements.view'] } })
      expect((await app.inject({ method: 'GET', url, headers: headers() })).statusCode).toBe(403)
      expect((await prisma.membershipEntitlement.findUniqueOrThrow({ where: { id: 'summary-store-expired' } })).status).toBe('active')
    } finally {
      await prisma.adminRolePermission.update({ where: { roleCode: 'store_operator' }, data: { permissions: saved.permissions as Prisma.InputJsonValue } })
    }
  })
})
