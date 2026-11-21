import { get } from '@/utils/request'
import type { HolidayCalendar } from '@/utils/holiday'
import { splitHolidayDateRange } from '@/utils/holiday'

export async function getHolidayCalendar(startDate: string, endDate: string): Promise<HolidayCalendar> {
  const ranges = splitHolidayDateRange(startDate, endDate)
  const responses = await Promise.all(ranges.map((range) =>
    get<HolidayCalendar>('/v1/holidays', range).then((response) => response.data)
  ))
  return {
    days: responses.flatMap((response) => response.days),
    yearStatuses: responses.flatMap((response) => response.yearStatuses)
  }
}
