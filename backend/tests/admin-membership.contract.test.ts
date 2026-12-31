import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let originalPcAdminPermissions: string[] | null = null

const TEST_BENEFIT_IDS = ['membership_admin_contract_benefit_a', 'membership_admin_contract_benefit_b']
const TEST_PACKAGE_ID = 'membership_admin_contract_package'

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
  return response.json().data.token as string
}

function normalizePermissionList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

async function ensurePcAdminMembershipPermission() {
  const record = await prisma.adminRolePermission.findUnique({ where: { roleCode: 'pc_admin' } })
  originalPcAdminPermissions = record ? normalizePermissionList(record.permissions) : null
  const permissions = new Set(originalPcAdminPermissions ?? [])
  permissions.add('membership.packages.manage')
  permissions.add('membership.view')
  permissions.add('membership.benefits.manage')

  await prisma.adminRolePermission.upsert({
    where: { roleCode: 'pc_admin' },
    update: { permissions: Array.from(permissions) },
    create: {
      roleCode: 'pc_admin',
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions: Array.from(permissions)
    }
  })
}

async function restorePcAdminMembershipPermission() {
  if (originalPcAdminPermissions === null) {
    await prisma.adminRolePermission.deleteMany({ where: { roleCode: 'pc_admin' } })
    return
  }

  await prisma.adminRolePermission.update({
    where: { roleCode: 'pc_admin' },
    data: { permissions: originalPcAdminPermissions }
  })
}

async function cleanupMembershipFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'membership',
      OR: [
        {
          targetType: 'membership_package',
          targetId: TEST_PACKAGE_ID
        },
        {
          targetType: 'membership_benefit',
          targetId: {
            in: TEST_BENEFIT_IDS
          }
        }
      ]
    }
  })
  await prisma.membershipEntitlementEvent.deleteMany({
    where: {
      entitlement: {
        OR: [
          { benefitId: { in: TEST_BENEFIT_IDS } },
          { packageId: TEST_PACKAGE_ID }
        ]
      }
    }
  })
  await prisma.membershipEntitlement.deleteMany({
    where: {
      OR: [
        { benefitId: { in: TEST_BENEFIT_IDS } },
        { packageId: TEST_PACKAGE_ID }
      ]
    }
  })
  await prisma.membershipPackageBenefit.deleteMany({
    where: {
      packageId: TEST_PACKAGE_ID
    }
  })
  await prisma.$executeRawUnsafe(
    "DELETE FROM `MembershipRefund` WHERE `orderId` IN (SELECT `id` FROM `MembershipOrder` WHERE `packageId` = ?)", TEST_PACKAGE_ID
  ).catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `MembershipOrder` WHERE `packageId` = ?", TEST_PACKAGE_ID).catch(
    () => undefined
  )
  await prisma.membershipPackage.deleteMany({
    where: {
      id: TEST_PACKAGE_ID
    }
  })
  await prisma.membershipBenefit.deleteMany({
    where: {
      id: {
        in: TEST_BENEFIT_IDS
      }
    }
  })
}

async function resetMembershipFixture() {
  await cleanupMembershipFixture()

  await prisma.membershipBenefit.createMany({
    data: [
      {
        id: TEST_BENEFIT_IDS[0],
        name: '合同专属折扣',
        description: '会员套餐测试权益 A',
        icon: 'discount',
        type: 'DISCOUNT',
        value: '95 折',
        active: true,
        sort: 1
      },
      {
        id: TEST_BENEFIT_IDS[1],
        name: '合同专属客服',
        description: '会员套餐测试权益 B',
        icon: 'service',
        type: 'DEDICATED_SUPPORT',
        value: '专属客服',
        active: true,
        sort: 2
      }
    ]
  })

  await prisma.membershipPackage.create({
    data: {
      id: TEST_PACKAGE_ID,
      name: '测试会员包',
      price: 88,
      originalPrice: 128,
      durationMonths: 6,
      autoRenewEnabled: true,
      autoRenewDescription: '测试自动续费说明',
      isRecommended: false,
      active: true,
      sort: 8,
      packageBenefits: {
        create: [
          { benefitId: TEST_BENEFIT_IDS[0], sort: 1 },
          { benefitId: TEST_BENEFIT_IDS[1], sort: 2 }
        ]
      }
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
  customerId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
  await ensurePcAdminMembershipPermission()
})

beforeEach(async () => {
  await resetMembershipFixture()
})

afterEach(async () => {
  await cleanupMembershipFixture()
})

afterAll(async () => {
  await cleanupMembershipFixture()
  await restorePcAdminMembershipPermission()
  await app.close()
})

describe('admin membership contract', () => {
  it('微信平台员工可查与 PC 一致的会员目录，撤权后两个入口均拒绝旧凭证', async () => {
    const role = { id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const employee = await prisma.account.create({ data: { phone: '13900176542', passwordHash, nickname: '会员目录测试', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const benefitId = 'ops_contract_benefit'
    const packageId = 'ops_contract_package'
    try {
      const token = (await login(employee.phone))
      const headers = { authorization: `Bearer ${token}` }
      for (const key of ['packages', 'benefits']) {
        const path = `/v1/membership/${key}?keyword=membership_admin_contract`
        const pc = await app.inject({ url: '/api/admin' + path, headers: { authorization: `Bearer ${adminToken}` } })
        const mobile = await app.inject({ url: '/api/ops' + path, headers })
        expect(pc.statusCode).toBe(200)
        expect(mobile.statusCode).toBe(200)
        expect(mobile.json().data[key].length).toBeGreaterThan(0)
        expect(mobile.json().data).toEqual(pc.json().data)
      }
      const benefit = { id: benefitId, name: '微信优先预订', description: '优先预订测试', icon: 'star', type: 'PRIORITY_BOOKING' }
      const createdBenefit = await app.inject({ method: 'POST', url: '/api/ops/v1/membership/benefits', headers, payload: benefit })
      expect(createdBenefit.statusCode, createdBenefit.body).toBe(200)
      expect(createdBenefit.json().data).toMatchObject({ id: benefitId, name: benefit.name })
      expect(await prisma.membershipBenefit.findUniqueOrThrow({ where: { id: benefitId } })).toMatchObject(benefit)
      const plan = { id: packageId, name: '微信月卡', price: 990, originalPrice: 1200, durationMonths: 1, autoRenewDescription: '测试续费', benefitIds: [benefitId] }
      const createdPlan = await app.inject({ method: 'POST', url: '/api/ops/v1/membership/packages', headers, payload: plan })
      expect(createdPlan.statusCode, createdPlan.body).toBe(200)
      expect(createdPlan.json().data).toMatchObject({ id: packageId, name: plan.name })
      expect(await prisma.membershipPackage.findUniqueOrThrow({ where: { id: packageId }, include: { packageBenefits: true } }))
        .toMatchObject({ price: plan.price, durationMonths: 1, packageBenefits: [{ benefitId }] })
      for (const [resource, id] of [['packages', TEST_PACKAGE_ID], ['benefits', TEST_BENEFIT_IDS[0]]]) {
        const url = `/api/ops/v1/membership/${resource}/${id}`
        const read = () => resource === 'packages' ? prisma.membershipPackage.findUniqueOrThrow({ where: { id } }) : prisma.membershipBenefit.findUniqueOrThrow({ where: { id } })
        const before = await read()
        expect(before.name).not.toBe('微信维护测试')
        const patch = () => app.inject({ method: 'PATCH', url, headers, payload: { name: '微信维护测试' } })
        await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
        expect((await patch()).statusCode).toBe(403)
        expect(await read()).toEqual(before)
        expect(await prisma.adminAuditLog.count({ where: { actorId: employee.id, targetId: id } })).toBe(0)
        await prisma.account.update({ where: { id: employee.id }, data: { roles: [role] } })
        const result = await patch()
        expect(result.json().data).toMatchObject({ id, name: '微信维护测试' })
        expect(result.statusCode, result.body).toBe(200)
        expect(await prisma.adminAuditLog.count({ where: { actorId: employee.id, targetId: id } })).toBe(1)
      }
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      for (const key of ['packages', 'benefits']) {
        expect((await app.inject({ url: `/api/ops/v1/membership/${key}`, headers })).statusCode).toBe(403)
        expect((await app.inject({ method: 'POST', url: `/api/ops/v1/membership/${key}`, headers, payload: {} })).statusCode).toBe(403)
      }
    } finally {
      await prisma.adminAuditLog.deleteMany({ where: { actorId: employee.id, targetId: { in: [packageId, benefitId] } } })
      await prisma.membershipPackage.deleteMany({ where: { id: packageId } })
      await prisma.membershipBenefit.deleteMany({ where: { id: benefitId } })
      await prisma.session.deleteMany({ where: { accountId: employee.id } })
      await prisma.account.delete({ where: { id: employee.id } })
    }
  })

  it('rejects unauthenticated and non-pc-admin access', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/membership/packages'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/membership/packages',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
    expect(nonAdmin.json()).toMatchObject({
      code: 403,
      message: '请使用员工账号'
    })
  })

  it('lists packages and benefits for pc admin', async () => {
    const packagesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/membership/packages?status=active&keyword=测试',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(packagesResponse.statusCode).toBe(200)
    expect(packagesResponse.json()).toMatchObject({
      code: 0,
      data: {
        packages: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_PACKAGE_ID,
            name: '测试会员包',
            benefitCount: 2,
            benefits: expect.arrayContaining([
              expect.objectContaining({
                id: TEST_BENEFIT_IDS[0]
              })
            ])
          })
        ])
      }
    })

    const benefitsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/membership/benefits?status=active&type=DISCOUNT&keyword=合同',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(benefitsResponse.statusCode).toBe(200)
    expect(benefitsResponse.json()).toMatchObject({
      code: 0,
      data: {
        benefits: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_BENEFIT_IDS[0],
            name: '合同专属折扣',
            packageCount: 1
          })
        ])
      }
    })
  })

  it('updates package fields and keeps public membership packages aligned', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/membership/packages/${TEST_PACKAGE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '测试会员包升级版',
        price: 98,
        originalPrice: 168,
        durationMonths: 12,
        isRecommended: true,
        active: true,
        autoRenewEnabled: false,
        autoRenewDescription: '升级版自动续费说明',
        sort: 3,
        benefitIds: [TEST_BENEFIT_IDS[1], TEST_BENEFIT_IDS[0]]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_PACKAGE_ID,
        name: '测试会员包升级版',
        price: 98,
        originalPrice: 168,
        durationMonths: 12,
        isRecommended: true,
        autoRenewEnabled: false,
        benefitCount: 2,
        benefits: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_BENEFIT_IDS[1]
          })
        ])
      }
    })

    const publicPackagesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/packages'
    })

    expect(publicPackagesResponse.statusCode).toBe(200)
    expect(publicPackagesResponse.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: TEST_PACKAGE_ID,
          name: '测试会员包升级版',
          duration: 12,
          benefits: expect.arrayContaining([
            expect.objectContaining({
              id: TEST_BENEFIT_IDS[0]
            })
          ])
        })
      ])
    })

    const purchaseResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/membership/purchase',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        packageId: TEST_PACKAGE_ID,
        autoRenew: true,
        paymentMethod: 'balance'
      }
    })

    expect(purchaseResponse.statusCode).toBe(200)
    const purchasedAccount = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: {
        memberPackageId: true,
        memberAutoRenew: true
      }
    })
    expect(purchasedAccount.memberPackageId).toBe(TEST_PACKAGE_ID)
    expect(purchasedAccount.memberAutoRenew).toBe(true)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'membership',
        action: 'membership.package.update',
        targetType: 'membership_package',
        targetId: TEST_PACKAGE_ID
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String)
    })
    expect(auditLog?.before).toMatchObject({
      name: '测试会员包',
      price: 88
    })
    expect(auditLog?.after).toMatchObject({
      name: '测试会员包升级版',
      price: 98
    })
  })

  it('updates benefit fields and hides inactive benefits from public membership endpoints', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/membership/benefits/${TEST_BENEFIT_IDS[1]}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '合同专属客服升级',
        description: '会员套餐测试权益 B 升级版',
        icon: 'service',
        type: 'DEDICATED_SUPPORT',
        value: '升级客服',
        active: false,
        sort: 5
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_BENEFIT_IDS[1],
        name: '合同专属客服升级',
        active: false,
        sort: 5,
        packageCount: 1
      }
    })

    const publicBenefitsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/membership/benefits'
    })

    expect(publicBenefitsResponse.statusCode).toBe(200)
    const publicBenefitsPayload = publicBenefitsResponse.json()
    expect(publicBenefitsPayload.data.some((item: { id: string }) => item.id === TEST_BENEFIT_IDS[1])).toBe(false)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'membership',
        action: 'membership.benefit.update',
        targetType: 'membership_benefit',
        targetId: TEST_BENEFIT_IDS[1]
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String)
    })
    expect(auditLog?.before).toMatchObject({
      name: '合同专属客服',
      active: true
    })
    expect(auditLog?.after).toMatchObject({
      name: '合同专属客服升级',
      active: false
    })
  })
})
