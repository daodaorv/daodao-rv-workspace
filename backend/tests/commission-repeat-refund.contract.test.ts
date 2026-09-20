import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { applyCommissionRefundAdjustment } from '../src/services/commission-settlement-service.js'

it.each([true, false])('serializes concurrent refunds (same reference: %s)', async sameReference => {
  const orderId = `concurrent-refund-${randomUUID()}`
  const allocation = await prisma.commissionAllocation.create({ data: {
    orderId, planId: 'test-plan', planVersion: 1, partyId: 'test-source', partyRole: 'vehicle_source',
    basisCents: 10000, basisPoints: 1000, amountCents: 1000, status: 'approved', feeSnapshot: {}, planSnapshot: {}
  } })
  try {
    const results = await Promise.all(['first', sameReference ? 'first' : 'second'].map(reference =>
      prisma.$transaction(tx => applyCommissionRefundAdjustment(tx, orderId, reference, 7000, 'test'))
    ))
    const saved = await prisma.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })
    const adjustments = await prisma.commissionAdjustment.findMany({ where: { allocationId: allocation.id } })
    expect(saved.adjustmentCents).toBe(sameReference ? 700 : 1000)
    expect(adjustments).toHaveLength(sameReference ? 1 : 2)
    expect(adjustments.reduce((total, row) => total + row.amountCents, 0)).toBe(saved.adjustmentCents)
    expect(results.reduce((total, result) => total + result.created, 0)).toBe(adjustments.length)
  } finally {
    await prisma.commissionAdjustment.deleteMany({ where: { allocationId: allocation.id } })
    await prisma.commissionAllocation.delete({ where: { id: allocation.id } })
  }
})

it('continues adjusting later refunds and does not repeat the same refund', async () => {
  const orderId = `repeat-refund-${randomUUID()}`
  const allocation = await prisma.commissionAllocation.create({ data: {
    orderId, planId: 'test-plan', planVersion: 1, partyId: 'test-source', partyRole: 'vehicle_source',
    basisCents: 10000, basisPoints: 1000, amountCents: 1000, status: 'approved', feeSnapshot: {}, planSnapshot: {}
  } })
  const refund = (id: string, amount: number) => prisma.$transaction(tx => applyCommissionRefundAdjustment(tx, orderId, id, amount, 'test'))
  try {
    expect(await refund('first', 2000)).toEqual({ created: 1 })
    expect(await refund('second', 3000)).toEqual({ created: 1 })
    expect(await refund('second', 3000)).toEqual({ created: 0 })
    expect((await prisma.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })).adjustmentCents).toBe(500)
    expect(await refund('remaining', 5000)).toEqual({ created: 1 })
    expect(await refund('exhausted', 1000)).toEqual({ created: 0 })
    expect((await prisma.commissionAllocation.findUniqueOrThrow({ where: { id: allocation.id } })).adjustmentCents).toBe(1000)
  } finally {
    await prisma.commissionAdjustment.deleteMany({ where: { allocationId: allocation.id } })
    await prisma.commissionAllocation.delete({ where: { id: allocation.id } })
  }
})
