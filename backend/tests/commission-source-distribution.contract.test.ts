import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { settleOrderCommission } from '../src/services/commission-settlement-service.js'
import { calculatePlatformCommissionBalance } from '../src/services/platform-commission-balance.js'

it.each([0, 1000])('settles the source independently of promotion (channel basis points: %i)', async channelRate => {
  const id = `source-distribution-${randomUUID()}`
  const participants = [
    { partyId: 'supplier', role: 'supplier', basisPoints: 7000 },
    { partyId: 'platform', role: 'platform', basisPoints: 3000 }
  ]
  const plan = await prisma.commissionPlan.create({ data: {
    planNo: id, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items', participants,
    settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period',
    snapshot: { participants }, createdById: 'test'
  } })
  const order = {
    id, orderNo: id, actualAmount: 105000, commissionPlanId: plan.id,
    commissionFeeSnapshot: [
      { id: 'rental', feeType: 'rental', name: '租金', amountCents: 100000 },
      { id: 'cleaning', feeType: 'cleaning', name: '特殊清洁', amountCents: 5000, excludeFromCommission: true }
    ],
    attributionSnapshot: { partners: [
      { partnerId: 'source', relationRole: 'vehicle_source', basisPoints: 1000 },
      ...(channelRate ? [{ partnerId: 'channel', relationRole: 'distributor', basisPoints: channelRate }] : [])
    ] }
  }
  const settle = () => prisma.$transaction(tx => settleOrderCommission(tx, order, new Date()))
  try {
    await settle()
    await settle()
    const rows = await prisma.commissionAllocation.findMany({ where: { orderId: id } })
    expect(rows).toHaveLength(channelRate ? 4 : 3)
    const amounts = Object.fromEntries(rows.map(row => [row.partyId, row.amountCents]))
    expect(amounts).toEqual({ supplier: 70000, source: 10000, platform: 20000 - channelRate * 10, ...(channelRate ? { channel: channelRate * 10 } : {}) })
    expect(rows.reduce((sum, row) => sum + row.amountCents, 0)).toBe(100000)
    expect(rows.every(row => row.basisCents === 100000)).toBe(true)
  } finally {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: id } })
    await prisma.commissionPlan.delete({ where: { id: plan.id } })
  }
})

it('keeps the platform balance guard when source share is inside operating share', async () => {
  const id = `source-distribution-inside-${randomUUID()}`
  const plan = await prisma.commissionPlan.create({ data: {
    planNo: id, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items',
    participants: [{ partyId: 'supplier', role: 'supplier', basisPoints: 9000 }, { partyId: 'platform', role: 'platform', basisPoints: 1000 }],
    settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period',
    snapshot: { participants: [] }, createdById: 'test'
  } })
  const order = {
    id, orderNo: id, actualAmount: 100000, commissionPlanId: plan.id,
    commissionFeeSnapshot: [{ id: 'rental', feeType: 'rental', name: '租金', amountCents: 100000 }],
    attributionSnapshot: { partners: [{ partnerId: 'source', relationRole: 'vehicle_source', basisPoints: 2000 }] }
  }
  try {
    await expect(prisma.$transaction(tx => settleOrderCommission(tx, order, new Date()))).rejects.toThrow('超过平台可让渡余额')
  } finally {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: id } })
    await prisma.commissionPlan.delete({ where: { id: plan.id } })
  }
})

it('settles an operating agency share independently from the vehicle source', async () => {
  const id = `operating-distribution-${randomUUID()}`
  const plan = await prisma.commissionPlan.create({ data: {
    planNo: id, version: 1, businessType: 'vehicle_rental', basisType: 'fee_items',
    participants: [{ partyId: 'supplier', role: 'supplier', basisPoints: 6000 }, { partyId: 'platform', role: 'platform', basisPoints: 4000 }],
    settlementTrigger: 'paid', settlementCycle: 'monthly', refundAdjustmentRule: 'next_period',
    snapshot: { participants: [] }, createdById: 'test'
  } })
  const order = {
    id, orderNo: id, actualAmount: 100000, commissionPlanId: plan.id,
    commissionFeeSnapshot: [{ id: 'rental', feeType: 'rental', name: '租金', amountCents: 100000 }],
    attributionSnapshot: { partners: [
      { partnerId: 'source', relationRole: 'vehicle_source', basisPoints: 1000 },
      { partnerId: 'agency', relationRole: 'operator', basisPoints: 1500 }
    ] }
  }
  try {
    await settleOrderCommission(prisma, order, new Date())
    const rows = await prisma.commissionAllocation.findMany({ where: { orderId: id } })
    expect(rows).toHaveLength(4)
    expect(Object.fromEntries(rows.map(row => [`${row.partyId}:${row.partyRole}`, row.amountCents]))).toEqual({
      'supplier:supplier': 60000,
      'platform:platform': 15000,
      'source:vehicle_source': 10000,
      'agency:operator': 15000
    })
  } finally {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: id } })
    await prisma.commissionPlan.delete({ where: { id: plan.id } })
  }
})

it('counts operator share in the platform commission balance guard', () => {
  const balance = calculatePlatformCommissionBalance(
    { orderId: 'order', partyId: 'platform', partyRole: 'platform', amountCents: 15000, adjustmentCents: 0, attributionSnapshot: { partners: [
      { partnerId: 'source', relationRole: 'vehicle_source', basisPoints: 1000 },
      { partnerId: 'agency', relationRole: 'operator', basisPoints: 1500 }
    ] } },
    [
      { orderId: 'order', partyId: 'platform', partyRole: 'platform', amountCents: 15000, adjustmentCents: 0, attributionSnapshot: { partners: [] } },
      { orderId: 'order', partyId: 'source', partyRole: 'vehicle_source', amountCents: 10000, adjustmentCents: 0, attributionSnapshot: null },
      { orderId: 'order', partyId: 'agency', partyRole: 'operator', amountCents: 15000, adjustmentCents: 0, attributionSnapshot: null }
    ],
  )
  expect(balance).toEqual({ operatingCents: 15000, extraCommissionCents: 25000, retainedCents: -10000 })
})
