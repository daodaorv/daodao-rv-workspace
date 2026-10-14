import { expect, it } from 'vitest'
import { addStaticParkingPeriods } from '../src/lib/static-parking-months.js'

it('applies each purchased period in order so pre-intake and post-intake renewals have the same end date', () => {
  const start = new Date('2028-01-31T12:00:00.000Z')
  expect(addStaticParkingPeriods(start, [1, 1]).toISOString()).toBe('2028-03-29T12:00:00.000Z')
})
