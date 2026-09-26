import { describe, expect, it } from 'vitest'
import { commissionConfigurationLinks, isCommissionConfigurationEnabled } from '../src/modules/cooperation/commission-configuration'

describe('commission configuration prerequisites', () => {
  it.each([
    [undefined, undefined, false], ['true', undefined, false],
    [undefined, 'true', false], ['true', 'false', false], ['true', 'true', true]
  ])('checks both flags (%s, %s)', (commission, cooperation, expected) => {
    expect(isCommissionConfigurationEnabled({ VITE_COMMISSION_MANAGEMENT_ENABLED: commission, VITE_COOPERATION_MANAGEMENT_ENABLED: cooperation })).toBe(expected)
  })
  it('only exposes links permitted by existing actions', () => {
    expect(commissionConfigurationLinks(new Set())).toEqual([])
    expect(commissionConfigurationLinks(new Set(['finance.view'])).map(item => item.to)).toEqual(['/cooperation/supplier-cost-rules'])
    expect(commissionConfigurationLinks(new Set(['cooperation.partners.manage'])).map(item => item.to)).toEqual(['/cooperation/partners', '/cooperation/channel-codes'])
  })
  it('does not mix tourism cooperation directories into finance configuration shortcuts', () => {
    expect(commissionConfigurationLinks(new Set(['cooperation.partners.manage'])).some(item => item.to === '/cooperation/directories')).toBe(false)
  })
})
