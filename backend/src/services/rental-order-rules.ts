import type { RentalInventoryDecisionStatus, RentalPaymentStatus } from '../lib/rental-contract.js'

export function canLockRentalInventory(input: {
  inventoryDecisionStatus: RentalInventoryDecisionStatus
  paymentStatus: RentalPaymentStatus
  fullyPaid: boolean
}): boolean {
  return input.inventoryDecisionStatus === 'confirmed' && input.paymentStatus === 'paid' && input.fullyPaid === true
}

const deadlineDurations = {
  initial_payment: 30 * 60_000,
  transfer_review: 4 * 60 * 60_000,
  inventory_confirmation: 4 * 60 * 60_000,
  handover_addition: 30 * 60_000
} as const

function assertTime(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('无效的租赁时间')
}

export function getRentalDeadline(kind: keyof typeof deadlineDurations, startedAtMs: number): number {
  assertTime(startedAtMs)
  const duration = deadlineDurations[kind]
  if (duration === undefined) throw new Error('无效的租赁时限类型')
  const deadline = startedAtMs + duration
  assertTime(deadline)
  return deadline
}

export function isRentalDeadlineExpired(deadlineMs: number, nowMs: number): boolean {
  assertTime(deadlineMs)
  assertTime(nowMs)
  return nowMs >= deadlineMs
}

export type RentalCancellationFeeItem = {
  id: string
  category: 'deposit' | 'rate_refundable'
  amountCents: number
}

export type RentalCancellationBenefitItem = {
  benefitType: string
  sourceId?: string | null
  amountCents?: number
  quantity?: number
}

export function buildRentalCancellationFeeItems(input: {
  commissionFeeSnapshot: unknown
  depositAmountCents: number
  couponDiscountCents?: number
}) : RentalCancellationFeeItem[] {
  if (!Number.isSafeInteger(input.depositAmountCents) || input.depositAmountCents < 0) throw new Error('无效的押金金额')
  const rawItems = Array.isArray(input.commissionFeeSnapshot) ? input.commissionFeeSnapshot : []
  const items = rawItems.flatMap((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const item = raw as Record<string, unknown>
    const amountCents = Number(item.amountCents ?? 0)
    if (!Number.isSafeInteger(amountCents) || amountCents < 0) return []
    const id = typeof item.id === 'string' && item.id ? item.id : `fee_${index}`
    return [{ id, category: 'rate_refundable' as const, amountCents }]
  })
  const discount = Math.max(0, Math.min(input.couponDiscountCents ?? 0, items.find(item => item.id === 'rental_fee')?.amountCents ?? 0))
  const adjusted = items.map(item => item.id === 'rental_fee' ? { ...item, amountCents: item.amountCents - discount } : item)
  return [{ id: 'deposit', category: 'deposit', amountCents: input.depositAmountCents }, ...adjusted]
}

export function calculateRentalCancellationSettlement(input: {
  pickupTime: Date
  now: Date
  feeItems: RentalCancellationFeeItem[]
  paidAmountCents: number
  benefits?: RentalCancellationBenefitItem[]
}) {
  if (!(input.pickupTime instanceof Date) || Number.isNaN(input.pickupTime.getTime())) throw new Error('无效的取车时间')
  if (!(input.now instanceof Date) || Number.isNaN(input.now.getTime())) throw new Error('无效的取消时间')
  if (!Number.isSafeInteger(input.paidAmountCents) || input.paidAmountCents < 0) throw new Error('无效的已支付金额')
  if (!Array.isArray(input.feeItems) || input.feeItems.some(item => !item.id || !['deposit', 'rate_refundable'].includes(item.category) || !Number.isSafeInteger(item.amountCents) || item.amountCents < 0)) throw new Error('无效的订单费用项')
  const hours = (input.pickupTime.getTime() - input.now.getTime()) / 3_600_000
  const lossRate = hours >= 120 ? 0.3 : hours >= 72 ? 0.4 : hours >= 24 ? 0.7 : 1
  const refundableRate = 1 - lossRate
  const depositAmountCents = input.feeItems.filter(item => item.category === 'deposit').reduce((sum, item) => sum + item.amountCents, 0)
  const rateRefundableFeeAmountCents = input.feeItems.filter(item => item.category === 'rate_refundable').reduce((sum, item) => sum + item.amountCents, 0)
  const lossAmountCents = Math.round(rateRefundableFeeAmountCents * lossRate)
  const feeRefunds = input.feeItems.map(item => ({
    id: item.id,
    amountCents: item.category === 'deposit' ? item.amountCents : Math.round(item.amountCents * refundableRate)
  })).filter(item => item.amountCents > 0)
  const benefitRefundAmountCents = (input.benefits ?? []).reduce((sum, item) => sum + (item.amountCents ?? 0), 0)
  const calculatedCashRefundCents = depositAmountCents + feeRefunds.filter(item => input.feeItems.find(fee => fee.id === item.id)?.category === 'rate_refundable').reduce((sum, item) => sum + item.amountCents, 0)
  return {
    lossRate,
    refundableRate,
    depositAmountCents,
    rateRefundableFeeAmountCents,
    lossAmountCents,
    feeRefunds,
    benefitRefunds: input.benefits ?? [],
    benefitRefundAmountCents,
    cashRefundAmountCents: Math.min(input.paidAmountCents, calculatedCashRefundCents)
  }
}

export function allocateRentalGuaranteeDeduction(
  requestedAmount: number,
  guarantees: Array<{ guaranteeType: 'rental_deposit' | 'violation_deposit'; availableAmount: number }>
) {
  if (!Number.isSafeInteger(requestedAmount) || requestedAmount < 0) throw new Error('无效的保证金扣款金额')
  const ordered = [...guarantees].sort((a, b) => a.guaranteeType === b.guaranteeType
    ? 0
    : a.guaranteeType === 'rental_deposit' ? -1 : 1)
  let remaining = requestedAmount
  const allocations = ordered.map(item => {
    const available = Number.isSafeInteger(item.availableAmount) && item.availableAmount > 0 ? item.availableAmount : 0
    const amount = Math.min(remaining, available)
    remaining -= amount
    return { guaranteeType: item.guaranteeType, amount }
  }).filter(item => item.amount > 0)
  return { allocations, topUpAmount: remaining }
}
