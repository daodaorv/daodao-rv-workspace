/** Preserve the UTC time of day and clamp dates such as January 31 to February's last day. */
export function addStaticParkingMonths(base: Date, months: number): Date {
  const result = new Date(base)
  const day = result.getUTCDate()
  result.setUTCDate(1)
  result.setUTCMonth(result.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, lastDay))
  return result
}

export function addStaticParkingPeriods(base: Date, periods: readonly number[]): Date {
  return periods.reduce((end, months) => addStaticParkingMonths(end, months), base)
}
