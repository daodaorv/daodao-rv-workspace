import { createHttpError } from '../routes/admin-helpers.js'
import type { Prisma } from '@prisma/client'

export interface RentalPriceAdjustment {
  id: string
  version: number
  kind: 'city' | 'season' | 'custom'
  amountCents: number
  priority: number
  startDate: string
  endDate: string
  cityId: string | null
  vehicleIds: string[]
}

const DAY_MS = 86400000
const MAX_CENTS = 2147483647

export async function loadVehicleRentalQuote(tx: Prisma.TransactionClient, input: {
  vehicleId: string; pickupTime: Date; returnTime: Date
}) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: input.vehicleId }, include: { store: true } })
  if (!vehicle) throw createHttpError(404, '车辆不存在')
  if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental')) throw createHttpError(409, '该车辆未开放租赁运营')
  if (vehicle.rentalBasePriceCents === null) throw createHttpError(409, '请先维护车辆基础租赁价')
  const rules = await tx.vehicleRentalPriceRule.findMany({ where: {
    active: true,
    OR: [{ cityId: null }, { cityId: vehicle.store.cityId }]
  } })
  const adjustments = rules.map(rule => {
    if (rule.kind !== 'city' && rule.kind !== 'season' && rule.kind !== 'custom') throw createHttpError(409, '调价规则类别无效')
    if (!Array.isArray(rule.vehicleIds) || rule.vehicleIds.some(id => typeof id !== 'string')) throw createHttpError(409, '调价规则车辆范围无效')
    return { ...rule, kind: rule.kind, vehicleIds: rule.vehicleIds as string[] } as RentalPriceAdjustment
  })
  return quoteVehicleRental({ ...input, cityId: vehicle.store.cityId,
    basePriceCents: vehicle.rentalBasePriceCents, adjustments })
}

function chinaDate(time: number) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 10)
}

/** Each started 24-hour rental period is priced on its start date in China. */
export function quoteVehicleRental(input: {
  vehicleId: string
  cityId: string
  basePriceCents: number
  pickupTime: Date
  returnTime: Date
  adjustments: RentalPriceAdjustment[]
}) {
  const start = input.pickupTime.getTime(), end = input.returnTime.getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw createHttpError(400, '租赁结束时间必须晚于开始时间')
  if (!Number.isInteger(input.basePriceCents) || input.basePriceCents < 0 || input.basePriceCents > MAX_CENTS) throw createHttpError(409, '车辆基础租赁价无效')
  const count = Math.ceil((end - start) / DAY_MS)
  if (count > 3660) throw createHttpError(400, '租期超过支持范围')
  const days = Array.from({ length: count }, (_, index) => {
    const date = chinaDate(start + index * DAY_MS)
    const applicable = input.adjustments.filter(rule =>
      rule.startDate <= date && date <= rule.endDate &&
      (!rule.cityId || rule.cityId === input.cityId) &&
      (!rule.vehicleIds.length || rule.vehicleIds.includes(input.vehicleId)))
    const selected = (['city', 'season', 'custom'] as const).map(kind => {
      const rules = applicable.filter(rule => rule.kind === kind).sort((a, b) => b.priority - a.priority)
      if (rules.length > 1 && rules[0].priority === rules[1].priority) throw createHttpError(409, `${date} 存在相同优先级的调价规则`)
      const rule = rules[0]
      if (rule && (!Number.isInteger(rule.amountCents) || Math.abs(rule.amountCents) > MAX_CENTS)) throw createHttpError(409, '调价金额无效')
      return { kind, ruleId: rule?.id ?? null, version: rule?.version ?? null, amountCents: rule?.amountCents ?? 0 }
    })
    const finalDailyPriceCents = input.basePriceCents + selected.reduce((sum, item) => sum + item.amountCents, 0)
    if (finalDailyPriceCents < 0 || finalDailyPriceCents > MAX_CENTS) throw createHttpError(409, `${date} 最终租金超出有效范围`)
    return { date, basePriceCents: input.basePriceCents, adjustments: selected, finalDailyPriceCents }
  })
  const rentalFeeCents = days.reduce((sum, day) => sum + day.finalDailyPriceCents, 0)
  if (rentalFeeCents > MAX_CENTS) throw createHttpError(409, '租金总额超出有效范围')
  return { version: 1, vehicleId: input.vehicleId, cityId: input.cityId,
    pickupTime: input.pickupTime.toISOString(), returnTime: input.returnTime.toISOString(),
    rentalDays: count, rentalFeeCents, days }
}
