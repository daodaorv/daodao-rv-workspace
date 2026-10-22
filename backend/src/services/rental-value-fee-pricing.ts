import type { ValueFee } from '@prisma/client'
import { calculateValueFeeAmount } from './value-fee-service.js'

type RentalValueFee = Pick<ValueFee, 'id' | 'code' | 'version' | 'pricingUnit' | 'priceCents' | 'maxDays'>

/** Frozen at checkout: later fee edits must not change an existing order. */
export function buildRentalValueFeeCharge(fee: RentalValueFee, rentalDays: number, quantity = 1) {
  const days = Math.max(1, Math.ceil(rentalDays))
  const units = Math.max(1, Math.floor(quantity))
  const maxDays = fee.pricingUnit === 'per_day' ? fee.maxDays : null
  return {
    feeId: fee.id,
    code: fee.code,
    version: fee.version,
    pricingUnit: fee.pricingUnit,
    priceCents: fee.priceCents,
    maxDays,
    rentalDays: days,
    billableDays: fee.pricingUnit === 'per_day' ? Math.min(days, maxDays ?? days) : null,
    quantity: units,
    amountCents: calculateValueFeeAmount(fee, fee.pricingUnit === 'per_day' ? days : 1) * units
  }
}

export type RentalValueFeeCharge = ReturnType<typeof buildRentalValueFeeCharge>
