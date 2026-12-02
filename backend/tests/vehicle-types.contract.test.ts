import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { staticParkingMonthlyFee } from '../src/lib/static-parking-pricing.js'
import { VEHICLE_TYPE_OPTIONS } from '../src/lib/vehicle-types.js'

let app: Awaited<ReturnType<typeof createApp>>
const prefix = `type-${randomUUID()}`
let token = ''
let fixtureProfileId: string | undefined
beforeAll(async () => {
  app = await createApp()
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  token = login.json().data.token
  const { dimensions: _dims, richContent: _richContent, cooperationTerms: _cooperationTerms, ...template } = await prisma.vehicle.findFirstOrThrow()
  const profile = await prisma.brandModelProfile.create({ data: {
    brand: '测试车型', model: `${prefix}-A 型车`, vehicleType: 'motorhome_a',
    rentalBasePriceCents: 52000, images: [], features: [], status: 'active'
  } })
  fixtureProfileId = profile.id
  for (const [suffix, type] of [['new', 'motorhome_a'], ['alias', 'A型房车'], ['broad', 'motorhome']]) {
    await prisma.vehicle.create({ data: { ...template, businessForms: ['rental'], images: [], features: [], parameters: {}, dimensions: {}, tags: [], id: `${prefix}-${suffix}`, brandModelProfileId: profile.id, vehicleType: type, licensePlate: null, status: 'available' } })
  }
})
afterAll(async () => {
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { startsWith: prefix } } })
  await prisma.staticParkingPlan.deleteMany({ where: { name: { startsWith: prefix } } })
  await prisma.vehicle.deleteMany({ where: { id: { startsWith: prefix } } })
  if (fixtureProfileId) await prisma.brandModelProfile.delete({ where: { id: fixtureProfileId } })
  await app?.close()
})

it('preserves unclassified vehicles during price edits and validates explicit classification changes', async () => {
  const url = `/api/admin/v1/vehicles/${prefix}-broad/profile`
  const headers = { authorization: `Bearer ${token}` }
  const profileEdit = await app.inject({ method: 'PATCH', url, headers, payload: { seats: 5, reason: '测试调整座位数' } })
  expect(profileEdit.statusCode).toBe(200)
  expect((await prisma.vehicle.findUniqueOrThrow({ where: { id: `${prefix}-broad` } })).vehicleType).toBe('motorhome')
  const invalid = await app.inject({ method: 'PATCH', url, headers, payload: { vehicleType: '皮卡', reason: '测试拒绝模糊分类' } })
  expect(invalid.statusCode).toBe(400)
  const trailerProfile = await prisma.brandModelProfile.create({ data: {
    brand: '测试车型', model: `${prefix}-D 型拖挂`, vehicleType: 'trailer_d',
    rentalBasePriceCents: 68000, images: [], features: []
  } })
  const valid = await app.inject({ method: 'PATCH', url, headers, payload: { brandModelProfileId: trailerProfile.id, reason: '测试明确分类' } })
  expect(valid.statusCode).toBe(200)
  expect((await prisma.vehicle.findUniqueOrThrow({ where: { id: `${prefix}-broad` } })).vehicleType).toBe('trailer_d')
  await prisma.vehicle.update({ where: { id: `${prefix}-broad` }, data: { brandModelProfileId: null } })
  await prisma.brandModelProfile.delete({ where: { id: trailerProfile.id } })
})

it('filters by the precise type across codes and explicit legacy aliases without guessing broad categories', async () => {
  const response = await app.inject({ method: 'GET', url: '/api/v1/vehicles?type=motorhome_a&pageSize=50' })
  expect(response.statusCode).toBe(200)
  const data = response.json().data
  expect(data.list).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: `${prefix}-new`, type: 'A 型车', typeCode: 'motorhome_a' }),
    expect.objectContaining({ id: `${prefix}-alias`, type: 'A 型车', typeCode: 'motorhome_a' })
  ]))
  expect(data.list.some((item: { id: string }) => item.id === `${prefix}-broad`)).toBe(false)
  const invalid = await app.inject({ method: 'GET', url: '/api/v1/vehicles?type=not-a-type' })
  expect(invalid.statusCode).toBe(400)
})

it('round trips all 7 package types using stable codes', async () => {
  for (const option of VEHICLE_TYPE_OPTIONS) {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/static-parking/plans', headers: { authorization: `Bearer ${token}` }, payload: {
      name: `${prefix}-${option.value}`, vehicleType: option.value, parkingType: 'outdoor', months: 1, packageFee: staticParkingMonthlyFee.outdoor, active: true, benefits: []
    } })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.vehicleType).toBe(option.value)
  }
  const response = await app.inject({ method: 'GET', url: '/api/v1/hosting/static-parking/plans' })
  expect(response.json().data.plans.filter((plan: { name: string }) => plan.name.startsWith(prefix))).toHaveLength(7)
})

