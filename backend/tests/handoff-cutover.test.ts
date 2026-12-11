import { expect, it } from 'vitest'
import { handoffCutoverDate } from '../src/services/handoff-cutover.js'

it('切换时刻保留明确时区与毫秒，不把无效日历日期顺延到其他日期', () => {
  expect(handoffCutoverDate('2028-02-29T00:30:00.125+08:00')?.toISOString()).toBe('2028-02-28T16:30:00.125Z')
  for (const invalid of ['2027-02-29T10:00:00Z','2028-02-30T10:00:00+08:00','2027-04-31T10:00:00Z','2027-05-01T24:00:00Z','2027-05-01T12:00:00']) {
    expect(handoffCutoverDate(invalid)).toBeNull()
  }
})
