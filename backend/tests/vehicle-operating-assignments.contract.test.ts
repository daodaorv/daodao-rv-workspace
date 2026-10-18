import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { resolveResourceAttribution } from '../src/services/cooperation-attribution-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let agencyOneId = ''
let agencyTwoId = ''
let accountId = ''
const assignmentDb = () => (prisma as unknown as { vehicleOperatingAssignment: typeof prisma.vehicleOperatingAssignment }).vehicleOperatingAssignment
const vehicleId = 'vehicle_001'
const prefix = `OPERATING_ASSIGNMENT_${randomUUID()}`
const originalVehicle = { sourceType: 'self_operated', sourceOwnerId: null as string | null }
const fixtureVehicleIds: string[] = []
let operatingOnlyId = ''
let frozenOrder: { id: string; attributionSnapshot: unknown; commissionFeeSnapshot: unknown } | null = null
let fallbackOrderId = ''
const ownHeaders = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: accountId, phone: '13800000000', userType: 'customer', roles: [] })}` })
const adminHeaders = () => ({ authorization: `Bearer ${adminToken}` })
const profile = (query = '') => app.inject({ method: 'GET', url: `/api/admin/v1/cooperation/partners/${agencyOneId}/profile${query}`, headers: adminHeaders() })

async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json().data.token as string
}

async function createAgency(index: number) {
  const account = await prisma.account.create({
    data: { phone: `${prefix.slice(-8)}${index}`, nickname: `经营代理商${index}`, passwordHash: 'not-a-login-hash', userType: 'customer', roles: [] }
  })
  if (index === 1) accountId = account.id
  return prisma.cooperationPartner.create({
    data: {
      partnerNo: `${prefix}-${index}`,
      name: `经营代理商${index}`,
      entityType: 'company', entityName: `经营代理商${index}`,
      contactName: '测试联系人', contactPhone: '13800000000', status: 'active', accountBindings: { create: { accountId: account.id, createdById: 'test', updatedById: 'test' } },
      createdById: 'test', updatedById: 'test',
      roles: { create: [{ role: 'agency' }, { role: 'operator' }] }
    }
  })
}

beforeAll(async () => {
  process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId }, select: { sourceType: true, sourceOwnerId: true } })
  originalVehicle.sourceType = vehicle.sourceType
  originalVehicle.sourceOwnerId = vehicle.sourceOwnerId
  const one = await createAgency(1)
  const two = await createAgency(2)
  agencyOneId = one.id
  agencyTwoId = two.id
  const template = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } })
  for (let index = 0; index < 28; index++) {
    const id = `${prefix}-vehicle-${index}`
    fixtureVehicleIds.push(id)
    await prisma.vehicle.create({ data: {
      id, name: `来源分页${String(index).padStart(2, '0')}`, storeId: template.storeId,
      brand: template.brand, model: template.model, status: 'available', rentalBasePriceCents: 10000,
      seats: 4, beds: 2, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [],
      sourceType: index === 25 ? 'self_operated' : index === 26 ? 'hosting' : index % 2 ? 'agency' : 'partner',
      sourceOwnerId: index === 27 ? accountId : index === 25 ? null : agencyOneId
    } })
  }
  operatingOnlyId = fixtureVehicleIds[25]!
  await assignmentDb().create({ data: { vehicleId: operatingOnlyId, partnerId: agencyOneId, createdById: 'test', reason: '纯经营分页隔离' } })
  await prisma.cooperationResourceBinding.create({ data: { partnerId: agencyOneId, resourceType: 'vehicle', resourceId: operatingOnlyId, relationRole: 'operator' } })
  frozenOrder = await prisma.order.findFirst({ where: { vehicleId }, select: { id: true, attributionSnapshot: true, commissionFeeSnapshot: true } })
  if (!frozenOrder) {
    fallbackOrderId = `${prefix}-order`
    const fallback = await prisma.order.create({ data: {
      id: fallbackOrderId, orderNo: `${prefix}-order-no`, accountId, vehicleId,
      pickupStoreId: template.storeId, returnStoreId: template.storeId,
      pickupTime: new Date(), returnTime: new Date(Date.now() + 86400000),
      status: 'completed', totalAmount: 0, actualAmount: 0,
      contactName: '测试订单', contactPhone: '13800000000'
    }, select: { id: true, attributionSnapshot: true, commissionFeeSnapshot: true } })
    frozenOrder = fallback
  }
  expect(frozenOrder).not.toBeNull()
  await prisma.vehicle.update({ where: { id: vehicleId }, data: { sourceType: 'self_operated', sourceOwnerId: null } })
})

afterAll(async () => {
  await prisma.vehicle.update({ where: { id: vehicleId }, data: originalVehicle })
  await assignmentDb().deleteMany({ where: { vehicleId } })
  await assignmentDb().deleteMany({ where: { vehicleId: { in: fixtureVehicleIds } } })
  await prisma.cooperationResourceBinding.deleteMany({ where: { partnerId: { in: [agencyOneId, agencyTwoId] } } })
  await prisma.vehicle.deleteMany({ where: { id: { in: fixtureVehicleIds } } })
  if (fallbackOrderId) await prisma.order.delete({ where: { id: fallbackOrderId } }).catch(() => undefined)
  await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: { in: [agencyOneId, agencyTwoId] } } })
  await prisma.cooperationPartner.deleteMany({ where: { id: { in: [agencyOneId, agencyTwoId] } } })
  if (accountId) await prisma.account.delete({ where: { id: accountId } }).catch(() => undefined)
  await app?.close()
  await prisma.$disconnect()
})

describe('车辆经营分配契约', () => {
  it('档案来源由车辆主数据决定，缺少来源绑定仍显示，纯经营车不混入', async () => {
    const response = await profile('?vehiclesPageSize=100')
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.vehicles.map((item: { id: string }) => item.id)).toEqual(fixtureVehicleIds.slice(0, 25))
    expect(response.json().data).toMatchObject({ vehiclesTotal: 25, vehiclesPage: 1, vehiclesPageSize: 100 })
  })

  it('来源换绑后即使旧绑定仍有效，旧主体档案也不再显示', async () => {
    const id = fixtureVehicleIds[0]!
    const binding = await prisma.cooperationResourceBinding.create({ data: { partnerId: agencyOneId, resourceType: 'vehicle', resourceId: id, relationRole: 'vehicle_source' } })
    try {
      await prisma.vehicle.update({ where: { id }, data: { sourceOwnerId: agencyTwoId } })
      const response = await profile('?vehiclesPageSize=100')
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.vehicles.map((item: { id: string }) => item.id)).not.toContain(id)
      expect(response.json().data.vehiclesTotal).toBe(24)
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { sourceOwnerId: agencyOneId } })
      await prisma.cooperationResourceBinding.delete({ where: { id: binding.id } })
    }
  })

  it('来源车辆超过20台默认分页且第二页无重复，空页保留总数，拒绝越界页大小', async () => {
    const first = await profile()
    const second = await profile('?vehiclesPage=2')
    expect(first.json().data).toMatchObject({ vehiclesTotal: 25, vehiclesPage: 1, vehiclesPageSize: 20 })
    expect(first.json().data.vehicles.map((item: { id: string }) => item.id)).toEqual(fixtureVehicleIds.slice(0, 20))
    expect(second.json().data).toMatchObject({ vehiclesTotal: 25, vehiclesPage: 2, vehiclesPageSize: 20 })
    expect(second.json().data.vehicles.map((item: { id: string }) => item.id)).toEqual(fixtureVehicleIds.slice(20, 25))
    expect((await profile('?vehiclesPage=3')).json().data).toMatchObject({ vehicles: [], vehiclesTotal: 25 })
    for (const query of ['?vehiclesPage=0', '?vehiclesPageSize=101', '?vehiclesPageSize=0']) expect((await profile(query)).statusCode).toBe(400)
  })

  it('本人车辆保留同车来源和经营双关系并去重，托管及账号ID不能误匹配合作方', async () => {
    const id = fixtureVehicleIds[0]!
    const assignment = await assignmentDb().create({ data: { vehicleId: id, partnerId: agencyOneId, basisPoints: 1200, createdById: 'test', reason: '双关系测试' } })
    try {
      const response = await app.inject({ method: 'GET', url: '/api/v1/cooperation/my-vehicles', headers: ownHeaders() })
      expect(response.statusCode, response.body).toBe(200)
      const items = response.json().data.items as Array<Record<string, unknown>>
      expect(items.filter(item => item.id === id)).toEqual([expect.objectContaining({ relationTypes: ['source', 'operating'], assignmentId: assignment.id, basisPoints: 1200 })])
      expect(items.find(item => item.id === fixtureVehicleIds[1])).toMatchObject({ relationTypes: ['source'], assignmentId: null })
      expect(items.find(item => item.id === operatingOnlyId)).toMatchObject({ relationTypes: ['operating'] })
      expect(items.some(item => item.id === fixtureVehicleIds[26] || item.id === fixtureVehicleIds[27])).toBe(false)
      expect(items.every(item => !('relationType' in item))).toBe(true)
      expect(response.json().data.total).toBe(26)
    } finally { await assignmentDb().delete({ where: { id: assignment.id } }) }
  })

  it('分配平台车辆不改变来源，并进入经营代理商归因和本人车辆列表', async () => {
    const response = await app.inject({
      method: 'POST', url: '/api/admin/v1/cooperation/vehicle-operating-assignments',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { vehicleId, partnerId: agencyOneId, basisPoints: 1800, reason: '平台车辆交由代理商运营' }
    })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data).toMatchObject({ vehicleId, partnerId: agencyOneId, basisPoints: 1800, endedAt: null })
    expect(await prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { sourceType: true, sourceOwnerId: true } })).toEqual({ sourceType: 'self_operated', sourceOwnerId: null })
    const attribution = await prisma.$transaction(tx => resolveResourceAttribution(tx, 'vehicle', vehicleId))
    expect(attribution.partners).toEqual([{ partnerId: agencyOneId, relationRole: 'operator', basisPoints: 1800, config: { assignmentId: response.json().data.id } }])
    const mine = await app.inject({ method: 'GET', url: '/api/v1/cooperation/my-vehicles', headers: { authorization: `Bearer ${app.jwt.sign({ sub: accountId, phone: '13800000000', userType: 'customer', roles: [] })}` } })
    expect(mine.statusCode, mine.body).toBe(200)
    expect(mine.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: vehicleId, relationTypes: ['operating'], partnerId: agencyOneId })]))
    const managed = await app.inject({ method: 'GET', url: '/api/admin/v1/cooperation/vehicle-operating-assignments?status=active&page=1&pageSize=20', headers: { authorization: `Bearer ${adminToken}` } })
    expect(managed.statusCode, managed.body).toBe(200)
    expect(managed.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ vehicle: expect.objectContaining({ id: vehicleId }), partner: expect.objectContaining({ id: agencyOneId }), status: 'active' })]))
  })

  it('转配在事务中结束旧关系并保留历史，任何时刻只有一个有效经营代理商', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/admin/v1/cooperation/vehicle-operating-assignments/${(await assignmentDb().findFirstOrThrow({ where: { vehicleId, endedAt: null } })).id}/transfer`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { partnerId: agencyTwoId, basisPoints: 2200, reason: '运营代理商转配' }
    })
    expect(response.statusCode, response.body).toBe(200)
    const rows = await assignmentDb().findMany({ where: { vehicleId }, orderBy: { startedAt: 'asc' } })
    expect(rows).toHaveLength(2)
    expect(rows.filter(row => row.endedAt === null)).toHaveLength(1)
    expect(rows.find(row => row.partnerId === agencyOneId)?.endedAt).not.toBeNull()
    expect(rows.find(row => row.partnerId === agencyTwoId)?.endedAt).toBeNull()
    expect(await prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { sourceType: true, sourceOwnerId: true } })).toEqual({ sourceType: 'self_operated', sourceOwnerId: null })
  })

  it('收回经营分配不删除历史，也不改变车辆来源', async () => {
    const current = await assignmentDb().findFirstOrThrow({ where: { vehicleId, endedAt: null } })
    const response = await app.inject({
      method: 'POST', url: `/api/admin/v1/cooperation/vehicle-operating-assignments/${current.id}/end`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '代理运营结束' }
    })
    expect(response.statusCode, response.body).toBe(200)
    expect((await assignmentDb().findUniqueOrThrow({ where: { id: current.id } })).endedAt).not.toBeNull()
    expect(await prisma.vehicle.findUnique({ where: { id: vehicleId }, select: { sourceType: true, sourceOwnerId: true } })).toEqual({ sourceType: 'self_operated', sourceOwnerId: null })
  })

  it('并发分配同一车辆只允许一个代理商成功', async () => {
    const payload = (partnerId: string) => ({ vehicleId, partnerId, basisPoints: 1000, reason: '并发分配竞争测试' })
    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/admin/v1/cooperation/vehicle-operating-assignments', headers: { authorization: `Bearer ${adminToken}` }, payload: payload(agencyOneId) }),
      app.inject({ method: 'POST', url: '/api/admin/v1/cooperation/vehicle-operating-assignments', headers: { authorization: `Bearer ${adminToken}` }, payload: payload(agencyTwoId) })
    ])
    expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect(await assignmentDb().count({ where: { vehicleId, endedAt: null } })).toBe(1)
    const current = await assignmentDb().findFirstOrThrow({ where: { vehicleId, endedAt: null } })
    await app.inject({ method: 'POST', url: `/api/admin/v1/cooperation/vehicle-operating-assignments/${current.id}/end`, headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '结束并发测试分配' } })
  })

  it('非法身份不能分配或读取他人经营关系，历史订单快照保持原值', async () => {
    const url = '/api/admin/v1/cooperation/vehicle-operating-assignments'
    const payload = { vehicleId, partnerId: agencyOneId, reason: '非法身份拒绝测试' }
    expect((await app.inject({ method: 'POST', url, headers: ownHeaders(), payload })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url, headers: ownHeaders() })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/v1/cooperation/my-vehicles' })).statusCode).toBe(401)
    const unboundToken = app.jwt.sign({ sub: 'not-bound-account', phone: '13800000000', userType: 'customer', roles: [] })
    expect((await app.inject({ method: 'GET', url: '/api/v1/cooperation/my-vehicles', headers: { authorization: `Bearer ${unboundToken}` } })).statusCode).toBe(403)
    await prisma.cooperationPartnerRole.update({ where: { partnerId_role: { partnerId: agencyOneId, role: 'operator' } }, data: { status: 'inactive' } })
    try { expect((await app.inject({ method: 'POST', url, headers: adminHeaders(), payload })).statusCode).toBe(400) }
    finally { await prisma.cooperationPartnerRole.update({ where: { partnerId_role: { partnerId: agencyOneId, role: 'operator' } }, data: { status: 'active' } }) }
    expect(await prisma.order.findUnique({ where: { id: frozenOrder!.id }, select: { id: true, attributionSnapshot: true, commissionFeeSnapshot: true } })).toEqual(frozenOrder)
  })
})
