// Historical account-risk contract case is skipped after account-risk removal.
// @ts-nocheck
import bcrypt from 'bcryptjs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'
import { findSystemRoleDefinition, permissionCatalog, resolveRolePermissions, roleDefinitions } from '../src/services/system-role-service.js'

const LIMITED_PHONE = '13955550999'
const LIMITED_ROLE_CODE = 'contract_limited_admin'
const RBAC_ORDER_NO = 'ADMIN_RBAC_ORDER'
const LIMITED_ROLE = {
  id: 901,
  code: LIMITED_ROLE_CODE,
  name: '受限后台测试角色',
  type: 'admin'
}

let app: Awaited<ReturnType<typeof createApp>>
let limitedToken = ''
let customerToken = ''
let seededCustomerId = ''
let seededOrderId = ''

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

async function setLimitedPermissions(permissions: string[]) {
  await prisma.adminRolePermission.upsert({
    where: { roleCode: LIMITED_ROLE_CODE },
    update: {
      roleName: LIMITED_ROLE.name,
      roleType: LIMITED_ROLE.type,
      permissions
    },
    create: {
      roleCode: LIMITED_ROLE_CODE,
      roleName: LIMITED_ROLE.name,
      roleType: LIMITED_ROLE.type,
      permissions
    }
  })
}

async function ensureLimitedAdminAccount() {
  const passwordHash = await bcrypt.hash('Passw0rd!', 10)

  await prisma.account.upsert({
    where: { phone: LIMITED_PHONE },
    update: {
      passwordHash,
      nickname: '受限后台测试账号',
      userType: 'staff', staffScope: 'headquarters',
      status: 'active',
      roles: [LIMITED_ROLE]
    },
    create: {
      phone: LIMITED_PHONE,
      passwordHash,
      nickname: '受限后台测试账号',
      userType: 'staff', staffScope: 'headquarters',
      status: 'active',
      roles: [LIMITED_ROLE]
    }
  })
}

async function cleanupLimitedAdminAccount() {
  const account = await prisma.account.findUnique({
    where: { phone: LIMITED_PHONE },
    select: { id: true }
  })

  if (account) {
    await prisma.session.deleteMany({
      where: { accountId: account.id }
    })
    await prisma.account.delete({
      where: { id: account.id }
    })
  }

  await prisma.adminRolePermission.deleteMany({
    where: { roleCode: LIMITED_ROLE_CODE }
  })
}

async function cleanupRbacOrderFixture() {
  const order = await prisma.order.findUnique({
    where: { orderNo: RBAC_ORDER_NO },
    select: { id: true }
  })

  if (!order) {
    return
  }

  await prisma.transferProof.deleteMany({
    where: { orderNo: RBAC_ORDER_NO }
  })
  await prisma.payment.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.orderStatusLog.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.vehicleLock.deleteMany({
    where: { orderNo: RBAC_ORDER_NO }
  })
  await prisma.order.delete({
    where: { id: order.id }
  })
}

async function createRbacOrderFixture(accountId: string) {
  await cleanupRbacOrderFixture()

  const order = await prisma.order.create({
      data: {
        orderNo: RBAC_ORDER_NO,
        accountId,
        vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-05-25T10:00:00.000Z'),
      returnTime: new Date('2026-05-27T10:00:00.000Z'),
      status: 'pending',
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin rbac shared order fixture',
      contactName: 'Admin RBAC User',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-RBAC'
    }
  })

  await prisma.orderStatusLog.create({
    data: {
      orderId: order.id,
      status: order.status,
      message: 'admin rbac shared order fixture'
    }
  })

  return order
}

function expectActionForbidden(response: { statusCode: number; json: () => { message?: string } }) {
  expect(response.statusCode).toBe(403)
  expect(response.json().message).toBe('admin action permission required')
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await cleanupLimitedAdminAccount()
  await setLimitedPermissions(['dashboard.view'])
  await ensureLimitedAdminAccount()
  limitedToken = await login(LIMITED_PHONE)

    const seededCustomer = await prisma.account.findUnique({
      where: { phone: '13800000000' },
      select: { id: true }
    })
  if (!seededCustomer) {
    throw new Error('seeded customer missing')
  }
  seededCustomerId = seededCustomer.id
  customerToken = await login('13800000000')

  const seededOrder = await createRbacOrderFixture(seededCustomerId)
  seededOrderId = seededOrder.id
})

beforeEach(async () => {
  await setLimitedPermissions(['dashboard.view'])
  await prisma.account.update({
    where: { id: seededCustomerId },
    data: {
    }
  })
})

afterAll(async () => {
  await cleanupRbacOrderFixture()
  await cleanupLimitedAdminAccount()
  await app.close()
})

describe('admin rbac backend action enforcement contract', () => {
  it('渠道差异管理仅两种总部角色默认拥有，持久化授权优先', async () => {
    const action = 'finance.reconciliation.channel_diff.manage'
    const root = '/api/admin/v1/finance/reconciliation/'
    expect(permissionCatalog).toContainEqual(expect.objectContaining({ actionCode: action, moduleCode: 'finance', dataScopeType: 'platform' }))
    expect(roleDefinitions.filter(role => role.defaultPermissions.includes(action)).map(role => role.code).sort()).toEqual(['finance_admin', 'pc_admin'])
    for (const role of roleDefinitions) {
      const stored = { adminRolePermission: { findMany: async () => [{ roleCode: role.code, permissions: ['finance.reconciliation.export'] }] } }
      expect(await resolveRolePermissions(stored, [role])).toEqual(['finance.reconciliation.export'])
    }
    expect(resolveAdminActionCode('POST', root + 'channel-diffs')).toBe(action)
    expect(resolveAdminActionCode('PATCH', root + 'channel-differences/id/review')).toBe(action)
  })

  it('仅平台管理员默认拥有充值活动专权，已保存权限覆盖默认值', async () => {
    const action = 'finance.wallet_campaigns.manage'
    const path = '/api/admin/v1/finance/wallet-recharge-campaigns'
    expect(permissionCatalog).toContainEqual(expect.objectContaining({
      actionCode: action, moduleCode: 'finance', dataScopeType: 'platform', riskLevel: 'high'
    }))
    expect(roleDefinitions.filter(role => role.defaultPermissions.includes(action)).map(role => role.code)).toEqual(['pc_admin'])
    expect(resolveAdminActionCode('POST', path)).toBe(action)
    expect(resolveAdminActionCode('PATCH', `${path}/abc/status`)).toBe(action)
    expect(resolveAdminActionCode('GET', path)).toBe('finance.view')
    expect(resolveAdminActionCode('POST', `${path}/abc/status`)).toBe('finance.view')
    expect(resolveAdminActionCode('PATCH', `${path}/abc/status/extra`)).toBe('finance.view')
    const stored = { adminRolePermission: { findMany: async () => [{ roleCode: 'pc_admin', permissions: ['finance.view'] }] } }
    expect(await resolveRolePermissions(stored, [findSystemRoleDefinition('pc_admin')])).toEqual(['finance.view'])
    await setLimitedPermissions([action])
    expect(await resolveRolePermissions(prisma, [LIMITED_ROLE])).toEqual([action])
    expect(await resolveRolePermissions(prisma, [LIMITED_ROLE], 'store')).toEqual([])
  })

  it('catalogs and resolves archive actions to the dedicated order permission before generic rules', () => {
    expect(permissionCatalog).toContainEqual(expect.objectContaining({
      actionCode: 'orders.archive',
      moduleCode: 'orders',
      dataScopeType: 'store_or_above'
    }))
    expect(findSystemRoleDefinition('pc_admin')?.defaultPermissions).toContain('orders.archive')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/orders/missing-order/archive'))
      .toBe('orders.archive')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/orders/missing-order/unarchive'))
      .toBe('orders.archive')
    expect(resolveAdminActionCode('POST', '/api/admin/v1/orders/missing-order/cancel'))
      .toBe('orders.detail')
  })

  it('maps restored commission and cooperation routes to dedicated permissions', () => {
    expect(permissionCatalog.some(item => item.actionCode === 'commission.manage')).toBe(true)
    expect(findSystemRoleDefinition('finance_admin')?.defaultPermissions).not.toContain('commission.manage')
    expect(resolveAdminActionCode('GET', '/api/admin/v1/commission/allocations')).toBe('commission.manage')
    expect(resolveAdminActionCode('GET', '/api/admin/v1/cooperation/service-executors')).toBe('cooperation.partners.manage')
  })

  it('blocks archive before business lookup with denial audit and reaches 404 once granted', async () => {
    await setLimitedPermissions(['dashboard.view', 'orders.detail'])
    await prisma.adminAuditLog.deleteMany({
      where: {
        module: 'system',
        action: 'system.permission.denied',
        actorPhone: LIMITED_PHONE,
        targetType: 'admin_action',
        targetId: 'orders.archive'
      }
    })

    const originalOrderFindFirst = app.prisma.order.findFirst
    const orderLookupSpy = vi.spyOn(app.prisma.order, 'findFirst').mockRejectedValue(
      new Error('archive permission must run before business order lookup')
    )

    try {
      const deniedResponse = await app.inject({
        method: 'POST',
        url: '/api/admin/v1/orders/missing-order/archive',
        headers: {
          authorization: `Bearer ${limitedToken}`
        },
        payload: {
          reason: 'rbac archive denial contract'
        }
      })
      expectActionForbidden(deniedResponse)
      expect(orderLookupSpy).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
      app.prisma.order.findFirst = originalOrderFindFirst
    }

    const denialAudit = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'system',
        action: 'system.permission.denied',
        actorPhone: LIMITED_PHONE,
        targetType: 'admin_action',
        targetId: 'orders.archive'
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(denialAudit).toMatchObject({
      actorPhone: LIMITED_PHONE,
      reason: 'admin action permission required'
    })
    expect(denialAudit?.metadata).toMatchObject({
      actionCode: 'orders.archive'
    })

    await setLimitedPermissions(['dashboard.view', 'orders.detail', 'orders.archive'])

    for (const action of ['archive', 'unarchive']) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/missing-order/${action}`,
        headers: {
          authorization: `Bearer ${limitedToken}`
        },
        payload: action === 'archive' ? { reason: 'authorized business lookup' } : undefined
      })
      expect(response.statusCode).toBe(404)
      expect(response.json().message).not.toBe('admin action permission required')
    }
  })

  it('rejects direct admin api calls when the pc admin role lacks the route action', async () => {
    const usersResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/users?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(usersResponse)

    const rolesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(rolesResponse)

    const paymentReviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        orderNo: 'MISSING_ORDER_FOR_PERMISSION_TEST',
        action: 'approve',
        remark: 'should be blocked before business validation'
      }
    })
    expectActionForbidden(paymentReviewResponse)
  })

  it('allows newly granted admin actions without issuing a new token', async () => {
    await setLimitedPermissions(['dashboard.view', 'users.manage'])

    const usersResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/users/${encodeURIComponent(seededCustomerId)}`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(usersResponse.statusCode).toBe(200)
    expect(usersResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: seededCustomerId,
        phone: '13800000000'
      }
    })

    const financeForbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(financeForbiddenResponse)

    await setLimitedPermissions(['dashboard.view', 'users.manage', 'finance.view'])

    const financeResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(financeResponse.statusCode).toBe(200)
    expect(financeResponse.json()).toMatchObject({
      code: 0,
      data: {
        payments: expect.any(Array)
      }
    })
  })

  it('keeps enterprise booking ledger behind its dedicated admin action', async () => {
    await setLimitedPermissions(['dashboard.view'])

    const deniedResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/enterprise-bookings?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(deniedResponse)

    await setLimitedPermissions(['dashboard.view', 'enterprise.bookings.manage'])

    const allowedResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/enterprise-bookings?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(allowedResponse.statusCode).toBe(200)
    expect(allowedResponse.json()).toMatchObject({
      code: 0,
      data: {
        requests: expect.any(Array),
        summary: expect.objectContaining({
          total: expect.any(Number)
        })
      }
    })
  })

  it.skip('splits user center view from high-risk risk blocking action', async () => {
    await setLimitedPermissions(['dashboard.view', 'users.manage'])

    const riskBlockForbiddenResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(seededCustomerId)}/risk`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        riskLevel: 'blocked',
        riskTags: ['rbac_block_test'],
        riskRemark: 'should be blocked by rbac',
        reason: 'rbac block test',
        secondConfirmText: '确认阻断用户下单'
      }
    })
    expectActionForbidden(riskBlockForbiddenResponse)

    const unchangedAccount = await prisma.account.findUniqueOrThrow({
      where: { id: seededCustomerId }
    })
    expect(unchangedAccount.riskLevel).not.toBe('blocked')

    await setLimitedPermissions(['dashboard.view', 'users.manage', 'users.risk.block'])

    const riskBlockAllowedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/users/${encodeURIComponent(seededCustomerId)}/risk`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        riskLevel: 'blocked',
        riskTags: ['rbac_block_test'],
        riskRemark: 'blocked by authorized risk review',
        reason: 'rbac block authorized',
        secondConfirmText: '确认阻断用户下单'
      }
    })
    expect(riskBlockAllowedResponse.statusCode).toBe(200)
    expect(riskBlockAllowedResponse.json()).toMatchObject({
      code: 0,
      data: {
        riskLevel: 'blocked',
        riskTags: ['rbac_block_test'],
        reason: 'rbac block authorized'
      }
    })
  })

  it('splits finance page view from high-risk finance button actions', async () => {
    await setLimitedPermissions(['dashboard.view', 'finance.view'])

    const paymentsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(paymentsResponse.statusCode).toBe(200)

    const refundCreateResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        paymentNo: 'MISSING_PAYMENT_FOR_PERMISSION_TEST',
        amount: 1,
        reason: '权限测试退款',
        secondConfirmText: '确认创建退款单'
      }
    })
    expectActionForbidden(refundCreateResponse)

    const guaranteeResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/finance/guarantees/MISSING_GUARANTEE/refunds/MISSING_REFUND/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        action: 'reject',
        remark: '权限测试保证金'
      }
    })
    expectActionForbidden(guaranteeResponse)
    const refreshGuaranteeResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees/MISSING_GUARANTEE/refunds/MISSING_REFUND/refresh',
      headers: { authorization: `Bearer ${limitedToken}` }
    })
    expectActionForbidden(refreshGuaranteeResponse)

    const reconciliationResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(reconciliationResponse)

    await setLimitedPermissions(['dashboard.view', 'finance.view', 'finance.refunds.create'])

    const businessValidationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        paymentNo: 'MISSING_PAYMENT_FOR_PERMISSION_TEST',
        amount: 1,
        reason: '权限测试退款',
        secondConfirmText: '确认创建退款单'
      }
    })
    expect(businessValidationResponse.statusCode).toBe(404)
    expect(businessValidationResponse.json().message).not.toBe('admin action permission required')
  })

  it('limits finance guarantee lists and refund reviews to the administrator order stores', async () => {
    await setLimitedPermissions(['dashboard.view', 'finance.view', 'finance.guarantees.manage'])
    const order = await prisma.order.findUniqueOrThrow({ where: { id: seededOrderId } })
    const guarantee = await prisma.orderGuaranteeLedger.create({
      data: {
        guaranteeNo: 'RBAC_FINANCE_GUARANTEE', orderId: order.id, orderNo: order.orderNo,
        accountId: order.accountId, guaranteeType: 'rental_deposit', amount: 100,
        frozenAmount: 100, status: 'refund_pending', reason: '保证金范围测试'
      }
    })
    const payment = await prisma.businessOnlinePayment.create({
      data: {
        paymentNo: 'RBAC_FINANCE_PAYMENT', businessType: 'order_guarantee', businessId: guarantee.id,
        accountId: order.accountId, provider: 'wechat', amount: 100, status: 'success'
      }
    })
    const refund = await prisma.businessOnlineRefund.create({
      data: {
        refundNo: 'RBAC_FINANCE_REFUND', paymentId: payment.id, businessType: 'order_guarantee',
        businessId: guarantee.id, accountId: order.accountId, provider: 'wechat', amount: 100,
        reason: '保证金范围测试', idempotencyKey: 'rbac-finance-guarantee'
      }
    })
    try {
      const headers = { authorization: `Bearer ${limitedToken}` }
      const list = { method: 'GET' as const, url: `/api/admin/v1/finance/guarantees?orderNo=${order.orderNo}`, headers }
      const review = {
        method: 'PATCH' as const,
        url: `/api/admin/v1/finance/guarantees/${guarantee.id}/refunds/${refund.refundNo}/review`,
        headers,
        payload: { action: 'reject', remark: '保证金范围测试' }
      }
      await prisma.account.update({ where: { phone: LIMITED_PHONE }, data: { staffScope: 'store', staffStores: { create: [{ storeId: 'store_hz_002' }, { storeId: order.returnStoreId }] } } })
      const selectStore = (storeId: string) => app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers, payload: { storeId } })
      expect((await selectStore('store_hz_002')).statusCode).toBe(200)
      const deniedList = await app.inject(list)
      expect(deniedList.statusCode).toBe(200)
      expect(deniedList.json().data.guarantees).toEqual([])
      expect((await app.inject(review)).statusCode).toBe(404)
      expect((await app.inject({ method: 'POST', url: review.url.replace(/\/review$/, '/refresh'), headers })).statusCode).toBe(404)
      expect((await prisma.businessOnlineRefund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('PENDING_REVIEW')

      expect((await selectStore(order.returnStoreId)).statusCode).toBe(200)
      const allowedList = await app.inject(list)
      expect(allowedList.statusCode).toBe(200)
      expect(allowedList.json().data.guarantees).toEqual([
        expect.objectContaining({ id: guarantee.id, refunds: [expect.objectContaining({ refundNo: refund.refundNo })] })
      ])
      expect((await app.inject(review)).statusCode).toBe(200)
    } finally {
      await prisma.account.update({ where: { phone: LIMITED_PHONE }, data: { staffScope: 'headquarters', staffStores: { deleteMany: {} } } })
      await prisma.businessOnlineRefund.delete({ where: { id: refund.id } })
      await prisma.businessOnlinePayment.delete({ where: { id: payment.id } })
      await prisma.orderGuaranteeLedger.delete({ where: { id: guarantee.id } })
    }
  })

  it('returns admin order detail with miniprogram-compatible fee breakdown', async () => {
    await setLimitedPermissions(['dashboard.view', 'orders.view', 'orders.detail'])

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/${encodeURIComponent(seededOrderId)}`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: seededOrderId,
        rentalFee: 2300,
        insuranceFee: 100,
        serviceFee: 0,
        depositAmount: 0,
        insurancePlanId: 'basic',
        insurancePlanName: '基础险',
        insurancePlan: {
          id: 'basic',
          name: '基础险',
          fee: 100
        }
      }
    })
  })

  it('keeps order amount adjustment behind a dedicated high-risk action', async () => {
    await setLimitedPermissions(['dashboard.view', 'orders.view'])

    const deniedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/${seededOrderId}/amount`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        actualAmount: 1,
        reason: '权限测试订单金额调整'
      }
    })
    expectActionForbidden(deniedResponse)

    await setLimitedPermissions(['dashboard.view', 'orders.view', 'orders.amount.adjust'])

    const businessValidationResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/${seededOrderId}/amount`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        actualAmount: 1,
        reason: '权限测试订单金额调整'
      }
    })
    expect(businessValidationResponse.statusCode).toBe(200)
    expect(businessValidationResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: seededOrderId,
        actualAmount: 1,
        reason: '权限测试订单金额调整'
      }
    })
  })

  it('keeps channel reconciliation adjustment behind a dedicated high-risk action', async () => {
    await setLimitedPermissions(['dashboard.view', 'finance.view', 'finance.reconciliation.export'])

    const deniedResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/reconciliation/channel-differences/missing-difference/adjustment',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        remark: '权限测试渠道差异调整',
        secondConfirmText: '确认生成渠道对账调整凭证'
      }
    })
    expectActionForbidden(deniedResponse)

    await setLimitedPermissions([
      'dashboard.view',
      'finance.view',
      'finance.reconciliation.export',
      'finance.reconciliation.adjust'
    ])

    const businessValidationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/reconciliation/channel-differences/missing-difference/adjustment',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        remark: '权限测试渠道差异调整',
        secondConfirmText: '确认生成渠道对账调整凭证'
      }
    })
    expect(businessValidationResponse.statusCode).toBe(404)
    expect(businessValidationResponse.json().message).not.toBe('admin action permission required')
  })

  it('splits aftersale page view from aftersale mutation and export actions', async () => {
    await setLimitedPermissions(['dashboard.view', 'orders.aftersale.view'])

    const renewalsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/renewals?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(renewalsResponse.statusCode).toBe(200)

    const renewalReviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/orders/renewals/missing-renewal/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        action: 'approve',
        secondConfirmText: '确认通过提现审核'
      }
    })
    expectActionForbidden(renewalReviewResponse)

    const incidentStatusResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/orders/incidents/missing-incident/status',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        status: 'processing'
      }
    })
    expectActionForbidden(incidentStatusResponse)

    const aftersaleExportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/incidents/reconciliation/export',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(aftersaleExportResponse)

    await setLimitedPermissions(['dashboard.view', 'orders.aftersale.view', 'orders.aftersale.renewals.review'])

    const businessValidationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/orders/renewals/missing-renewal/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        action: 'approve',
        secondConfirmText: '确认通过提现审核'
      }
    })
    expect(businessValidationResponse.statusCode).toBe(404)
    expect(businessValidationResponse.json().message).not.toBe('admin action permission required')
  })

  it('splits withdrawal list view from withdrawal review actions', async () => {
    await setLimitedPermissions(['dashboard.view', 'wallet.withdrawals.view'])

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/wallet/withdrawals?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(listResponse.statusCode).toBe(200)

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/wallet/withdrawals/missing-withdrawal/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        action: 'approve',
        secondConfirmText: '确认通过提现审核'
      }
    })
    expectActionForbidden(reviewResponse)

    await setLimitedPermissions(['dashboard.view', 'wallet.withdrawals.view', 'wallet.withdrawals.review'])

    const businessValidationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/wallet/withdrawals/missing-withdrawal/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        action: 'approve',
        secondConfirmText: '确认通过提现审核'
      }
    })
    expect(businessValidationResponse.statusCode).toBe(404)
    expect(businessValidationResponse.json().message).not.toBe('admin action permission required')
  })

  it('separates system account and role permissions at the backend boundary', async () => {
    await setLimitedPermissions(['dashboard.view', 'system.roles.manage'])

    const rolesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(rolesResponse.statusCode).toBe(200)

    const accountsForbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/accounts?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(accountsForbiddenResponse)

    await setLimitedPermissions(['dashboard.view', 'system.accounts.manage', 'system.settings.manage'])

    const accountsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/accounts?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(accountsResponse.statusCode).toBe(200)

    const rolesForbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/roles',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(rolesForbiddenResponse)

    const settingsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/settings',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(settingsResponse.statusCode).toBe(200)
  })

  it('guards payment review before business validation', async () => {
    await setLimitedPermissions(['dashboard.view', 'payment.review'])

    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${limitedToken}`
      },
      payload: {
        orderNo: 'MISSING_ORDER_FOR_PERMISSION_TEST',
        action: 'approve'
      }
    })

    expect(response.statusCode).toBe(404)
    expect(response.json().message).toMatch(/order not found|订单不存在/)
  })

  it('guards content decoration pages with dedicated page decoration permission', async () => {
    await setLimitedPermissions(['dashboard.view', 'content.home'])
    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/content/pages?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(forbiddenResponse)

    await setLimitedPermissions(['dashboard.view', 'content.page_decoration.manage'])
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/content/pages?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        pages: expect.any(Array),
        pagination: expect.objectContaining({ current: 1, pageSize: 10 })
      }
    })
  })

  it('guards shared order reads only for pc admin callers', async () => {
    const customerListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(customerListResponse.statusCode).toBe(200)

    const forbiddenListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(forbiddenListResponse)

    await setLimitedPermissions(['dashboard.view', 'orders.view'])

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(listResponse.statusCode).toBe(200)

    const forbiddenDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${encodeURIComponent(seededOrderId)}`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expectActionForbidden(forbiddenDetailResponse)

    await setLimitedPermissions(['dashboard.view', 'orders.view', 'orders.detail'])

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${encodeURIComponent(seededOrderId)}`,
      headers: {
        authorization: `Bearer ${limitedToken}`
      }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: seededOrderId
      }
    })
  })
})
