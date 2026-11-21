export type VehicleSpecificationInput = {
  seats?: number; beds?: number; fuelType?: string; transmission?: string; features?: string[]; parameters?: Record<string, unknown>; dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
}
const labels: Record<string,string> = { layouts:'空间布局', fuelType:'燃料类型', transmission:'变速箱', equipment:'车辆配置', freshWaterL:'清水箱容量', greyWaterL:'灰水箱容量', batteryCapacity:'电池容量', batteryKWh:'电池容量', solarW:'太阳能功率', inverterW:'逆变器功率', refrigeratorL:'冰箱容量', toiletType:'坐便器类型', washingMachineKg:'洗衣机容量', televisionInch:'电视尺寸', airConditionerType:'空调类型', displacement:'排量', displacementL:'排量', expansion:'拓展', vehicleLength:'车身长度', licenseTypes:'准驾车型' }
const units: Record<string,string> = { freshWaterL:'L', greyWaterL:'L', batteryKWh:'kWh', solarW:'W', inverterW:'W', refrigeratorL:'L', washingMachineKg:'kg', televisionInch:'英寸', displacementL:'L' }
export function formatVehicleSpecification(input: VehicleSpecificationInput) {
  const rows: Array<{label:string; value:string}> = []
  if (input.seats != null) rows.push({ label:'座位数', value:`${input.seats} 座` })
  if (input.beds != null) rows.push({ label:'卧位数', value:`${input.beds} 卧` })
  if (input.fuelType) rows.push({ label:'燃料类型', value:input.fuelType })
  if (input.transmission) rows.push({ label:'变速箱', value:input.transmission })
  for (const [key,value] of Object.entries(input.parameters || {})) {
    if (key === 'features' || key === 'fuelType' || key === 'transmission' || key === 'equipment') continue
    if (key === 'berths' && Array.isArray(value)) {
      for (const berth of value as any[]) if (berth?.name) rows.push({ label:berth.name, value:`${toMeters(berth.lengthMm)} × ${toMeters(berth.widthMm)} 米` })
    }
    else if (Array.isArray(value) && value.every(item => typeof item === 'string')) rows.push({ label:labels[key] || key, value:(value as string[]).join('、') })
    else if (value !== '' && value != null && typeof value !== 'object') {
      const isDimension = /(?:length|width|height)(?:Mm)?$/i.test(key) && typeof value === 'number'
      rows.push({ label:labels[key] || key, value:isDimension ? `${toMeters(value)} 米` : `${value}${units[key] ? ` ${units[key]}` : ''}` })
    }
  }
  const d=input.dimensions || {}; if (d.lengthMm || d.widthMm || d.heightMm) rows.push({ label:'车身尺寸', value:[d.lengthMm,d.widthMm,d.heightMm].filter(Boolean).map(toMeters).join(' × ')+' 米' })
  return rows
}

function toMeters(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '-'
  // 管理端以米编辑，历史接口字段仍叫 lengthMm/widthMm；小于 10 的值已经是米，避免再次除以 1000。
  const meters = Math.abs(number) <= 10 ? number : number / 1000
  return meters.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

