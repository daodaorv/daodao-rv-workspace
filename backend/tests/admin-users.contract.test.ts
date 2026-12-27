// Historical account-risk contract cases are retained as skipped references until the test suite is rewritten around Account.status.
// @ts-nocheck
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''
let inviteReferrerId = ''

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

async function resetCustomerState() {
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletFreezeLedger\` WHERE \`accountId\` = '${customerId}'`).catch(() => undefined)
  await prisma.walletTransaction.deleteMany({
    where: {
      accountId: customerId,
      source: 'WALLET_FREEZE_DEDUCTION'
    }
  })
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'users',
      targetId: customerId
    }
  })

  await prisma.shareRecord.deleteMany({
    where: {
      accountId: customerId,
      scene: 'vehicle',
      method: 'wechat',
      businessId: 'vehicle_001'
    }
  })

  await prisma.account.update({
    where: { id: customerId },
    data: {
      status: 'active',
      referredById: null,
      referredAt: null,
      balance: 500000
    }
  })

}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customer, inviteReferrer] = await Promise.all([
    prisma.account.findUnique({
      where: { phone: '13800000000' }
    }),
    prisma.account.findUnique({
      where: { phone: '13600000000' }
    })
  ])

  if (!customer || !inviteReferrer) {
    throw new Error('seeded invite relation accounts missing')
  }

  customerId = customer.id
  inviteReferrerId = inviteReferrer.id
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetCustomerState()
})

afterEach(async () => {
  await resetCustomerState()
})

afterAll(async () => {
  await app.close()
})

describe('admin users contract', () => {

  it('reads customer details only while the mobile employee retains platform permission', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const staff = await prisma.account.create({ data: {
      phone: '13900009492', passwordHash, nickname: '用户中心验收', userType: 'staff', staffScope: 'headquarters', roles
    } })
    try {
      const token = await login(staff.phone)
      const headers = { authorization: 'Bearer ' + token }
      const list = await app.inject({ method: 'GET', url: '/api/ops/v1/users?keyword=13800000000', headers })
      expect(list.statusCode).toBe(200)
      expect(list.json().data.users.map(row => row.id)).toEqual([customerId])
      const url = '/api/ops/v1/users/' + customerId
      const details = await app.inject({ method: 'GET', url, headers })
      expect(details.statusCode).toBe(200)
      expect(details.json().data).toMatchObject({ id: customerId, phone: '13800000000' })
      const change = { method: 'PATCH' as const, url: url + '/status', headers, payload: { status: 'frozen', reason: '隔离库账号状态核验' } }
      expect((await app.inject(change)).statusCode).toBe(200)
      expect(await prisma.adminAuditLog.count({ where: { targetId: customerId, actorId: staff.id, action: 'users.account.status.update' } })).toBe(1)
      const relation = { method: 'PATCH' as const, url: url + '/invite-relation', headers, payload: { action: 'rebind', referrerAccountId: inviteReferrerId, reason: '隔离库邀请关系核验' } }
      expect((await app.inject(relation)).statusCode).toBe(200)
      expect(await prisma.adminAuditLog.count({ where: { targetId: customerId, actorId: staff.id, action: 'users.invite_relation.update' } })).toBe(1)
      expect((await app.inject({ ...change, url: '/api/ops/v1/users/' + staff.id + '/status' })).statusCode).toBe(404)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      for (const path of ['/api/ops/v1/users', url]) {
        expect((await app.inject({ method: 'GET', url: path, headers })).statusCode).toBe(403)
      }
      expect((await app.inject(change)).statusCode).toBe(403)
      expect((await app.inject(relation)).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('requires pc admin authentication for the user list', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/users?page=1&pageSize=10'
    })

    expect(response.statusCode).toBe(401)
  })

  it('lists users with account risk and business summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/users?userType=customer&keyword=13800000000&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        users: expect.arrayContaining([
          expect.objectContaining({
            id: customerId,
            phone: '13800000000',
            userType: 'customer',
            status: 'active',
            balance: expect.any(Number),
            summary: expect.objectContaining({
              orderCount: expect.any(Number),
              couponCount: expect.any(Number),
              contactCount: expect.any(Number),
              walletTransactionCount: expect.any(Number)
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
    expect(JSON.stringify(response.json().data)).not.toContain('DL-ADMIN-USER-001')
    expect(JSON.stringify(response.json().data)).not.toContain('admin-user-license-front.jpg')
    expect(response.json().data.users[0]).not.toHaveProperty('driverLicense')
  })

  it('returns user detail without persistent driver-license review', async () => {
    await prisma.walletTransaction.create({
      data: {
        accountId: customerId,
        type: 'INCOME',
        source: 'CONTRACT_ASSET_FIXTURE',
        status: 'success',
        amount: 12345,
        balanceAfter: 512345,
        description: 'admin user asset aggregation fixture',
        relatedType: 'contract',
        relatedId: 'asset-fixture-1'
      }
    })
    await prisma.shareRecord.create({
      data: {
        accountId: customerId,
        scene: 'vehicle',
        method: 'wechat',
        businessId: 'vehicle_001',
        viewCount: 3,
        conversionCount: 1
      }
    })
    await prisma.ratingReview.create({
      data: {
        accountId: customerId,
        orderId: 'asset-rating-order',
        type: 'vehicle',
        targetId: 'vehicle_001',
        targetName: '澶ч€氭埧杞?V90',
        rating: 5,
        content: 'Great vehicle',
        images: [],
        tags: ['clean'],
        status: 'PUBLISHED',
        rewardPoints: 20
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    const detailPayload = detailResponse.json()
    expect(detailPayload).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        phone: '13800000000',
        assetOverview: expect.objectContaining({
          walletTransactionCount: expect.any(Number),
          inviteRewardLedgerCount: expect.any(Number),
          ratingReviewCount: expect.any(Number),
          shareRecordCount: expect.any(Number),
          shareViewCount: expect.any(Number),
          shareConversionCount: expect.any(Number),
          ratingRewardPoints: expect.any(Number)
        }),
        walletTransactions: expect.arrayContaining([
          expect.objectContaining({
            type: 'INCOME',
            source: 'CONTRACT_ASSET_FIXTURE',
            amount: 123.45,
            balanceAfter: 5123.45,
            description: 'admin user asset aggregation fixture'
          })
        ]),
        invite: expect.objectContaining({
          referrer: null,
          invitedAccounts: expect.any(Array)
        }),
        inviteRewardLedgers: expect.any(Array),
        ratingReviews: expect.arrayContaining([
          expect.objectContaining({
            type: 'vehicle',
            targetName: '澶ч€氭埧杞?V90',
            rating: 5,
            rewardPoints: 20
          })
        ]),
        shareRecords: expect.arrayContaining([
          expect.objectContaining({
            scene: 'vehicle',
            method: 'wechat',
            businessId: 'vehicle_001',
            viewCount: 3,
            conversionCount: 1
          })
        ]),
        contacts: expect.any(Array),
        recentOrders: expect.any(Array),
        wallet: expect.objectContaining({
          balance: expect.any(Number)
        })
      }
    })
    expect(detailPayload.data.contacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          idCard: '330102********1234',
          sensitiveMasked: true
        })
      ])
    )
    expect(JSON.stringify(detailPayload.data)).not.toContain('330102199001011234')
    expect(detailPayload.data).not.toHaveProperty('driverLicense')
    expect(detailPayload.data.contacts[0]).not.toHaveProperty('driverLicenseNo')

  })

  it('freezes and restores a user account status', async () => {
    const freezeResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'frozen',
        reason: 'risk review'
      }
    })

    expect(freezeResponse.statusCode).toBe(200)
    expect(freezeResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        status: 'frozen'
      }
    })

    const restoreResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'active',
        reason: 'risk cleared'
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'users',
        action: 'users.account.status.update',
        targetType: 'account',
        targetId: customerId
      },
      orderBy: { createdAt: 'asc' }
    })

    expect(auditLogs).toHaveLength(2)
    expect(auditLogs[0]).toMatchObject({
      reason: 'risk review'
    })
    expect(auditLogs[0]?.after).toMatchObject({
      status: 'frozen'
    })
    expect(auditLogs[1]).toMatchObject({
      reason: 'risk cleared'
    })
    expect(auditLogs[1]?.before).toMatchObject({
      status: 'frozen'
    })

    expect(restoreResponse.statusCode).toBe(200)
    expect(restoreResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        status: 'active'
      }
    })
  })

  it.skip('updates user risk markers with audit traceability', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/risk`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        riskLevel: 'restricted',
        riskTags: [' late_return ', 'deposit_issue', 'late_return', ''],
        riskRemark: 'Needs deposit pre-check',
        reason: 'manual risk review'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        riskLevel: 'restricted',
        riskTags: ['late_return', 'deposit_issue'],
        riskRemark: 'Needs deposit pre-check',
        riskUpdatedAt: expect.any(String),
        riskUpdatedById: expect.any(String),
        reason: 'manual risk review'
      }
    })

    const account = await prisma.account.findUnique({
      where: { id: customerId }
    })
    expect(account).toMatchObject({
      riskLevel: 'restricted',
      riskRemark: 'Needs deposit pre-check',
      riskUpdatedById: expect.any(String)
    })
    expect(account?.riskTags).toEqual(['late_return', 'deposit_issue'])
    expect(account?.riskUpdatedAt).toBeInstanceOf(Date)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'users',
        action: 'users.risk.update',
        targetType: 'account',
        targetId: customerId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'manual risk review'
    })
    expect(auditLog?.before).toMatchObject({
      riskLevel: 'normal',
      riskTags: []
    })
    expect(auditLog?.after).toMatchObject({
      riskLevel: 'restricted',
      riskTags: ['late_return', 'deposit_issue'],
      riskRemark: 'Needs deposit pre-check'
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        riskLevel: 'restricted',
        riskTags: ['late_return', 'deposit_issue'],
        riskRemark: 'Needs deposit pre-check'
      }
    })
  })

  it.skip('requires second confirmation before blocking user order creation by risk', async () => {
    const wrongConfirmResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/risk`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        riskLevel: 'blocked',
        riskTags: ['fraud_risk'],
        riskRemark: 'Order creation should be blocked',
        reason: 'manual block review',
        secondConfirmText: '确认拉黑用户'
      }
    })

    expect(wrongConfirmResponse.statusCode).toBe(400)
    expect(wrongConfirmResponse.json()).toMatchObject({
      code: 400,
      message: 'user risk block second confirmation mismatch'
    })

    const unchangedAccount = await prisma.account.findUniqueOrThrow({
      where: { id: customerId }
    })
    expect(unchangedAccount).toMatchObject({
      riskLevel: 'normal',
      riskRemark: null
    })
    expect(unchangedAccount.riskTags).toEqual([])

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/risk`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        riskLevel: 'blocked',
        riskTags: ['fraud_risk'],
        riskRemark: 'Order creation should be blocked',
        reason: 'manual block review',
        secondConfirmText: '确认阻断用户下单'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: customerId,
        riskLevel: 'blocked',
        riskTags: ['fraud_risk'],
        riskRemark: 'Order creation should be blocked',
        reason: 'manual block review'
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'users',
        action: 'users.risk.update',
        targetType: 'account',
        targetId: customerId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      reason: 'manual block review'
    })
    expect(auditLog?.metadata).toMatchObject({
      userType: 'customer',
      highRiskSecondConfirm: true,
      secondConfirmText: '确认阻断用户下单'
    })
  })

  it('governs invite relations with freeze, clear, restore and rebind audit logs', async () => {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        referredById: inviteReferrerId,
        referredAt: new Date('2026-05-06T08:00:00.000Z')
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        invite: {
          relation: {
            accountId: customerId,
            status: 'active',
            referredById: inviteReferrerId,
            referredAt: '2026-05-06T08:00:00.000Z'
          },
          referrer: {
            id: inviteReferrerId,
            phone: '13600000000'
          }
        }
      }
    })

    const freezeResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'freeze',
        reason: 'abnormal invitation review'
      }
    })

    expect(freezeResponse.statusCode).toBe(200)
    expect(freezeResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerId,
        status: 'frozen',
        referredById: inviteReferrerId,
        reason: 'abnormal invitation review'
      }
    })

    const clearResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'clear',
        reason: 'fraud relation confirmed'
      }
    })

    expect(clearResponse.statusCode).toBe(200)
    expect(clearResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerId,
        status: 'cleared',
        referredById: inviteReferrerId,
        reason: 'fraud relation confirmed'
      }
    })

    const restoreResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'restore',
        reason: 'appeal accepted'
      }
    })

    expect(restoreResponse.statusCode).toBe(200)
    expect(restoreResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerId,
        status: 'active',
        referredById: inviteReferrerId,
        reason: 'appeal accepted'
      }
    })

    const selfInviteResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'rebind',
        referrerAccountId: customerId,
        reason: 'invalid self invite'
      }
    })
    expect(selfInviteResponse.statusCode).toBe(400)

    const missingReferrerResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'rebind',
        referrerAccountId: 'missing-referrer-account',
        reason: 'invalid referrer'
      }
    })
    expect(missingReferrerResponse.statusCode).toBe(404)

    const rebindResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(customerId)}/invite-relation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'rebind',
        inviteCode: 'DDCOMM01',
        reason: 'manual referrer correction'
      }
    })

    expect(rebindResponse.statusCode).toBe(200)
    expect(rebindResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerId,
        status: 'active',
        referredById: inviteReferrerId,
        reason: 'manual referrer correction'
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'users',
        action: 'users.invite_relation.update',
        targetType: 'account',
        targetId: customerId
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })

    expect(auditLogs.map((log) => log.reason)).toEqual([
      'abnormal invitation review',
      'fraud relation confirmed',
      'appeal accepted',
      'manual referrer correction'
    ])
    expect(auditLogs[0]?.before).toMatchObject({ status: 'active', referredById: inviteReferrerId })
    expect(auditLogs[0]?.after).toMatchObject({ status: 'frozen', referredById: inviteReferrerId })
    expect(auditLogs[1]?.after).toMatchObject({ status: 'cleared', referredById: inviteReferrerId })
    expect(auditLogs[3]?.after).toMatchObject({ status: 'active', referredById: inviteReferrerId })
  })

  it('creates, releases and deducts wallet freeze ledgers with audit traceability', async () => {
    const { id: walletAccountId } = await prisma.account.create({ data: {
      phone: '13800009665', nickname: '钱包冻结测试', passwordHash: 'unused-by-this-test',
      userType: 'customer', roles: [], balance: 500000
    } })
    try {
      await prisma.walletFundingLot.create({ data: {
        accountId: walletAccountId, fundingType: 'commission', sourceType: 'wallet_freeze_fixture',
        sourceId: walletAccountId, originalAmount: 500000, remainingAmount: 500000,
        refundableAmount: 0, withdrawableAmount: 500000, status: 'active'
      } })
      const createFreeze = (amount: number) => app.inject({
        method: 'POST',
        url: `/api/admin/v1/users/${encodeURIComponent(walletAccountId)}/wallet-freezes`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          amount,
          freezeType: 'risk_review',
          reason: 'deposit dispute hold'
        }
      })

      const createResponse = await createFreeze(120)
      expect(createResponse.statusCode).toBe(200)
      const createdFreeze = createResponse.json().data
      expect(createdFreeze).toMatchObject({
        id: expect.any(String),
        accountId: walletAccountId,
        freezeType: 'risk_review',
        status: 'active',
        amount: 120,
        remainingAmount: 120,
        reason: 'deposit dispute hold',
        operatedById: expect.any(String),
        createdAt: expect.any(String)
      })

      const detailResponse = await app.inject({
        method: 'GET',
        url: `/api/admin/v1/users/${encodeURIComponent(walletAccountId)}`,
        headers: {
          authorization: `Bearer ${adminToken}`
        }
      })

      expect(detailResponse.statusCode).toBe(200)
      expect(detailResponse.json()).toMatchObject({
        code: 0,
        data: {
          wallet: {
            balance: 5000,
            manualFrozenAmount: 120,
            availableBalance: 4880,
            frozenAmount: 120
          },
          walletFreezeLedgers: [
            expect.objectContaining({
              id: createdFreeze.id,
              status: 'active',
              amount: 120,
              remainingAmount: 120,
              reason: 'deposit dispute hold'
            })
          ]
        }
      })

      const releaseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/users/${encodeURIComponent(walletAccountId)}/wallet-freezes/${encodeURIComponent(createdFreeze.id)}/release`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          reason: 'manual review cleared'
        }
      })

      expect(releaseResponse.statusCode).toBe(200)
      expect(releaseResponse.json()).toMatchObject({
        code: 0,
        data: {
          id: createdFreeze.id,
          status: 'released',
          remainingAmount: 0,
          releaseReason: 'manual review cleared'
        }
      })
      const releasedAccount = await prisma.account.findUnique({
        where: { id: walletAccountId },
        select: { balance: true }
      })
      expect(releasedAccount?.balance).toBe(500000)

      const createDeductFreezeResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/users/${encodeURIComponent(walletAccountId)}/wallet-freezes`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          amount: 80,
          freezeType: 'incident_compensation',
          relatedType: 'order_incident',
          relatedId: 'incident-freeze-001',
          reason: 'incident compensation reserve'
        }
      })
      expect(createDeductFreezeResponse.statusCode).toBe(200)
      const deductFreeze = createDeductFreezeResponse.json().data

      const deduct = () => app.inject({
        method: 'POST',
        url: `/api/admin/v1/users/${encodeURIComponent(walletAccountId)}/wallet-freezes/${encodeURIComponent(deductFreeze.id)}/deduct`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          reason: 'incident compensation confirmed'
        }
      })

      const reserve = await prisma.walletFreezeLedger.create({ data: {
        accountId: walletAccountId, freezeNo: crypto.randomUUID(), freezeType: 'manual',
        amount: 492001, remainingAmount: 492001, reason: '模拟其余冻结超过余额'
      } })
      const where = { accountId: walletAccountId }
      expect((await deduct()).statusCode).toBe(409)
      expect(await prisma.walletFreezeLedger.findUniqueOrThrow({ where: { id: deductFreeze.id } })).toMatchObject({ status: 'active', remainingAmount: 8000, deductedAmount: 0 })
      expect(await prisma.walletFundingMovement.count({ where })).toBe(0)
      expect(await prisma.walletTransaction.count({ where })).toBe(0)
      expect((await prisma.account.findUniqueOrThrow({ where: { id: walletAccountId } })).balance).toBe(500000)
      await prisma.walletFreezeLedger.update({ where: { id: reserve.id }, data: { amount: 492000, remainingAmount: 492000 } })
      const attempts = await Promise.all([deduct(), deduct()])
      expect(attempts.map(response => response.statusCode).sort()).toEqual([200, 409])
      const deductResponse = attempts.find(response => response.statusCode === 200)!
      expect(await prisma.walletFundingLot.findFirstOrThrow({ where })).toMatchObject({ remainingAmount: 492000, consumedAmount: 8000 })
      expect(await prisma.walletFundingMovement.count({ where })).toBe(1)
      expect(await prisma.walletTransaction.count({ where })).toBe(1)
      const active = await prisma.walletFreezeLedger.aggregate({ where: { ...where, status: 'active' }, _sum: { remainingAmount: true } })
      expect(active._sum.remainingAmount).toBe(492000)
      await prisma.walletFreezeLedger.update({ where: { id: reserve.id }, data: { status: 'released', remainingAmount: 0, releasedAmount: 492000 } })
      const holds = await Promise.all([createFreeze(3000), createFreeze(3000)])
      expect(holds.map(response => response.statusCode).sort()).toEqual([200, 409])
      expect(deductResponse.statusCode).toBe(200)
      expect(deductResponse.json()).toMatchObject({
        code: 0,
        data: {
          id: deductFreeze.id,
          status: 'deducted',
          deductedAmount: 80,
          remainingAmount: 0,
          deductReason: 'incident compensation confirmed',
          walletTransaction: {
            type: 'EXPENSE',
            source: 'WALLET_FREEZE_DEDUCTION',
            relatedType: 'wallet_freeze_ledger',
            relatedId: deductFreeze.id,
            amount: 80,
            balance: 4920
          }
        }
      })

      const account = await prisma.account.findUnique({
        where: { id: walletAccountId },
        select: { balance: true }
      })
      expect(account?.balance).toBe(492000)

      const auditLogs = await prisma.adminAuditLog.findMany({
        where: {
          module: 'users',
          targetType: 'wallet_freeze_ledger',
          targetId: {
            in: [createdFreeze.id, deductFreeze.id]
          }
        },
        orderBy: [{ createdAt: 'asc' }]
      })

      expect(auditLogs.map((log) => log.action)).toEqual([
        'users.wallet_freeze.create',
        'users.wallet_freeze.release',
        'users.wallet_freeze.create',
        'users.wallet_freeze.deduct'
      ])
    } finally {
      const freezes = await prisma.walletFreezeLedger.findMany({ where: { accountId: walletAccountId }, select: { id: true } })
      await prisma.adminAuditLog.deleteMany({ where: { module: 'users', targetType: 'wallet_freeze_ledger', targetId: { in: freezes.map(freeze => freeze.id) } } })
      await prisma.walletFreezeLedger.deleteMany({ where: { accountId: walletAccountId } })
      await prisma.walletFundingMovement.deleteMany({ where: { accountId: walletAccountId } })
      await prisma.walletFundingLot.deleteMany({ where: { accountId: walletAccountId } })
      await prisma.walletTransaction.deleteMany({ where: { accountId: walletAccountId } })
      await prisma.account.delete({ where: { id: walletAccountId } })
    }
  })

  it.skip('exports filtered users with risk markers and audit traceability', async () => {
    await prisma.account.update({
      where: { id: customerId },
      data: {
        riskLevel: 'watch',
        riskTags: ['late_return', 'deposit_issue'],
        riskRemark: 'Needs export follow-up',
        riskUpdatedAt: new Date(),
        riskUpdatedById: customerId
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/users/export?userType=customer&status=active&riskLevel=watch&keyword=13800000000&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        exportBatchNo: expect.stringMatching(/^AUX\d{8}[A-Z0-9]{6}$/),
        generatedAt: expect.any(String),
        summary: {
          total: expect.any(Number),
          statuses: expect.objectContaining({
            active: expect.any(Number)
          }),
          riskLevels: expect.objectContaining({
            watch: expect.any(Number)
          })
        },
        rows: expect.arrayContaining([
          expect.objectContaining({
            id: customerId,
            phone: '13800000000',
            userType: 'customer',
            status: 'active',
            riskLevel: 'watch',
            riskTagsText: 'late_return,deposit_issue',
            riskRemark: 'Needs export follow-up',
            orderCount: expect.any(Number),
            walletTransactionCount: expect.any(Number)
          })
        ]),
        csvText: expect.stringContaining('id,phone,nickname,userType,status,riskLevel,riskTagsText')
      }
    })
    expect(response.json().data.csvText).toContain('Needs export follow-up')
    expect(JSON.stringify(response.json().data)).not.toContain('driverLicenseFront')
    expect(JSON.stringify(response.json().data)).not.toContain('idCard')
    expect(JSON.stringify(response.json().data)).not.toContain('bankAccount')
    expect(JSON.stringify(response.json().data)).not.toContain('DL-ADMIN-USER-001')
    expect(JSON.stringify(response.json().data)).not.toContain('admin-user-license-front.jpg')

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'users',
        action: 'users.export',
        targetType: 'account_export'
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'user export'
    })
    expect(auditLog?.metadata).toMatchObject({
      filters: {
        userType: 'customer',
        status: 'active',
        riskLevel: 'watch',
        keyword: '13800000000'
      },
      total: expect.any(Number)
    })

    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/users/export',
      headers: {
        authorization: `Bearer ${await login('13800000000')}`
      }
    })
    expect(forbiddenResponse.statusCode).toBe(403)
  })
})
