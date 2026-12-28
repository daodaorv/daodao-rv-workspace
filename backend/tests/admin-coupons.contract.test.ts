import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''

const COUPON_ID = 'admin_coupon_v1'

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

async function cleanupCouponFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: 'coupon',
      targetId: COUPON_ID
    }
  })

  await prisma.userCoupon.deleteMany({
    where: {
      OR: [{ couponId: COUPON_ID }, { accountId: customerId }]
    }
  })

  await prisma.coupon.deleteMany({
    where: { id: COUPON_ID }
  })
}

async function ensurePcAdminCouponPermissions() {
  const existing = await prisma.adminRolePermission.findUnique({
    where: { roleCode: 'pc_admin' }
  })
  const current = Array.isArray(existing?.permissions)
    ? existing.permissions.filter((item): item is string => typeof item === 'string')
    : []
  const permissions = Array.from(new Set([...current, 'coupon.templates.view', 'coupon.templates.manage']))

  await prisma.adminRolePermission.upsert({
    where: { roleCode: 'pc_admin' },
    update: {
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions
    },
    create: {
      roleCode: 'pc_admin',
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions
    }
  })
}
async function createCouponFixture() {
  await cleanupCouponFixture()

  await prisma.coupon.create({
    data: {
      id: COUPON_ID,
      name: '房车租赁满300减30',
      type: 'discount',
      amount: 30_00,
      minAmount: 300_00,
      scope: '适用于房车租赁订单',
      description: '适用于房车租赁订单，满300元可减30元。',
      stackRule: '不可与其他满减券叠加使用',
      specialLimit: '',
      price: 0,
      stock: 50,
      limitPerUser: 1,
      claimedCount: 1,
      validFrom: new Date('2026-05-01T00:00:00.000Z'),
      validTo: new Date('2026-12-31T23:59:59.000Z'),
      badge: '热销',
      isNew: true,
      isVip: false,
      isHot: true,
      categoryCode: 'discount',
      categoryName: '满减券',
      applicableProducts: ['vehicle'],
      status: 'active'
    }
  })

  await prisma.userCoupon.create({
    data: {
      accountId: customerId,
      couponId: COUPON_ID,
      status: 'available',
      claimedAt: new Date('2026-05-02T09:00:00.000Z')
    }
  })
}

beforeAll(async () => {
  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  await ensurePcAdminCouponPermissions()
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await createCouponFixture()
})

afterAll(async () => {
  await cleanupCouponFixture()
  await app.close()
})

describe('admin coupon contract', () => {
  it('微信平台员工可查看领用明细、办理暂停，撤权后旧凭证失效', async () => {
    const role = { id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { nickname: '优惠券测试', phone: '13900272651', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const headers = { authorization: `Bearer ${await login(staff.phone)}` }
    const path = `/api/ops/v1/coupons/${COUPON_ID}`
    const copy = () => app.inject({ method: 'POST', url: path + '/copy', headers, payload: { reason: '复用活动规则' } })
    let copyId: string | undefined
    try {
      const claims = await app.inject({ url: path + '/claims', headers })
      expect(claims.statusCode, claims.body).toBe(200)
      expect(claims.json().data.claims).toHaveLength(1)
      expect(claims.json().data.claims[0].account).not.toHaveProperty('phone')
      const copied = await copy()
      expect(copied.statusCode).toBe(200)
      copyId = copied.json().data.id
      expect(copyId).toEqual(expect.any(String))
      expect(copyId).not.toBe(COUPON_ID)
      expect(copied.json().data).toMatchObject({ status: 'draft', claimedCount: 0, name: '房车租赁满300减30（副本）' })
      const pause = await app.inject({ method: 'PATCH', url: path + '/status', headers, payload: { status: 'paused', reason: '暂停投放' } })
      expect(pause.statusCode, pause.body).toBe(200)
      expect(pause.json().data.previousStatus).toBe('active')
      const stale = await app.inject({ method: 'PATCH', url: path + '/status', headers, payload: { previousStatus: 'active', status: 'archived' } })
      expect(stale.statusCode).toBe(409)
      expect(await prisma.adminAuditLog.count({ where: { targetId: COUPON_ID, actorId: staff.id, action: 'coupon.lifecycle.update' } })).toBe(1)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ url: path + '/claims', headers })).statusCode).toBe(403)
      expect((await copy()).statusCode).toBe(403)
      expect((await app.inject({ method: 'PATCH', url: path + '/status', headers, payload: { status: 'archived', reason: '撤权后归档' } })).statusCode).toBe(403)
      expect((await prisma.coupon.findUniqueOrThrow({ where: { id: COUPON_ID } })).status).toBe('paused')
    } finally {
      if (copyId && copyId !== COUPON_ID) {
        await prisma.adminAuditLog.deleteMany({ where: { targetType: 'coupon', targetId: copyId, actorId: staff.id } })
        await prisma.coupon.delete({ where: { id: copyId } })
      }
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('lists coupons and exposes stock summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/coupons?keyword=房车&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        coupons: expect.arrayContaining([
          expect.objectContaining({
            id: COUPON_ID,
            name: '房车租赁满300减30',
            categoryCode: 'discount',
            categoryName: '满减券',
            amount: 30,
            minAmount: 300,
            stock: 50,
            claimedCount: 1,
            availableStock: 49,
            claimedUserCount: 1,
            status: 'active',
            applicableProducts: ['vehicle']
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('returns coupon detail and updates status', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/coupons/${COUPON_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: COUPON_ID,
        status: 'active'
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/coupons/${COUPON_ID}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'inactive'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: COUPON_ID,
        status: 'inactive',
        previousStatus: 'active'
      }
    })
  })
  it('exposes operation summary, preview and audited lifecycle actions', async () => {
    const summaryResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/coupons/${COUPON_ID}/operations`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(summaryResponse.statusCode).toBe(200)
    expect(summaryResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        couponId: COUPON_ID,
        lifecycle: {
          status: 'active',
          statusText: '已发布',
          nextActions: expect.arrayContaining(['pause', 'archive', 'void'])
        },
        stockSummary: {
          stock: 50,
          claimedCount: 1,
          availableStock: 49,
          claimRate: 2
        },
        claimStats: {
          total: 1,
          available: 1,
          used: 0,
          expired: 0
        },
        riskHints: expect.arrayContaining(['每人限领 1 张', '不可与其他满减券叠加使用'])
      }
    })

    const previewResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/coupons/${COUPON_ID}/preview?accountId=${customerId}&orderAmount=350&productType=vehicle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(previewResponse.statusCode).toBe(200)
    expect(previewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        couponId: COUPON_ID,
        available: true,
        discountAmount: 30,
        payableAmount: 320,
        explanations: expect.arrayContaining(['订单金额 350 元满足最低使用门槛 300 元'])
      }
    })

    const lifecycleResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/coupons/${COUPON_ID}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'paused',
        reason: '节假日预算暂停'
      }
    })

    expect(lifecycleResponse.statusCode).toBe(200)
    expect(lifecycleResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: COUPON_ID,
        status: 'paused',
        statusText: '已暂停',
        previousStatus: 'active',
        operationSummary: {
          lifecycle: {
            status: 'paused',
            nextActions: expect.arrayContaining(['publish', 'archive', 'void'])
          }
        }
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'coupon',
        action: 'coupon.lifecycle.update',
        targetType: 'coupon',
        targetId: COUPON_ID
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorPhone: '13900000000',
      reason: '节假日预算暂停'
    })
    expect(auditLog?.before).toMatchObject({ status: 'active' })
    expect(auditLog?.after).toMatchObject({ status: 'paused' })
  })

  it('copies a coupon as draft and records an audit log', async () => {
    await prisma.coupon.update({ where: { id: COUPON_ID }, data: { couponKind: 'daily_rental_day', unit: 'day', quantity: 1 } })
    const copyResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/coupons/${COUPON_ID}/copy`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: '复用端午活动规则'
      }
    })

    expect(copyResponse.statusCode).toBe(200)
    const payload = copyResponse.json()
    expect(payload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        name: '房车租赁满300减30（副本）',
        status: 'draft',
        statusText: '草稿',
        claimedCount: 0,
        availableStock: 50,
        limitPerUser: 1,
        applicableProducts: ['vehicle'],
        lifecycleActions: expect.arrayContaining(['submit', 'publish', 'archive'])
      }
    })
    expect(payload.data.id).not.toBe(COUPON_ID)

    const copiedCoupon = await prisma.coupon.findUnique({
      where: { id: payload.data.id }
    })
    expect(copiedCoupon).toMatchObject({
      id: payload.data.id,
      name: '房车租赁满300减30（副本）',
      couponKind: 'daily_rental_day',
      unit: 'day',
      quantity: 1,
      status: 'draft',
      claimedCount: 0,
      stock: 50
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'coupon',
        action: 'coupon.template.copy',
        targetType: 'coupon',
        targetId: payload.data.id
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorPhone: '13900000000',
      reason: '复用端午活动规则'
    })
    expect(auditLog?.metadata).toMatchObject({ sourceCouponId: COUPON_ID })
  })
})
