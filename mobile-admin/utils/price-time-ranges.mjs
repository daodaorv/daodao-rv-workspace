function shiftDate(date, days) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
export function replaceTimeRange(rules, input) {
  const create = [], remove = []
  for (const old of rules) {
    if (!old.active || old.kind !== 'time_factor' || old.endDate < input.startDate || old.startDate > input.endDate) continue
    const { kind, name, startDate, endDate, targets, factorBasisPoints, amountCents, active, reason } = old
    const rule = { kind, name, startDate, endDate, targets, factorBasisPoints, amountCents, active, reason }
    remove.push({ id: old.id, version: old.version })
    if (startDate < input.startDate) create.push({ ...rule, endDate: shiftDate(input.startDate, -1) })
    if (endDate > input.endDate) create.push({ ...rule, startDate: shiftDate(input.endDate, 1) })
  }
  return { create: [...create, input], delete: remove }
}

export function groupHolidayRanges(days) {
  const ranges = []
  const special = days.filter(day => ['holiday', 'makeup_workday'].includes(day.kind)).sort((a, b) => a.date.localeCompare(b.date))
  for (const day of special) {
    const previous = ranges[ranges.length - 1], name = day.holidayName || '节假日'
    if (previous?.name === name && previous.kind === day.kind && shiftDate(previous.endDate, 1) === day.date) previous.endDate = day.date
    else ranges.push({ startDate: day.date, endDate: day.date, kind: day.kind, name })
  }
  return ranges
}
