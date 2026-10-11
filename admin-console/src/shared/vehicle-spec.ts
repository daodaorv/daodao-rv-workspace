// 自动同步自 miniprogram/types/vehicle-spec.ts，请勿手工修改。
export type VehicleSpecificationInput = {
  seats?: number; beds?: number; fuelType?: string; transmission?: string; features?: string[]; parameters?: Record<string, unknown>; dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
}
const labels: Record<string,string> = { freshWaterL:'清水箱容量', greyWaterL:'灰水箱容量', batteryKWh:'电池容量', solarW:'太阳能功率', inverterW:'逆变器功率', refrigeratorL:'冰箱容量', toiletType:'坐便器类型', washingMachineKg:'洗衣机容量', televisionInch:'电视尺寸', airConditionerType:'空调类型', displacementL:'排量', expansion:'拓展', licenseTypes:'准驾车型' }
const units: Record<string,string> = { freshWaterL:'L', greyWaterL:'L', batteryKWh:'kWh', solarW:'W', inverterW:'W', refrigeratorL:'L', washingMachineKg:'kg', televisionInch:'英寸', displacementL:'L' }
export function formatVehicleSpecification(input: VehicleSpecificationInput) {
  const rows: Array<{label:string; value:string}> = []
  if (input.seats != null) rows.push({ label:'座位数', value:`${input.seats} 座` })
  if (input.beds != null) rows.push({ label:'卧位数', value:`${input.beds} 卧` })
  if (input.fuelType) rows.push({ label:'燃料类型', value:input.fuelType })
  if (input.transmission) rows.push({ label:'变速箱', value:input.transmission })
  if (input.features?.length) rows.push({ label:'配置', value:input.features.join('、') })
  for (const [key,value] of Object.entries(input.parameters || {})) {
    if (key === 'berths' && Array.isArray(value)) {
      for (const berth of value as any[]) if (berth?.name) rows.push({ label:berth.name, value:`${berth.lengthMm} × ${berth.widthMm} mm` })
    }
    else if (Array.isArray(value) && value.every(item => typeof item === 'string')) rows.push({ label:labels[key] || key, value:(value as string[]).join('、') })
    else if (value !== '' && value != null && typeof value !== 'object') rows.push({ label:labels[key] || key, value:`${value}${units[key] ? ` ${units[key]}` : ''}` })
  }
  const d=input.dimensions || {}; if (d.lengthMm || d.widthMm || d.heightMm) rows.push({ label:'车身尺寸', value:[d.lengthMm,d.widthMm,d.heightMm].filter(Boolean).join(' × ')+' mm' })
  return rows
}


