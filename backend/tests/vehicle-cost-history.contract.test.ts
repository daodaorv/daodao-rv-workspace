import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { createVehicleCost, reviseVehicleCost, snapshotVehicleCosts } from '../src/services/vehicle-cost-service.js'

it('serializes cost revisions, preserves old amounts and resolves effective date boundaries', async () => {
  const { dimensions: _dims, richContent: _richContent, cooperationTerms: _cooperationTerms, ...template } = await prisma.vehicle.findFirstOrThrow()
  const vehicleId = `cost-history-${randomUUID()}`
  await prisma.vehicle.create({ data: { ...template, id: vehicleId, licensePlate: null, telematicsDeviceId: null, businessForms: ['rental'], images: [], features: [], parameters: {}, dimensions: {}, tags: [] } })
  try {
    const input = { costType: 'rental_daily' as const, amountCents: 20000, effectiveFrom: new Date('2026-01-01T00:00:00Z'), effectiveTo: null, source: '财务核算', remark: '首次成本' }
    const initial = await prisma.$transaction(tx => createVehicleCost(tx, vehicleId, 'test-admin', input))
    const frozen = await snapshotVehicleCosts(prisma, vehicleId, new Date('2026-02-01T00:00:00Z'))
    const revision = { ...input, amountCents: 25000, effectiveFrom: new Date('2026-03-01T00:00:00Z'), remark: '调整日均成本' }
    const results = await Promise.allSettled([
      prisma.$transaction(tx => reviseVehicleCost(tx, vehicleId, initial.id, 'test-admin', revision)),
      prisma.$transaction(tx => reviseVehicleCost(tx, vehicleId, initial.id, 'test-admin', revision))
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
    expect((await snapshotVehicleCosts(prisma, vehicleId, new Date('2026-02-28T23:59:59Z'))).records[0].amountCents).toBe(20000)
    expect((await snapshotVehicleCosts(prisma, vehicleId, revision.effectiveFrom)).records[0].amountCents).toBe(25000)
    expect(frozen.records[0].amountCents).toBe(20000)
    expect(await prisma.vehicleCostRecord.count({ where: { vehicleId } })).toBe(2)
  } finally {
    await prisma.vehicleCostRecord.deleteMany({ where: { vehicleId } })
    await prisma.vehicle.delete({ where: { id: vehicleId } })
  }
})

