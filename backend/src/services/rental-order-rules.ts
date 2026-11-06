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
