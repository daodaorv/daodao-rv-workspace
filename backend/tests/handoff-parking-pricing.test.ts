import { describe, expect, it } from 'vitest'
import { quoteHandoffParking } from '../src/services/handoff-parking-pricing.js'
import { quoteCooperationParking } from '../src/services/cooperation-pricing.js'

describe('取还车停车按实际经过时长计算两套价格', () => {
  const entry = new Date('2026-12-10T23:59:00+08:00')
  const hour = 3_600_000
  it.each([
    [7 * hour + 20 * 60_000, 0, 800, 400],
    [8 * hour + 1000, 2400, 1200, 600],
    [12 * hour + 1000, 2400, 2400, 1200],
  ])('新旧停车只读对照：跨午夜 %i 毫秒', (elapsed, legacyCents, externalCents, storeCents) => {
    const exit = new Date(entry.getTime() + elapsed)
    const legacy = quoteCooperationParking({ enteredAt: entry.toISOString(), exitedAt: exit.toISOString(),
      rule: { approved: true, version: 'shadow', handoverPairCents: 0, parkingDayCents: 2400, longStayRule: 'calendar_boundary_eight_hours' } })
    expect(legacy.amountCents).toBe(legacyCents)
    expect(quoteHandoffParking(entry, exit, 2400, 1200)).toEqual({ externalCents, storeCents })
  })
  it.each([
    [0, 0, 0], [1, 42, 17], [1000, 42, 17], [8 * hour, 333, 134],
    [8 * hour + 1, 500, 201], [12 * hour, 500, 201],
    [12 * hour + 1, 1000, 401], [24 * hour, 1000, 401],
    [24 * hour + 1, 1042, 418], [24 * hour + 1000, 1042, 418], [48 * hour, 2000, 802],
    [48 * hour + 7 * hour + 20 * 60_000, 2333, 936]
  ])('停车 %i 毫秒', (duration, externalCents, storeCents) => {
    expect(quoteHandoffParking(entry, new Date(entry.getTime() + duration), 1000, 401))
      .toEqual({ externalCents, storeCents })
  })
  it('拒绝倒置时间', () => {
    expect(() => quoteHandoffParking(entry, new Date(entry.getTime() - 1), 1000, 401)).toThrow('出场时间不能早于入场时间')
  })
})
