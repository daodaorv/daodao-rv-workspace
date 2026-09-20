import { describe, expect, it } from 'vitest'
import { matchesFrozenHandoverAmount } from '../src/services/cooperation-parking.js'

describe('frozen handover charge validation', () => {
  const snapshot = (amount: number) => ({ id: 'rule', version: 2, config: { businessType: 'temporary', handoverPairCents: amount, parkingDayCents: 1500, longStayRule: 'calendar_boundary_eight_hours' } })
  it.each([0, 37500, 42000])('accepts the frozen configured charge %i', amount => {
    expect(matchesFrozenHandoverAmount(snapshot(amount), amount)).toBe(true)
  })
  it('rejects altered amounts, missing amounts and invalid snapshots', () => {
    expect(matchesFrozenHandoverAmount(snapshot(42000), 37500)).toBe(false)
    expect(matchesFrozenHandoverAmount(snapshot(42000), null)).toBe(false)
    expect(matchesFrozenHandoverAmount({}, 42000)).toBe(false)
    expect(matchesFrozenHandoverAmount(snapshot(-1), -1)).toBe(false)
  })
})
