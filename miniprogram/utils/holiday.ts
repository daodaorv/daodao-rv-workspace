export type HolidayDayKind = 'holiday' | 'makeup_workday' | 'weekend' | 'workday' | 'unknown'

export interface HolidayDay {
  date: string
  kind: HolidayDayKind
  holidayName?: string
  remark?: string
}

export interface HolidayCalendar {
  days: HolidayDay[]
  yearStatuses: Array<{ year: number; status: 'ready' | 'unknown'; fetchedAt?: string }>
}

export function holidayDayLabel(day: HolidayDay | undefined): string {
  if (day?.kind === 'makeup_workday') return '补班'
  if (day?.kind === 'holiday') return day.holidayName?.trim() || '放假'
  return ''
}

export function holidayDayMap(days: HolidayDay[]): Record<string, HolidayDay> {
  return Object.fromEntries(days.map((day) => [day.date, day]))
}

export function holidayYearRanges(dates: string[]): Array<{ startDate: string; endDate: string }> {
  const byYear = dates.map((date) => date.slice(0, 10)).filter(Boolean).sort().reduce<Record<string, string[]>>((groups, date) => {
    const year = date.slice(0, 4)
    if (!groups[year]) groups[year] = []
    groups[year].push(date)
    return groups
  }, {})
  return Object.values(byYear).map((range) => ({ startDate: range[0], endDate: range[range.length - 1] }))
}

export function splitHolidayDateRange(startDate: string, endDate: string): Array<{ startDate: string; endDate: string }> {
  const ranges: Array<{ startDate: string; endDate: string }> = []
  for (let year = Number(startDate.slice(0, 4)); year <= Number(endDate.slice(0, 4)); year += 1) {
    ranges.push({
      startDate: startDate > `${year}-01-01` ? startDate : `${year}-01-01`,
      endDate: endDate < `${year}-12-31` ? endDate : `${year}-12-31`
    })
  }
  return ranges
}
