import { expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { captureHostingContractAtPickup } from '../src/services/hosting-completion-snapshot.js'
import { replaceInUseVehicle, closeRentalSupplySegment } from '../src/services/rental-in-use-vehicle.js'
import { postRentalCommissionAtCompletion } from '../src/services/rental-commission.js'

it.each([['self_operated', 30000], ['partner', 30000], ['partner', 110000]] as const)('实际交车、半日换车、收车和完单按冻结供车成本入账：%s，日底价 %i 分', async (sourceType, dailyCents) => {
  const token = crypto.randomUUID().slice(0, 9)
  const owner = await prisma.account.findFirstOrThrow()
  const store = await prisma.store.findFirstOrThrow({ where: { storeType: 'direct' } })
  const start = new Date('2031-01-01T00:00:00Z')
  const middle = new Date('2031-01-01T12:00:00Z')
  const end = new Date('2031-01-02T00:00:00Z')
  const baseVehicle = { storeId: store.id, name: '分段验收车辆', brand: '测试', model: '测试', status: 'available', businessForms: ['rental'], seats: 2, beds: 1, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [] }
  const first = await prisma.vehicle.create({ data: { ...baseVehicle, id: token + 'a', sourceType, sourceOwnerId: sourceType === 'partner' ? '供应方甲' : null } })
  const second = await prisma.vehicle.create({ data: { ...baseVehicle, id: token + 'b', sourceType: 'partner', sourceOwnerId: '供应方乙' } })
  await prisma.vehicleCostRecord.createMany({ data: [{ vehicleId: first.id, costType: 'rental_daily', pricingMode: 'percentage', amountCents: 0, rateBps: 7000, effectiveFrom: start }, { vehicleId: second.id, costType: 'rental_daily', pricingMode: 'fixed', amountCents: dailyCents, effectiveFrom: middle }] })
  const plan = await prisma.commissionPlan.create({ data: { planNo: token, version: 1, businessType: 'vehicle_rental', basisType: 'order_distributable', participants: [], settlementTrigger: 'completion', settlementCycle: 'order', refundAdjustmentRule: 'proportional', createdById: owner.id, snapshot: { rentalTerms: { sourceType, distributionBasis: 'order_distributable' }, serviceRules: { directBps: 1000 } } } })
  const order = await prisma.order.create({ data: { orderNo: token, commissionPlanId: plan.id, commissionPlanVersion: 1, vehicleId: first.id, pickupStoreId: store.id, returnStoreId: store.id, pickupTime: start, returnTime: end, accountId: owner.id, status: 'in_use', actualAmount: 100000, totalAmount: 100000, contactName: '验收', contactPhone: '13800000000', commissionFeeSnapshot: [{ id: 'r', feeType: 'rental_fee', name: '租金', amountCents: 100000 }], attributionSnapshot: { rentalSource: { sourceType }, sharerAccountId: owner.id, rentalShareReward: { sharerAccountId: owner.id, ruleId: token, basisPoints: 500 } } } })
  vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(start)
    await prisma.$transaction(tx => captureHostingContractAtPickup(tx, order.id))
    vi.setSystemTime(middle)
    await prisma.$transaction(async tx => replaceInUseVehicle(tx, await tx.order.findUniqueOrThrow({ where: { id: order.id } }), { previousVehicleId: first.id, vehicleId: second.id, reason: '现场交接' }, owner.id))
    await prisma.vehicleCostRecord.updateMany({ where: { vehicleId: second.id }, data: { amountCents: 90000 } })
    vi.setSystemTime(end)
    await prisma.$transaction(async tx => {
      await closeRentalSupplySegment(tx, order.id, end)
      await tx.order.update({ where: { id: order.id }, data: { status: 'completed' } })
      await postRentalCommissionAtCompletion(tx, order.id)
      await postRentalCommissionAtCompletion(tx, order.id)
    })
    const rows = await prisma.commissionAllocation.findMany({ where: { orderId: order.id } })
    if (dailyCents === 110000) {
      // 350 + 550 supply, 100 store and 50 promotion exceed the 1,000 available.
      expect(rows).toHaveLength(0)
      const reviewed = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(reviewed.attributionSnapshot).toMatchObject({ rentalCommissionReviewReason: expect.stringContaining('超过可分配金额') })
      return
    }
    const amounts = Object.fromEntries(rows.map(row => [row.partyRole, row.amountCents]))
    expect(amounts).toEqual({ platform: sourceType === 'partner' ? 35000 : 70000, store: 10000, user: 5000, vehicle_source_floor: 15000, ...(sourceType === 'partner' ? { vehicle_source: 35000 } : {}) })
    expect(rows.every(row => row.basisCents === 100000)).toBe(true)
  } finally {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  }
})
