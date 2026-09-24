import { expect, it } from 'vitest'
import { rentalPriceRuleSchema } from '../src/routes/admin-rental-pricing.js'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'

const rule = { name: '国庆调价', kind: 'season', amountCents: 10000, priority: 10,
  startDate: '2026-10-01', endDate: '2026-10-07', cityId: null, vehicleIds: [], active: true, reason: '国庆价格' }
it('拒绝不存在的日期、逆序范围以及缺少适用对象的规则', () => {
  expect(rentalPriceRuleSchema.safeParse(rule).success).toBe(true)
  for (const change of [{ startDate: '2026-02-30' }, { endDate: '2026-09-30' }, { kind: 'city' }, { kind: 'custom' }]) {
    expect(rentalPriceRuleSchema.safeParse({ ...rule, ...change }).success).toBe(false)
  }
  expect(rentalPriceRuleSchema.parse({ ...rule, kind: 'custom', vehicleIds: ['v1', 'v1'] }).vehicleIds).toEqual(['v1'])
})
it('拒绝分以下精度和未知字段，所有维护方法均要求车辆管理权限', () => {
  expect(rentalPriceRuleSchema.safeParse({ ...rule, amountCents: 0.5 }).success).toBe(false)
  expect(rentalPriceRuleSchema.safeParse({ ...rule, version: 999 }).success).toBe(false)
  for (const method of ['GET', 'POST', 'PUT']) {
    expect(resolveAdminActionCode(method, '/api/admin/v1/rental-price-rules/rule1')).toBe('vehicles.manage')
  }
})
