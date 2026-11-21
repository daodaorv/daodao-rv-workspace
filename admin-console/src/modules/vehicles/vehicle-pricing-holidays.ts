import type { HolidayDay } from '@/api/holidays'
import type { VehiclePriceRule, VehiclePriceRuleInput } from '@/api/vehicle-pricing'

export interface HolidayRange {
  startDate: string
  endDate: string
  kind: 'holiday' | 'makeup_workday'
  holidayName: string
}

function nextDate(date: string) {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

export function groupHolidayDays(days: HolidayDay[]): HolidayRange[] {
  const result: HolidayRange[] = []
  const special = days.filter((day): day is HolidayDay & { kind: HolidayRange['kind'] } =>
    day.kind === 'holiday' || day.kind === 'makeup_workday').sort((a, b) => a.date.localeCompare(b.date))
  for (const day of special) {
    const holidayName = day.holidayName || '节假日'
    const previous = result.at(-1)
    if (previous && previous.kind === day.kind && previous.holidayName === holidayName && nextDate(previous.endDate) === day.date) {
      previous.endDate = day.date
    } else {
      result.push({ startDate: day.date, endDate: day.date, kind: day.kind, holidayName })
    }
  }
  return result
}

function previousDate(date: string) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() - 1)
  return value.toISOString().slice(0, 10)
}

function ruleInput(rule: VehiclePriceRule): VehiclePriceRuleInput {
  return { name: rule.name, kind: rule.kind, startDate: rule.startDate, endDate: rule.endDate,
    targets: rule.targets,
    factorBasisPoints: rule.factorBasisPoints, amountCents: rule.amountCents, active: rule.active, reason: rule.reason }
}

export function splitOverlappingTimeFactors(rules: VehiclePriceRule[], startDate: string, endDate: string) {
  const create: VehiclePriceRuleInput[] = []
  const remove: Array<{ id: string; version: number }> = []
  for (const old of rules) {
    if (old.kind !== 'time_factor' || !old.active || !old.startDate || !old.endDate || old.endDate < startDate || old.startDate > endDate) continue
    remove.push({ id: old.id, version: old.version })
    if (old.startDate < startDate) create.push({ ...ruleInput(old), endDate: previousDate(startDate) })
    if (old.endDate > endDate) create.push({ ...ruleInput(old), startDate: nextDate(endDate) })
  }
  return { create, delete: remove }
}
