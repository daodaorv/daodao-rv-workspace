import { describe, it, expect } from 'vitest'
import { vehicleParametersSchema, inheritVehicleSpecification } from '../src/lib/vehicle-spec-schema.js'
import { formatVehicleSpecification } from '../src/lib/vehicle-spec.js'

describe('统一车辆规格', () => {
  it('验证 Word 中的结构化参数并保留待整理资料', () => {
    const input = { layouts: ['额头床', '横床'], expansion: '双拓展', displacement: '3.0T', licenseRequirement: '蓝牌，C1/C2可开', freshWaterL: 210, greyWaterL: 70, batteryKWh: 7.2, refrigeratorL: 142, washingMachineKg: 3, televisionInch: 21, berths: [{ name: '额头床', lengthMm: 2000, widthMm: 1350 }], 历史资料: '待核验' }
    expect(vehicleParametersSchema.parse(input)).toEqual(input)
    expect(vehicleParametersSchema.safeParse({ freshWaterL: -1 }).success).toBe(false)
    expect(vehicleParametersSchema.safeParse({ berths: [{ name: '床', lengthMm: 0 }] }).success).toBe(false)
    expect(vehicleParametersSchema.safeParse({ layouts: '额头床' }).success).toBe(false)
  })
  it('省略的规格从模板复制，明确清空和零值保留，独立深拷贝', () => {
    const profile = { seats: 4, parameters: { batteryKWh: 7.2 }, features: ['空调'], dimensions: { lengthMm: 5995 } }
    const result = inheritVehicleSpecification({ seats: 0, parameters: {}, features: [] }, profile)
    expect(result).toMatchObject({ seats: 0, parameters: {}, features: [], dimensions: { lengthMm: 5995 } })
    result.dimensions!.lengthMm = 6000
    expect(profile.dimensions.lengthMm).toBe(5995)
  })
  it('四端展示所有规格及单位，空选装不会回退配置', () => {
    const rows = formatVehicleSpecification({ seats: 4, features: ['空调'], parameters: { batteryKWh: 7.2, berths: [{ name: '额头床', lengthMm: 2000, widthMm: 1350 }], 自定义: '资料' } })
    expect(rows).toContainEqual({ label: '电池容量', value: '7.2 kWh' })
    expect(rows).toContainEqual({ label: '额头床', value: '2000 × 1350 mm' })
    expect(rows).toContainEqual({ label: '自定义', value: '资料' })
    expect(rows.some(row => row.label === '选装包')).toBe(false)
  })
  it('设备配置使用标准项目和独立容量类型字段', () => {
    const input = { equipment: ['冰箱', '坐便器', '行车空调'], refrigeratorL: 142, toiletType: '黑水箱坐便器', washingMachineKg: 3, televisionInch: 21, airConditionerType: '行车专用空调' }
    expect(vehicleParametersSchema.parse(input)).toEqual(input)
    expect(vehicleParametersSchema.safeParse({ toiletType: '142L冰箱' }).success).toBe(false)
    const rows = formatVehicleSpecification({ parameters: input })
    expect(rows).toContainEqual({ label: '冰箱容量', value: '142 L' })
    expect(rows).toContainEqual({ label: '坐便器类型', value: '黑水箱坐便器' })
    expect(rows).toContainEqual({ label: '空调类型', value: '行车专用空调' })
  })
  it('驾驶证类型只允许汽车准驾车型并包含 C6，监控使用统一名称', () => {
    expect(vehicleParametersSchema.parse({ licenseTypes: ['C1', 'C6', 'B2'], equipment: ['监控'] })).toEqual({ licenseTypes: ['C1', 'C6', 'B2'], equipment: ['监控'] })
    expect(vehicleParametersSchema.safeParse({ licenseTypes: ['D'] }).success).toBe(false)
  })
})
