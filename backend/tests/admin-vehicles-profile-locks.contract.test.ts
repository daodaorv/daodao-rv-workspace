import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { randomUUID } from 'node:crypto'
import { resolveResourceAttribution } from '../src/services/cooperation-attribution-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let agencyPartnerId = ''
let originalLicensePlate: string | null
let originalHostingBinding: Omit<Awaited<ReturnType<typeof prisma.hostingVehicleBinding.findUniqueOrThrow>>, 'unclosedVehicleId'>
const seededBindingId = 'hosting_binding_customer_vehicle_001'
const rangeYear = new Date().getUTCFullYear() + 1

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

async function resetVehicleFixtures(licensePlate: string | null) {
  await prisma.vehicleLock.deleteMany({
    where: {
      vehicleId: 'vehicle_001'
    }
  })

  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'vehicles',
      targetId: 'vehicle_001'
    }
  })

  const admin = await prisma.account.findUnique({ where: { phone: '13900000000' }, select: { id: true } })
  if (admin) {
    await prisma.fileAsset.deleteMany({
      where: {
        uploadedBy: admin.id,
        objectKey: { startsWith: 'private/vehicles/vehicle_001/attachment/' }
      }
    })
  }

  const operationRecordDelegate = (prisma as unknown as {
    vehicleOperationRecord?: {
      deleteMany: (input: { where: { vehicleId: string } }) => Promise<unknown>
    }
  }).vehicleOperationRecord

  await operationRecordDelegate?.deleteMany({
    where: {
      vehicleId: 'vehicle_001'
    }
  })

  await prisma.vehicle.update({
      where: { id: 'vehicle_001' },
      data: {
        storeId: 'store_hz_001',
        name: '依维柯欧胜 C 型房车',
        brand: '依维柯',
        model: '欧胜 C 型',
        vehicleType: 'motorhome_c',
        status: 'available',
        seats: 6,
        beds: 4,
        transmission: 'automatic',
        fuelType: 'diesel',
        image: 'https://example.com/vehicle/1-cover.jpg',
        licensePlate,
        sourceType: 'self_operated',
        sourceOwnerId: null,
        operationCertificateNo: null,
        insuranceStatus: null,
        insuranceExpireAt: null,
        inspectionExpireAt: null,
        nextMaintenanceAt: null,
        assetOwner: null,
        adminNotes: null
      }
    })
}

async function listPublicVehiclesForRange() {
  const firstPageResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/vehicles?cityId=330100&storeId=store_hz_001&startDate=${rangeYear}-08-10&endDate=${rangeYear}-08-12&page=1&pageSize=50`
  })

  expect(firstPageResponse.statusCode).toBe(200)
  const firstPagePayload = firstPageResponse.json().data as {
    list: Array<{ id: string }>
    total: number
    pageSize: number
  }
  const vehicles = [...firstPagePayload.list]
  const totalPages = Math.max(1, Math.ceil(firstPagePayload.total / firstPagePayload.pageSize))

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/vehicles?cityId=330100&storeId=store_hz_001&startDate=${rangeYear}-08-10&endDate=${rangeYear}-08-12&page=${page}&pageSize=50`
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json().data as {
      list: Array<{ id: string }>
    }
    vehicles.push(...payload.list)
  }

  return vehicles
}

async function isVehiclePubliclyAvailableForRange(vehicleId: string) {
  const detailResponse = await app.inject({
    method: 'GET',
    url: `/api/v1/vehicles/${vehicleId}`
  })

  if (detailResponse.statusCode !== 200) {
    return false
  }

  const list = await listPublicVehiclesForRange()
  return list.some((item) => item.id === vehicleId)
}

async function removeHostingBindingForPublicFixture() {
  // 公开租赁的普通车辆夹具不能保留托管历史，也不能级联清理费用记录。
  await prisma.hostingVehicleBinding.delete({
    where: {
      id: seededBindingId,
      chargeAuthorizations: { none: {} },
      costCharges: { none: {} }
    }
  })
}

async function restoreHostingBinding() {
  await prisma.hostingVehicleBinding.upsert({
    where: { id: seededBindingId },
    create: originalHostingBinding,
    update: { status: originalHostingBinding.status, updatedAt: originalHostingBinding.updatedAt }
  })
}

beforeAll(async () => {
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: { licensePlate: true } })
  originalLicensePlate = vehicle.licensePlate
  const { unclosedVehicleId: _generated, ...binding } = await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id: seededBindingId } })
  originalHostingBinding = binding
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
  const agency = await prisma.cooperationPartner.create({ data: {
    partnerNo: `TEST-VEHICLE-AGENCY-${Date.now()}`,
    name: '车辆资料测试代理商', entityType: 'company', entityName: '车辆资料测试代理商',
    contactName: '测试', contactPhone: '13900000000', status: 'active',
    createdById: 'test', updatedById: 'test', roles: { create: [{ role: 'agency' }, { role: 'vehicle_source' }] }
  } })
  agencyPartnerId = agency.id
})

beforeEach(async () => {
  await resetVehicleFixtures(null)
  // 普通车辆档案和代理商用例不使用现行托管合同。
  await prisma.hostingVehicleBinding.update({ where: { id: seededBindingId }, data: { status: 'terminated' } })
})

afterEach(async () => {
  await resetVehicleFixtures(originalLicensePlate)
  await restoreHostingBinding()
})

afterAll(async () => {
  await restoreHostingBinding()
  await prisma.cooperationResourceBinding.deleteMany({ where: { partnerId: agencyPartnerId } })
  await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: agencyPartnerId } })
  await prisma.cooperationPartner.delete({ where: { id: agencyPartnerId } })
  await app.close()
})

describe('admin vehicle profile, locks and operation records contract', () => {
  it('preserves hosting lifecycle when PC and mobile try to change the vehicle source', async () => {
    const binding = await prisma.hostingVehicleBinding.findUniqueOrThrow({ where: { id: seededBindingId } })
    const mobileHeaders = { authorization: `Bearer ${adminToken}` }
    const pcHeaders = { authorization: `Bearer ${adminToken}` }
    const path = '/api/ops/v1/vehicles/vehicle_001/registration'
    const pc = (payload: object) => app.inject({ method: 'PATCH', url: '/api/admin/v1/vehicles/vehicle_001/profile', headers: pcHeaders, payload: { reason: '核对车辆来源', ...payload } })
    const mobile = async (source: { type: string; ownerId: string | null }) => {
      const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
      return app.inject({ method: 'PATCH', url: path, headers: mobileHeaders, payload: { previousUpdatedAt: vehicle.updatedAt.toISOString(), source } })
    }
    try {
      await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { status: 'paused', incomePayoutPaused: true } })
      const attached = await pc({ sourceType: 'hosting', sourceOwnerId: binding.accountId, licensePlate: '浙A-HOST01' })
      expect(attached.statusCode, attached.body).toBe(200)
      const blocked = await mobile({ type: 'self_operated', ownerId: null })
      expect(blocked.statusCode, blocked.body).toBe(409)
      expect((await pc({ sourceType: 'agency', sourceOwnerId: agencyPartnerId })).statusCode).toBe(409)
      expect(await prisma.hostingVehicleBinding.findUnique({ where: { id: binding.id } })).toMatchObject({ status: 'paused', incomePayoutPaused: true, contractStatus: binding.contractStatus, plateNumber: '浙A-HOST01' })
      expect(await prisma.vehicle.findUnique({ where: { id: 'vehicle_001' } })).toMatchObject({ sourceType: 'hosting', sourceOwnerId: binding.accountId })
      await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { status: 'terminated' } })
      expect((await mobile({ type: 'self_operated', ownerId: null })).statusCode).toBe(200)
      const reactivation = await mobile({ type: 'hosting', ownerId: binding.accountId })
      expect(reactivation.statusCode, reactivation.body).toBe(409)
      expect(await prisma.hostingVehicleBinding.findUnique({ where: { id: binding.id } })).toMatchObject({ status: 'terminated', incomePayoutPaused: true })
    } finally {
      await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { status: binding.status, incomePayoutPaused: binding.incomePayoutPaused, plateNumber: binding.plateNumber } })

    }
  })
  it('revokes either agency supply qualification for new attribution without rewriting a persisted order snapshot', async () => {
    const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
    const headers = { authorization: `Bearer ${adminToken}` }
    let orderId: string | undefined
    try {
      const account = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } })
      const order = await prisma.order.create({ data: {
        orderNo: 'AGENCY-SOURCE-' + randomUUID(), accountId: account.id, vehicleId: 'vehicle_001',
        pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001', pickupTime: new Date('2026-01-01T00:00:00Z'), returnTime: new Date('2026-01-02T00:00:00Z'),
        status: 'cancelled', totalAmount: 10000, actualAmount: 10000, contactName: '来源快照验收', contactPhone: '13800000000'
      } })
      orderId = order.id
      const saved = await app.inject({ method: 'PATCH', url: '/api/admin/v1/vehicles/vehicle_001/profile', headers, payload: { sourceType: 'agency', sourceOwnerId: agencyPartnerId, reason: '核验撤销供车身份后的归因' } })
      expect(saved.statusCode, saved.body).toBe(200)
      const frozen = await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', 'vehicle_001'))
      expect(frozen.partners).toEqual(expect.arrayContaining([expect.objectContaining({ partnerId: agencyPartnerId, relationRole: 'vehicle_source' })]))
      await prisma.order.update({ where: { id: order.id }, data: { attributionSnapshot: frozen } })
      for (const role of ['agency', 'vehicle_source']) {
        const where = { partnerId_role: { partnerId: agencyPartnerId, role } }
        await prisma.cooperationPartnerRole.update({ where, data: { status: 'inactive' } })
        expect((await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', 'vehicle_001'))).partners.some(item => item.partnerId === agencyPartnerId)).toBe(false)
        expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { attributionSnapshot: true } })).attributionSnapshot).toEqual(frozen)
        await prisma.cooperationPartnerRole.update({ where, data: { status: 'active' } })
        expect((await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', 'vehicle_001'))).partners.some(item => item.partnerId === agencyPartnerId)).toBe(true)
      }
    } finally {
      if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
      else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
      if (orderId) await prisma.order.delete({ where: { id: orderId } })
      await prisma.cooperationPartnerRole.updateMany({ where: { partnerId: agencyPartnerId }, data: { status: 'active' } })
    }
  })

  it('does not substitute a distributor or a single supply role for an agency vehicle source', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    try {
      for (const roles of [['distributor'], ['vehicle_source'], ['agency'], ['agency', 'vehicle_source']]) {
        await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: agencyPartnerId } })
        await prisma.cooperationPartnerRole.createMany({ data: roles.map(role => ({ partnerId: agencyPartnerId, role })) })
        const candidates = await app.inject({ method: 'GET', url: '/api/admin/v1/vehicles/source-owners?type=agency&keyword=' + encodeURIComponent('车辆资料测试代理商'), headers })
        expect(candidates.statusCode, candidates.body).toBe(200)
        const qualified = roles.includes('agency') && roles.includes('vehicle_source')
        expect(candidates.json().data.owners.some((item: { id: string }) => item.id === agencyPartnerId)).toBe(qualified)
        const saved = await app.inject({ method: 'PATCH', url: '/api/admin/v1/vehicles/vehicle_001/profile', headers, payload: { sourceType: 'agency', sourceOwnerId: agencyPartnerId, reason: '核验代理商供车资格' } })
        expect(saved.statusCode, saved.body).toBe(qualified ? 200 : 400)
        if (qualified) {
          expect(await prisma.vehicle.findUnique({ where: { id: 'vehicle_001' }, select: { sourceType: true, sourceOwnerId: true } })).toEqual({ sourceType: 'agency', sourceOwnerId: agencyPartnerId })
        } else {
          expect(await prisma.vehicle.findUnique({ where: { id: 'vehicle_001' }, select: { sourceType: true, sourceOwnerId: true } })).toEqual({ sourceType: 'self_operated', sourceOwnerId: null })
        }
      }
    } finally {
      await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: agencyPartnerId } })
      await prisma.cooperationPartnerRole.createMany({ data: ['agency', 'vehicle_source'].map(role => ({ partnerId: agencyPartnerId, role })) })
    }
  })

  it('searches and paginates source owner candidates by source type', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/source-owners?type=agency&keyword=%E8%BD%A6%E8%BE%86%E8%B5%84%E6%96%99&page=1&pageSize=1',
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        owners: [expect.objectContaining({ id: agencyPartnerId, type: 'agency' })],
        pagination: { current: 1, pageSize: 1, total: 1, pages: 1 }
      }
    })
  })

  it('keeps existing source bindings unchanged when editing unrelated vehicle fields', async () => {
    const before = await prisma.hostingVehicleBinding.findMany({
      where: { vehicleId: 'vehicle_001' },
      select: { id: true, status: true }, orderBy: { id: 'asc' }
    })
    expect(before.length).toBeGreaterThan(0)

    const response = await app.inject({
      method: 'PATCH', url: '/api/admin/v1/vehicles/vehicle_001/profile',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { seats: 5, reason: '测试仅修改座位数' }
    })

    expect(response.statusCode).toBe(200)
    expect(await prisma.hostingVehicleBinding.findMany({
      where: { vehicleId: 'vehicle_001' },
      select: { id: true, status: true }, orderBy: { id: 'asc' }
    })).toEqual(before)
  })

  it('rejects non PC admins for vehicle profile mutations', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_001/profile',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        licensePlate: '浙A-RV901',
        reason: 'customer should not mutate vehicle profile'
      }
    })

    expect(response.statusCode).toBe(403)
  })

  it('updates vehicle profile and records an admin audit log', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_001/profile',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        storeId: 'store_hz_002',
        name: '依维柯欧胜 C 型房车 Pro',
        licensePlate: '浙A-RV901',
        sourceType: 'agency',
        sourceOwnerId: agencyPartnerId,
        operationCertificateNo: '浙交运管字RV901',
        insuranceStatus: 'valid',
        insuranceExpireAt: '2026-12-31T00:00:00.000Z',
        inspectionExpireAt: '2027-05-31T00:00:00.000Z',
        nextMaintenanceAt: '2026-09-01T00:00:00.000Z',
        adminNotes: '合同测试车辆资料',
        reason: 'contract test profile update'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: 'vehicle_001',
        storeId: 'store_hz_002',
        name: '依维柯欧胜 C 型房车 Pro',
        licensePlate: '浙A-RV901',
        sourceType: 'agency',
        operationCertificateNo: '浙交运管字RV901',
        insuranceStatus: 'valid',
        adminNotes: '合同测试车辆资料'
      }
    })
    expect(await prisma.cooperationResourceBinding.findFirst({ where: { resourceId: 'vehicle_001', partnerId: agencyPartnerId, status: 'active', relationRole: 'vehicle_source' } })).toMatchObject({ relationRole: 'vehicle_source' })

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: 'vehicle_001',
        storeId: 'store_hz_002',
        licensePlate: '浙A-RV901',
        sourceType: 'agency',
        insuranceExpireAt: '2026-12-31T00:00:00.000Z',
        inspectionExpireAt: '2027-05-31T00:00:00.000Z',
        operationRecords: []
      }
    })

    const auditResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/system/audit-logs?module=vehicles&action=vehicles.profile.update&targetType=vehicle&targetId=vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(auditResponse.statusCode).toBe(200)
    expect(auditResponse.json().data.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          module: 'vehicles',
          action: 'vehicles.profile.update',
          targetType: 'vehicle',
          targetId: 'vehicle_001',
          reason: 'contract test profile update'
        })
      ])
    )
  })

  it('creates and releases manual unavailable locks that affect public availability', async () => {
    await removeHostingBindingForPublicFixture()
    expect(await isVehiclePubliclyAvailableForRange('vehicle_001')).toBe(true)

    const lockResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/locks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        lockType: 'manual_unavailable',
        startDate: `${rangeYear}-08-10T00:00:00.000Z`,
        endDate: `${rangeYear}-08-12T23:59:59.000Z`,
        reason: 'fleet reserved for inspection'
      }
    })

    expect(lockResponse.statusCode).toBe(200)
    expect(lockResponse.json()).toMatchObject({
      code: 0,
      data: {
        vehicleId: 'vehicle_001',
        lockType: 'manual_unavailable',
        reason: 'fleet reserved for inspection',
        orderNo: 'ADMIN_MANUAL_UNAVAILABLE'
      }
    })

    const lockId = lockResponse.json().data.id as string

    const overlapResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/locks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        lockType: 'manual_unavailable',
        startDate: `${rangeYear}-08-11T00:00:00.000Z`,
        endDate: `${rangeYear}-08-13T00:00:00.000Z`,
        reason: 'overlap should be rejected'
      }
    })

    expect(overlapResponse.statusCode).toBe(409)
    expect(await isVehiclePubliclyAvailableForRange('vehicle_001')).toBe(false)

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data.lockCalendar).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: lockId,
          lockType: 'manual_unavailable',
          reason: 'fleet reserved for inspection',
          createdById: expect.any(String)
        })
      ])
    )

    const manualLock = await prisma.vehicleLock.findUniqueOrThrow({ where: { id: lockId } })
    const businessLock = await prisma.vehicleLock.create({ data: {
      vehicleId: manualLock.vehicleId, accountId: manualLock.accountId,
      startDate: manualLock.startDate, endDate: manualLock.endDate, expiresAt: manualLock.expiresAt,
      orderNo: 'TEST_REPAIR_WORK_ORDER', lockType: 'maintenance'
    } })
    try {
      const rejected = await app.inject({ method: 'PATCH',
        url: `/api/admin/v1/vehicles/vehicle_001/locks/${businessLock.id}/release`,
        headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: 'manual release attempt' } })
      expect(rejected.statusCode).toBe(404)
      expect((await prisma.vehicleLock.findUniqueOrThrow({ where: { id: businessLock.id } })).releasedAt).toBeNull()
    } finally {
      await prisma.vehicleLock.delete({ where: { id: businessLock.id } })
    }

    const releaseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/vehicles/vehicle_001/locks/${lockId}/release`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'inspection plan changed'
      }
    })

    expect(releaseResponse.statusCode).toBe(200)
    expect(releaseResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: lockId,
        released: true,
        reason: 'inspection plan changed'
      }
    })
    expect(await isVehiclePubliclyAvailableForRange('vehicle_001')).toBe(true)
  })

  it('creates operation records for maintenance, cleaning and incidents', async () => {
    const admin = await prisma.account.findUnique({ where: { phone: '13900000000' }, select: { id: true } })
    if (!admin) throw new Error('admin fixture missing')
    const assetId = `vehicle-operation-${Date.now()}`
    await prisma.fileAsset.create({
      data: {
        id: assetId,
        kind: 'vehicle-operation-attachment',
        url: '',
        path: `private/vehicles/vehicle_001/attachment/${assetId}.jpg`,
        objectKey: `private/vehicles/vehicle_001/attachment/${assetId}.jpg`,
        filename: `${assetId}.jpg`,
        mimeType: 'image/jpeg',
        size: 10,
        uploadedBy: admin.id,
        storageProvider: 'oss',
        mirrorStatus: 'synced'
      }
    })
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/vehicles/vehicle_001/operation-records',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        recordType: 'maintenance',
        title: '五一后基础保养',
        status: 'completed',
        occurredAt: '2026-05-20T09:00:00.000Z',
        cost: 680.5,
        mileage: 12880,
        handlerName: '杭州门店整备组',
        description: '更换机油并检查水电系统',
        assetIds: [assetId]
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        vehicleId: 'vehicle_001',
        recordType: 'maintenance',
        title: '五一后基础保养',
        status: 'completed',
        cost: 680.5,
        mileage: 12880,
        handlerName: '杭州门店整备组'
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/vehicles/vehicle_001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json().data.operationRecords).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recordType: 'maintenance',
          title: '五一后基础保养',
          cost: 680.5,
          assetIds: [assetId]
        })
      ])
    )
  })

  it('does not leak admin-only vehicle fields to miniprogram public APIs', async () => {
    await removeHostingBindingForPublicFixture()
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/vehicles/vehicle_001/profile',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        licensePlate: '浙A-RV901',
        operationCertificateNo: '浙交运管字RV901',
        adminNotes: '小程序端不应看到',
        reason: 'contract test public guard'
      }
    })

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicles/vehicle_001'
    })

    expect(response.statusCode).toBe(200)
    const data = response.json().data
    expect(data.licensePlate).toBeUndefined()
    expect(data.operationCertificateNo).toBeUndefined()
    expect(data.adminNotes).toBeUndefined()
    expect(data.operationRecords).toBeUndefined()
  })
})
