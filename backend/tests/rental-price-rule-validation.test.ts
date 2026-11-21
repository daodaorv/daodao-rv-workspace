import { expect, it } from 'vitest'
import { rentalPriceRuleSchema } from '../src/routes/admin-rental-pricing.js'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'

const rule = { name: '国庆调价', kind: 'time_factor', factorBasisPoints: 12000, amountCents: null,
  startDate: '2026-10-01', endDate: '2026-10-07', targets: [],
  active: true, reason: '国庆价格' }

it('拒绝无效日期、逆序范围与不匹配的费用对象', () => {
  expect(rentalPriceRuleSchema.safeParse(rule).success).toBe(true)
  for (const change of [{ startDate: '2026-02-30' }, { endDate: '2026-09-30' }, { kind: 'city' }, { targets: [{ cityId: 'city-1', storeId: null, brandModelProfileId: null, vehicleId: null }] }]) {
    expect(rentalPriceRuleSchema.safeParse({ ...rule, ...change }).success).toBe(false)
  }
})

it('拒绝非整数系数和未知字段，维护操作要求车辆管理权限', () => {
  expect(rentalPriceRuleSchema.safeParse({ ...rule, factorBasisPoints: 12000.5 }).success).toBe(false)
  expect(rentalPriceRuleSchema.safeParse({ ...rule, version: 999 }).success).toBe(false)
  for (const method of ['GET', 'POST', 'PUT']) {
    expect(resolveAdminActionCode(method, '/api/admin/v1/vehicle-price-strategy/rules/rule1')).toBe('vehicles.manage')
  }
})
