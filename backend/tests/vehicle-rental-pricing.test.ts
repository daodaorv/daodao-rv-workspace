import { expect, it } from 'vitest'
import { quoteVehicleRental, type RentalPriceAdjustment } from '../src/services/vehicle-rental-pricing-service.js'

const input = { vehicleId: 'car-1', cityId: 'city-1', basePriceCents: 68000,
  pickupTime: new Date('2026-09-30T16:00:00Z'), returnTime: new Date('2026-10-02T16:00:00Z') }
const rule = (overrides: Partial<RentalPriceAdjustment> = {}): RentalPriceAdjustment => ({
  id: 'city-rule', version: 1, kind: 'city', amountCents: 5000, priority: 1,
  startDate: '2026-10-01', endDate: '2026-10-31', cityId: 'city-1', vehicleIds: [], ...overrides
})

it('按中国日期逐日叠加三类金额，跨季节日分别计价', () => {
  const quote = quoteVehicleRental({ ...input, adjustments: [rule(),
    rule({ id: 'season', kind: 'season', amountCents: 12000, endDate: '2026-10-01' }),
    rule({ id: 'custom', kind: 'custom', amountCents: -3000, vehicleIds: ['car-1'] }),
    rule({ id: 'other', kind: 'custom', amountCents: 100000, vehicleIds: ['car-2'] })] })
  expect(quote.days.map(day => [day.date, day.finalDailyPriceCents])).toEqual([['2026-10-01', 82000], ['2026-10-02', 70000]])
  expect(quote.rentalFeeCents).toBe(152000)
})

it('同类别只选择最高优先级，并拒绝并列冲突', () => {
  expect(quoteVehicleRental({ ...input, adjustments: [rule(), rule({ id: 'override', priority: 2, amountCents: 1000 })] }).rentalFeeCents).toBe(138000)
  expect(() => quoteVehicleRental({ ...input, adjustments: [rule(), rule({ id: 'conflict' })] })).toThrow('相同优先级')
})

it('返回的明细复制规则数值，随后修改配置不会改变既有报价', () => {
  const adjustment = rule()
  const quote = quoteVehicleRental({ ...input, adjustments: [adjustment] })
  adjustment.amountCents = 99999
  expect(quote.days[0].adjustments[0].amountCents).toBe(5000)
  expect(quote.rentalFeeCents).toBe(146000)
})

it('不足整天按一个计费周期，拒绝负租金和逆序租期', () => {
  expect(quoteVehicleRental({ ...input, returnTime: new Date('2026-09-30T17:00:00Z'), adjustments: [] }).rentalDays).toBe(1)
  expect(() => quoteVehicleRental({ ...input, adjustments: [rule({ amountCents: -70000 })] })).toThrow('最终租金')
  expect(() => quoteVehicleRental({ ...input, returnTime: input.pickupTime, adjustments: [] })).toThrow('结束时间')
})
