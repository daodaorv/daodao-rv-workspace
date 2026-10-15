import { describe, expect, it } from 'vitest'
import { requiredVehicleSourceRoles, vehicleSourceRelationRole } from '../src/services/vehicle-source-rules.js'

describe('车辆来源规则', () => {
  it('代理商可以作为车辆来源方', () => {
    expect(requiredVehicleSourceRoles('agency')).toEqual(['agency', 'vehicle_source'])
    expect(vehicleSourceRelationRole('agency')).toBe('vehicle_source')
  })

  it('合作商来源使用车辆来源关系', () => {
    expect(requiredVehicleSourceRoles('partner')).toEqual(['vehicle_source'])
    expect(vehicleSourceRelationRole('partner')).toBe('vehicle_source')
  })
})
