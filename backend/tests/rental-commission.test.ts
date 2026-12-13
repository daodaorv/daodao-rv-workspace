import { calculateHostingDistribution } from '../src/services/rental-hosting-distribution.js'
import type { Prisma } from '@prisma/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { calculateRentalCommission, postRentalCommissionAtCompletion, resolveRentalCommissionAtBooking } from '../src/services/rental-commission.js'

const fees = [
  { id: 'rental_fee', name: '租赁费', feeType: 'rental_fee', amountCents: 100000 },
  { id: 'store_service_fee', name: '门店服务费', feeType: 'store_service_fee', amountCents: 5000, excludeFromCommission: true }
]
const participants = [
  { partyId: 'platform', role: 'platform', basisPoints: 8000 },
  { partyId: 'attributed', role: 'user', basisPoints: 1000 },
  { partyId: 'store', role: 'store', basisPoints: 1000 }
]
afterEach(() => vi.unstubAllEnvs())

describe('租赁分润', () => {
  it('锁定底价，再从剩余支付获客和门店分润', () => {
    const result = calculateRentalCommission({ feeItems: fees, participants, sharerAccountId: 'sharer', source: { partyId: 'partner', role: 'vehicle_source_floor', fixedCents: 40000 } })
    expect(result.distributableCents).toBe(100000)
    expect(result.platformRemainderCents).toBe(60000)
    expect(result.allocations).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: 'vehicle_source_floor', amountCents: 40000 }),
      expect.objectContaining({ partyId: 'sharer', role: 'user', amountCents: 6000 }),
      expect.objectContaining({ role: 'store', amountCents: 6000 }),
      expect.objectContaining({ role: 'platform', amountCents: 48000 })
    ]))
  })

  it('无分享时归还其份额并拒绝两种获客方', () => {
    const noShare = calculateRentalCommission({ feeItems: fees, participants, source: null })
    expect(noShare.allocations).toContainEqual({ partyId: 'platform', role: 'platform', basisPoints: 9000, amountCents: 90000 })
    expect(() => calculateRentalCommission({ feeItems: fees, participants, source: null, sharerAccountId: 'sharer', channelPartnerId: 'channel' })).toThrow('同一订单只能归属分享用户或渠道')
  })

  it('托管预约按方案范围匹配，与车主比例无关', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const plan = { id: 'general', version: 2, snapshot: { rentalTerms: { sourceType: 'hosting', hostingBasis: 'order_distributable' } }, scopes: [] }
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: plan.id }]),
      vehicle: { findUniqueOrThrow: vi.fn().mockResolvedValue({ sourceType: 'hosting' }) },
      commissionPlan: { findMany: vi.fn().mockResolvedValue([plan, { ...plan, id: 'specific', scopes: [{ resourceType: 'vehicle', resourceId: 'A' }] }]) },
      commissionFeeRule: { findMany: vi.fn().mockResolvedValue([]) }
    } as unknown as Prisma.TransactionClient
    expect((await resolveRentalCommissionAtBooking(tx, 'A', new Date(), [])).commissionPlanId).toBe('specific')
    expect((await resolveRentalCommissionAtBooking(tx, 'B', new Date(), [])).commissionPlanId).toBe('general')
  })

  it.each(['self_operated', 'partner'])('新预约跳过旧版 %s 方案并使用同来源的统一基数版本', async sourceType => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const legacy = { id: 'old', version: 1, refundWindowDays: 0, scopes: [], snapshot: { rentalTerms: { sourceType } } }
    const current = { ...legacy, id: 'new', version: 2, snapshot: { rentalTerms: { sourceType, distributionBasis: 'order_distributable' } } }
    const findMany = vi.fn().mockResolvedValueOnce([legacy]).mockResolvedValueOnce([legacy, current])
    const tx = { vehicle: { findUniqueOrThrow: vi.fn().mockResolvedValue({ sourceType, sourceOwnerId: 'supplier' }) },
      commissionPlan: { findMany }, commissionFeeRule: { findMany: vi.fn().mockResolvedValue([]) }, $queryRaw: vi.fn().mockResolvedValue([{ id: 'new' }]) } as unknown as Prisma.TransactionClient
    expect((await resolveRentalCommissionAtBooking(tx, 'car', new Date(), [])).commissionPlanId).toBeUndefined()
    expect(await resolveRentalCommissionAtBooking(tx, 'car', new Date(), [])).toMatchObject({ commissionPlanId: 'new', commissionPlanVersion: 2, rentalSource: { sourceType, terms: null } })
  })

  it('托管各方共用实收基数，门店按服务费拆分且保留同一收款人的两个门店', () => {
    const pickup = { id: 'A', name: '发车店', storeType: 'partner', ownerPartnerId: 'franchise' }
    const input = { fees, ownerId: 'owner', ownerPercent: 70, pickup, dropoff: { ...pickup, id: 'B' }, serviceRules: { franchiseBps: 1000, departureBps: 6000, returnBps: 4000 } }
    const promoted = calculateHostingDistribution({ ...input, promotion: { role: 'user', partyId: 'customer', basisPoints: 500 } })
    expect(promoted.sourceCents).toBe(70000)
    expect(promoted.allocations.map(row => row.amountCents)).toEqual([15000, 70000, 10000, 5000])
    expect(promoted.stores.map(store => store.amountCents)).toEqual([6000, 4000])
    expect(calculateHostingDistribution(input).platformRemainderCents).toBe(20000)
    expect(() => calculateHostingDistribution({ ...input, ownerPercent: 95 })).toThrow('超过')
    const full = calculateHostingDistribution({ ...input, ownerPercent: 90 })
    expect(full.platformRemainderCents).toBe(0)
    expect(full.allocations.reduce((total, row) => total + row.amountCents, 0)).toBe(full.distributableCents)
    const zero = calculateHostingDistribution({ ...input, fees: [fees[1]] })
    expect(zero.distributableCents).toBe(0)
    expect(zero.allocations.every(row => row.amountCents === 0)).toBe(true)
    const penny = calculateHostingDistribution({ ...input, ownerPercent: 0, fees: [{ ...fees[0]!, amountCents: 19 }] })
    expect(penny.stores.map(store => store.amountCents)).toEqual([0, 1])
  })

  it('完单读取交车合同及门店快照，计入已付附加费，重复调用沿用已入账结果', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const store = { id: 'pickup', name: '直营店', storeType: 'direct', ownerPartnerId: null }
    const order = {
      id: 'order', orderNo: 'N1', status: 'completed', commissionPlanId: 'plan', actualAmount: 95000,
      vehicleId: 'B', pickupStoreId: store.id, returnStoreId: store.id,
      commissionFeeSnapshot: [{ id: 'rent', feeType: 'rental_fee', name: '租金', amountCents: 95000 }],
      rentalAdditionalCharges: [{ id: 'extra', amount: 5000, feeSnapshot: { name: '可分润附加项' } }],
      hostingCompletionSnapshot: { vehicleId: 'B', status: 'eligible', ownerAccountId: 'owner', revenueSharePercent: 60 },
      attributionSnapshot: { sharerAccountId: 'ref', rentalSource: { sourceType: 'hosting' }, hostingPickup: { vehicleId: 'B', pickup: store, dropoff: store }, rentalShareReward: { ruleId: 'r', sharerAccountId: 'ref', basisPoints: 500 } }
    }
    const plan = { id: 'plan', version: 1, participants: [], snapshot: { rentalTerms: { sourceType: 'hosting', hostingBasis: 'order_distributable' }, serviceRules: { directBps: 1000 } } }
    const insert = vi.fn()
    const db = { $queryRaw: vi.fn(), order: { findUniqueOrThrow: vi.fn().mockResolvedValue(order), update: vi.fn().mockImplementation(({ data }) => Object.assign(order, data)) }, commissionPlan: { findUniqueOrThrow: vi.fn().mockResolvedValue(plan), findUnique: vi.fn().mockResolvedValue(plan) }, commissionAllocation: { findFirst: vi.fn().mockResolvedValue({ id: 'prior' }), findMany: vi.fn().mockResolvedValue([{ partyId: 'ref', partyRole: 'user', amountCents: 5000, basisCents: 100000, basisPoints: 500, planId: 'plan', planVersion: 1 }]), upsert: insert }, paymentRefund: { findMany: vi.fn().mockResolvedValue([]) } }
    const tx = db as unknown as Prisma.TransactionClient
    await postRentalCommissionAtCompletion(tx, order.id)
    await postRentalCommissionAtCompletion(tx, order.id)
    expect(insert.mock.calls.map(([args]) => [args.create.partyRole, args.create.amountCents, args.create.basisCents])).toEqual([
      ['platform', 25000, 100000], ['hosting_owner', 60000, 100000], ['store', 10000, 100000], ['user', 5000, 100000]
    ])
  })

  it('未完成不写分录，完成后生成分录且退款仅冲减已生成金额', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const order = {
      id: 'order', orderNo: 'order-number', status: 'in_use', commissionPlanId: 'plan', actualAmount: 105000,
      commissionFeeSnapshot: fees, rentalAdditionalCharges: [], hostingCompletionSnapshot: null,
      attributionSnapshot: { rentalSource: { sourceType: 'self_operated', sourceOwnerId: null, terms: null } }
    }
    const insert = vi.fn()
    const refund = vi.fn()
    const db = {
      order: { findUniqueOrThrow: vi.fn().mockResolvedValue(order), update: vi.fn() },
      commissionPlan: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'plan', version: 1, participants: [participants[0], participants[1]].map((item, index) => ({ ...item, basisPoints: index ? 1000 : 9000 })) }), findUnique: vi.fn().mockResolvedValue({ id: 'plan', version: 1, participants }) },
      commissionAllocation: { findFirst: vi.fn().mockResolvedValue(null), upsert: insert, findMany: vi.fn().mockResolvedValue([{ id: 'allocation', basisCents: 100000, amountCents: 100000, adjustmentCents: 0, status: 'pending_review', attributionSnapshot: order.attributionSnapshot }]), update: vi.fn() },
      paymentRefund: { findMany: vi.fn().mockResolvedValue([{ id: 'refund', amount: 20000, commissionableAmount: 15000, reviewedById: 'reviewer' }]) },
      commissionAdjustment: { findFirst: vi.fn().mockResolvedValue(null), create: refund },
      $queryRaw: vi.fn()
    }
    const tx = db as unknown as Prisma.TransactionClient
    await postRentalCommissionAtCompletion(tx, 'order')
    expect(insert).not.toHaveBeenCalled()
    order.status = 'completed'
    await postRentalCommissionAtCompletion(tx, 'order')
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ amountCents: 100000, status: 'pending_review', settledAt: null }) }))
    expect(refund).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ amountCents: 15000, sourceReference: 'refund' }) }))
  })
})
