import { fetchAdminVehicles } from '../../api/vehicles'

// 车辆接口每页最多50条；分批读取以免修复上限后漏掉后续车辆。
export async function loadCommissionVehicleOptions() {
  const options: Array<{ id: string; label: string }> = []
  let page = 1
  while (true) {
    const result = await fetchAdminVehicles({ page, pageSize: 50 })
    options.push(...result.vehicles.map(item => ({ id: item.id, label: `${item.licensePlate || item.id} · ${item.name || '车辆'}` })))
    if (result.vehicles.length === 0 || page * 50 >= result.pagination.total) break
    page += 1
  }
  return options
}
