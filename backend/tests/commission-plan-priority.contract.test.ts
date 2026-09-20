import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { resolveActiveCommissionPlan } from '../src/services/commission-plan-service.js'

it('defaults fees to participation and applies explicit resource overrides to new snapshots', async () => {
  const businessType = `fee-snapshot-${randomUUID()}`
  const resourceId = businessType
  const plan = await prisma.commissionPlan.create({ data: {
    businessType, planNo: businessType, version: 1, status: 'approved', basisType: 'fee_items',
    participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }],
    excludedFeeTypes: ['cleaning'], settlementTrigger: 'paid', settlementCycle: 'monthly',
    refundAdjustmentRule: 'next_period', snapshot: {}, createdById: 'test'
  } })
  const fees = [
    { id: 'rental', feeType: 'rental', name: '租金', amountCents: 10000 },
    { id: 'cleaning', feeType: 'cleaning', name: '清洁费', amountCents: 1000 },
    { id: 'insurance', feeType: 'insurance', name: '保险', amountCents: 500 }
  ]
  try {
    await prisma.commissionFeeRule.createMany({ data: [
      { resourceType: 'vehicle', resourceId, feeType: 'cleaning', excludeFromCommission: false, createdById: 'test' },
      { resourceType: 'vehicle', resourceId, feeType: 'insurance', excludeFromCommission: true, createdById: 'test' }
    ] })
    const first = await resolveActiveCommissionPlan(prisma, businessType, fees, 'vehicle', resourceId)
    const expected = fees.map(fee => ({ ...fee, excludeFromCommission: fee.feeType === 'insurance' }))
    expect(first?.feeSnapshot).toEqual(expected)
    await prisma.commissionFeeRule.updateMany({ where: { resourceType: 'vehicle', resourceId, feeType: 'cleaning' }, data: { excludeFromCommission: true } })
    const second = await resolveActiveCommissionPlan(prisma, businessType, fees, 'vehicle', resourceId)
    expect(second?.feeSnapshot).toEqual(fees.map(fee => ({ ...fee, excludeFromCommission: fee.feeType !== 'rental' })))
    expect(first?.feeSnapshot).toEqual(expected)
    expect(fees.every(fee => !('excludeFromCommission' in fee))).toBe(true)
  } finally {
    await prisma.commissionFeeRule.deleteMany({ where: { resourceType: 'vehicle', resourceId } })
    await prisma.commissionPlan.delete({ where: { id: plan.id } })
  }
})

it('retains resource-specific priority beyond 100 newer generic plans', async () => {
  const businessType = `priority-${randomUUID()}`
  const data = { businessType, status: 'approved', basisType: 'fee_items', participants: [], settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period', snapshot: {}, createdById: 'test' }
  try {
    const specific = await prisma.commissionPlan.create({ data: { ...data, planNo: businessType, version: 1, scopes: { create: { resourceType: 'vehicle', resourceId: 'target' } } } })
    await prisma.commissionPlan.createMany({ data: Array.from({ length: 101 }, (_, index) => ({ ...data, planNo: businessType, version: index + 2 })) })
    expect((await resolveActiveCommissionPlan(prisma, businessType, [], 'vehicle', 'target'))?.planId).toBe(specific.id)
    expect((await resolveActiveCommissionPlan(prisma, businessType, [], 'vehicle', 'other'))?.planVersion).toBe(102)
  } finally {
    await prisma.commissionPlanScope.deleteMany({ where: { plan: { businessType } } })
    await prisma.commissionPlan.deleteMany({ where: { businessType } })
  }
})
