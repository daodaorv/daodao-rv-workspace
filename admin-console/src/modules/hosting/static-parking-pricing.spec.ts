import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  STATIC_PARKING_PRICE_FALLBACK,
  deriveStaticParkingStartingPrices,
  formatStaticParkingStartingPrice,
  formatYuanFromCents
} from './static-parking-pricing'

describe('静态停放管理台动态起步价派生', () => {
  it('金额分转元时整元省略 .00，角分按实际位数展示', () => {
    expect(formatYuanFromCents(59800)).toBe('598')
    expect(formatYuanFromCents(100000)).toBe('1000')
    expect(formatYuanFromCents(59850)).toBe('598.5')
    expect(formatYuanFromCents(59805)).toBe('598.05')
  })

  it('同时存在户外与室内在售单月套餐时取各类型最低单月价', () => {
    const summary = formatStaticParkingStartingPrice([
      { parkingType: 'outdoor', months: 1, packageFee: 69800, active: true },
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: true },
      { parkingType: 'outdoor', months: 3, packageFee: 150000, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
      { parkingType: 'indoor', months: 1, packageFee: 89800, active: true }
    ])
    expect(summary).toBe('户外 ¥598/月起 · 室内 ¥898/月起')
  })

  it('缺少在售单月套餐时标注实际周期，绝不把季/年付总价误标为 /月起', () => {
    const items = deriveStaticParkingStartingPrices([
      { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false },
      { parkingType: 'outdoor', months: 3, packageFee: 168000, active: true },
      { parkingType: 'outdoor', months: 12, packageFee: 598000, active: true },
      { parkingType: 'indoor', months: 12, packageFee: 1080000, active: true }
    ])
    expect(items.map((item) => item.displayText)).toEqual(['户外 ¥1680/3个月起', '室内 ¥10800/12个月起'])
    expect(items.every((item) => !item.displayText.includes('/月起'))).toBe(true)
  })

  it('仅单类在售时按实展示该类，无在售套餐时返回兜底文案', () => {
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'indoor', months: 1, packageFee: 99800, active: true },
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false }
      ])
    ).toBe('室内 ¥998/月起')

    expect(formatStaticParkingStartingPrice([])).toBe(STATIC_PARKING_PRICE_FALLBACK)
    expect(
      formatStaticParkingStartingPrice([
        { parkingType: 'outdoor', months: 1, packageFee: 59800, active: false }
      ])
    ).toBe(STATIC_PARKING_PRICE_FALLBACK)
  })

  it('StaticParkingConsole 页面已接入动态起步价并移除 598/998 硬编码', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/modules/hosting/pages/StaticParkingConsole.vue'), 'utf8')
    expect(source).toContain('formatStaticParkingStartingPrice(plans.value)')
    expect(source).toContain('{{ pricingSummary }}')
    expect(source).not.toMatch(/598\s*元|998\s*元/)
  })
})
