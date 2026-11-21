import { describe, expect, it, vi } from 'vitest'
import { saveVehiclePriceRule, saveVehiclePriceRuleBatch, fetchOverallPriceCoverage } from '@/api/vehicle-pricing'
import { request } from '@/api/http'

vi.mock('@/api/http', () => ({ request: vi.fn() }))

const input = {
  name: '春节', kind: 'time_factor' as const, startDate: '2027-02-01', endDate: '2027-02-10',
  targets: [], factorBasisPoints: 12000,
  amountCents: null, active: true, reason: '人工设置旺季价格'
}

describe('vehicle price strategy API contract', () => {
  it('sends the versioned rule envelope for optimistic updates', () => {
    saveVehiclePriceRule(input, { id: 'rule-1', version: 3 })
    expect(request).toHaveBeenLastCalledWith('/admin/v1/vehicle-price-strategy/rules/rule-1', {
      method: 'PUT', body: JSON.stringify({ version: 3, rule: input })
    })
  })

  it('saves an enabled rule directly and exposes overall coverage', () => {
    saveVehiclePriceRule(input)
    expect(request).toHaveBeenLastCalledWith('/admin/v1/vehicle-price-strategy/rules', {
      method: 'POST', body: JSON.stringify(input)
    })
    fetchOverallPriceCoverage()
    expect(request).toHaveBeenLastCalledWith('/admin/v1/vehicle-price-strategy/coverage/all')
  })

  it('sends batch scope changes atomically', () => {
    const changes = { create: [input], update: [{ id: 'rule-1', version: 3, rule: input }], delete: [{ id: 'rule-2', version: 4 }] }
    saveVehiclePriceRuleBatch(changes)
    expect(request).toHaveBeenLastCalledWith('/admin/v1/vehicle-price-strategy/rules/batch', {
      method: 'POST', body: JSON.stringify(changes)
    })
  })
})
