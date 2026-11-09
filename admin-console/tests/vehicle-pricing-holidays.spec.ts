import { describe, expect, it } from 'vitest'
import { groupHolidayDays, splitOverlappingTimeFactors } from '@/modules/vehicles/vehicle-pricing-holidays'
import type { VehiclePriceRule } from '@/api/vehicle-pricing'

describe('price strategy holiday references', () => {
  it('groups only adjacent days of the same holiday and keeps makeup days separate', () => {
    expect(groupHolidayDays([
      { date: '2027-01-03', kind: 'holiday', holidayName: '元旦' },
      { date: '2027-01-01', kind: 'holiday', holidayName: '元旦' },
      { date: '2027-01-02', kind: 'holiday', holidayName: '元旦' },
      { date: '2027-01-04', kind: 'makeup_workday', holidayName: '元旦' },
      { date: '2027-02-01', kind: 'holiday', holidayName: '春节' }
    ])).toEqual([
      { startDate: '2027-01-01', endDate: '2027-01-03', kind: 'holiday', holidayName: '元旦' },
      { startDate: '2027-01-04', endDate: '2027-01-04', kind: 'makeup_workday', holidayName: '元旦' },
      { startDate: '2027-02-01', endDate: '2027-02-01', kind: 'holiday', holidayName: '春节' }
    ])
  })

  it('keeps both nonholiday sides when a holiday T replaces part of a season T', () => {
    const existing: VehiclePriceRule = { id: 'season', version: 4, kind: 'time_factor', name: '冬季',
      startDate: '2027-01-01', endDate: '2027-01-31', targets: [], factorBasisPoints: 9000, amountCents: null,
      active: true, reason: '冬季调整' }
    const result = splitOverlappingTimeFactors([existing], '2027-01-10', '2027-01-12')
    expect(result.delete).toEqual([{ id: 'season', version: 4 }])
    expect(result.create.map(({ startDate, endDate }) => [startDate, endDate])).toEqual([
      ['2027-01-01', '2027-01-09'], ['2027-01-13', '2027-01-31']
    ])
    expect(result.create.every(rule => rule.factorBasisPoints === 9000 && !('id' in rule))).toBe(true)
  })
})
