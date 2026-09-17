import { describe, expect, it } from 'vitest'
import { VEHICLE_TYPE_OPTIONS, normalizeVehicleType, getVehicleTypeLabel } from '../src/modules/vehicles/admin-vehicles-page-logic'
import { buildVehicleModelForm, buildVehicleModelPlan, buildVehicleProfileForm, buildVehicleProfileUpdatePlan } from '../src/modules/vehicles/admin-vehicles-page-logic'

describe('统一房车业务分类', () => {
  it('提供12项独立编码，并保留T型、宿营车和背驮式的区分', () => {
    expect(VEHICLE_TYPE_OPTIONS).toHaveLength(12)
    expect(new Set(VEHICLE_TYPE_OPTIONS.map(item => item.value)).size).toBe(12)
    expect(getVehicleTypeLabel('motorhome_t')).toBe('自行式T型')
    expect(getVehicleTypeLabel('truck_camper')).toBe('背驮式居住舱')
    expect(getVehicleTypeLabel('camping_vehicle')).toBe('宿营车')
  })
  it('只转换明确的旧名称，不把宽泛类型或未知类型猜成C型', () => {
    expect(normalizeVehicleType('C型房车')).toBe('motorhome_c')
    expect(normalizeVehicleType('motorhome')).toBe('motorhome')
    expect(normalizeVehicleType('皮卡')).toBe('皮卡')
    expect(normalizeVehicleType('')).toBe('')
    expect(getVehicleTypeLabel('motorhome')).toBe('自行式房车（待完善）')
    expect(getVehicleTypeLabel('unrecognized')).toBe('房车类型待完善')
  })
  it('编辑旧记录的价格时省略未确认分类，新车型必须选择明确类型', () => {
    const modelForm = { ...buildVehicleModelForm(undefined), name: '测试车型', brand: '测试品牌', type: 'motorhome', defaultDailyPrice: 600 }
    const model = buildVehicleModelPlan({ activeVehicleId: '', modelId: 'existing', form: modelForm })
    expect(model.status).toBe('ready')
    if (model.status === 'ready') expect(model.payload).not.toHaveProperty('type')
    expect(buildVehicleModelPlan({ activeVehicleId: '', modelId: '', form: modelForm }).status).toBe('invalid')
    const vehicle = buildVehicleProfileUpdatePlan({ activeVehicleId: '', vehicleId: 'existing', form: { ...buildVehicleProfileForm(undefined), type: 'trailer', dailyPrice: 700 } })
    expect(vehicle.status).toBe('ready')
    if (vehicle.status === 'ready') expect(vehicle.payload).not.toHaveProperty('type')
  })
})
