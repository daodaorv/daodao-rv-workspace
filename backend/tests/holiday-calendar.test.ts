import { describe, expect, it, vi } from 'vitest'
import { getHolidayDays, parseHolidayResponse, syncHolidayYear } from '../src/services/holiday-calendar.js'
import { shouldRefreshHolidayYear, targetHolidayYears } from '../src/services/holiday-calendar-worker.js'

const payload = {
  success: true, code: 200, data: { count: 1, items: [{
    begin: '20260101', end: '20260103', holiday: '元旦',
    holiday_remark: '1月4日上班', inverse_days: ['20260104']
  }] }
}

describe('holiday calendar', () => {
  it('checks next year from September in China and refreshes by calendar month', () => {
    expect(targetHolidayYears(new Date('2026-08-31T15:59:59Z'))).toEqual([2026])
    expect(targetHolidayYears(new Date('2026-08-31T16:00:00Z'))).toEqual([2026, 2027])
    expect(targetHolidayYears(new Date('2026-11-07T00:00:00Z'))).toEqual([2026, 2027])
    expect(targetHolidayYears(new Date('2026-12-31T16:00:00Z'))).toEqual([2027])
    expect(shouldRefreshHolidayYear(new Date('2026-09-01T00:00:00Z'), new Date('2026-09-30T15:59:59Z'))).toBe(false)
    expect(shouldRefreshHolidayYear(new Date('2026-09-30T15:59:59Z'), new Date('2026-09-30T16:00:00Z'))).toBe(true)
    expect(shouldRefreshHolidayYear(null, new Date('2026-09-01T00:00:00Z'))).toBe(true)
  })
  it('rejects a previous year returned for a requested future year', () => {
    expect(() => parseHolidayResponse(payload, 2027)).toThrow('年份不匹配')
    expect(() => parseHolidayResponse({ ...payload, data: { ...payload.data, items: [{ ...payload.data.items[0], inverse_days: ['20250104'] }] } }, 2026)).toThrow('年份不匹配')
    expect(() => parseHolidayResponse({ ...payload, data: { ...payload.data, count: 2 } }, 2026)).toThrow('条目数不一致')
  })

  it('marks missing years unknown and respects holiday / makeup day precedence', async () => {
    const db = { holidayCalendarYear: { findMany: vi.fn().mockResolvedValue([{ year: 2026, items: payload.data.items, fetchedAt: new Date('2026-01-01T00:00:00Z') }]) } }
    const result = await getHolidayDays(db as never, '2026-01-01', '2026-01-05')
    expect(result.days.map(day => day.kind)).toEqual(['holiday', 'holiday', 'holiday', 'makeup_workday', 'workday'])
    expect(result.days[0].holidayName).toBe('元旦')
    expect((await getHolidayDays(db as never, '2026-12-31', '2027-01-02')).days.map(day => day.kind)).toEqual(['workday', 'unknown', 'unknown'])
  })

  it('replaces a year only after a validated provider response', async () => {
    const upsert = vi.fn().mockResolvedValue({})
    const db = { holidayCalendarYear: { upsert } }
    const original = process.env.JUMEI_HOLIDAY_APPCODE
    process.env.JUMEI_HOLIDAY_APPCODE = 'test-code'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => payload } as Response)
    try {
      expect(await syncHolidayYear(db as never, 2026)).toEqual({ year: 2026, count: 1 })
      expect(upsert).toHaveBeenCalledOnce()
      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://jmhlysjjr.market.alicloudapi.com/holiday/list')
      expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toBe('year=2026')
      fetchMock.mockResolvedValueOnce({ ok: true, json: async () => payload } as Response)
      await expect(syncHolidayYear(db as never, 2027)).rejects.toThrow('年份不匹配')
      expect(upsert).toHaveBeenCalledOnce()
    } finally {
      fetchMock.mockRestore()
      if (original === undefined) delete process.env.JUMEI_HOLIDAY_APPCODE
      else process.env.JUMEI_HOLIDAY_APPCODE = original
    }
  })
})
