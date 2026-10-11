import { z } from 'zod'

const nonNegative = z.number().finite().nonnegative()
export const vehicleParametersSchema = z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
  const numeric = ['freshWaterL','greyWaterL','batteryKWh','solarW','inverterW','refrigeratorL','washingMachineKg','televisionInch','displacementL']
  for (const key of numeric) if (key in value && (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `${key} 必须为非负数字` })
  for (const key of ['layouts','equipment']) if (key in value && (!Array.isArray(value[key]) || value[key].some(item => typeof item !== 'string'))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `${key} 必须为字符串数组` })
  if ('licenseTypes' in value && (!Array.isArray(value.licenseTypes) || value.licenseTypes.some(item => !['C1', 'C2', 'C6', 'A1', 'A2', 'B1', 'B2'].includes(String(item))))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['licenseTypes'], message: '准驾车型必须为 C1、C2、C6、A1、A2、B1、B2' })
  if ('toiletType' in value && (typeof value.toiletType !== 'string' || !['直排式坐便器', '黑水箱坐便器', '便携式坐便器'].includes(value.toiletType))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['toiletType'], message: '坐便器类型不合法' })
  if ('airConditionerType' in value && (typeof value.airConditionerType !== 'string' || !['家用空调', '行车专用空调', '房车专用顶置空调'].includes(value.airConditionerType))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['airConditionerType'], message: '空调类型不合法' })
  if ('berths' in value) {
    if (!Array.isArray(value.berths)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['berths'], message: 'berths 必须为数组' })
    else value.berths.forEach((berth, index) => { const parsed = z.object({ name: z.string().trim().min(1), lengthMm: nonNegative, widthMm: nonNegative }).strict().safeParse(berth); if (!parsed.success) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['berths', index], message: '铺位尺寸必须包含名称和非负毫米尺寸' }) })
  }
})

export type VehicleSpecification = {
  seats?: number; beds?: number; fuelType?: string; transmission?: string; features?: string[]; parameters?: Record<string, unknown>; dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
}

const clone = <T>(value: T): T => value == null ? value : JSON.parse(JSON.stringify(value))
export function inheritVehicleSpecification(input: VehicleSpecification, profile: VehicleSpecification): VehicleSpecification {
  const output: VehicleSpecification = {}
  for (const key of ['seats','beds','fuelType','transmission','features','parameters','dimensions'] as const) {
    if (input[key] !== undefined) (output as any)[key] = clone(input[key])
    else if (profile[key] !== undefined) (output as any)[key] = clone(profile[key])
  }
  return output
}
