import test from 'node:test'
import assert from 'node:assert/strict'
import { holidayDayLabel, holidayDayMap, holidayYearRanges, splitHolidayDateRange } from '../../utils/holiday.ts'

test('holiday labels distinguish holidays from makeup workdays', () => {
  assert.equal(holidayDayLabel({ date: '2026-02-15', kind: 'holiday', holidayName: '春节' }), '春节')
  assert.equal(holidayDayLabel({ date: '2026-02-14', kind: 'makeup_workday' }), '补班')
  assert.equal(holidayDayLabel({ date: '2026-02-21', kind: 'holiday' }), '放假')
})

test('unknown and ordinary dates never gain a holiday label', () => {
  const days = holidayDayMap([{ date: '2027-01-01', kind: 'unknown' }, { date: '2026-03-08', kind: 'weekend' }])
  assert.equal(holidayDayLabel(days['2027-01-01']), '')
  assert.equal(holidayDayLabel(days['2026-03-08']), '')
  assert.equal(holidayDayLabel(days['2026-03-09']), '')
})

test('tour dates in different years are fetched in separate year ranges', () => {
  assert.deepEqual(holidayYearRanges(['2027-02-01', '2026-10-01', '2027-01-01']), [
    { startDate: '2026-10-01', endDate: '2026-10-01' },
    { startDate: '2027-01-01', endDate: '2027-02-01' }
  ])
})

test('an 18-month calendar crossing three years requests each year separately', () => {
  assert.deepEqual(splitHolidayDateRange('2026-11-01', '2028-04-30'), [
    { startDate: '2026-11-01', endDate: '2026-12-31' },
    { startDate: '2027-01-01', endDate: '2027-12-31' },
    { startDate: '2028-01-01', endDate: '2028-04-30' }
  ])
})
