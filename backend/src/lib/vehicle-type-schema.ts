import { z } from 'zod'
import { isVehicleType, normalizeVehicleType } from './vehicle-types.js'

/** 保持本项目HTTP错误约定，避免Zod错误变为500。 */
export function parseVehicleType(value: unknown): string {
  const code = normalizeVehicleType(value)
  if (typeof value !== 'string' || !isVehicleType(code)) {
    throw Object.assign(new Error('请选择有效的房车类型'), { statusCode: 400 })
  }
  return code
}

export const vehicleTypeSchema = z.unknown().transform(parseVehicleType)
