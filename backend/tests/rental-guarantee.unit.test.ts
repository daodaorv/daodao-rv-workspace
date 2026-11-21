import { describe, expect, it } from 'vitest'
import { buildRentalGuaranteeSnapshot, guaranteeAmountFromSnapshot, RENTAL_GUARANTEE_TYPES } from '../src/services/rental-guarantee-service.js'
import { rentalBenefitSelectionSchema } from '../src/services/rental-membership-benefit-service.js'

describe('租赁保证金快照', () => {
  it('固定保存车辆和违章两类保证金金额', () => {
    const snapshot = buildRentalGuaranteeSnapshot({
      vehicleDepositCents: 1_000_000,
      violationDepositCents: 500_000,
      settingCategory: 'store_fee',
      settingUpdatedAt: '2026-11-12T00:00:00.000Z'
    })
    expect(RENTAL_GUARANTEE_TYPES).toEqual(['rental_deposit', 'violation_deposit'])
    expect(guaranteeAmountFromSnapshot({ guarantees: snapshot }, 'rental_deposit')).toBe(1_000_000)
    expect(guaranteeAmountFromSnapshot({ guarantees: snapshot }, 'violation_deposit')).toBe(500_000)
  })

  it('缺失快照时返回 null，不猜测新配置', () => {
    expect(guaranteeAmountFromSnapshot(null, 'rental_deposit')).toBeNull()
    expect(guaranteeAmountFromSnapshot({}, 'violation_deposit')).toBeNull()
    expect(guaranteeAmountFromSnapshot({ guarantees: { vehicleDepositCents: 1_000_000 } }, 'violation_deposit')).toBeNull()
  })

  it('拒绝把会员权益选择当作租赁保证金减免', () => {
    expect(rentalBenefitSelectionSchema.safeParse([]).success).toBe(true)
    expect(rentalBenefitSelectionSchema.safeParse([{ entitlementId: 'x', quantity: 1, expectedVersion: 0 }]).success).toBe(false)
  })
})
