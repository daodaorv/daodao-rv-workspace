import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createApp } from '../src/app.js'

it('creates vehicles without the old model catalog and reuses brand data without overwriting it', async () => {
  const app = await createApp()
  const prefix = `intake-${randomUUID()}`
  const vehicleIds: string[] = []
  try {
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    const headers = { authorization: `Bearer ${login.json().data.token}` }
    const store = await app.prisma.store.findFirstOrThrow()
    const body = { name: '测试车辆', brand: prefix, model: '独立资料车型', vehicleType: 'motorhome_c',
      rentalBasePriceCents: 68000, businessForms: ['rental', 'hosting'], storeId: store.id,
      licensePlate: prefix, vin: prefix, seats: 6, beds: 5, images: ['/uploads/vehicle.png'], reason: '验证车辆为核心' }
    const first = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicles', headers, payload: body })
    expect(first.statusCode, first.body).toBe(200)
    vehicleIds.push(first.json().data.id)
    const vehicle = await app.prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleIds[0] } })
    expect(first.json().data.modelCatalogId).toBeUndefined()
    expect(vehicle.rentalBasePriceCents).toBe(68000)
    expect(vehicle.businessForms).toEqual(['rental', 'hosting'])
    expect(vehicle.brandModelProfileId).not.toBeNull()
    const second = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicles', headers,
      payload: { ...body, licensePlate: `${prefix}-2`, vin: `${prefix}-2`, seats: 4, beds: 3 } })
    expect(second.statusCode, second.body).toBe(200)
    vehicleIds.push(second.json().data.id)
    const other = await app.prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleIds[1] } })
    expect(other.seats).toBe(4)
    expect(other.brandModelProfileId).toBe(vehicle.brandModelProfileId)
    const profile = await app.prisma.brandModelProfile.findUniqueOrThrow({ where: { id: vehicle.brandModelProfileId! } })
    expect(profile.seats).toBe(6)
    expect(profile.beds).toBe(5)
    const mismatch = await app.inject({ method: 'POST', url: '/api/admin/v1/vehicles', headers,
      payload: { ...body, brandModelProfileId: profile.id, model: '不同型号', licensePlate: `${prefix}-3`, vin: `${prefix}-3` } })
    expect(mismatch.statusCode).toBe(409)
    expect(await app.prisma.vehicle.count({ where: { brand: prefix } })).toBe(2)
  } finally {
    await app.prisma.adminAuditLog.deleteMany({ where: { targetId: { in: vehicleIds } } })
    await app.prisma.vehicle.deleteMany({ where: { brand: prefix } })
    await app.prisma.brandModelProfile.deleteMany({ where: { brand: prefix } })
    await app.close()
  }
})
