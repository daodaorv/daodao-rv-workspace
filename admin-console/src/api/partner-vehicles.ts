import { request } from './http'

export type MyVehicleRelationType = 'source' | 'operating'
export interface MyVehicle {
  id: string
  name: string
  licensePlate: string | null
  status: string
  storeName: string
  sourceType: string
  sourceOwnerId: string | null
  relationTypes: MyVehicleRelationType[]
  partnerId: string
  assignmentId: string | null
  basisPoints?: number | null
}

export function listMyVehicles() {
  return request<{ items: MyVehicle[]; total: number }>('/v1/cooperation/my-vehicles')
}
