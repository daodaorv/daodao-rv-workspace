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
  await prisma.vehicle.create({
    data: {
      id: CROSS_STORE_VEHICLE_ID,
      storeId: 'store_hz_002',
      name: '数据范围测试杭州二店房车',
      brand: 'Scope Test',
      model: 'HZ2',
      vehicleType: 'rv',
      status: 'available',
      seats: 4,
      beds: 2,
      transmission: 'auto',
      fuelType: 'diesel',
      image: 'https://example.com/scope-hz2.jpg',
      images: ['https://example.com/scope-hz2.jpg'],
      features: ['scope-test'],
      tags: ['scope-test'],
      licensePlate: CROSS_STORE_LICENSE_PLATE,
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
  const inviteResponse = await app.inject({
    method: 'POST',
    url: '/api/admin/v1/system/account-invitations',
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      phone: STORE_OPERATOR_PHONE,
      nickname: '数据范围门店运营',
      staffScope: 'store',
      roleCode: STORE_OPERATOR_ROLE.code,
      storeIds: ['store_hz_001'],
      password: 'Passw0rd!',
      reason: '管理端分配杭州一店车辆管理岗位'
    }
  })
  expect(inviteResponse.statusCode).toBe(200)

  return {
    approvePayload: inviteResponse.json().data,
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
      userType: 'staff',
      staffScope: 'store',
      stores: [{ id: 'store_hz_001' }]
    })

    const workspace = await app.inject({
      method: 'PUT', url: '/api/v1/auth/workspace',
      headers: { authorization: `Bearer ${storeOperator.token}` },
      payload: { storeId: 'store_hz_001' }
    })
    expect(workspace.statusCode).toBe(200)
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/vehicles?page=1&pageSize=50',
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
      url: `/api/ops/v1/vehicles/${encodeURIComponent(CROSS_STORE_VEHICLE_ID)}`,
      headers: {
        authorization: `Bearer ${storeOperator.token}`
      }
    })
    expect(crossStoreReadResponse.statusCode).toBe(404)
    expect(crossStoreReadResponse.json().message).toBe('未找到可查看的车辆档案')

    const crossOrganizationWriteResponse = await app.inject({
      method: 'PATCH',
      url: '/api/ops/v1/vehicles/vehicle_002/status',
      headers: {
        authorization: `Bearer ${storeOperator.token}`
      },
      payload: {
        previousStatus: 'available',
        status: 'maintenance',
        reason: '跨组织越权写入验证'
      }
    })
    expect(crossOrganizationWriteResponse.statusCode).toBe(404)
    expect(crossOrganizationWriteResponse.json().message).toBe('未找到可办理的车辆')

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
      deniedStoreId: 'store_sh_001',
      deniedOrganizationId: '310000'
    })
  })
})
