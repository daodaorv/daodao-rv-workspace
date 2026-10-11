import { get, post } from '@/utils/request'
import { API_BASE_URL } from '@/config/api'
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
  WithdrawData,
  HostingModelDetail,
  HostingIncomeDetailPayload,
  HostingModelSummary,
  HostingOwnerCarApplication,
  HostingPurchaseApplication,
  HostingWithdrawResult,
  HostingStoreOption,
  NewCarApplicationPayload,
  HostingUploadAsset,
  HostingUploadSession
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

export async function createHostingUploadSession(
  purpose: 'driver-license' | 'gallery'
): Promise<HostingUploadSession> {
  const response = await post<HostingUploadSession>('/v1/media-upload-sessions', {
    domain: 'hosting',
    purpose,
    visibility: 'private'
  })
  return response.data
}

export async function uploadHostingAsset(filePath: string, sessionId: string): Promise<HostingUploadAsset> {
  if (!filePath) throw new Error('请选择图片')
  if (!sessionId) throw new Error('上传会话无效，请重新选择图片')

  return new Promise((resolve, reject) => {
    const token = uni.getStorageSync('token')
    const header: Record<string, string> = {}
    if (typeof token === 'string' && token) header.Authorization = `Bearer ${token}`

    uni.uploadFile({
      url: `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`,
      filePath,
      name: 'file',
      header,
      success: (res) => {
        try {
          const payload = JSON.parse(res.data || '{}') as { code?: number; message?: string; data?: HostingUploadAsset }
          if (res.statusCode >= 200 && res.statusCode < 300 && payload.code === 0 && payload.data?.assetId) {
            resolve({
              assetId: String(payload.data.assetId),
              ...(typeof payload.data.url === 'string' && payload.data.url ? { url: payload.data.url } : {}),
              ...(payload.data.sessionId ? { sessionId: payload.data.sessionId } : {})
            })
            return
          }
          reject(new Error(payload.message || '上传失败'))
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      },
      fail: (error) => reject(new Error(error?.errMsg || '上传失败'))
    })
  })
}

export async function downloadHostingAsset(assetId: string): Promise<string> {
  if (!assetId) throw new Error('媒体资产无效')
  return new Promise((resolve, reject) => {
    const token = uni.getStorageSync('token')
    const header: Record<string, string> = {}
    if (typeof token === 'string' && token) header.Authorization = `Bearer ${token}`
    uni.downloadFile({
      url: `${API_BASE_URL}/v1/media-assets/${encodeURIComponent(assetId)}/content`,
      header,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.tempFilePath) {
          resolve(res.tempFilePath)
        } else {
          reject(new Error('私有媒体读取失败'))
        }
      },
      fail: (error) => reject(new Error(error?.errMsg || '私有媒体读取失败'))
    })
  })
}
export const submitStaticParkingApplication = (data: { planId: string; storeId: string; ownerName: string; contactPhone: string; licensePlate: string; vehicleName: string }) =>
  post('/v1/hosting/static-parking/apply', data).then((response) => response.data)

export const submitNewCarApplication = (data: NewCarApplicationPayload) => {
  return post<HostingPurchaseApplication>('/v1/hosting/new-car/apply', data).then((response) => response.data)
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
  getIncomeDetail,
  withdrawIncome,
  getVehicleDetail,
  getPopularModels,
  getModelDetail,
  submitModelBooking,
  getStoreList
}
