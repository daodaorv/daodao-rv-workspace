import { request } from './http'
import { encodeRequiredPathParam } from './params'

export function registerOrderVehiclePlate(orderId: string, vehicleId: string, licensePlate: string) {
  return request<{ vehicleId: string; licensePlate: string }>(
    `/admin/v1/orders/${encodeRequiredPathParam(orderId, 'orderId')}/vehicle-license-plate`,
    { method: 'PATCH', body: JSON.stringify({ vehicleId, licensePlate }) }
  )
}
