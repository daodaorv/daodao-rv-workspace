import { describe, expect, it } from 'vitest'
import { assertRentalMembershipPayable, hasRentalDepositWaiver, rentalBenefitSelectionSchema, resolveRentalMembershipConsumer } from '../src/services/rental-membership-benefit-service.js'

describe('rental membership consumer', () => {
  it('accepts only explicit server-owned deposit configuration without inferring cash from display text', () => {
    expect(resolveRentalMembershipConsumer('DEPOSIT_WAIVER', '{"consumer":"rental_deposit","waiver":"full"}'))
      .toEqual({ kind: 'rental_deposit_waiver', guaranteeType: 'rental_deposit' })
    for (const type of ['DISCOUNT', 'COUPON', 'FREE_SERVICE', 'PRIORITY_BOOKING', 'DEDICATED_SUPPORT']) {
      expect(resolveRentalMembershipConsumer(type, '{"consumer":"rental_deposit","waiver":"full"}')).toBeNull()
    }
    expect(resolveRentalMembershipConsumer('DEPOSIT_WAIVER', '押金减免2000元')).toBeNull()
    expect(resolveRentalMembershipConsumer('DEPOSIT_WAIVER', '{"consumer":"rental_deposit","waiver":"full","amountCents":200000}')).toBeNull()
  })
  it('validates structured selections and refuses a released reservation for payment', () => {
    expect(rentalBenefitSelectionSchema.safeParse([{ entitlementId: 'right', quantity: 2, expectedVersion: 0 }]).success).toBe(false)
    expect(rentalBenefitSelectionSchema.safeParse([{ entitlementId: 'right', quantity: 1, expectedVersion: -1 }]).success).toBe(false)
    expect(() => assertRentalMembershipPayable({ membershipBenefits: [{ businessType: 'rental_order', state: 'released' }] })).toThrow('重新创建订单')
    expect(hasRentalDepositWaiver({ membershipBenefits: [{ businessType: 'rental_order', state: 'reserved', benefitType: 'DEPOSIT_WAIVER', effect: { kind: 'rental_deposit_waiver', guaranteeType: 'rental_deposit' } }] })).toBe(false)
    expect(hasRentalDepositWaiver({ membershipBenefits: [{ businessType: 'rental_order', state: 'consumed', benefitType: 'DEPOSIT_WAIVER', effect: { kind: 'rental_deposit_waiver', guaranteeType: 'rental_deposit' } }] })).toBe(true)
  })
})
