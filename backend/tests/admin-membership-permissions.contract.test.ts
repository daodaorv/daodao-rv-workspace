import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Prisma } from '@prisma/client'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let token = ''
let customerId = ''
let originalPermissions: Prisma.JsonValue
const headers = () => ({ authorization: `Bearer ${token}` })
const writes = [
  ['POST', '/api/admin/v1/membership/packages', 'membership.packages.manage'],
  ['PATCH', '/api/admin/v1/membership/packages/missing', 'membership.packages.manage'],
  ['POST', '/api/admin/v1/membership/benefits', 'membership.benefits.manage'],
  ['PATCH', '/api/admin/v1/membership/benefits/missing', 'membership.benefits.manage'],
  ['POST', '/api/admin/v1/membership/entitlements/missing/consume', 'membership.entitlements.consume'],
  ['POST', '/api/admin/v1/membership/entitlements/missing/freeze', 'membership.entitlements.freeze'],
  ['POST', '/api/admin/v1/membership/entitlements/missing/revoke', 'membership.entitlements.revoke'],
  ['POST', '/api/admin/v1/membership/refunds', 'membership.refunds.create'],
  ['PATCH', '/api/admin/v1/membership/refunds/missing/review', 'membership.refunds.review'],
  ['POST', '/api/admin/v1/membership/growth-ledgers/adjust', 'membership.growth.adjust']
] as const

const setPermissions = (permissions: Prisma.InputJsonValue) => prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions } })

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  originalPermissions = (await prisma.adminRolePermission.findUniqueOrThrow({ where: { roleCode: 'pc_admin' } })).permissions
  customerId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  token = response.json().data.token
})
beforeEach(async () => { await setPermissions([]) })
afterAll(async () => {
  await setPermissions(originalPermissions as Prisma.InputJsonValue)
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: ['membership_permission_legacy', 'membership_permission_none'] } } })
  await prisma.adminRolePermission.deleteMany({ where: { roleCode: { in: ['membership_permission_legacy', 'membership_permission_none'] } } })
  await app.close()
})

describe('membership action authorization', () => {
  it('allows viewing configuration and operating ledgers but rejects every write with view-only permission', async () => {
    await setPermissions(['membership.view'])
    for (const route of ['packages', 'benefits', 'orders', 'refunds', 'growth-ledgers']) {
      expect((await app.inject({ method: 'GET', url: `/api/admin/v1/membership/${route}`, headers: headers() })).statusCode).toBe(200)
    }
    for (const [method, url] of writes) {
      expect((await app.inject({ method, url, headers: headers(), payload: {} })).statusCode).toBe(403)
    }
    expect((await app.inject({ method: 'GET', url: `/api/admin/v1/membership/user-entitlements?keyword=${customerId}`, headers: headers() })).statusCode).toBe(403)
  })

  it.each(writes)('requires exactly the action assigned to %s %s', async (method, url, action) => {
    const denied = await app.inject({ method, url, headers: headers(), payload: {} })
    expect(denied.statusCode).toBe(403)
    await setPermissions([action])
    // Reusing the token must observe current stored permissions. An authorized malformed request reaches schema validation.
    expect((await app.inject({ method, url, headers: headers(), payload: {} })).statusCode).toBe(400)
    const other = writes.find(item => item[2] !== action)!
    expect((await app.inject({ method: other[0], url: other[1], headers: headers(), payload: {} })).statusCode).toBe(403)
  })

  it('separates entitlement viewing from membership configuration and leaves packages.manage narrow after migration', async () => {
    await setPermissions(['membership.entitlements.view'])
    expect((await app.inject({ method: 'GET', url: `/api/admin/v1/membership/user-entitlements?keyword=${customerId}`, headers: headers() })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/admin/v1/membership/packages', headers: headers() })).statusCode).toBe(403)
    await setPermissions(['membership.packages.manage'])
    expect((await app.inject({ method: 'POST', url: '/api/admin/v1/membership/entitlements/missing/consume', headers: headers(), payload: { quantity: 1, reason: '越权核销' } })).statusCode).toBe(403)
  })

  it('migrates the legacy membership grant once with auditable before/after and does not elevate ungranted roles', async () => {
    for (const [roleCode, permissions] of [
      ['membership_permission_legacy', ['membership.packages.manage', 'orders.view']],
      ['membership_permission_none', ['orders.view']]
    ] as const) {
      await prisma.adminRolePermission.create({ data: { roleCode, roleName: '权限迁移测试', roleType: 'admin', permissions: [...permissions] } })
    }
    const source = readFileSync(new URL('../prisma/migrations/20261109000300_membership_action_permissions/migration.sql', import.meta.url), 'utf8')
    await prisma.$transaction(async tx => {
      for (const statement of source.split(';').map(item => item.trim()).filter(Boolean)) {
        if (/^(?:START TRANSACTION|COMMIT)$/i.test(statement)) continue
        // The first statement also contains SQL comments before START TRANSACTION.
        if (statement.replace(/--[^\n]*/g, '').trim() === 'START TRANSACTION') continue
        await tx.$executeRawUnsafe(statement)
      }
    })
    const migrated = await prisma.adminRolePermission.findUniqueOrThrow({ where: { roleCode: 'membership_permission_legacy' } })
    expect(migrated.permissions).toEqual(expect.arrayContaining(['orders.view', 'membership.packages.manage', 'membership.view', 'membership.benefits.manage',
      'membership.entitlements.view', 'membership.entitlements.consume', 'membership.entitlements.freeze', 'membership.entitlements.revoke',
      'membership.refunds.create', 'membership.refunds.review', 'membership.growth.adjust']))
    expect((await prisma.adminRolePermission.findUniqueOrThrow({ where: { roleCode: 'membership_permission_none' } })).permissions).toEqual(['orders.view'])
    const audit = await prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'membership.permissions.migrate', targetId: 'membership_permission_legacy' } })
    expect(audit.before).toEqual({ permissions: ['membership.packages.manage', 'orders.view'] })
    expect(audit.after).toEqual({ permissions: migrated.permissions })
  })
})
