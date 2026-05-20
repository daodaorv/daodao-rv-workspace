import bcrypt from 'bcryptjs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const STORE_OPERATOR_PHONE = '13855551212'
const STORE_OPERATOR_ROLE = {
  id: 5,
  code: 'store_operator',
  name: '门店运营',
  type: 'admin'
}
const CROSS_STORE_VEHICLE_ID = 'vehicle_scope_hz2'
const CROSS_STORE_LICENSE_PLATE = '浙A-SCP12'
const CROSS_STORE_VIN = 'LDDRVSCOPETEST002'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let originalStoreOperatorRolePermission: {
  roleCode: string
  roleName: string
  roleType: string
  permissions: unknown
} | null = null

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

async function restoreStoreOperatorPermission() {
  await prisma.adminRolePermission.deleteMany({
    where: { roleCode: STORE_OPERATOR_ROLE.code }
  })

  if (!originalStoreOperatorRolePermission) {
    return
  }

  await prisma.adminRolePermission.create({
    data: {
      roleCode: originalStoreOperatorRolePermission.roleCode,
      roleName: originalStoreOperatorRolePermission.roleName,
      roleType: originalStoreOperatorRolePermission.roleType,
      permissions: originalStoreOperatorRolePermission.permissions as any
    }
  })
}

async function cleanupStoreOperatorFixture() {
  const account = await prisma.account.findUnique({
    where: { phone: STORE_OPERATOR_PHONE },
    select: { id: true }
  })

  if (!account) {
    return
  }

  await prisma.session.deleteMany({ where: { accountId: account.id } })
  await prisma.staffAccountApplication.deleteMany({ where: { accountId: account.id } })
  await prisma.account.delete({ where: { id: account.id } })
}

async function cleanupVehicleFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      targetId: {
        in: [CROSS_STORE_VEHICLE_ID, 'vehicle_002']
      }
    }
  })
  await prisma.vehicle.deleteMany({ where: { id: CROSS_STORE_VEHICLE_ID } })
  await prisma.vehicle.update({
    where: { id: 'vehicle_002' },
    data: { status: 'available' }
  })
}

async function ensureCrossStoreVehicleFixture() {
  const model = await prisma.vehicleModelCatalog.findFirst({
    orderBy: { createdAt: 'asc' }
  })

  if (!model) {
    throw new Error('seeded vehicle model missing')
  }

  await prisma.vehicle.create({
    data: {
      id: CROSS_STORE_VEHICLE_ID,
      modelCatalogId: model.id,
      storeId: 'store_hz_002',
      name: '数据范围测试杭州二店房车',
      brand: 'Scope Test',
      model: 'HZ2',
      type: 'rv',
      status: 'available',
      dailyPrice: 88000,
      seats: 4,
      beds: 2,
      transmission: 'auto',
      fuelType: 'diesel',
      description: '用于验证同 actionCode 下跨门店不可读取',
      image: 'https://example.com/scope-hz2.jpg',
      images: ['https://example.com/scope-hz2.jpg'],
      features: ['scope-test'],
      tags: ['scope-test'],
      licensePlate: CROSS_STORE_LICENSE_PLATE,
      vin: CROSS_STORE_VIN
    }
  })
}

async function allowStoreOperatorVehicleManagement() {
  await prisma.adminRolePermission.upsert({
    where: { roleCode: STORE_OPERATOR_ROLE.code },
    update: {
      roleName: STORE_OPERATOR_ROLE.name,
      roleType: STORE_OPERATOR_ROLE.type,
      permissions: ['dashboard.view', 'vehicles.manage']
    },
    create: {
      roleCode: STORE_OPERATOR_ROLE.code,
      roleName: STORE_OPERATOR_ROLE.name,
      roleType: STORE_OPERATOR_ROLE.type,
      permissions: ['dashboard.view', 'vehicles.manage']
    }
  })
}

async function createApprovedStoreOperator() {
  const passwordHash = await bcrypt.hash('Passw0rd!', 10)
  await prisma.account.create({
    data: {
      phone: STORE_OPERATOR_PHONE,
      passwordHash,
      nickname: '数据范围门店运营',
      avatar: 'https://example.com/avatar/scope-store-operator.png',
      userType: 'customer',
      status: 'active',
      roles: [{ id: 1, code: 'normal', name: '普通用户', type: 'customer' }]
    }
  })

  const applicantToken = await login(STORE_OPERATOR_PHONE)
  const submitResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/users/staff-applications',
    headers: {
      authorization: `Bearer ${applicantToken}`
    },
    payload: {
      targetUserType: 'pc_admin',
      roleCode: STORE_OPERATOR_ROLE.code,
      applicantName: '数据范围门店运营',
      applicantPhone: STORE_OPERATOR_PHONE,
      storeId: 'store_hz_001',
      businessLicenseImage: 'https://example.com/business-license-scope.jpg',
      reason: '申请杭州一店车辆管理权限'
    }
  })
  expect(submitResponse.statusCode).toBe(200)

  const approveResponse = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/system/account-applications/${encodeURIComponent(submitResponse.json().data.id)}/review`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      action: 'approve',
      remark: '绑定杭州一店数据范围'
    }
  })
  expect(approveResponse.statusCode).toBe(200)

  return {
    approvePayload: approveResponse.json().data,
    token: await login(STORE_OPERATOR_PHONE)
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  originalStoreOperatorRolePermission = await prisma.adminRolePermission.findUnique({
    where: { roleCode: STORE_OPERATOR_ROLE.code },
    select: {
      roleCode: true,
      roleName: true,
      roleType: true,
      permissions: true
    }
  })
})

beforeEach(async () => {
  await cleanupStoreOperatorFixture()
  await cleanupVehicleFixture()
  await allowStoreOperatorVehicleManagement()
  await ensureCrossStoreVehicleFixture()
})

afterEach(async () => {
  await cleanupStoreOperatorFixture()
  await cleanupVehicleFixture()
  await restoreStoreOperatorPermission()
})

afterAll(async () => {
  await app.close()
})

describe('admin data scope contract', () => {
  it('binds approved store operators and denies cross-store or cross-organization vehicle access with audit logs', async () => {
    const storeOperator = await createApprovedStoreOperator()
    expect(storeOperator.approvePayload.account).toMatchObject({
      phone: STORE_OPERATOR_PHONE,
      userType: 'pc_admin',
      adminStoreId: 'store_hz_001',
      adminOrganizationId: '330100'
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles?page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${storeOperator.token}`
      }
    })
    expect(listResponse.statusCode).toBe(200)
    const vehicleIds = listResponse.json().data.vehicles.map((vehicle: { id: string }) => vehicle.id)
    expect(vehicleIds).toContain('vehicle_001')
    expect(vehicleIds).not.toContain(CROSS_STORE_VEHICLE_ID)
    expect(vehicleIds).not.toContain('vehicle_002')

    const crossStoreReadResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/vehicles/${encodeURIComponent(CROSS_STORE_VEHICLE_ID)}`,
      headers: {
        authorization: `Bearer ${storeOperator.token}`
      }
    })
    expect(crossStoreReadResponse.statusCode).toBe(403)
    expect(crossStoreReadResponse.json().message).toBe('admin data scope denied')

    const crossOrganizationWriteResponse = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_002/status',
      headers: {
        authorization: `Bearer ${storeOperator.token}`
      },
      payload: {
        status: 'maintenance',
        reason: '跨组织越权写入验证'
      }
    })
    expect(crossOrganizationWriteResponse.statusCode).toBe(403)
    expect(crossOrganizationWriteResponse.json().message).toBe('admin data scope denied')

    const vehicle = await prisma.vehicle.findUnique({ where: { id: 'vehicle_002' } })
    expect(vehicle?.status).toBe('available')

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'system',
        action: 'system.permission.denied',
        targetType: 'vehicle',
        targetId: 'vehicle_002'
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorPhone: STORE_OPERATOR_PHONE,
      reason: 'admin data scope denied'
    })
    expect(auditLog?.metadata).toMatchObject({
      actionCode: 'vehicles.manage',
      dataScopeType: 'store',
      allowedStoreId: 'store_hz_001',
      allowedOrganizationId: '330100',
      deniedStoreId: 'store_sh_001',
      deniedOrganizationId: '310000'
    })
  })
})
