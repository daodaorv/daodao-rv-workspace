import { get, post } from '../utils/request'
export interface CooperationServiceOrder { id: string; serviceNo: string; storeId: string; vehicleName: string; licensePlate: string; vehicleType: string; services: string[]; expectedStartAt: string; expectedEndAt: string | null; status: string; createdAt: string }
export interface CooperationServiceOptions { stores: Array<{ id: string; name: string }>; rules: Array<{ id: string; name: string; version: number }> }
export const cooperationApi = {
  getMyServices(page = 1, pageSize = 20) { return get<{ items: CooperationServiceOrder[]; total: number; page: number; pageSize: number; options: CooperationServiceOptions }>(`/v1/cooperation/my-services?page=${page}&pageSize=${pageSize}`) },
  createMyService(data: Record<string, unknown>) { return post<CooperationServiceOrder>('/v1/cooperation/my-services', data) }
}
