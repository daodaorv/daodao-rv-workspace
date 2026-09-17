import { get, post } from '@/utils/request'
import {
  buildHostingWithdrawPayload,
  normalizeHostingIncomeDetailPayload,
  normalizeHostingIncomeSummary,
  normalizeHostingStore,
  normalizeHostingVehicleDetail,
  normalizeHostingVehicleSummary
} from '@/utils/hosting'
import type {
  IncomeDetailParams,
  ModelBookingPayload,
  OldCarApplicationData,
  SelfUseApplicationData,
  WithdrawData,
  HostingModelDetail,
  HostingIncomeDetailPayload,
  HostingModelSummary,
  HostingOwnerCarApplication,
  HostingPurchaseApplication,
  HostingWithdrawResult,
  HostingStoreOption,
  NewCarApplicationPayload
} from '@/types/hosting'

/**
 * 托管中心 API
 */

export const getHostingIncome = () => {
  return get('/v1/hosting/income').then((response) => normalizeHostingIncomeSummary(response.data ?? {}))
}

export const getHostingVehicles = () => {
  return get('/v1/hosting/vehicles').then((response) =>
    Array.isArray(response.data) ? response.data.map((item) => normalizeHostingVehicleSummary(item ?? {})) : []
  )
}

export const submitOldCarApplication = (data: OldCarApplicationData) => {
  return post<HostingOwnerCarApplication>('/v1/hosting/old-car/apply', data).then((response) => response.data)
}
export const submitStaticParkingApplication = (data: { planId: string; storeId: string; ownerName: string; contactPhone: string; licensePlate: string; vehicleName: string }) =>
  post('/v1/hosting/static-parking/apply', data).then((response) => response.data)

export const submitNewCarApplication = (data: NewCarApplicationPayload) => {
  return post<HostingPurchaseApplication>('/v1/hosting/new-car/apply', data).then((response) => response.data)
}

export const applySelfUse = (data: SelfUseApplicationData) => {
  return post('/v1/hosting/self-use/apply', data).then((response) => response.data)
}

export const getIncomeDetail = (params: IncomeDetailParams): Promise<HostingIncomeDetailPayload> => {
  return get('/v1/hosting/income/detail', params).then((response) =>
    normalizeHostingIncomeDetailPayload(response.data ?? {})
  )
}

export const withdrawIncome = (data: WithdrawData): Promise<HostingWithdrawResult> => {
  return post<HostingWithdrawResult>('/v1/hosting/withdraw', buildHostingWithdrawPayload(data)).then(
    (response) => response.data
  )
}

export const getVehicleDetail = (id: number | string) => {
  return get(`/v1/hosting/vehicles/${id}`).then((response) => normalizeHostingVehicleDetail(response.data ?? {}))
}

export const getPopularModels = () => {
  return get<HostingModelSummary[]>('/v1/hosting/models/popular').then((response) => response.data)
}

export const getModelDetail = (id: string) => {
  return get<HostingModelDetail>(`/v1/hosting/models/${id}`).then((response) => response.data)
}

export const submitModelBooking = (data: ModelBookingPayload) => {
  return post<HostingPurchaseApplication>('/v1/hosting/models/booking', data).then((response) => response.data)
}

export const getStoreList = (cityId?: string) => {
  return get<HostingStoreOption[]>('/v1/hosting/stores', cityId ? { cityId } : undefined).then((response) =>
    Array.isArray(response.data) ? response.data.map((item) => normalizeHostingStore(item ?? {})) : []
  )
}

export default {
  getHostingIncome,
  getHostingVehicles,
  submitOldCarApplication,
  submitStaticParkingApplication,
  submitNewCarApplication,
  applySelfUse,
  getIncomeDetail,
  withdrawIncome,
  getVehicleDetail,
  getPopularModels,
  getModelDetail,
  submitModelBooking,
  getStoreList
}
