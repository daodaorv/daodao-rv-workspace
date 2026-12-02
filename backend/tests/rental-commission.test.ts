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

  it('托管方案按有效合同的配置比例选择，不影响合同本身', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const binding = { status: 'active', contractStatus: 'active', terminatedAt: null, contractStartDate: null, contractEndDate: null, revenueSharePercent: 70 }
    const plan = (percent: number) => ({ id: `plan-${percent}`, version: 1, snapshot: { rentalTerms: { sourceType: 'hosting', ownerBasisPoints: percent * 100 } }, scopes: [] })
    const tx = {
      vehicle: { findUniqueOrThrow: vi.fn().mockResolvedValue({ sourceType: 'hosting', sourceOwnerId: 'owner' }) },
      commissionPlan: { findMany: vi.fn().mockResolvedValue([plan(60), plan(70)]) },
      hostingVehicleBinding: { findMany: vi.fn().mockResolvedValue([binding]) },
      commissionFeeRule: { findMany: vi.fn().mockResolvedValue([]) }
    } as unknown as Prisma.TransactionClient
    expect(await resolveRentalCommissionAtBooking(tx, 'vehicle', new Date('2026-12-02T01:00:00Z'), [])).toMatchObject({ commissionPlanId: 'plan-70' })
    binding.revenueSharePercent = 68
    expect(await resolveRentalCommissionAtBooking(tx, 'vehicle', new Date('2026-12-02T01:00:00Z'), [])).not.toHaveProperty('commissionPlanId')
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
