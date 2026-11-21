import { describe, expect, it } from 'vitest'
import { holidayDayLabel, splitHolidayRangeByYear } from '@/api/holidays'

describe('holiday day labels', () => {
  it('distinguishes holidays, make-up workdays and unavailable years', () => {
    expect(holidayDayLabel({ date: '2026-01-01', kind: 'holiday', holidayName: '元旦' })).toBe('元旦')
    expect(holidayDayLabel({ date: '2026-01-04', kind: 'makeup_workday' })).toBe('补班')
    expect(holidayDayLabel({ date: '2027-01-01', kind: 'unknown' })).toBe('')
    expect(holidayDayLabel({ date: '2026-01-10', kind: 'weekend' })).toBe('')
  })

  it('splits cross-year selections into supported annual requests', () => {
    expect(splitHolidayRangeByYear('2026-12-30', '2027-01-02')).toEqual([
      { startDate: '2026-12-30', endDate: '2026-12-31' },
      { startDate: '2027-01-01', endDate: '2027-01-02' }
    ])
  })
})
