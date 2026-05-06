import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let mobileAdminId = ''
let originalMobileAdminRoles: unknown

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
      status: 'active',
      roles: originalMobileAdminRoles as any
    }
  })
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
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetMobileAdminState()
})

afterEach(async () => {
  await resetMobileAdminState()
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
        permissions: ['dashboard.view', 'system.accounts.manage', 'system.audit.view', 'system.accounts.manage'],
        reason: 'contract test permissions'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        code: 'pc_admin',
        permissions: ['dashboard.view', 'system.accounts.manage', 'system.audit.view'],
        reason: 'contract test permissions'
      }
    })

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
})
