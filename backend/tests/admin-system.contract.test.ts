import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { clearManualVerificationData } from '../src/services/test-data-service.js'
import { roleDefinitions } from '../src/services/system-role-service.js'
import { systemSettingsCategories } from '../src/services/system-settings-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let mobileAdminId = ''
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
const staffApplicantPhones = ['13855550101', '13855550102', '13855550103', '13855550104', '13855550105']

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

async function resetMobileAdminState() {
  await prisma.account.update({
    where: { id: mobileAdminId },
    data: {
      userType: 'mobile_admin',
      status: 'active',
      roles: originalMobileAdminRoles as any,
      adminStoreId: null,
      adminOrganizationId: null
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

async function cleanupStaffApplicationFixtures() {
  const accounts = await prisma.account.findMany({
    where: {
      phone: {
        in: staffApplicantPhones
      }
    },
    select: {
      id: true
    }
  })
  const accountIds = accounts.map((account) => account.id)

  if (accountIds.length > 0) {
    const quotedIds = accountIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(',')
    await prisma.$executeRawUnsafe(`DELETE FROM "StaffAccountApplication" WHERE "accountId" IN (${quotedIds})`).catch(() => undefined)
    await prisma.session.deleteMany({
      where: {
        accountId: {
          in: accountIds
        }
      }
    })
    await prisma.adminAuditLog.deleteMany({
      where: {
        module: 'system',
        action: 'system.account_application.review',
        targetId: {
          in: accountIds
        }
      }
    })
    await prisma.account.deleteMany({
      where: {
        id: {
          in: accountIds
        }
      }
    })
  }
}

async function cleanupApprovalFlowFixtures() {
  await prisma.$executeRawUnsafe('DELETE FROM "ApprovalFlowInstanceNode" WHERE "instanceId" IN (SELECT "id" FROM "ApprovalFlowInstance" WHERE "businessId" = \'DDR30-BIZ-001\')').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "ApprovalFlowInstance" WHERE "businessId" = \'DDR30-BIZ-001\'').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "ApprovalFlowNode" WHERE "flowId" IN (SELECT "id" FROM "ApprovalFlow" WHERE "roleCode" = \'mobile_admin\')').catch(() => undefined)
  await prisma.$executeRawUnsafe('DELETE FROM "ApprovalFlow" WHERE "roleCode" = \'mobile_admin\'').catch(() => undefined)
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'system',
      action: {
        in: [
          'system.approval_flow.update',
          'system.approval_flow_instance.create',
          'system.approval_flow_node.review'
        ]
      },
      reason: {
        in: [
          'DDR30 complex flow contract',
          'DDR30 create instance contract',
          'DDR30 first signer approves SLA node'
        ]
      }
    }
  })
}

async function restoreSystemSettingFixtures() {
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

async function registerStaffApplicant(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      password: 'Passw0rd!',
      nickname: `员工申请${phone.slice(-2)}`
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const mobileAdmin = await prisma.account.findUnique({
    where: { phone: '13700000000' }
  })

  if (!mobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }

  mobileAdminId = mobileAdmin.id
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
  await cleanupStaffApplicationFixtures()
  await cleanupApprovalFlowFixtures()
})

afterEach(async () => {
  await cleanupApprovalFlowFixtures()
  await cleanupStaffApplicationFixtures()
  await restoreSystemSettingFixtures()
  await resetMobileAdminState()
  await restoreRolePermissionFixtures()
})

afterAll(async () => {
  await app.close()
})

describe('admin system rbac audit contract', () => {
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
            userType: 'mobile_admin',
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
    expect(account?.roles).toEqual(rolePayload)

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

    const approvalFlowResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/approval-flows',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(approvalFlowResponse.statusCode).toBe(200)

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
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        settings: expect.arrayContaining([
          expect.objectContaining({
            category: 'map',
            label: '地图服务',
            config: expect.objectContaining({
              provider: expect.any(String)
            })
          }),
          expect.objectContaining({
            category: 'payment',
            label: '支付中心'
          }),
          expect.objectContaining({
            category: 'store_fee',
            label: '门店费用'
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
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/settings/map',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        config: {
          provider: 'amap',
          geocodeEnabled: true,
          webServiceKey: 'amap-webservice-secret',
          securityJsCode: 'security-js-secret',
          regionHint: '杭州'
        },
        reason: '配置高德地图地址解析'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        category: 'map',
        config: {
          provider: 'amap',
          geocodeEnabled: true,
          webServiceKey: 'amap-webservice-secret',
          securityJsCode: 'security-js-secret',
          regionHint: '杭州'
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
          provider: 'amap',
          webServiceKey: 'amap-webservice-secret',
          securityJsCode: 'security-js-secret',
          regionHint: '杭州'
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
            reason: '配置高德地图地址解析',
            after: expect.objectContaining({
              category: 'map',
              config: expect.objectContaining({
                provider: 'amap',
                webServiceKey: '[REDACTED]',
                securityJsCode: '[REDACTED]',
                regionHint: '杭州'
              })
            })
          })
        ])
      }
    })

    expect(JSON.stringify(auditResponse.json())).not.toContain('amap-webservice-secret')
    expect(JSON.stringify(auditResponse.json())).not.toContain('security-js-secret')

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
    expect(JSON.stringify(auditResponse.json())).not.toContain('iot-ak')
    expect(JSON.stringify(auditResponse.json())).not.toContain('iot-sk')
    expect(JSON.stringify(auditResponse.json())).not.toContain('callback-secret')
  })

  it('persists notification channel settings with audit traceability', async () => {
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
          smsApiEndpoint: 'https://sms.daodao.example/send',
          smsSignName: '叨叨房车',
          smsCallbackUrl: 'https://api.daodao.example/api/admin/v1/notifications/sms/callback',
          smsTemplateOrderCreated: 'SMS_ORDER_CREATED',
          smsTemplatePickupReminder: 'SMS_PICKUP_REMINDER',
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
          smsApiEndpoint: 'https://sms.daodao.example/send',
          smsSignName: '叨叨房车',
          smsCallbackUrl: 'https://api.daodao.example/api/admin/v1/notifications/sms/callback',
          smsTemplateOrderCreated: 'SMS_ORDER_CREATED',
          smsTemplatePickupReminder: 'SMS_PICKUP_REMINDER',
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

  it('adds and clears marked manual verification test data with audit traceability', async () => {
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
        reason: 'contract test add manual verification data'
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
    expect(seedSummary.domainsTotal).toBe(16)
    expect(seedSummary.domainsReady).toBe(seedSummary.domainsTotal)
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
    expect(domainByKey.get('crowdfunding')).toMatchObject({ label: '众筹业务', ready: true })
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
    expect(domainByKey.get('governance')).toMatchObject({ label: '审批权限与审计', ready: true })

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
        reason: 'contract test add manual verification data'
      }
    })
    expect(seedAuditCount).toBe(1)

    const clearResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/system/test-data/clear',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'contract test clear manual verification data'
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
        reason: 'contract test clear manual verification data'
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

  it('reviews staff account applications and upgrades approved applicants', async () => {
    const applicantToken = await registerStaffApplicant(staffApplicantPhones[0])
    const rejectApplicantToken = await registerStaffApplicant(staffApplicantPhones[1])

    const submitResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/users/staff-applications',
      headers: {
        authorization: `Bearer ${applicantToken}`
      },
      payload: {
        targetUserType: 'mobile_admin',
        roleCode: 'mobile_admin',
        applicantName: '移动员工申请人',
        applicantPhone: staffApplicantPhones[0],
        identityDocumentNo: '330102199001011234',
        identityDocumentFront: 'https://example.com/id-front.jpg',
        identityDocumentBack: 'https://example.com/id-back.jpg',
        reason: '申请处理现场执行记录'
      }
    })

    expect(submitResponse.statusCode).toBe(200)
    const submittedApplication = submitResponse.json().data
    expect(submittedApplication).toMatchObject({
      id: expect.any(String),
      applicationNo: expect.stringMatching(/^SAA\d{8}[A-Z0-9]{6}$/),
      status: 'pending',
      targetUserType: 'mobile_admin',
      roleCode: 'mobile_admin',
      applicantPhone: staffApplicantPhones[0]
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/users/staff-applications',
      headers: {
        authorization: `Bearer ${applicantToken}`
      },
      payload: {
        targetUserType: 'mobile_admin',
        roleCode: 'mobile_admin',
        applicantName: '移动员工申请人',
        applicantPhone: staffApplicantPhones[0],
        reason: '重复申请'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const ownListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/users/staff-applications?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${applicantToken}`
      }
    })
    expect(ownListResponse.statusCode).toBe(200)
    expect(ownListResponse.json().data.applications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: submittedApplication.id,
          status: 'pending'
        })
      ])
    )

    const otherListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/users/staff-applications?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${rejectApplicantToken}`
      }
    })
    expect(otherListResponse.statusCode).toBe(200)
    expect(otherListResponse.json().data.applications).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: submittedApplication.id
        })
      ])
    )

    const adminListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/account-applications?status=pending&targetUserType=mobile_admin&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(adminListResponse.statusCode).toBe(200)
    expect(adminListResponse.json().data.applications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: submittedApplication.id,
          applicant: expect.objectContaining({
            phone: staffApplicantPhones[0]
          })
        })
      ])
    )

    const forbiddenListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/account-applications',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(forbiddenListResponse.statusCode).toBe(403)

    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/system/account-applications/${encodeURIComponent(submittedApplication.id)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: '资料齐全，允许进入移动管理端'
      }
    })
    expect(approveResponse.statusCode).toBe(200)
    expect(approveResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: submittedApplication.id,
        status: 'approved',
        reviewRemark: '资料齐全，允许进入移动管理端',
        account: {
          phone: staffApplicantPhones[0],
          userType: 'mobile_admin',
          roles: [
            expect.objectContaining({
              code: 'mobile_admin'
            })
          ]
        }
      }
    })

    const loginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone: staffApplicantPhones[0],
        password: 'Passw0rd!'
      }
    })
    expect(loginResponse.statusCode).toBe(200)
    expect(loginResponse.json().data.user).toMatchObject({
      phone: staffApplicantPhones[0],
      userType: 'mobile_admin',
      roles: [
        expect.objectContaining({
          code: 'mobile_admin'
        })
      ]
    })

    const opsWorkbenchResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/workbench',
      headers: {
        authorization: `Bearer ${loginResponse.json().data.token}`
      }
    })
    expect(opsWorkbenchResponse.statusCode).toBe(200)

    const rejectSubmitResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/users/staff-applications',
      headers: {
        authorization: `Bearer ${rejectApplicantToken}`
      },
      payload: {
        targetUserType: 'pc_admin',
        roleCode: 'store_operator',
        applicantName: '门店员工申请人',
        applicantPhone: staffApplicantPhones[1],
        storeId: 'store_hz_001',
        businessLicenseImage: 'https://example.com/business-license.jpg',
        reason: '申请门店运营后台权限'
      }
    })
    expect(rejectSubmitResponse.statusCode).toBe(200)

    const rejectResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/system/account-applications/${encodeURIComponent(rejectSubmitResponse.json().data.id)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: '门店资料不完整'
      }
    })
    expect(rejectResponse.statusCode).toBe(200)
    expect(rejectResponse.json()).toMatchObject({
      code: 0,
      data: {
        status: 'rejected',
        reviewRemark: '门店资料不完整',
        account: {
          phone: staffApplicantPhones[1],
          userType: 'customer',
          roles: [
            expect.objectContaining({
              code: 'normal'
            })
          ]
        }
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'system',
        action: 'system.account_application.review',
        targetType: 'staff_account_application'
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
    expect(auditLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetId: submittedApplication.id,
          reason: '资料齐全，允许进入移动管理端'
        }),
        expect.objectContaining({
          targetId: rejectSubmitResponse.json().data.id,
          reason: '门店资料不完整'
        })
      ])
    )
  })
  it('configures approval flows, invites unregistered staff, resets passwords, and bulk reviews applications', async () => {
    const flowListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/approval-flows',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(flowListResponse.statusCode).toBe(200)
    expect(flowListResponse.json().data.flows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'store_operator',
          targetUserType: 'pc_admin',
          steps: expect.arrayContaining([
            expect.objectContaining({ stepCode: 'store_binding_review' })
          ])
        })
      ])
    )

    const updateFlowResponse = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/approval-flows/store_operator',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        enabled: true,
        steps: [
          { stepCode: 'store_binding_review', stepName: '门店绑定复核', approverRoleCode: 'pc_admin', required: true },
          { stepCode: 'permission_review', stepName: '权限模板复核', approverRoleCode: 'pc_admin', required: true }
        ],
        reason: '门店账号需要双节点复核'
      }
    })
    expect(updateFlowResponse.statusCode).toBe(200)
    expect(updateFlowResponse.json().data).toMatchObject({
      roleCode: 'store_operator',
      enabled: true,
      steps: [
        expect.objectContaining({ stepCode: 'store_binding_review', stepName: '门店绑定复核' }),
        expect.objectContaining({ stepCode: 'permission_review', stepName: '权限模板复核' })
      ]
    })

    const inviteResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/system/account-invitations',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        phone: staffApplicantPhones[2],
        nickname: '杭州门店运营',
        targetUserType: 'pc_admin',
        roleCode: 'store_operator',
        storeId: 'store_hz_001',
        password: 'IssuePass9!',
        reason: '未注册手机号邀请门店运营入驻'
      }
    })
    expect(inviteResponse.statusCode).toBe(200)
    expect(inviteResponse.json().data).toMatchObject({
      issuedPassword: 'IssuePass9!',
      account: expect.objectContaining({
        phone: staffApplicantPhones[2],
        userType: 'pc_admin',
        adminStoreId: 'store_hz_001',
        roles: [expect.objectContaining({ code: 'store_operator' })]
      })
    })

    const invitedLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone: staffApplicantPhones[2],
        password: 'IssuePass9!'
      }
    })
    expect(invitedLoginResponse.statusCode).toBe(200)

    const resetResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/system/accounts/${encodeURIComponent(inviteResponse.json().data.account.id)}/password-reset`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        password: 'ResetPass9!',
        reason: '离职交接后重置门店运营密码'
      }
    })
    expect(resetResponse.statusCode).toBe(200)
    expect(resetResponse.json().data).toMatchObject({
      accountId: inviteResponse.json().data.account.id,
      issuedPassword: 'ResetPass9!',
      sessionInvalidatedCount: expect.any(Number)
    })

    const oldPasswordLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone: staffApplicantPhones[2],
        password: 'IssuePass9!'
      }
    })
    expect(oldPasswordLoginResponse.statusCode).toBe(401)

    const resetPasswordLoginResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        phone: staffApplicantPhones[2],
        password: 'ResetPass9!'
      }
    })
    expect(resetPasswordLoginResponse.statusCode).toBe(200)

    const applicantTokens = await Promise.all([
      registerStaffApplicant(staffApplicantPhones[3]),
      registerStaffApplicant(staffApplicantPhones[4])
    ])
    const submittedApplications = [] as Array<{ id: string }>
    for (const [index, token] of applicantTokens.entries()) {
      const submitResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/users/staff-applications',
        headers: {
          authorization: `Bearer ${token}`
        },
        payload: {
          targetUserType: 'mobile_admin',
          roleCode: 'mobile_admin',
          applicantName: `批量审核员工${index + 1}`,
          applicantPhone: staffApplicantPhones[index + 3],
          reason: '申请移动管理端任务处理权限'
        }
      })
      expect(submitResponse.statusCode).toBe(200)
      submittedApplications.push(submitResponse.json().data)
    }

    const bulkReviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/system/account-applications/bulk-review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        applicationIds: submittedApplications.map((application) => application.id),
        action: 'approve',
        remark: '批量通过移动管理端账号申请'
      }
    })
    expect(bulkReviewResponse.statusCode).toBe(200)
    expect(bulkReviewResponse.json().data).toMatchObject({
      reviewed: [
        expect.objectContaining({ id: submittedApplications[0].id, status: 'approved' }),
        expect.objectContaining({ id: submittedApplications[1].id, status: 'approved' })
      ],
      failed: []
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'system',
        action: {
          in: [
            'system.approval_flow.update',
            'system.account_invitation.create',
            'system.account.password.reset',
            'system.account_application.review'
          ]
        }
      }
    })
    expect(auditLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'system.approval_flow.update', targetId: 'store_operator' }),
        expect.objectContaining({ action: 'system.account_invitation.create', reason: '未注册手机号邀请门店运营入驻' }),
        expect.objectContaining({ action: 'system.account.password.reset', reason: '离职交接后重置门店运营密码' }),
        expect.objectContaining({ action: 'system.account_application.review', reason: '批量通过移动管理端账号申请' })
      ])
    )
  })

  it('persists complex approval flows with countersign nodes, SLA and instances', async () => {
    const updateResponse = await app.inject({
      method: 'PUT',
      url: '/api/admin/v1/system/approval-flows/mobile_admin',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        enabled: true,
        consensusType: 'all',
        slaHours: 48,
        escalationRoleCode: 'pc_admin',
        steps: [
          {
            stepCode: 'identity_committee',
            stepName: 'Identity committee review',
            approverRoleCode: 'pc_admin',
            approverRoleCodes: ['pc_admin', 'mobile_admin'],
            required: true,
            requiredApprovals: 2,
            consensusType: 'quorum',
            slaHours: 12
          },
          {
            stepCode: 'ops_final_review',
            stepName: 'Operations final review',
            approverRoleCode: 'pc_admin',
            approverRoleCodes: ['pc_admin'],
            required: true,
            requiredApprovals: 1,
            consensusType: 'all',
            slaHours: 24
          }
        ],
        reason: 'DDR30 complex flow contract'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    const updatedFlow = updateResponse.json().data
    expect(updateResponse.json().data).toMatchObject({
      id: expect.any(String),
      roleCode: 'mobile_admin',
      targetUserType: 'mobile_admin',
      enabled: true,
      version: expect.any(Number),
      consensusType: 'all',
      slaHours: 48,
      escalationRoleCode: 'pc_admin',
      steps: [
        expect.objectContaining({
          stepCode: 'identity_committee',
          approverRoleCode: 'pc_admin',
          approverRoleCodes: ['pc_admin', 'mobile_admin'],
          requiredApprovals: 2,
          consensusType: 'quorum',
          slaHours: 12,
          sequence: 1
        }),
        expect.objectContaining({
          stepCode: 'ops_final_review',
          approverRoleCodes: ['pc_admin'],
          requiredApprovals: 1,
          slaHours: 24,
          sequence: 2
        })
      ]
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/approval-flows',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json().data.flows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'mobile_admin',
          version: updatedFlow.version,
          slaHours: 48,
          steps: expect.arrayContaining([
            expect.objectContaining({ stepCode: 'identity_committee', requiredApprovals: 2 })
          ])
        })
      ])
    )

    const instanceResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/system/approval-flows/mobile_admin/instances',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        businessType: 'staff_account_application',
        businessId: 'DDR30-BIZ-001',
        reason: 'DDR30 create instance contract',
        metadata: {
          applicantPhone: '139DDR30001'
        }
      }
    })

    expect(instanceResponse.statusCode).toBe(200)
    expect(instanceResponse.json().data).toMatchObject({
      id: expect.any(String),
      roleCode: 'mobile_admin',
      flowVersion: 1,
      businessType: 'staff_account_application',
      businessId: 'DDR30-BIZ-001',
      status: 'pending',
      slaDueAt: expect.any(String),
      nodes: [
        expect.objectContaining({
          id: expect.any(String),
          stepCode: 'identity_committee',
          approverRoleCodes: ['pc_admin', 'mobile_admin'],
          requiredApprovals: 2,
          status: 'pending',
          dueAt: expect.any(String),
          approvals: []
        }),
        expect.objectContaining({
          stepCode: 'ops_final_review',
          requiredApprovals: 1,
          status: 'pending',
          dueAt: expect.any(String)
        })
      ]
    })

    const instance = instanceResponse.json().data as { id: string; nodes: Array<{ id: string }> }
    const approvalResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/system/approval-flows/instances/${encodeURIComponent(instance.id)}/nodes/${encodeURIComponent(instance.nodes[0].id)}/approvals`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'DDR30 first signer approves SLA node'
      }
    })

    expect(approvalResponse.statusCode).toBe(200)
    expect(approvalResponse.json().data).toMatchObject({
      id: instance.id,
      status: 'pending',
      nodes: [
        expect.objectContaining({
          id: instance.nodes[0].id,
          status: 'pending',
          approvalCount: 1,
          requiredApprovals: 2,
          approvals: [
            expect.objectContaining({
              action: 'approve',
              actorId: expect.any(String),
              remark: 'DDR30 first signer approves SLA node',
              reviewedAt: expect.any(String)
            })
          ]
        }),
        expect.objectContaining({ status: 'pending' })
      ]
    })

    const instancesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/approval-flows/mobile_admin/instances?businessType=staff_account_application&businessId=DDR30-BIZ-001&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(instancesResponse.statusCode).toBe(200)
    expect(instancesResponse.json().data).toMatchObject({
      instances: [
        expect.objectContaining({
          id: instance.id,
          status: 'pending',
          nodes: expect.arrayContaining([
            expect.objectContaining({ stepCode: 'identity_committee', approvalCount: 1 })
          ])
        })
      ],
      pagination: {
        current: 1,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'system',
        action: {
          in: [
            'system.approval_flow.update',
            'system.approval_flow_instance.create',
            'system.approval_flow_node.review'
          ]
        },
        reason: {
          in: [
            'DDR30 complex flow contract',
            'DDR30 create instance contract',
            'DDR30 first signer approves SLA node'
          ]
        }
      }
    })
    expect(auditCount).toBe(3)
  })
})
