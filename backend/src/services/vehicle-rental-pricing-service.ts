import { createHttpError } from '../routes/admin-helpers.js'
import type { Prisma } from '@prisma/client'

export type RentalPriceRuleKind = 'city_factor' | 'time_factor' | 'city_add' | 'vehicle_add' | 'replacement'
export interface RentalPriceRule {
  id: string; version: number; kind: RentalPriceRuleKind
  factorBasisPoints: number | null; amountCents: number | null
  startDate: string | null; endDate: string | null
  cityId: string | null; storeId?: string | null; brandModelProfileId: string | null; vehicleId: string | null
}

export type RentalPriceGroup = Prisma.VehicleRentalPriceRuleGetPayload<{ include: { targets: true } }>

export function compileRentalPriceRules(groups: RentalPriceGroup[]): RentalPriceRule[] {
  return groups.flatMap(group => {
    const targets = group.kind === 'time_factor' ? [null] : group.targets
    if (!targets.length) throw new Error(`价格策略 ${group.id} 缺少适用对象`)
    return targets.map(target => ({
      id: target?.id ?? group.id, version: group.version, kind: group.kind as RentalPriceRuleKind,
      factorBasisPoints: group.factorBasisPoints, amountCents: group.amountCents,
      startDate: group.startDate, endDate: group.endDate,
      cityId: target?.cityId ?? null, storeId: target?.storeId ?? null,
      brandModelProfileId: target?.brandModelProfileId ?? null, vehicleId: target?.vehicleId ?? null
    }))
  })
}

export async function loadActiveRentalPriceRules(tx: Prisma.TransactionClient): Promise<RentalPriceRule[]> {
  const groups = await tx.vehicleRentalPriceRule.findMany({
    where: { active: true }, include: { targets: { orderBy: { targetKey: 'asc' } } }, orderBy: { id: 'asc' }
  })
  return compileRentalPriceRules(groups)
}

const DAY_MS = 86400000
const MAX_CENTS = 2147483647
const BASIS = 10000n
const SPECIAL_ONLY_CITIES = new Set(['乌鲁木齐', '兰州', '西宁', '敦煌', '喀什'])
function canonicalCityName(name: string) { return name.trim().replace(/市$/, '') }
export function chinaDate(time: number) { return new Date(time + 8 * 3600000).toISOString().slice(0, 10) }

function oneRule(rules: RentalPriceRule[], kind: RentalPriceRuleKind, date: string, predicate: (rule: RentalPriceRule) => boolean) {
  const matches = rules.filter(rule => rule.kind === kind &&
    (!rule.startDate || rule.startDate <= date) && (!rule.endDate || date <= rule.endDate) && predicate(rule))
  if (matches.length > 1) throw createHttpError(409, `${date} 存在重叠的${kind}价格规则`)
  return matches[0]
}
function missing(date: string): never { throw createHttpError(409, `${date} 未配置车辆日租价格`) }

type VehicleRentalPricingBasis = {
  vehicleId: string; brandModelProfileId: string; cityId: string; storeId?: string; cityName: string; basePriceCents: number
  rules: RentalPriceRule[]; frozenDailyPriceCents?: number
}

function priceVehicleRentalDays(input: VehicleRentalPricingBasis, pickupTime: Date, returnTime: Date) {
  const start = pickupTime.getTime(), end = returnTime.getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw createHttpError(400, '租赁结束时间必须晚于开始时间')
  if (!Number.isSafeInteger(input.basePriceCents) || input.basePriceCents < 0 || input.basePriceCents > MAX_CENTS) throw createHttpError(409, '品牌型号基础租赁价无效')
  const count = Math.ceil((end - start) / DAY_MS)
  if (count > 3660) throw createHttpError(400, '租期超过支持范围')
  return Array.from({ length: count }, (_, index) => {
    const date = chinaDate(start + index * DAY_MS)
    if (input.frozenDailyPriceCents !== undefined) {
      if (!Number.isSafeInteger(input.frozenDailyPriceCents) || input.frozenDailyPriceCents < 0) throw createHttpError(409, '原订单单价无效')
      return { date, branch: 'frozen' as const, basePriceCents: input.basePriceCents,
        finalDailyPriceCents: input.frozenDailyPriceCents, vehicleAdjustmentCents: 0,
        ruleSnapshots: [] as Array<{ id: string; version: number }> }
    }
    const city = (rule: RentalPriceRule) => rule.cityId === input.cityId
    const model = (rule: RentalPriceRule) => city(rule) && rule.brandModelProfileId === input.brandModelProfileId
    const replacement = oneRule(input.rules, 'replacement', date, rule =>
      rule.storeId === input.storeId && rule.brandModelProfileId === input.brandModelProfileId)
    const vehicle = oneRule(input.rules, 'vehicle_add', date, rule => rule.vehicleId === input.vehicleId) ?? missing(date)
    const vehicleAdjustmentCents = vehicle.amountCents ?? missing(date)
    if (![0, 10000, 20000].includes(vehicleAdjustmentCents)) throw createHttpError(409, `${date} 车辆差额无效`)
    if (replacement) {
      const replacementCents = replacement.amountCents ?? missing(date)
      const finalDailyPriceCents = replacementCents + vehicleAdjustmentCents
      if (!Number.isSafeInteger(finalDailyPriceCents) || finalDailyPriceCents < 0 || finalDailyPriceCents > MAX_CENTS) throw createHttpError(409, `${date} 最终租金超出有效范围`)
      return { date, branch: 'replacement' as const, basePriceCents: input.basePriceCents,
        replacementCents, vehicleAdjustmentCents, finalDailyPriceCents,
        ruleSnapshots: [replacement, vehicle].map(rule => ({ id: rule.id, version: rule.version })) }
    }
    if (SPECIAL_ONLY_CITIES.has(canonicalCityName(input.cityName))) missing(date)
    const cityFactor = oneRule(input.rules, 'city_factor', date, city) ?? missing(date)
    const timeFactor = oneRule(input.rules, 'time_factor', date, () => true) ?? missing(date)
    const cityAdd = oneRule(input.rules, 'city_add', date, model) ?? missing(date)
    const c = cityFactor.factorBasisPoints ?? missing(date), t = timeFactor.factorBasisPoints ?? missing(date)
    const a = cityAdd.amountCents ?? missing(date)
    if (!Number.isSafeInteger(c) || !Number.isSafeInteger(t) || c <= 0 || t <= 0 || !Number.isSafeInteger(a)) throw createHttpError(409, `${date} 价格参数无效`)
    // X is in cents, multiplied by BASIS² to retain exact integer arithmetic.
    const scaledX = BigInt(input.basePriceCents + a + vehicleAdjustmentCents) * BASIS * BASIS
      + 100000n * (BigInt(c) * BigInt(t) - BASIS * BASIS)
    if (scaledX < 0n) throw createHttpError(409, `${date} 最终租金超出有效范围`)
    const finalDailyPriceCents = Number((scaledX + 5000n * BASIS * BASIS) / (10000n * BASIS * BASIS) * 10000n - 100n)
    if (!Number.isSafeInteger(finalDailyPriceCents) || finalDailyPriceCents < 0 || finalDailyPriceCents > MAX_CENTS) throw createHttpError(409, `${date} 最终租金超出有效范围`)
    return { date, branch: 'standard' as const, basePriceCents: input.basePriceCents,
      cityFactorBasisPoints: c, timeFactorBasisPoints: t, cityAdjustmentCents: a,
      vehicleAdjustmentCents, finalDailyPriceCents,
      ruleSnapshots: [cityFactor, timeFactor, cityAdd, vehicle].map(rule => ({ id: rule.id, version: rule.version })) }
  })
}

export function quoteVehicleRental(input: VehicleRentalPricingBasis & { pickupTime: Date; returnTime: Date }) {
  const days = priceVehicleRentalDays(input, input.pickupTime, input.returnTime)
  const rentalFeeCents = days.reduce((sum, day) => sum + day.finalDailyPriceCents, 0)
  if (rentalFeeCents > MAX_CENTS) throw createHttpError(409, '租金总额超出有效范围')
  return { version: 2, vehicleId: input.vehicleId, cityId: input.cityId,
    pickupTime: input.pickupTime.toISOString(), returnTime: input.returnTime.toISOString(),
    rentalDays: days.length, rentalFeeCents, days }
}

export function quoteRentalPickupRange(input: VehicleRentalPricingBasis & {
  availableStartDate: string; availableEndDate: string; rentalDays: number
}) {
  const parseDate = (value: string) => {
    const date = new Date(`${value}T00:00:00+08:00`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || chinaDate(date.getTime()) !== value) {
      throw createHttpError(400, '请输入有效的可取车日期')
    }
    return date.getTime()
  }
  const start = parseDate(input.availableStartDate)
  const end = parseDate(input.availableEndDate)
  if (start > end) throw createHttpError(400, '可取车截止日期不能早于开始日期')
  if (!Number.isSafeInteger(input.rentalDays) || input.rentalDays < 1 || input.rentalDays > 3660) {
    throw createHttpError(400, '固定租期超出支持范围')
  }
  const days = priceVehicleRentalDays(input, new Date(start), new Date(end + DAY_MS))
  const sum = days.reduce((total, day) => total + BigInt(day.finalDailyPriceCents), 0n)
  const dateCount = BigInt(days.length)
  const originalPrice = (sum * BigInt(input.rentalDays) + dateCount / 2n) / dateCount
  if (originalPrice > BigInt(MAX_CENTS)) throw createHttpError(409, '套餐原价超出有效范围')
  return {
    averageDailyPriceCents: Number((sum + dateCount / 2n) / dateCount),
    originalPriceCents: Number(originalPrice)
  }
}

export async function loadVehicleRentalQuote(tx: Prisma.TransactionClient, input: {
  vehicleId: string; pickupStoreId?: string; pickupTime: Date; returnTime: Date; frozenBasePriceCents?: number; frozenDailyPriceCents?: number
}) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: input.vehicleId }, include: { store: { include: { city: true } }, brandModelProfile: true } })
  if (!vehicle) throw createHttpError(404, '车辆不存在')
  if (input.frozenDailyPriceCents === undefined && (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('rental'))) throw createHttpError(409, '该车辆未开放租赁运营')
  if (input.frozenDailyPriceCents === undefined && (!vehicle.brandModelProfile || vehicle.brandModelProfile.status !== 'active')) throw createHttpError(409, '请先维护品牌型号日租基础价')
  if (!vehicle.brandModelProfile && input.frozenBasePriceCents === undefined) throw createHttpError(409, '订单缺少冻结的品牌型号基础价')
  const rules = input.frozenDailyPriceCents === undefined ? await loadActiveRentalPriceRules(tx) : []
  const store = input.pickupStoreId && input.pickupStoreId !== vehicle.storeId
    ? await tx.store.findUnique({ where: { id: input.pickupStoreId }, include: { city: true } }) : vehicle.store
  if (!store) throw createHttpError(404, '取车门店不存在')
  return quoteVehicleRental({ ...input, cityId: store.cityId, storeId: store.id, cityName: store.city.name, brandModelProfileId: vehicle.brandModelProfile?.id ?? '',
    basePriceCents: input.frozenBasePriceCents ?? vehicle.brandModelProfile!.rentalBasePriceCents,
    rules })
}
