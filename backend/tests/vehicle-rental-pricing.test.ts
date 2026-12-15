import { expect, it, vi } from 'vitest'
import { loadActiveRentalPriceRules, loadVehicleRentalQuote, quoteRentalPickupRange, quoteVehicleRental, type RentalPriceRule } from '../src/services/vehicle-rental-pricing-service.js'

const day = new Date('2026-10-01T02:00:00Z')
const nextDay = new Date('2026-10-02T02:00:00Z')
const input = { vehicleId: 'car-1', brandModelProfileId: 'model-1', cityId: 'city-1', storeId: 'store-1', cityName: '深圳市', basePriceCents: 160000, pickupTime: day, returnTime: nextDay }
function rule(kind: RentalPriceRule['kind'], overrides: Partial<RentalPriceRule> = {}): RentalPriceRule {
  return { id: kind, version: 1, kind, factorBasisPoints: null, amountCents: null, startDate: '2026-10-01', endDate: '2026-10-30',
    cityId: null, brandModelProfileId: null, vehicleId: null, ...overrides }
}
const standardRules = [
  rule('city_factor', { cityId: 'city-1', factorBasisPoints: 9500, startDate: null, endDate: null }),
  rule('time_factor', { factorBasisPoints: 12000 }),
  rule('city_add', { cityId: 'city-1', brandModelProfileId: 'model-1', amountCents: -10000 }),
  rule('vehicle_add', { vehicleId: 'car-1', amountCents: 0 })
]

it('普通分支按 B+C×T+A+V 计算并得到 x99 价格', () => {
  const quote = quoteVehicleRental({ ...input, rules: standardRules })
  expect(quote.days[0].finalDailyPriceCents).toBe(159900)
  expect(quote.days[0].branch).toBe('standard')
})

it('百位四舍五入边界 1649/1650', () => {
  const rules = standardRules.map(item => ({ ...item }))
  rules[0].factorBasisPoints = 10000
  rules[1].factorBasisPoints = 10000
  rules[2].amountCents = 0
  expect(quoteVehicleRental({ ...input, basePriceCents: 164900, rules }).days[0].finalDailyPriceCents).toBe(159900)
  expect(quoteVehicleRental({ ...input, basePriceCents: 165000, rules }).days[0].finalDailyPriceCents).toBe(169900)
})

it('特殊替换价只加一次车辆差额，城市带市后缀仍强制特殊分支', () => {
  const replacement = rule('replacement', { storeId: 'store-1', brandModelProfileId: 'model-1', amountCents: 159900 })
  const vehicle = rule('vehicle_add', { vehicleId: 'car-1', amountCents: 20000 })
  expect(quoteVehicleRental({ ...input, cityName: '乌鲁木齐市', rules: [...standardRules.filter(item => item.kind !== 'vehicle_add'), replacement, vehicle] }).days[0].finalDailyPriceCents).toBe(179900)
  expect(() => quoteVehicleRental({ ...input, cityName: '乌鲁木齐市', rules: standardRules })).toThrow('未配置车辆日租价格')
})

it('R 只作用于指定门店，同城其他门店不匹配', () => {
  const replacement = rule('replacement', { storeId: 'store-1', brandModelProfileId: 'model-1', amountCents: 99900 })
  expect(quoteVehicleRental({ ...input, rules: [...standardRules, replacement] }).days[0].finalDailyPriceCents).toBe(99900)
  expect(quoteVehicleRental({ ...input, storeId: 'store-2', rules: [...standardRules, replacement] }).days[0].finalDailyPriceCents).toBe(159900)
})

it('缺少必要日期规则拒绝报价，节假日参考数据不自动补价', () => {
  expect(() => quoteVehicleRental({ ...input, rules: standardRules.filter(item => item.kind !== 'time_factor') })).toThrow('未配置车辆日租价格')
})

it('套餐原价包含首尾两日，并在乘固定租期后进行金额舍入', () => {
  const replacement = rule('replacement', { storeId: 'store-1', brandModelProfileId: 'model-1', amountCents: 99901, startDate: '2026-10-02', endDate: '2026-10-02' })
  const range = { ...input, availableStartDate: '2026-10-01', availableEndDate: '2026-10-02', rentalDays: 10 }
  expect(quoteRentalPickupRange({ ...range, rules: [...standardRules, replacement] })).toEqual({
    averageDailyPriceCents: 129901,
    originalPriceCents: 1299005
  })
  expect(() => quoteRentalPickupRange({ ...range, availableEndDate: '2026-10-31', rules: standardRules })).toThrow('2026-10-31 未配置车辆日租价格')
})

it('续租使用原订单冻结日价，不查询新规则', async () => {
  const findUnique = vi.fn().mockResolvedValue({ id: 'car-1', businessForms: [], store: { cityId: 'city-1', city: { name: '深圳市' } },
    brandModelProfile: { id: 'model-1', status: 'inactive', rentalBasePriceCents: 200000 } })
  const findMany = vi.fn()
  const quote = await loadVehicleRentalQuote({ vehicle: { findUnique }, vehicleRentalPriceRule: { findMany } } as never,
    { vehicleId: 'car-1', pickupTime: day, returnTime: nextDay, frozenBasePriceCents: 160000, frozenDailyPriceCents: 159900 })
  expect(quote.days[0].finalDailyPriceCents).toBe(159900)
  expect(findMany).not.toHaveBeenCalled()
})

it('公开报价读取当前启用规则，聚美参考日历变化不影响报价', async () => {
  const groups = standardRules.map(item => ({ ...item, targets: item.kind === 'time_factor' ? [] : [{
    id: item.id, cityId: item.cityId, storeId: item.storeId ?? null,
    brandModelProfileId: item.brandModelProfileId, vehicleId: item.vehicleId
  }] }))
  const tx = { vehicleRentalPriceRule: { findMany: vi.fn().mockResolvedValue(groups) },
    holidayCalendarYear: { findUnique: vi.fn().mockResolvedValue({ items: [{ holiday: '国庆节' }] }) } }
  const before = quoteVehicleRental({ ...input, rules: await loadActiveRentalPriceRules(tx as never) }).rentalFeeCents
  groups[1].factorBasisPoints = 15000
  tx.holidayCalendarYear.findUnique.mockResolvedValue({ items: [{ holiday: '国庆节', begin: '20261001', end: '20261008' }] })
  const after = quoteVehicleRental({ ...input, rules: await loadActiveRentalPriceRules(tx as never) }).rentalFeeCents
  expect(after).not.toBe(before)
  expect(tx.vehicleRentalPriceRule.findMany).toHaveBeenCalledTimes(2)
  expect(tx.holidayCalendarYear.findUnique).not.toHaveBeenCalled()
})
