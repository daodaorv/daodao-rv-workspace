import type { FastifyInstance } from 'fastify'
import { syncHolidayYear } from './holiday-calendar.js'

const DAY_MS = 86400000

function chinaYearMonth(now: Date) {
  const chinaNow = new Date(now.getTime() + 8 * 3600000)
  return { year: chinaNow.getUTCFullYear(), month: chinaNow.getUTCMonth() + 1 }
}

export function targetHolidayYears(now: Date) {
  const { year, month } = chinaYearMonth(now)
  return month >= 9 ? [year, year + 1] : [year]
}

export function shouldRefreshHolidayYear(fetchedAt: Date | null, now: Date) {
  if (!fetchedAt) return true
  const current = chinaYearMonth(now)
  const fetched = chinaYearMonth(fetchedAt)
  return current.year !== fetched.year || current.month !== fetched.month
}

export function startHolidayCalendarWorker(app: FastifyInstance) {
  async function refresh() {
    if (!process.env.JUMEI_HOLIDAY_APPCODE?.trim()) return
    const now = new Date()
    for (const year of targetHolidayYears(now)) {
      const snapshot = await app.prisma.holidayCalendarYear.findUnique({ where: { year }, select: { fetchedAt: true } })
      if (!shouldRefreshHolidayYear(snapshot?.fetchedAt ?? null, now)) continue
      try { await syncHolidayYear(app.prisma, year) }
      catch (error) { app.log.warn({ year, error }, '节假日年度同步失败，继续使用已保存数据') }
    }
  }
  void refresh().catch(error => app.log.warn({ error }, '节假日同步检查失败'))
  const timer = setInterval(() => { void refresh().catch(error => app.log.warn({ error }, '节假日同步检查失败')) }, DAY_MS)
  timer.unref()
  return timer
}
