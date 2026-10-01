import { describe, expect, it } from 'vitest'
import { SERVICE_CATALOG, serviceCodeFromLegacyType } from '../src/services/service-catalog.js'

describe('统一服务目录契约', () => {
  it('provides one stable code for cooperation, fulfillment and aftersale services', () => {
    expect(SERVICE_CATALOG.map(item => item.serviceCode)).toEqual(expect.arrayContaining(['parking', 'handover', 'cleaning', 'repair', 'rescue', 'incident_followup']))
    expect(new Set(SERVICE_CATALOG.map(item => item.serviceCode)).size).toBe(SERVICE_CATALOG.length)
  })

  it('maps legacy executor service types without inventing unknown services', () => {
    expect(serviceCodeFromLegacyType('cleaning')).toBe('cleaning')
    expect(serviceCodeFromLegacyType('repair')).toBe('repair')
    expect(serviceCodeFromLegacyType('legacy_unknown')).toBeNull()
  })
})
