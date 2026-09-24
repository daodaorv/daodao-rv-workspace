import { describe, expect, it } from 'vitest'
import { VEHICLE_TYPE_OPTIONS, normalizeVehicleType, getVehicleTypeLabel } from '../src/modules/vehicles/admin-vehicles-page-logic'
import { buildVehicleProfileForm, buildVehicleProfileUpdatePlan } from '../src/modules/vehicles/admin-vehicles-page-logic'

describe('统一房车业务分类', () => {
  it('仅提供七项车型分类，分类不含座位或价格参数', () => {
    expect(VEHICLE_TYPE_OPTIONS.map(item => item.value)).toEqual(['motorhome_a', 'motorhome_b', 'motorhome_c', 'trailer_a', 'trailer_b', 'trailer_c', 'trailer_d'])
    for (const item of VEHICLE_TYPE_OPTIONS) expect(Object.keys(item).sort()).toEqual(['group', 'label', 'value'])
  })
  it('只转换明确的旧名称，不把宽泛类型或未知类型猜成C型', () => {
    expect(normalizeVehicleType('C型房车')).toBe('motorhome_c')
    expect(normalizeVehicleType('motorhome')).toBe('motorhome')
    expect(normalizeVehicleType('皮卡')).toBe('皮卡')
    expect(normalizeVehicleType('')).toBe('')
    expect(getVehicleTypeLabel('motorhome')).toBe('自行式房车（待完善）')
    expect(getVehicleTypeLabel('unrecognized')).toBe('房车类型待完善')
  })
  it('编辑未分类车辆的价格时不猜测车型', () => {
    const vehicle = buildVehicleProfileUpdatePlan({ activeVehicleId: '', vehicleId: 'existing', form: { ...buildVehicleProfileForm(undefined), vehicleType: 'trailer', rentalBasePrice: 700 } })
    expect(vehicle.status).toBe('ready')
    if (vehicle.status === 'ready') expect(vehicle.payload).not.toHaveProperty('vehicleType')
  })
})
