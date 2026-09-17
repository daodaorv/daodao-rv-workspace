// 自动同步自 miniprogram/types/vehicle-types.ts，请勿手工修改。
/** 房车业务分类唯一源。同步其他端：npm run sync:vehicle-types。不得据此推断准驾资格。 */
export const VehicleType = {
  MOTORHOME_A: 'motorhome_a', MOTORHOME_B: 'motorhome_b',
  MOTORHOME_C: 'motorhome_c', MOTORHOME_T: 'motorhome_t',
  TRAVEL_TRAILER: 'travel_trailer', FIFTH_WHEEL: 'fifth_wheel',
  FOLDING_TRAILER: 'folding_trailer', TRUCK_CAMPER: 'truck_camper',
  CAMPSITE_TRAILER: 'campsite_trailer', MOBILE_HOME_WHEELED: 'mobile_home_wheeled',
  MOBILE_HOME_STATIC: 'mobile_home_static', CAMPING_VEHICLE: 'camping_vehicle'
} as const
export type VehicleType = typeof VehicleType[keyof typeof VehicleType]

export const VEHICLE_TYPE_OPTIONS = [
  { value: VehicleType.MOTORHOME_A, label: '自行式A型', group: '自行式房车' },
  { value: VehicleType.MOTORHOME_B, label: '自行式B型', group: '自行式房车' },
  { value: VehicleType.MOTORHOME_C, label: '自行式C型', group: '自行式房车' },
  { value: VehicleType.MOTORHOME_T, label: '自行式T型', group: '自行式房车' },
  { value: VehicleType.TRAVEL_TRAILER, label: '传统拖挂', group: '拖挂式房车' },
  { value: VehicleType.FIFTH_WHEEL, label: '第五轮／鹅颈拖挂', group: '拖挂式房车' },
  { value: VehicleType.FOLDING_TRAILER, label: '折叠／弹出式拖挂', group: '拖挂式房车' },
  { value: VehicleType.TRUCK_CAMPER, label: '背驮式居住舱', group: '背驮式' },
  { value: VehicleType.CAMPSITE_TRAILER, label: '营地拖挂', group: '营地住宿设施' },
  { value: VehicleType.MOBILE_HOME_WHEELED, label: '移动别墅（带轮）', group: '营地住宿设施' },
  { value: VehicleType.MOBILE_HOME_STATIC, label: '移动别墅（无轮）', group: '营地住宿设施' },
  { value: VehicleType.CAMPING_VEHICLE, label: '宿营车', group: '宿营车' }
] as const

export const VEHICLE_TYPE_GROUPS = [...new Set(VEHICLE_TYPE_OPTIONS.map(item => item.group))]
  .map(label => ({ label, options: VEHICLE_TYPE_OPTIONS.filter(item => item.group === label) }))

const aliases: Record<string, string> = {
  'A型': 'motorhome_a', 'A型房车': 'motorhome_a', '自行式A型房车': 'motorhome_a',
  'B型': 'motorhome_b', 'B型房车': 'motorhome_b', '自行式B型房车': 'motorhome_b',
  'C型': 'motorhome_c', 'C型房车': 'motorhome_c', '自行式C型房车': 'motorhome_c',
  'T型': 'motorhome_t', 'T型房车': 'motorhome_t', '自行式T型房车': 'motorhome_t'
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
