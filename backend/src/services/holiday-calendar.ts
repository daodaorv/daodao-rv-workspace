import { z } from 'zod'
import type { PrismaClient } from '@prisma/client'

const compactDate = z.string().regex(/^\d{8}$/).refine(value => {
  const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`
  const date = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso
})
const holidayItem = z.object({
  begin: compactDate,
  end: compactDate,
  holiday: z.string().trim().min(1),
  holiday_remark: z.string().default(''),
  inverse_days: z.array(compactDate)
}).strict().refine(item => item.begin <= item.end)
const providerResponse = z.object({
  success: z.literal(true),
  code: z.literal(200),
  data: z.object({ count: z.number().int().nonnegative(), items: z.array(holidayItem).min(1) })
}).passthrough()
export type HolidayKind = 'holiday' | 'makeup_workday' | 'weekend' | 'workday' | 'unknown'
export type HolidayDay = { date: string; kind: HolidayKind; holidayName?: string; remark?: string }
type Item = z.infer<typeof holidayItem>

function toIso(value: string) { return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}` }
function utcDay(value: string) { return new Date(`${value}T00:00:00Z`) }
function validYear(year: number) { return Number.isInteger(year) && year >= 2000 && year <= 2100 }

export function parseHolidayResponse(value: unknown, year: number): Item[] {
  if (!validYear(year)) throw new Error('节假日年份无效')
  const parsed = providerResponse.parse(value)
  if (parsed.data.count !== parsed.data.items.length) throw new Error('节假日接口条目数不一致')
  const first = `${year}0101`, last = `${year}1231`
  if (parsed.data.items.some(item =>
    item.begin < first || item.end > last || item.inverse_days.some(date => date < first || date > last)
  )) throw new Error('节假日接口返回年份不匹配')
  return parsed.data.items
}

export async function syncHolidayYear(db: Pick<PrismaClient, 'holidayCalendarYear'>, year: number) {
  if (!validYear(year)) throw new Error('节假日年份无效')
  const code = process.env.JUMEI_HOLIDAY_APPCODE?.trim()
  if (!code) throw new Error('未配置节假日接口凭据')
  const response = await fetch('https://jmhlysjjr.market.alicloudapi.com/holiday/list', {
    method: 'POST',
    headers: { Authorization: `APPCODE ${code}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ year: String(year) }),
    signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw new Error(`节假日接口请求失败：HTTP ${response.status}`)
  const items = parseHolidayResponse(await response.json(), year)
  await db.holidayCalendarYear.upsert({
    where: { year },
    create: { year, items },
    update: { items, fetchedAt: new Date() }
  })
  return { year, count: items.length }
}

export async function getHolidayDays(db: Pick<PrismaClient, 'holidayCalendarYear'>, startDate: string, endDate: string) {
  const start = utcDay(startDate), end = utcDay(endDate)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start || (end.getTime() - start.getTime()) / 86400000 > 366) {
    throw new Error('节假日查询日期范围无效')
  }
  const years = Array.from({ length: end.getUTCFullYear() - start.getUTCFullYear() + 1 }, (_, index) => start.getUTCFullYear() + index)
  const snapshots = await db.holidayCalendarYear.findMany({ where: { year: { in: years } } })
  const byYear = new Map(snapshots.map(snapshot => [snapshot.year, snapshot]))
  const byDate = new Map<string, HolidayDay>()
  for (const snapshot of snapshots) {
    for (const item of z.array(holidayItem).parse(snapshot.items)) {
      for (let time = utcDay(toIso(item.begin)).getTime(); time <= utcDay(toIso(item.end)).getTime(); time += 86400000) {
        const date = new Date(time).toISOString().slice(0, 10)
        if (Number(date.slice(0, 4)) === snapshot.year) byDate.set(date, { date, kind: 'holiday', holidayName: item.holiday, remark: item.holiday_remark })
      }
      for (const inverse of item.inverse_days) {
        const date = toIso(inverse)
        if (Number(date.slice(0, 4)) === snapshot.year) byDate.set(date, { date, kind: 'makeup_workday', holidayName: item.holiday, remark: item.holiday_remark })
      }
    }
  }
  const days: HolidayDay[] = []
  for (let time = start.getTime(); time <= end.getTime(); time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10)
    const year = Number(date.slice(0, 4))
    const tagged = byDate.get(date)
    const weekday = new Date(time).getUTCDay()
    days.push(tagged ?? { date, kind: byYear.has(year) ? (weekday === 0 || weekday === 6 ? 'weekend' : 'workday') : 'unknown' })
  }
  return { days, yearStatuses: years.map(year => {
    const snapshot = byYear.get(year)
    return snapshot ? { year, status: 'ready' as const, fetchedAt: snapshot.fetchedAt.toISOString() } : { year, status: 'unknown' as const }
  }) }
}
