// 自动同步自 miniprogram/types/vehicle-types.ts，请勿手工修改。
/** 房车业务分类唯一源。同步其他端：npm run sync:vehicle-types。不得据此推断准驾资格。 */
export const VehicleType = {
  MOTORHOME_A: 'motorhome_a', MOTORHOME_B: 'motorhome_b', MOTORHOME_C: 'motorhome_c',
  TRAILER_A: 'trailer_a', TRAILER_B: 'trailer_b', TRAILER_C: 'trailer_c', TRAILER_D: 'trailer_d'
} as const
export type VehicleType = typeof VehicleType[keyof typeof VehicleType]

export const VEHICLE_TYPE_OPTIONS = [
  { value: VehicleType.MOTORHOME_A, label: 'A 型车', group: '自行式房车' },
  { value: VehicleType.MOTORHOME_B, label: 'B 型车', group: '自行式房车' },
  { value: VehicleType.MOTORHOME_C, label: 'C 型车', group: '自行式房车' },
  { value: VehicleType.TRAILER_A, label: 'A 型拖挂', group: '拖挂式房车' },
  { value: VehicleType.TRAILER_B, label: 'B 型拖挂', group: '拖挂式房车' },
  { value: VehicleType.TRAILER_C, label: 'C 型拖挂', group: '拖挂式房车' },
  { value: VehicleType.TRAILER_D, label: 'D 型拖挂', group: '拖挂式房车' }
] as const

export const VEHICLE_TYPE_GROUPS = [...new Set(VEHICLE_TYPE_OPTIONS.map(item => item.group))]
  .map(label => ({ label, options: VEHICLE_TYPE_OPTIONS.filter(item => item.group === label) }))

const aliases: Record<string, string> = {
  'A型': 'motorhome_a', 'A型房车': 'motorhome_a', '自行式A型房车': 'motorhome_a',
  'B型': 'motorhome_b', 'B型房车': 'motorhome_b', '自行式B型房车': 'motorhome_b',
  'C型': 'motorhome_c', 'C型房车': 'motorhome_c', '自行式C型房车': 'motorhome_c',
  '自行式A型': 'motorhome_a', '自行式B型': 'motorhome_b', '自行式C型': 'motorhome_c'
}
const legacyLabels: Record<string, string> = {
  motorhome: '自行式房车（待完善）', trailer: '拖挂式房车（待完善）',
  camper_van: '露营车（待完善）', rv: '房车类型待完善'
}

/** 明确名称转编码；未知值保留，禁止猜测或静默改写旧数据。 */
export function normalizeVehicleType(value: unknown): string {
  const input = typeof value === 'string' ? value.trim() : ''
  const option = VEHICLE_TYPE_OPTIONS.find(item => item.value === input || item.label === input)
  return option?.value ?? aliases[input] ?? input
}

export function isVehicleType(value: unknown): value is VehicleType {
  return VEHICLE_TYPE_OPTIONS.some(item => item.value === value)
}

/** 精确匹配已存的编码和明确旧名称；宽泛历史分类不混入细分类筛选。 */
export function getVehicleTypeFilterValues(value: unknown): string[] {
  const code = normalizeVehicleType(value)
  if (!isVehicleType(code)) return []
  const label = VEHICLE_TYPE_OPTIONS.find(item => item.value === code)!.label
  return [code, label, ...Object.keys(aliases).filter(key => aliases[key] === code)]
}

export function getVehicleTypeLabel(value: unknown): string {
  const code = normalizeVehicleType(value)
  return VEHICLE_TYPE_OPTIONS.find(item => item.value === code)?.label
    ?? legacyLabels[code] ?? '房车类型待完善'
}

export const VEHICLE_TYPE_NOTICE = '房车类型为业务分类；准驾要求以实车登记类型、参数和已核验资料为准。'
