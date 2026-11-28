export const vehicleStatuses = { available: '可租', maintenance: '维修', cleaning: '清洁', in_use: '使用中', locked: '锁定', retired: '退役', offline: '下线' }
export const vehicleForms = { rental: '租赁', new_vehicle_sale: '新车销售', used_vehicle_sale: '二手车销售', consignment_sale: '寄售', hosting: '托管', static_hosting: '静态托管' }
const sources = { self_operated: '平台自营', hosting: '托管车辆', agency: '代理商供车', partner: '合作商供车' }
const transmission = { manual: '手动挡', automatic: '自动挡' }
const fuel = { diesel: '柴油', gasoline: '汽油', petrol: '汽油', electric: '纯电', hybrid: '混合动力' }
export function label(dictionary, value) {
  return dictionary[value] || (value && /[\u3400-\u9fff]/.test(value) ? value : value ? '待核查' : '未登记')
}
export function vehicleFacts(row) {
  const date = value => value ? value.slice(0, 10) : '未登记'
  return [
    ['车牌', row.licensePlate || '待登记'], ['车辆状态', label(vehicleStatuses, row.status)], ['品牌和型号', [row.brand, row.model].filter(Boolean).join(' · ') || '未登记'],
    ['车型', row.typeLabel || '未登记'], ['车辆来源', label(sources, row.sourceType)], ['所属门店', [row.store?.cityName, row.store?.name].filter(Boolean).join(' · ') || '未登记'],
    ['业务形态', row.businessForms?.map(item => label(vehicleForms, item)).join('、') || '未登记'], ['座位', row.seats ?? '未登记'], ['床位', row.beds ?? '未登记'],
    ['变速箱', label(transmission, row.transmission)], ['燃料类型', label(fuel, row.fuelType)], ['保险状态', label({ insured: '在保', uninsured: '未投保' }, row.insuranceStatus)],
    ['保险到期', date(row.insuranceExpireAt)], ['年检到期', date(row.inspectionExpireAt)], ['下次维保', date(row.nextMaintenanceAt)],
  ]
}
