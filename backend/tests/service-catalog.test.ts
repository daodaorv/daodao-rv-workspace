import { describe, expect, it } from 'vitest'
import { SERVICE_CATALOG, serviceCodeFromLegacyType, supportedServiceFlows } from '../src/services/service-catalog.js'

describe('统一服务目录契约', () => {
  it.each([
    ['parking', 'cooperation', true, ['appointment', 'work_order']],
    ['handover', 'cooperation', true, ['appointment', 'work_order']],
    ['cleaning', 'fulfillment', false, ['work_order', 'fixed_package']],
    ['repair', 'fulfillment', false, ['inquiry', 'work_order']],
    ['maintenance', 'fulfillment', false, ['inquiry', 'work_order']],
    ['inspection', 'fulfillment', false, ['work_order']],
    ['incident_followup', 'aftersale', false, ['work_order']],
    ['rescue', 'aftersale', false, []],
    ['svc_custom', 'fulfillment', true, []],
    ['campsite', 'cooperation', true, []],
    ['tour', 'cooperation', true, []],
  ])('按真实处理器推导 %s 支持流程', (serviceCode, category, customerVisible, expected) => {
    expect(supportedServiceFlows({ serviceCode: String(serviceCode), category: String(category), customerVisible: Boolean(customerVisible), status: 'active' })).toEqual(expected)
  })
  it('停用项目不能成为新业务流程候选，关闭预约不改变已有工单支持', () => {
    expect(supportedServiceFlows({ serviceCode: 'repair', category: 'fulfillment', customerVisible: false, status: 'inactive' })).toEqual([])
    expect(supportedServiceFlows({ serviceCode: 'parking', category: 'cooperation', customerVisible: false, status: 'active' })).toEqual(['work_order'])
  })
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
