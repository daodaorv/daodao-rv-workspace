import type { Prisma, PrismaClient } from '@prisma/client'
import { getSystemSettingPayload } from './system-settings-service.js'

export const RENTAL_GUARANTEE_TYPES = ['rental_deposit', 'violation_deposit'] as const
export type RentalGuaranteeType = typeof RENTAL_GUARANTEE_TYPES[number]

export const DEFAULT_RENTAL_GUARANTEE_CENTS = {
  rental_deposit: 1_000_000,
  violation_deposit: 500_000
} as const

export function guaranteeTypeLabel(type: RentalGuaranteeType) {
  return type === 'rental_deposit' ? '车辆保证金' : '违章保证金'
}

export async function resolveRentalGuaranteeConfig(db: PrismaClient | Prisma.TransactionClient) {
  const payload = await getSystemSettingPayload(db as PrismaClient, 'store_fee')
  const config = payload.config as { vehicleDepositCents?: number; violationDepositCents?: number }
  return {
    vehicleDepositCents: Number.isSafeInteger(config.vehicleDepositCents) && Number(config.vehicleDepositCents) >= 0
      ? Number(config.vehicleDepositCents) : DEFAULT_RENTAL_GUARANTEE_CENTS.rental_deposit,
    violationDepositCents: Number.isSafeInteger(config.violationDepositCents) && Number(config.violationDepositCents) >= 0
      ? Number(config.violationDepositCents) : DEFAULT_RENTAL_GUARANTEE_CENTS.violation_deposit,
    settingCategory: 'store_fee' as const,
    settingUpdatedAt: payload.updatedAt
  }
}

export function guaranteeAmountFromSnapshot(snapshot: Prisma.JsonValue | null, type: RentalGuaranteeType) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null
  const guarantees = (snapshot as Record<string, unknown>).guarantees
  if (!guarantees || typeof guarantees !== 'object' || Array.isArray(guarantees)) return null
  const key = type === 'rental_deposit' ? 'vehicleDepositCents' : 'violationDepositCents'
  const value = (guarantees as Record<string, unknown>)[key]
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : null
}

export function buildRentalGuaranteeSnapshot(config: Awaited<ReturnType<typeof resolveRentalGuaranteeConfig>>) {
  return {
    vehicleDepositCents: config.vehicleDepositCents,
    violationDepositCents: config.violationDepositCents,
    settingCategory: config.settingCategory,
    settingUpdatedAt: config.settingUpdatedAt
  }
}
