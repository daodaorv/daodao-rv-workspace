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
      contactName: '测试联系人', contactPhone: '13800000000', status: 'active', accountId: account.id,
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
  await prisma.vehicle.update({ where: { id: vehicleId }, data: { sourceType: 'self_operated', sourceOwnerId: null } })
})

afterAll(async () => {
  await prisma.vehicle.update({ where: { id: vehicleId }, data: originalVehicle })
  await assignmentDb().deleteMany({ where: { vehicleId } })
  await prisma.cooperationPartnerRole.deleteMany({ where: { partnerId: { in: [agencyOneId, agencyTwoId] } } })
  await prisma.cooperationPartner.deleteMany({ where: { id: { in: [agencyOneId, agencyTwoId] } } })
  if (accountId) await prisma.account.delete({ where: { id: accountId } }).catch(() => undefined)
  await app?.close()
  await prisma.$disconnect()
})

describe('车辆经营分配契约', () => {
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
    expect(mine.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: vehicleId, relationType: 'operating', partnerId: agencyOneId })]))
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
})
