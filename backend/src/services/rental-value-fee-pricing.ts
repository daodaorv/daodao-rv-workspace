import type { ValueFee } from '@prisma/client'
import type { RentalFeeSnapshot } from '../lib/rental-contract.js'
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

/** 读取历史订单快照，不回算价格；仅把旧 valueFees 形状展开为详情可读的费用行。 */
export function normalizeHistoricalRentalFeeItems(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.filter(item => item && typeof item === 'object') as Array<Record<string, unknown>>
  if (!value || typeof value !== 'object') return []
  const record = value as Record<string, unknown>
  if (Array.isArray(record.items)) return record.items.filter(item => item && typeof item === 'object') as Array<Record<string, unknown>>
  const items: Array<Record<string, unknown>> = []
  if (record.insurance && typeof record.insurance === 'object') items.push({ ...(record.insurance as Record<string, unknown>), feeType: 'insurance' })
  if (Array.isArray(record.services)) items.push(...record.services.filter(item => item && typeof item === 'object') as Array<Record<string, unknown>>)
  return items
}

function assertFeeInteger(value: number, minimum: number) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error('无效的租赁费用计价参数')
}

/** 仅使用已冻结的费用规则；原租期与历次成功续租共同占用收费天数上限。 */
export function calculateRentalDailyFeeExtension(
  fee: RentalFeeSnapshot,
  previousRentalDays: number,
  nextRentalDays: number
): { additionalBillableDays: number; amountCents: number } {
  assertFeeInteger(previousRentalDays, 0)
  assertFeeInteger(nextRentalDays, previousRentalDays)
  assertFeeInteger(fee.priceCents, 0)
  assertFeeInteger(fee.quantity, 1)
  if (fee.maxDays !== null) assertFeeInteger(fee.maxDays, 1)
  if (fee.pricingUnit !== 'per_day') return { additionalBillableDays: 0, amountCents: 0 }
  const additionalBillableDays = Math.min(nextRentalDays, fee.maxDays ?? nextRentalDays)
    - Math.min(previousRentalDays, fee.maxDays ?? previousRentalDays)
  const amountCents = fee.priceCents * fee.quantity * additionalBillableDays
  assertFeeInteger(amountCents, 0)
  return { additionalBillableDays, amountCents }
}

export function isRentalFeeDiscountEligible(excludeFromCommission: boolean, orderKind: 'ordinary' | 'special'): boolean {
  return orderKind === 'ordinary' && excludeFromCommission === false
}
