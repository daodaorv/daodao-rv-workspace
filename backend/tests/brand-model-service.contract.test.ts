import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { resolveBrandModel } from '../src/services/brand-model-service.js'

it('creates one reusable profile under concurrent intake and preserves it when a vehicle differs', async () => {
  const brand = `brand-test-${randomUUID()}`
  const input = { brand, model: '型号一', vehicleType: 'motorhome_c', images: ['/uploads/example.png'],
    seats: 6, beds: 5, fuelType: '柴油', transmission: '自动', features: ['空调'], description: '通用配置' }
  try {
    const [first, second] = await Promise.all([
      prisma.$transaction(tx => resolveBrandModel(tx, input)),
      prisma.$transaction(tx => resolveBrandModel(tx, { ...input, brand: ` ${brand} ` }))
    ])
    expect(first.id).toBe(second.id)
    const reused = await prisma.$transaction(tx => resolveBrandModel(tx, { ...input, brand: brand.toUpperCase(), seats: 4, beds: 3, images: [] }))
    expect(reused).toMatchObject({ id: first.id, seats: 6, beds: 5, images: input.images })
    expect(await prisma.brandModelProfile.count({ where: { brand } })).toBe(1)
  } finally {
    await prisma.brandModelProfile.deleteMany({ where: { brand } })
  }
})
