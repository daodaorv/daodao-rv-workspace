import { request } from './http'

export type HolidayDayKind = 'holiday' | 'makeup_workday' | 'weekend' | 'workday' | 'unknown'

export interface HolidayDay {
  date: string
  kind: HolidayDayKind
  holidayName?: string
  remark?: string
}

export interface HolidayCalendarPayload {
  days: HolidayDay[]
  yearStatuses: Array<{ year: number; status: 'ready' | 'unknown'; fetchedAt?: string }>
}

export function holidayDayLabel(day: HolidayDay | undefined) {
  if (!day) return ''
  if (day.kind === 'holiday') return day.holidayName || '节假日'
  if (day.kind === 'makeup_workday') return '补班'
  return ''
}

export function splitHolidayRangeByYear(startDate: string, endDate: string) {
  const ranges: Array<{ startDate: string; endDate: string }> = []
  for (let year = Number(startDate.slice(0, 4)); year <= Number(endDate.slice(0, 4)); year++) {
    ranges.push({
      startDate: startDate > `${year}-01-01` ? startDate : `${year}-01-01`,
      endDate: endDate < `${year}-12-31` ? endDate : `${year}-12-31`
    })
  }
  return ranges
}

export async function fetchHolidayCalendar(startDate: string, endDate: string): Promise<HolidayCalendarPayload> {
  const ranges = splitHolidayRangeByYear(startDate, endDate)
  const results = await Promise.all(ranges.map(range =>
    request<HolidayCalendarPayload>(`/v1/holidays?${new URLSearchParams(range)}`)
  ))
  return { days: results.flatMap(result => result.days), yearStatuses: results.flatMap(result => result.yearStatuses) }
}
