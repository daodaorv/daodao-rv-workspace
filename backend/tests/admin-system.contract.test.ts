import { openSystemConfig } from '../src/services/system-settings-service.js'
import type { Prisma } from '@prisma/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as paymentGateway from '../src/services/online-payment-gateway.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { clearManualVerificationData } from '../src/services/test-data-service.js'
import { roleDefinitions } from '../src/services/system-role-service.js'
import { systemSettingsCategories } from '../src/services/system-settings-service.js'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { deleteWechatPem } from '../src/services/wechat-key-material.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let mobileAdminId = ''
let originalMobileAdminIdentity: { userType: string; staffScope: string | null; usesScopedRoleGrants: boolean; status: string; adminStoreId: string | null; adminOrganizationId: string | null }
let originalMobileAdminRoles: unknown
let originalStoreOperatorRolePermission: {
  roleCode: string
  roleName: string
  roleType: string
  permissions: unknown
} | null = null
let originalPcAdminRolePermission: {
  roleCode: string
  roleName: string
  roleType: string
  permissions: unknown
} | null = null
let originalSystemSettings: Array<{
  category: string
  value: unknown
  updatedById: string | null
}> = []

function getRolePermissionFixture(roleCode: string) {
  const definition = roleDefinitions.find((role) => role.code === roleCode)
  if (!definition) {
    throw new Error(`role definition missing: ${roleCode}`)
  }

  return {
    roleCode: definition.code,
    roleName: definition.name,
    roleType: definition.type,
    permissions: definition.defaultPermissions
  }
}

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { 'x-contract-test': `admin-system-login-${phone}` },
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function loginHeadquartersFixture() {
  await prisma.account.update({ where: { id: mobileAdminId }, data: { staffScope: 'headquarters' } })
  return login('13700000000')
}

async function loginPlatformFixture() {
  const role = roleDefinitions.find(item => item.code === 'pc_admin')!
  const token = await loginHeadquartersFixture()
  await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: role.id, code: role.code, name: role.name, type: role.type }] } })
  return token
}

async function resetMobileAdminState() {
  await prisma.account.update({
    where: { id: mobileAdminId },
    data: {
      ...originalMobileAdminIdentity,
      roles: originalMobileAdminRoles as any
    }
  })
}

async function restoreRolePermissionFixtures() {
  await prisma.adminRolePermission.deleteMany({
    where: {
      roleCode: {
        in: ['pc_admin', 'store_operator']
      }
    }
  })

  for (const record of [originalStoreOperatorRolePermission, originalPcAdminRolePermission]) {
    if (!record) {
      continue
    }

    await prisma.adminRolePermission.create({
      data: {
        roleCode: record.roleCode,
        roleName: record.roleName,
        roleType: record.roleType,
        permissions: record.permissions as any
      }
    })
  }
}

async function restoreSystemSettingFixtures() {
  await prisma.mapKey.deleteMany()
  await prisma.systemConfig.deleteMany({
    where: {
      category: {
        in: [...systemSettingsCategories]
      }
    }
  })

  for (const record of originalSystemSettings) {
    await prisma.systemConfig.create({
      data: {
        category: record.category,
        value: record.value as any,
        updatedById: record.updatedById
      }
    })
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const databaseName = new URL(process.env.TEST_DATABASE_URL ?? 'mysql://localhost/').pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  const identity = await app.inject({
    method: 'GET', url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN ?? '' }
  })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(databaseName)
  console.info('契约测试写前身份已核对', databaseName)

  const mobileAdmin = await prisma.account.findUnique({
    where: { phone: '13700000000' }
  })

  if (!mobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }

  mobileAdminId = mobileAdmin.id
  const { userType, staffScope, usesScopedRoleGrants, status, adminStoreId, adminOrganizationId } = mobileAdmin
  originalMobileAdminIdentity = { userType, staffScope, usesScopedRoleGrants, status, adminStoreId, adminOrganizationId }
  originalMobileAdminRoles = mobileAdmin.roles
  originalStoreOperatorRolePermission = getRolePermissionFixture('store_operator')
  originalPcAdminRolePermission = getRolePermissionFixture('pc_admin')
  originalSystemSettings = await prisma.systemConfig.findMany({
    where: {
      category: {
        in: [...systemSettingsCategories]
      }
    },
    select: {
      category: true,
      value: true,
      updatedById: true
    }
  })
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await restoreRolePermissionFixtures()
  await resetMobileAdminState()
  await restoreSystemSettingFixtures()
})

afterEach(async () => {
  await restoreSystemSettingFixtures()
  await resetMobileAdminState()
  await restoreRolePermissionFixtures()
})

afterAll(async () => {
  await app.close()
})

describe('admin system rbac audit contract', () => {
  it('按总部和具体门店保存同一员工的自定义及预置岗位，重配不合并各店权限', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const base = '/api/admin/v1/system'
    const custom = await app.inject({ method: 'POST', url: `${base}/roles`, headers, payload: { name: '接待与总部配置', permissions: ['orders.view','system.roles.manage'], reason: '岗位验收' } })
    expect(custom.statusCode).toBe(200)
    const code = custom.json().data.code
    const [{id:a}, {id:b}] = await prisma.store.findMany({select:{id:true},orderBy:{id:'asc'},take:2})
    const phone = `19${Date.now().toString().slice(-9)}`
    const assignments = {headquartersRoleCodes:['platform_customer_service'],stores:[{storeId:a,roleCodes:[code,'store_finance']},{storeId:b,roleCodes:['store_operator']}]}
    try {
      const invitePayload = { phone, nickname: '多门店测试员工', password: 'TempStaff-009!', reason: '组合权限测试', assignments }
      const inviteEmployee = (number: string) => app.inject({ method: 'POST', url: base + '/account-invitations', headers, payload: { ...invitePayload, phone: number } })
      const invalid = await inviteEmployee('12900000000')
      expect(invalid.statusCode).toBe(400)
      expect(invalid.json().message).toBe('请输入11位有效手机号')
      const invite = await inviteEmployee(phone)
      expect(invite.statusCode, invite.body).toBe(200)
      expect(invite.headers['cache-control']).toBe('private, no-store')
      const reset = await app.inject({ method: 'POST', url: base + '/accounts/' + invite.json().data.account.id + '/password-reset', headers, payload: { password: invitePayload.password, reason: '验证发密响应禁止缓存' } })
      expect(reset.statusCode).toBe(200)
      expect(reset.headers['cache-control']).toBe('private, no-store')
      const duplicate = await inviteEmployee(phone)
      expect(duplicate.statusCode).toBe(409)
      expect(duplicate.json().message).toBe('该手机号已注册账号')
      const id = invite.json().data.account.id
      expect(await prisma.staffStoreRoleGrant.count({where:{accountId:id,storeId:a}})).toBe(2)
      expect(await prisma.staffStoreRoleGrant.count({where:{accountId:id,storeId:b}})).toBe(1)
      // This fixture represents the employee's device, separate from the administrator's browser.
      const login = await app.inject({ remoteAddress: '192.0.2.24', method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'TempStaff-009!' } })
      expect(login.statusCode, login.body).toBe(200)
      const employee = { authorization: `Bearer ${login.json().data.token}` }
      const invalidChange = await app.inject({ method: 'POST', url: '/api/v1/auth/bind-phone', headers: employee, payload: { phone: '12900000000', code: '123456' } })
      expect(invalidChange.statusCode).toBe(400)
      expect(invalidChange.json().message).toBe('请输入11位有效手机号')
      for (const [storeId, expected] of [[b, 200], [a, 403], [null, 403]] as const) {
        const select = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: employee, payload: { storeId } })
        expect(select.statusCode, select.body).toBe(200)
        const profile = await app.inject({ url: '/api/v1/users/profile', headers: employee })
        expect(profile.statusCode, profile.body).toBe(200)
        expect(profile.json().data.permissions).not.toContain('system.roles.manage')
        expect(profile.json().data.permissions.includes('hosting.parking.intake')).toBe(expected === 200)
        const parking = await app.inject({ url: '/api/ops/v1/hosting/static-parking/workbench', headers: employee })
        expect(parking.statusCode, parking.body).toBe(expected)
      }
      const updated = { headquartersRoleCodes:[], stores:[{storeId:b,roleCodes:[code]}] }
      const patch = await app.inject({method:'PATCH',url:`${base}/accounts/${id}/roles`,headers,payload:{assignments:updated,reason:'移除总部及原门店授权'}})
      expect(patch.statusCode, patch.body).toBe(200)
      expect(patch.json().data.assignments).toEqual(updated)
      const reselect = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: employee, payload: { storeId: b } })
      expect(reselect.statusCode, reselect.body).toBe(200)
      const revokedParking = await app.inject({ url: '/api/ops/v1/hosting/static-parking/workbench', headers: employee })
      expect(revokedParking.statusCode, revokedParking.body).toBe(403)
      expect(await prisma.staffHeadquartersRoleGrant.count({where:{accountId:id}})).toBe(0)
      expect(await prisma.staffStoreRoleGrant.findMany({where:{accountId:id},select:{storeId:true,roleCode:true}})).toEqual([{storeId:b,roleCode:code}])
      const legacy = await app.inject({method:'PATCH',url:`${base}/accounts/${id}/roles`,headers,payload:{staffScope:'store',storeIds:[a,b],roles:[{id:5,name:'门店运营',type:'admin',code:'store_operator'}],reason:'旧编辑器'}})
      expect(legacy.statusCode).toBe(409)
    } finally {
      await prisma.account.deleteMany({where:{phone}})
      await prisma.adminRolePermission.deleteMany({where:{roleCode:code}})
      await prisma.customStaffRole.deleteMany({where:{code}})
    }
  })
  it('微信平台员工配置原值脱敏、保留密钥、合同目录读取和实时撤权', async () => {
    const headers = { authorization: 'Bearer ' + await loginPlatformFixture() }
    const root = '/api/ops/v1/system', path = root + '/settings/payment'
    const readPayment = () => app.inject({ method: 'GET', url: path, headers })
    const prior = (await readPayment()).json().data
    const secret = 'test-bank-account-only'
    const save = (config: Record<string, unknown>) => app.inject({ method: 'PUT', url: path, headers, payload: { config, reason: '隔离配置契约验证' } })
    const saved = await save({ ...prior.config, bankAccountNo: secret })
    expect(saved.statusCode, saved.body).toBe(200)
    expect(saved.json().data.config.bankAccountNo).toBe('[REDACTED]')
    const payment = await readPayment()
    expect(payment.statusCode).toBe(200)
    expect(payment.json().data.config.bankAccountNo).toBe('[REDACTED]')
    expect(payment.body).not.toContain(secret)
    const health = await app.inject({ url: root + '/settings/map/health', headers })
    expect(health.statusCode).toBe(200)
    expect(health.json().data).toMatchObject({ availableCount: 0, keys: [] })
    const settings = await app.inject({ url: root + '/settings', headers })
    expect(settings.statusCode).toBe(200)
    expect(settings.body).not.toContain(secret)
    expect(settings.json().data.settings).toContainEqual(expect.objectContaining({
      category: 'payment', label: '支付中心', config: expect.objectContaining({ bankAccountNo: '[REDACTED]' })
    }))
    expect((await save(saved.json().data.config)).statusCode).toBe(200)
    const storedPayment = (await prisma.systemConfig.findUniqueOrThrow({ where: { category: 'payment' } })).value
    expect(storedPayment).not.toMatchObject({ bankAccountNo: secret })
    expect(openSystemConfig('payment', storedPayment)).toMatchObject({ bankAccountNo: secret })
    expect((await app.inject({ url: root + '/contract-templates', headers })).statusCode).toBe(200)
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
    expect((await save(prior.config)).statusCode).toBe(403)
    expect((await readPayment()).statusCode).toBe(403)
    for (const route of ['/contract-templates','/settings','/settings/map/health']) expect((await app.inject({ url: root + route, headers })).statusCode).toBe(403)
    for (const route of ['/test-data/clear','/settings/wechat/connection','/settings/wechat/connection/check']) expect((await app.inject({ method:'POST', url: root + route, headers, payload: {} })).statusCode).toBe(403)
  })
  it.each(['admin', 'ops'])('%s saves one WeChat APIv3 connection with paired merchant files and redacted secrets', async (client) => {
    const merchantCert = readFileSync(new URL('./fixtures/wechat-pay/test-merchant-cert.pem', import.meta.url), 'utf8')
    const merchantKey = readFileSync(new URL('./fixtures/wechat-pay/test-merchant-key.pem', import.meta.url), 'utf8')
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const publicPem = publicKey.export({ format: 'pem', type: 'spki' }).toString()
    const boundary = 'wechat-connection-test-boundary'
    const fields = { enabled: 'true', mchId: '1234567890', appId: 'wx1234567890abcdef',
      appSecret: 'test-app-secret', apiV3Key: '12345678901234567890123456789012',
      callbackOrigin: 'https://pay.example.test', publicKeyId: 'PUB_KEY_ID_TEST', reason: '测试连接配置' }
    const pemFiles = { merchantCert, merchantKey, wechatPublicKey: publicPem }
    const chunks = Object.entries(fields).map(([name, value]) => '--' + boundary + '\r\nContent-Disposition: form-data; name="' + name + '"\r\n\r\n' + value + '\r\n')
    for (const [name, pem] of Object.entries(pemFiles)) {
      chunks.push('--' + boundary + '\r\nContent-Disposition: form-data; name="' + name + '"; filename="' + name + '.pem"\r\nContent-Type: application/x-pem-file\r\n\r\n' + pem + '\r\n')
    }
    chunks.push('--' + boundary + '--\r\n')
    const authorization = 'Bearer ' + (client === 'ops' ? await loginPlatformFixture() : adminToken)
    const url = `/api/${client}/v1/system/settings/wechat/connection`
    const response = client === 'ops'
      ? await app.inject({ method: 'POST', url, headers: { authorization }, payload: {
        fields, files: Object.fromEntries(Object.entries(pemFiles).map(([name, content]) => [name, { name: `${name}.pem`, content }]))
      } })
      : await app.inject({ method: 'POST', url,
        headers: { authorization, 'content-type': 'multipart/form-data; boundary=' + boundary },
        payload: Buffer.from(chunks.join('')) })
    expect(response.statusCode).toBe(200)
    const saved = response.json().data as { merchantCert: { id: string; serialNo: string }; merchantKey: { id: string }; wechatPublicKey: { id: string } }
    const ids = [saved.merchantCert.id, saved.merchantKey.id, saved.wechatPublicKey.id]
    try {
      expect(saved.merchantCert.serialNo).toMatch(/^[A-F0-9]+$/)
      expect(saved).toMatchObject({ appSecret: '[REDACTED]', apiV3Key: '[REDACTED]' })
      if (client === 'ops') {
        const result = { available: true as const, checkedAt: new Date().toISOString() }
        const check = vi.spyOn(paymentGateway, 'checkWechatConnection').mockResolvedValue(result)
        try {
          const checked = await app.inject({ method: 'POST', url: url + '/check', headers: { authorization }, payload: {} })
          expect(checked.statusCode).toBe(200)
          expect(checked.json().data).toEqual(result)
          expect(check).toHaveBeenCalledTimes(1)
        } finally {
          check.mockRestore()
        }
      }
      const get = await app.inject({ method: 'GET', url: '/api/admin/v1/system/settings/wechat', headers: { authorization: 'Bearer ' + adminToken } })
      expect(get.statusCode).toBe(200)
      expect(get.json().data.config).toMatchObject({ publicKeyId: 'PUB_KEY_ID_TEST', appSecret: '[REDACTED]', apiV3Key: '[REDACTED]' })
      expect(get.body).not.toContain(merchantKey)
      expect((await app.inject({ method: 'PUT', url: '/api/admin/v1/system/settings/wechat',
        headers: { authorization: 'Bearer ' + adminToken }, payload: { config: {}, reason: '旧入口' } })).statusCode).toBe(404)
    } finally {
      for (const id of ids) await deleteWechatPem(id).catch(() => undefined)
    }
  })
  it('publishes unique specialized service executor roles without finance permissions', () => {
    const specialized = roleDefinitions.filter((role) => role.code.startsWith('service_'))
    expect(specialized.map((role) => role.code)).toEqual(['service_cleaning_executor', 'service_repair_executor'])
    expect(new Set(roleDefinitions.map((role) => role.id)).size).toBe(roleDefinitions.length)
    for (const role of specialized) {
      expect(role.defaultPermissions).toContain('fulfillment.dispatch')
      expect(role.defaultPermissions).not.toContain('finance.view')
      expect(role.defaultPermissions).not.toContain('commission.manage')
    }
  })

  it('requires pc admin authentication for system accounts', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/accounts?page=1&pageSize=10'
    })

    expect(response.statusCode).toBe(401)
  })

  it('rejects non pc admin users', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(response.statusCode).toBe(403)
  })

  it('lists system accounts and records status updates in audit logs', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/accounts?keyword=13700000000&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        accounts: expect.arrayContaining([
          expect.objectContaining({
            id: mobileAdminId,
            phone: '13700000000',
            userType: 'staff',
            status: 'active',
            roles: expect.any(Array),
            sessionSummary: expect.objectContaining({
              activeSessionCount: expect.any(Number)
            })
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 10,
          total: expect.any(Number),
          pages: expect.any(Number)
        }
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/system/accounts/${encodeURIComponent(mobileAdminId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'disabled',
        reason: 'contract test system disable'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: mobileAdminId,
        status: 'disabled',
        reason: 'contract test system disable'
      }
    })

    const auditResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs?action=system.account.status.update&targetId=${encodeURIComponent(mobileAdminId)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json()).toMatchObject({
      code: 0,
      data: {
        logs: expect.arrayContaining([
          expect.objectContaining({
            action: 'system.account.status.update',
            module: 'system',
            targetType: 'account',
            targetId: mobileAdminId,
            reason: 'contract test system disable'
          })
        ])
      }
    })
  })

  it('updates account roles and records an audit log', async () => {
    const staff = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId }, include: { staffStores: true } })
    const rolePayload = [
      { id: 3, code: 'mobile_admin', name: '移动管理员', type: 'admin' },
      { id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }
    ]

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/system/accounts/${encodeURIComponent(mobileAdminId)}/roles`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        staffScope: staff.staffScope,
        storeIds: staff.staffStores.map(binding => binding.storeId),
        roles: rolePayload,
        reason: 'contract test role binding'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: mobileAdminId,
        roles: expect.arrayContaining([
          expect.objectContaining({
            code: 'store_operator'
          })
        ]),
        reason: 'contract test role binding'
      }
    })

    const account = await prisma.account.findUnique({
      where: { id: mobileAdminId }
    })
    expect(account?.roles).toEqual([{ ...rolePayload[0], name: '现场员工' }, rolePayload[1]])

    const auditResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs?action=system.account.roles.update&targetId=${encodeURIComponent(mobileAdminId)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'system.account.roles.update',
          targetType: 'account',
          targetId: mobileAdminId,
          reason: 'contract test role binding'
        })
      ])
    )
  })

  it('lists and updates role permissions with audit traceability', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        permissionCatalog: expect.arrayContaining([
          expect.objectContaining({
            actionCode: 'system.roles.manage',
            moduleCode: 'system',
            label: expect.any(String)
          })
        ]),
        roles: expect.arrayContaining([
          expect.objectContaining({
            code: 'pc_admin',
            permissions: expect.any(Array)
          })
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/system/roles/pc_admin/permissions',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        permissions: ['dashboard.view', 'system.accounts.manage', 'system.settings.manage', 'system.audit.view', 'system.accounts.manage'],
        reason: 'contract test permissions'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        code: 'pc_admin',
        permissions: ['dashboard.view', 'system.accounts.manage', 'system.settings.manage', 'system.audit.view'],
        reason: 'contract test permissions'
      }
    })

    const roleListAfterNarrowingResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(roleListAfterNarrowingResponse.statusCode).toBe(403)

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?action=system.role.permissions.update&targetType=role&targetId=pc_admin',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'system.role.permissions.update',
          targetType: 'role',
          targetId: 'pc_admin',
          reason: 'contract test permissions'
        })
      ])
    )
  })

  it('resolves role template permissions into login and profile payloads', async () => {
    const updateRoleResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/system/roles/store_operator/permissions',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        permissions: ['stores.view', 'orders.view', 'stores.view', 'fulfillment.dispatch'],
        reason: 'contract test store operator route visibility'
      }
    })
    expect(updateRoleResponse.statusCode).toBe(200)

    await prisma.account.update({
      where: { id: mobileAdminId },
      data: {
        roles: [
          {
            id: 5,
            code: 'store_operator',
            name: '门店运营',
            type: 'admin'
          }
        ]
      }
    })

    const mobileToken = await login('13700000000')
    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone: '13700000000',
        password: 'Passw0rd!'
      }
    })
    expect(loginResponse.statusCode).toBe(200)
    expect(loginResponse.json().data.user).toMatchObject({
      phone: '13700000000',
      roles: [
        expect.objectContaining({
          code: 'store_operator'
        })
      ],
      permissions: ['stores.view', 'orders.view', 'fulfillment.dispatch']
    })

    const profileResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/users/profile',
      headers: {
        authorization: `Bearer ${mobileToken}`
      }
    })
    expect(profileResponse.statusCode).toBe(200)
    expect(profileResponse.json().data).toMatchObject({
      phone: '13700000000',
      permissions: ['stores.view', 'orders.view', 'fulfillment.dispatch']
    })
  })

  it('explains account permissions with role sources, menu visibility and high-risk gaps', async () => {
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/system/roles/store_operator/permissions',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        permissions: ['stores.view', 'orders.view', 'fulfillment.dispatch'],
        reason: 'contract test permission explanation'
      }
    })

    await prisma.account.update({
      where: { id: mobileAdminId },
      data: {
        userType: 'pc_admin',
        roles: [
          {
            id: 5,
            code: 'store_operator',
            name: '门店运营',
            type: 'admin'
          }
        ]
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/accounts/${mobileAdminId}/permissions`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        account: {
          id: mobileAdminId,
          userType: 'pc_admin',
          roles: [expect.objectContaining({ code: 'store_operator' })]
        },
        permissions: expect.arrayContaining([
          expect.objectContaining({
            actionCode: 'stores.view',
            sourceRoles: [expect.objectContaining({ code: 'store_operator' })],
            sources: [
              expect.objectContaining({
                roleCode: 'store_operator',
                source: 'stored_role_permission'
              })
            ]
          })
        ]),
        menuVisibility: expect.arrayContaining([
          expect.objectContaining({
            actionCode: 'stores.view',
            visible: true,
            sourceRoleCodes: ['store_operator']
          }),
          expect.objectContaining({
            actionCode: 'finance.refunds.review',
            visible: false
          })
        ]),
        dataScope: {
          type: 'store'
        },
        highRiskMissingPermissions: expect.arrayContaining([
          expect.objectContaining({
            actionCode: 'finance.refunds.review',
            riskLevel: 'high',
            requiresSecondConfirm: true
          }),
          expect.objectContaining({
            actionCode: 'wallet.withdrawals.review',
            riskLevel: 'high',
            requiresSecondConfirm: true
          }),
          expect.objectContaining({
            actionCode: 'coupon.templates.manage',
            riskLevel: 'high'
          })
        ])
      }
    })
  })

  it('lists, reads, and updates system settings with redacted audit snapshots', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/settings',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    const settings = listResponse.json().data.settings
    expect(settings).toEqual(expect.arrayContaining([
          expect.objectContaining({
            category: 'map',
            label: '地图服务',
            config: expect.objectContaining({
              keys: expect.any(Array)
            })
          }),
          expect.objectContaining({
            category: 'payment',
            label: '支付中心'
          }),
          expect.objectContaining({
            category: 'store_fee',
            label: '租赁费用配置'
          }),
          expect.objectContaining({
            category: 'wechat',
            label: '微信配置'
          }),
          expect.objectContaining({
            category: 'alipay',
            label: '支付宝配置'
          }),
          expect.objectContaining({
            category: 'contract',
            label: '电子合同'
          }),
          expect.objectContaining({
            category: 'notification',
            label: '通知渠道',
            config: expect.objectContaining({
              smsEnabled: expect.any(Boolean),
              wechatSubscribeEnabled: expect.any(Boolean),
              customerServiceEnabled: expect.any(Boolean)
            })
          }),
          expect.objectContaining({
            category: 'telematics',
            label: '车联网',
            sensitiveFields: expect.arrayContaining(['apiAccessKey', 'apiAccessSecret', 'eventCallbackSecret']),
            config: expect.objectContaining({
              enabled: expect.any(Boolean),
              gpsTrackingEnabled: expect.any(Boolean),
              abnormalMovementAlertEnabled: expect.any(Boolean)
            })
          })
        ]))

    const updateResponse = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/settings/map',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        config: {
          keys: [{ name: '测试 Key', key: 'test-map-secret', enabled: false }]
        },
        reason: '配置腾讯地图 Key 池'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        category: 'map',
        config: {
          keys: [expect.objectContaining({ name: '测试 Key', key: '[REDACTED]', enabled: false })]
        },
        updatedById: adminToken ? expect.any(String) : expect.anything()
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/settings/map',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        category: 'map',
        config: {
          keys: [expect.objectContaining({ name: '测试 Key', key: '[REDACTED]', enabled: false })]
        }
      }
    })

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?action=system.settings.update&targetType=system_setting&targetId=map&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json()).toMatchObject({
      code: 0,
      data: {
        logs: expect.arrayContaining([
          expect.objectContaining({
            module: 'system',
            action: 'system.settings.update',
            targetType: 'system_setting',
            targetId: 'map',
            reason: '配置腾讯地图 Key 池',
            after: expect.objectContaining({
              category: 'map',
              config: expect.objectContaining({
                keys: [expect.objectContaining({ name: '测试 Key', key: '[REDACTED]' })]
              })
            })
          })
        ])
      }
    })

    expect(JSON.stringify(auditResponse.json())).not.toContain('test-map-secret')

    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/settings',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(forbiddenResponse.statusCode).toBe(403)
  })

  it('persists telematics settings with redacted credentials in audit logs', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/settings/telematics',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        config: {
          enabled: true,
          provider: 'iot_vendor',
          apiBaseUrl: 'https://iot.daodao.example/api',
          apiAccessKey: 'iot-ak',
          apiAccessSecret: 'iot-sk',
          eventCallbackUrl: 'https://api.daodao.example/api/admin/v1/telematics/events',
          eventCallbackSecret: 'callback-secret',
          gpsTrackingEnabled: true,
          geoFenceEnabled: true,
          mileageSyncEnabled: true,
          batteryAlertEnabled: true,
          collisionAlertEnabled: true,
          towAlertEnabled: true,
          abnormalMovementAlertEnabled: true
        },
        reason: 'contract test telematics settings'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        category: 'telematics',
        label: '车联网',
        config: {
          enabled: true,
          provider: 'iot_vendor',
          apiBaseUrl: 'https://iot.daodao.example/api',
          gpsTrackingEnabled: true,
          abnormalMovementAlertEnabled: true
        }
      }
    })

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?action=system.settings.update&targetType=system_setting&targetId=telematics&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json()).toMatchObject({
      code: 0,
      data: {
        logs: expect.arrayContaining([
          expect.objectContaining({
            targetId: 'telematics',
            reason: 'contract test telematics settings',
            after: expect.objectContaining({
              config: expect.objectContaining({
                provider: 'iot_vendor',
                apiAccessKey: '[REDACTED]',
                apiAccessSecret: '[REDACTED]',
                eventCallbackSecret: '[REDACTED]'
              })
            })
          })
        ])
      }
    })
    const headers = { authorization: 'Bearer ' + adminToken }
    const root = '/api/admin/v1/system/settings'
    const detail = await app.inject({ url: root + '/telematics', headers })
    const list = await app.inject({ url: root, headers })
    for (const item of [response, detail, list]) {
      expect(item.headers['cache-control']).toBe('private, no-store')
      expect(item.body).not.toMatch(/iot-ak|iot-sk|callback-secret/)
    }
    expect(detail.json().data.config).toMatchObject({ apiAccessKey: '[REDACTED]', apiAccessSecret: '[REDACTED]', eventCallbackSecret: '[REDACTED]' })
    const replay = await app.inject({ method: 'PUT', url: root + '/telematics', headers, payload: { config: detail.json().data.config, reason: '验证原值保留' } })
    expect(replay.statusCode).toBe(200)
    const storedTelematics = (await prisma.systemConfig.findUniqueOrThrow({ where: { category: 'telematics' } })).value
    expect(storedTelematics).not.toMatchObject({ apiAccessKey: 'iot-ak', apiAccessSecret: 'iot-sk', eventCallbackSecret: 'callback-secret' })
    expect(openSystemConfig('telematics', storedTelematics)).toMatchObject({ apiAccessKey: 'iot-ak', apiAccessSecret: 'iot-sk', eventCallbackSecret: 'callback-secret' })
    expect(JSON.stringify(auditResponse.json())).not.toContain('iot-ak')
    expect(JSON.stringify(auditResponse.json())).not.toContain('iot-sk')
    expect(JSON.stringify(auditResponse.json())).not.toContain('callback-secret')
  })

  it('preserves other notification channels when an administrator edits a legacy configuration', async () => {
    const url = '/api/admin/v1/system/settings/notification'
    const headers = { authorization: `Bearer ${adminToken}` }
    const where = { category: 'notification' }
    const prior = await prisma.systemConfig.findUnique({ where })
    const value = {
      smsEnabled: true, smsApiEndpoint: 'https://example.com/test/sms/send', smsSignName: '测试', smsTemplateOrderCreated: 'order',
      wechatSubscribeEnabled: true, wechatSubscribeAppId: 'wx-legacy', wechatSubscribeTemplateOrderStatus: 'status',
      customerServiceEnabled: true, customerServiceAccountId: 'old', customerServiceWebhookUrl: 'https://example.com/customer'
    }
    try {
      const original = await prisma.systemConfig.upsert({ where, create: { ...where, value }, update: { value } })
      const read = await app.inject({ url, headers })
      expect(read.statusCode).toBe(200)
      const config = read.json().data.config
      expect(config).toMatchObject({ ...value, smsApiEndpoint: '', smsEnabled: false })
      const save = (config: Record<string, unknown>) => app.inject({ method: 'PUT', url, headers, payload: { config, reason: '更新客服账号' } })
      expect((await save(value)).statusCode).toBe(400)
      expect(await prisma.systemConfig.findUnique({ where })).toEqual(original)
      const updated = { ...config, customerServiceAccountId: 'new' }
      const saved = await save(updated)
      expect(saved.statusCode).toBe(200)
      expect(saved.json().data.config).toEqual(updated)
      expect((await prisma.systemConfig.findUniqueOrThrow({ where })).value).toEqual(updated)
    } finally {
      if (prior) await prisma.systemConfig.update({ where, data: { value: prior.value as Prisma.InputJsonValue, updatedById: prior.updatedById, updatedAt: prior.updatedAt } })
      else await prisma.systemConfig.deleteMany({ where })
    }
  })

  it('rejects unapproved SMS endpoints before saving settings', async () => {
    for (const smsApiEndpoint of ['https://127.0.0.1', 'https://169.254.169.254', 'https://example.org', 'http://dysmsapi.aliyuncs.com']) {
      const response = await app.inject({ method: 'PUT', url: '/api/admin/v1/system/settings/notification', headers: { authorization: 'Bearer ' + adminToken }, payload: { config: { smsApiEndpoint }, reason: '短信地址校验' } })
      expect(response.statusCode).toBe(400)
    }
  })

  it('persists notification channel settings with audit traceability', async () => {
    const smsTemplates = {
      smsTemplateOrderCreated: 'SMS_ORDER_CREATED',
      smsTemplatePickupReminder: 'SMS_PICKUP_REMINDER',
      smsTemplatePaymentSuccess: 'SMS_PAYMENT_SUCCESS',
      smsTemplateRefundProgress: 'SMS_REFUND_PROGRESS',
      smsTemplateReturnReminder: 'SMS_RETURN_REMINDER',
      smsTemplateReturnNoticeReminder: 'SMS_RETURN_NOTICE_REMINDER',
      smsTemplateRefundSuccess: 'SMS_REFUND_SUCCESS',
      smsTemplateRefundFailed: 'SMS_REFUND_FAILED'
    }
    const response = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/settings/notification',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        config: {
          smsEnabled: true,
          smsProvider: 'prod_sms',
          smsApiEndpoint: 'https://dysmsapi.aliyuncs.com/',
          smsSignName: '测试签名',
          smsCallbackUrl: 'https://api.daodao.example/api/admin/v1/notifications/sms/callback',
          ...smsTemplates,
          wechatSubscribeEnabled: true,
          wechatSubscribeAppId: 'wx-prod-app',
          wechatSubscribeTemplateOrderStatus: 'SUB_ORDER_STATUS',
          wechatSubscribeTemplateRefundProgress: 'SUB_REFUND_PROGRESS',
          customerServiceEnabled: true,
          customerServiceWebhookUrl: 'https://cs.daodao.example/webhook',
          customerServiceAccountId: 'cs-account-prod'
        },
        reason: '配置短信和订阅消息真实联调参数'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        category: 'notification',
        label: '通知渠道',
        config: {
          smsEnabled: true,
          smsProvider: 'prod_sms',
          smsApiEndpoint: 'https://dysmsapi.aliyuncs.com/',
          smsSignName: '测试签名',
          smsCallbackUrl: 'https://api.daodao.example/api/admin/v1/notifications/sms/callback',
          ...smsTemplates,
          wechatSubscribeEnabled: true,
          wechatSubscribeAppId: 'wx-prod-app',
          wechatSubscribeTemplateOrderStatus: 'SUB_ORDER_STATUS',
          wechatSubscribeTemplateRefundProgress: 'SUB_REFUND_PROGRESS',
          customerServiceEnabled: true,
          customerServiceWebhookUrl: 'https://cs.daodao.example/webhook',
          customerServiceAccountId: 'cs-account-prod'
        }
      }
    })

    const readResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/settings/notification',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(readResponse.statusCode).toBe(200)
    expect(readResponse.json()).toMatchObject({
      code: 0,
      data: { category: 'notification', config: smsTemplates }
    })

    const role = roleDefinitions.find(item => item.code === 'pc_admin')!
    const roles = [{ id: role.id, code: role.code, name: role.name, type: role.type }]
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles } })
    const mobileToken = await loginHeadquartersFixture()
    const mobileResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/system/settings/notification',
      headers: { authorization: `Bearer ${mobileToken}` }
    })
    expect(mobileResponse.statusCode).toBe(200)
    expect(mobileResponse.json()).toMatchObject({
      code: 0,
      data: { category: 'notification', config: smsTemplates }
    })

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?action=system.settings.update&targetType=system_setting&targetId=notification&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'system.settings.update',
          targetId: 'notification',
          reason: '配置短信和订阅消息真实联调参数',
          after: expect.objectContaining({
            category: 'notification',
            config: expect.objectContaining({
              smsProvider: 'prod_sms',
              wechatSubscribeAppId: 'wx-prod-app',
              customerServiceWebhookUrl: 'https://cs.daodao.example/webhook'
            })
          })
        })
      ])
    )
  })

  it.each(['admin', 'ops'])('%s adds and clears marked manual verification test data with audit traceability', async (client) => {
    await clearManualVerificationData(prisma)

    const emptyOrderCount = await prisma.order.count({
      where: {
        orderNo: {
          startsWith: 'TEST-ORDER-'
        }
      }
    })
    expect(emptyOrderCount).toBe(0)

    const seedResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/system/test-data/seed',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: `${client} contract test add manual verification data`
      }
    })

    expect(seedResponse.statusCode).toBe(200)
    expect(seedResponse.json()).toMatchObject({
      code: 0,
      data: {
        status: 'seeded',
        summary: {
          orders: expect.any(Number),
          payments: expect.any(Number),
          fulfillmentTasks: expect.any(Number),
          accounts: expect.any(Number),
          domainsReady: expect.any(Number),
          domainsTotal: expect.any(Number),
          totalRecords: expect.any(Number),
          domains: expect.any(Array)
        }
      }
    })
    const seedSummary = seedResponse.json().data.summary
    expect(seedSummary.orders).toBeGreaterThanOrEqual(10)
    expect(seedSummary.accounts).toBeGreaterThanOrEqual(5)
    expect(seedSummary.domainsTotal).toBe(seedSummary.domains.length)
    expect(seedSummary.domainsReady, JSON.stringify(seedSummary.domains.filter((domain: { ready: boolean }) => !domain.ready))).toBe(seedSummary.domainsTotal)
    expect(seedSummary.totalRecords).toBeGreaterThanOrEqual(170)

    const domainByKey = new Map<string, any>(seedSummary.domains.map((domain: any) => [domain.key, domain]))
    expect(domainByKey.get('finance')).toMatchObject({
      label: '财务资金',
      ready: true,
      required: expect.objectContaining({
        payments: 11,
        transferProofs: 4,
        taxReadyExpenses: 2,
        taxInvalidExpenses: 1,
        taxNotApplicableExpenses: 1,
        vendorTaxSettlements: 3,
        pendingVendorTaxSettlements: 2
      }),
      missing: {},
      checks: expect.objectContaining({
        payments: expect.any(Number),
        transferProofs: expect.any(Number),
        guarantees: expect.any(Number),
        taxReadyExpenses: expect.any(Number),
        taxInvalidExpenses: expect.any(Number),
        taxNotApplicableExpenses: expect.any(Number),
        vendorTaxSettlements: expect.any(Number),
        pendingVendorTaxSettlements: expect.any(Number)
      })
    })
    expect(domainByKey.get('finance')?.checks.payments).toBeGreaterThanOrEqual(11)
    expect(domainByKey.get('finance')?.checks.taxReadyExpenses).toBeGreaterThanOrEqual(2)
    expect(domainByKey.get('finance')?.checks.taxInvalidExpenses).toBeGreaterThanOrEqual(1)
    expect(domainByKey.get('finance')?.checks.taxNotApplicableExpenses).toBeGreaterThanOrEqual(1)
    expect(domainByKey.get('finance')?.checks.pendingVendorTaxSettlements).toBeGreaterThanOrEqual(2)
    expect(domainByKey.get('hosting')).toMatchObject({
      label: '托管业务',
      ready: true,
      required: expect.objectContaining({
        hostingVerifyTasks: 1
      }),
      missing: {}
    })
    expect(domainByKey.get('telematics')).toMatchObject({
      label: '车联网准备度',
      ready: true,
      required: expect.objectContaining({
        telematicsSettings: 1,
        telematicsConfiguredVehicles: 1,
        telematicsBoundVehicles: 1,
        telematicsEventSamples: 1
      }),
      checks: expect.objectContaining({
        telematicsSettings: expect.any(Number),
        telematicsConfiguredVehicles: expect.any(Number),
        telematicsBoundVehicles: expect.any(Number),
        telematicsEventSamples: expect.any(Number)
      }),
      missing: {}
    })
    expect(domainByKey.get('telematics')?.checks.telematicsEventSamples).toBeGreaterThanOrEqual(1)
    expect(domainByKey.get('enterpriseBookings')).toMatchObject({
      label: '企业团建',
      ready: true,
      checks: expect.objectContaining({
        enterpriseBookings: expect.any(Number),
        enterpriseApprovedBookings: expect.any(Number),
        enterpriseBlockedReadiness: expect.any(Number)
      })
    })
    expect(domainByKey.get('enterpriseBookings')?.checks.enterpriseBookings).toBeGreaterThanOrEqual(3)
    expect(domainByKey.get('contentCommunityMarketing')).toMatchObject({ label: '内容社区与营销', ready: true })
    expect(domainByKey.get('operationalAnalytics')).toMatchObject({
      label: '运营分析摘要',
      ready: true,
      required: expect.objectContaining({
        inventoryCalendarVehicles: 8,
        inventoryCalendarTransfers: 1,
        shareAttributionRecords: 2,
        inviteRewardLedgers: 5,
        attributedPaidOrders: 1,
        attributedSuccessfulPayments: 1
      }),
      checks: expect.objectContaining({
        inventoryCalendarVehicles: expect.any(Number),
        inventoryCalendarTransfers: expect.any(Number),
        shareAttributionRecords: expect.any(Number),
        inviteRewardLedgers: expect.any(Number),
        attributedPaidOrders: expect.any(Number),
        attributedSuccessfulPayments: expect.any(Number)
      }),
      missing: {}
    })
    expect(domainByKey.get('operationalAnalytics')?.checks.inventoryCalendarTransfers).toBeGreaterThanOrEqual(1)
    expect(domainByKey.get('operationalAnalytics')?.checks.attributedSuccessfulPayments).toBeGreaterThanOrEqual(1)
    const manualOrderCount = await prisma.order.count({
      where: {
        orderNo: {
          startsWith: 'TEST-ORDER-'
        }
      }
    })
    expect(manualOrderCount).toBeGreaterThan(0)

    const seedAuditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'system',
        action: 'system.test_data.seed',
        reason: `${client} contract test add manual verification data`
      }
    })
    expect(seedAuditCount).toBe(1)

    const clearResponse = await app.inject({
      method: 'POST',
      url: `/api/${client}/v1/system/test-data/clear`,
      headers: {
        authorization: 'Bearer ' + (client === 'ops' ? await loginPlatformFixture() : adminToken)
      },
      payload: {
        reason: `${client} contract test clear manual verification data`
      }
    })

    expect(clearResponse.statusCode).toBe(200)
    expect(clearResponse.json()).toMatchObject({
      code: 0,
      data: {
        status: 'cleared',
        summary: {
          totalDeleted: expect.any(Number),
          modelCounts: expect.any(Object)
        }
      }
    })
    expect(clearResponse.json().data.summary.totalDeleted).toBeGreaterThan(manualOrderCount)
    expect(clearResponse.json().data.summary.modelCounts.Order).toBeGreaterThanOrEqual(manualOrderCount)

    await expect(prisma.order.count({ where: { orderNo: { startsWith: 'TEST-ORDER-' } } })).resolves.toBe(0)
    await expect(prisma.payment.count({ where: { paymentNo: { startsWith: 'TEST-PAY-' } } })).resolves.toBe(0)
    await expect(prisma.account.count({ where: { nickname: { startsWith: '[TEST]' } } })).resolves.toBe(0)

    const clearAuditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'system',
        action: 'system.test_data.clear',
        ...(client === 'ops' ? { actorId: mobileAdminId } : {}),
        reason: `${client} contract test clear manual verification data`
      }
    })
    expect(clearAuditCount).toBe(1)
  })

  it('exports filtered audit logs and records the export audit trace', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/system/accounts/${encodeURIComponent(mobileAdminId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'disabled',
        reason: 'contract export fixture, with comma'
      }
    })

    expect(updateResponse.statusCode).toBe(200)

    const exportResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs/export?action=system.account.status.update&targetId=${encodeURIComponent(mobileAdminId)}&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(exportResponse.statusCode).toBe(200)
    expect(exportResponse.json()).toMatchObject({
      code: 0,
      data: {
        exportBatchNo: expect.stringMatching(/^ALX\d{8}[A-Z0-9]{6}$/),
        generatedAt: expect.any(String),
        summary: {
          total: expect.any(Number),
          modules: expect.objectContaining({
            system: expect.any(Number)
          })
        },
        rows: expect.arrayContaining([
          expect.objectContaining({
            module: 'system',
            action: 'system.account.status.update',
            targetType: 'account',
            targetId: mobileAdminId,
            reason: 'contract export fixture, with comma'
          })
        ]),
        csvText: expect.stringContaining('id,module,action,actorId,actorPhone,targetType,targetId,reason,createdAt,beforeText,afterText,metadataText')
      }
    })
    expect(exportResponse.json().data.csvText).toContain('system.account.status.update')
    expect(exportResponse.json().data.csvText).toContain('"contract export fixture, with comma"')

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'system',
        action: 'system.audit_logs.export',
        targetType: 'admin_audit_log_export'
      }
    })
    expect(auditCount).toBeGreaterThan(0)

    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs/export',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(forbiddenResponse.statusCode).toBe(403)
  })

  it('微信须知保存后公开端可读取，撤权后旧凭证不能保存或上传', async () => {
    const role = roleDefinitions.find(item => item.code === 'pc_admin')!
    const headers = { authorization: `Bearer ${await loginHeadquartersFixture()}` }
    const url = '/api/ops/v1/rules/rental'
    const productType = 'special-offer'
    const original = await prisma.rentalRuleDocument.findUnique({ where: { productType } })
    const payload = { productType, version: 'mobile-rules-test', sections: [{ id: 'mobile-rule', title: '取车须知', items: [{ title: '证件', description: '携带驾驶证' }] }] }
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: role.id, code: role.code, name: role.name, type: role.type }] } })
      const saved = await app.inject({ method: 'PUT', url, headers, payload })
      expect(saved.statusCode, saved.body).toBe(200)
      const published = await app.inject({ method: 'GET', url: `/api/v1/rules/rental?productType=${productType}` })
      expect(published.json().data).toEqual(saved.json().data)
      const managed = await app.inject({ method: 'GET', url: `${url}?productType=${productType}`, headers })
      expect(managed.statusCode, managed.body).toBe(200)
      expect(managed.json().data).toMatchObject(payload)
      expect(managed.json().data).toEqual(published.json().data)
      const upload = await app.inject({
        method: 'POST', url: url + '/assets/upload?productType=special-offer&sectionId=mobile-rule',
        headers: { ...headers, 'content-type': 'multipart/form-data; boundary=rule-image' },
        payload: Buffer.concat([
          Buffer.from('--rule-image\r\nContent-Disposition: form-data; name="file"; filename="rule.png"\r\nContent-Type: image/png\r\n\r\n'),
          Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'),
          Buffer.from('\r\n--rule-image--\r\n'),
        ]),
      })
      expect(upload.statusCode, upload.body).toBe(200)
      const asset = upload.json().data
      try {
        expect(asset).toMatchObject({ assetId: expect.any(String), purpose: 'gallery', url: expect.stringMatching(/^https:\/\/media\.test\//) })
        expect(await prisma.fileAsset.findUniqueOrThrow({ where: { id: asset.assetId } })).toMatchObject({
          kind: 'rental-rule-special-offer-mobile-rule', uploadedBy: mobileAdminId, url: asset.url, mimeType: 'image/png',
        })
      } finally {
        await prisma.fileAsset.delete({ where: { id: asset.assetId } })
      }
      const missingSection = await app.inject({ method: 'POST', url: `${url}/assets/upload?productType=special-offer&sectionId=missing-section`, headers })
      expect(missingSection.statusCode).toBe(404)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
      expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'PUT', url, headers, payload })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: `${url}/assets/upload?productType=special-offer&sectionId=mobile-rule`, headers })).statusCode).toBe(403)
    } finally {
      if (original) await prisma.rentalRuleDocument.update({ where: { productType }, data: { version: original.version, sections: original.sections as Prisma.InputJsonValue } })
      else await prisma.rentalRuleDocument.deleteMany({ where: { productType } })
    }
  })
  it('微信账号管理和角色权限分别授权，修改留痕且旧凭证立即失权', async () => {
    const role = roleDefinitions.find(item => item.code === 'pc_admin')!
    const headers = { authorization: 'Bearer ' + await loginHeadquartersFixture() }
    const base = '/api/ops/v1/system/'
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: role.id, code: role.code, name: role.name, type: role.type }] } })
    await prisma.adminRolePermission.update({ where: { roleCode: role.code }, data: { permissions: ['system.accounts.manage'] } })
    expect((await app.inject({ url: base + 'roles', headers })).statusCode).toBe(403)
    const options = await app.inject({ url: base + 'account-role-options', headers })
    expect(options.statusCode, options.body).toBe(200)
    expect(options.json().data.roles).toContainEqual(expect.objectContaining({ code: 'mobile_admin', type: 'admin', userTypes: ['staff'] }))
    expect((await app.inject({ url: base + 'account-role-options', headers: { authorization: 'Bearer ' + customerToken } })).statusCode).toBe(403)
    const list = await app.inject({ url: base + 'accounts?keyword=' + mobileAdminId, headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.accounts[0].id).toBe(mobileAdminId)
    const url = base + 'accounts/' + mobileAdminId + '/status'
    const result = await app.inject({ method: 'PATCH', url, headers, payload: { status: 'disabled', reason: '微信停用专项' } })
    expect(result.statusCode).toBe(200)
    expect(await prisma.adminAuditLog.count({ where: { actorId: mobileAdminId, targetId: mobileAdminId, action: 'system.account.status.update', reason: '微信停用专项' } })).toBeGreaterThan(0)
    expect((await app.inject({ url: base + 'accounts', headers })).statusCode).toBe(401)
    await prisma.account.update({ where: { id: mobileAdminId }, data: { status: 'active' } })
    headers.authorization = 'Bearer ' + await loginHeadquartersFixture()
    await prisma.adminRolePermission.update({ where: { roleCode: role.code }, data: { permissions: ['system.roles.manage'] } })
    expect((await app.inject({ url: base + 'accounts', headers })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PATCH', url, headers, payload: { status: 'disabled', reason: '微信停用专项' } })).statusCode).toBe(403)
    const roleList = await app.inject({ url: base + 'roles', headers })
    expect(roleList.statusCode).toBe(200)
    expect(roleList.json().data.roles).toContainEqual(expect.objectContaining({ code: role.code, permissions: ['system.roles.manage'] }))
    const changePermissions = () => app.inject({ method: 'PATCH', url: base + 'roles/pc_admin/permissions', headers, payload: { permissions: ['dashboard.view'], reason: '微信撤回角色配置权限' } })
    const changed = await changePermissions()
    expect(changed.statusCode).toBe(200)
    expect((await changePermissions()).statusCode).toBe(403)
    expect((await app.inject({ url: base + 'roles', headers })).statusCode).toBe(403)
  })

  it('微信平台审计按实时角色授权，列表与导出使用相同的脱敏规则', async () => {
    const role = roleDefinitions.find(item => item.code === 'pc_admin')!
    const token = await loginHeadquartersFixture()
    const headers = { authorization: `Bearer ${token}` }
    const url = '/api/ops/v1/system/audit-logs'
    const action = 'system.mobile.audit.fixture'
    await prisma.adminAuditLog.create({ data: { module: 'system', action, actorId: mobileAdminId, targetType: 'account', targetId: mobileAdminId, after: { password: 'secret-mobile-fixture' } } })
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
    expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403)
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: role.id, code: role.code, name: role.name, type: role.type }] } })
    for (const suffix of ['', '/export']) {
      const response = await app.inject({ method: 'GET', url: `${url}${suffix}?action=${action}`, headers })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.body).toContain(action)
      expect(response.body).not.toContain('secret-mobile-fixture')
    }
    await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
    expect((await app.inject({ method: 'GET', url: url + '/export', headers })).statusCode).toBe(403)
  })

  it('redacts sensitive audit payload fields from list and export responses', async () => {
    const sensitiveLog = await prisma.adminAuditLog.create({
      data: {
        module: 'system',
        action: 'system.audit.redaction.fixture',
        actorId: mobileAdminId,
        actorPhone: '13700000000',
        targetType: 'account',
        targetId: mobileAdminId,
        reason: 'contract redaction fixture',
        before: {
          profile: {
            realName: '张三',
            idCard: '330102199001011234',
            driverLicenseNo: 'DL-SECRET-001',
            nested: {
              bankAccountNo: '6222020202020202020'
            }
          }
        },
        after: {
          paymentProofAttachments: ['https://example.com/proof-secret.jpg'],
          accessToken: 'secret-token-value',
          unchangedStatus: 'approved'
        },
        metadata: {
          taxValidationAttachments: ['https://example.com/tax-secret.pdf'],
          operatorNote: 'safe note'
        }
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs?action=system.audit.redaction.fixture&targetId=${encodeURIComponent(mobileAdminId)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    const listPayload = listResponse.json()
    const listedLog = listPayload.data.logs.find((log: { id: string }) => log.id === sensitiveLog.id)
    expect(listedLog).toMatchObject({
      before: {
        profile: {
          realName: '张三',
          idCard: '[REDACTED]',
          driverLicenseNo: '[REDACTED]',
          nested: {
            bankAccountNo: '[REDACTED]'
          }
        }
      },
      after: {
        paymentProofAttachments: '[REDACTED]',
        accessToken: '[REDACTED]',
        unchangedStatus: 'approved'
      },
      metadata: {
        taxValidationAttachments: '[REDACTED]',
        operatorNote: 'safe note'
      }
    })
    expect(JSON.stringify(listPayload)).not.toContain('330102199001011234')
    expect(JSON.stringify(listPayload)).not.toContain('DL-SECRET-001')
    expect(JSON.stringify(listPayload)).not.toContain('6222020202020202020')
    expect(JSON.stringify(listPayload)).not.toContain('secret-token-value')
    expect(JSON.stringify(listPayload)).not.toContain('proof-secret.jpg')
    expect(JSON.stringify(listPayload)).not.toContain('tax-secret.pdf')

    const exportResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/system/audit-logs/export?action=system.audit.redaction.fixture&targetId=${encodeURIComponent(mobileAdminId)}&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(exportResponse.statusCode).toBe(200)
    const exportPayload = exportResponse.json()
    const exportedLog = exportPayload.data.rows.find((row: { id: string }) => row.id === sensitiveLog.id)
    expect(exportedLog.beforeText).toContain('"idCard":"[REDACTED]"')
    expect(exportedLog.beforeText).toContain('"driverLicenseNo":"[REDACTED]"')
    expect(exportedLog.afterText).toContain('"paymentProofAttachments":"[REDACTED]"')
    expect(exportedLog.afterText).toContain('"accessToken":"[REDACTED]"')
    expect(exportedLog.metadataText).toContain('"taxValidationAttachments":"[REDACTED]"')
    expect(exportedLog.metadataText).toContain('"operatorNote":"safe note"')
    expect(exportPayload.data.csvText).not.toContain('330102199001011234')
    expect(exportPayload.data.csvText).not.toContain('DL-SECRET-001')
    expect(exportPayload.data.csvText).not.toContain('6222020202020202020')
    expect(exportPayload.data.csvText).not.toContain('secret-token-value')
    expect(exportPayload.data.csvText).not.toContain('proof-secret.jpg')
    expect(exportPayload.data.csvText).not.toContain('tax-secret.pdf')
  })

})
