import { get, post, request } from '@/utils/request'
import { API_BASE_URL } from '@/config/api'

import { normalizeVehicleType } from '@/types/vehicle-types'

import {
  buildHostingWithdrawPayload,
  normalizeHostingIncomeDetailPayload,
  normalizeHostingIncomeSummary,
  normalizeHostingStore,
  normalizeHostingVehicleDetail,
  normalizeHostingVehicleSummary
} from '@/utils/hosting'
import type {
  HostingOwnerPlan,
  HostingApplicationProgress,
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
  return get<Record<string, unknown>>('/v1/hosting/income').then((response) => normalizeHostingIncomeSummary(response.data ?? {}))
}

export const getHostingVehicles = () => {
  return get('/v1/hosting/vehicles').then((response) =>
    Array.isArray(response.data) ? response.data.map((item) => normalizeHostingVehicleSummary(item ?? {})) : []
  )
}

export const getHostingOwnerPlans = () =>
  get<HostingOwnerPlan[]>('/v1/hosting/old-car/plans').then(response => response.data)

export const getHostingApplicationProgress = () =>
  get<HostingApplicationProgress>('/v1/hosting/applications/progress').then(response => response.data)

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

    const uploadUrl = `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`
    uni.uploadFile({
      url: uploadUrl,
      filePath,
      name: 'file',
      header,
      success: (res) => {
        try {
          const payload = JSON.parse(res.data || '{}') as { code?: number; message?: string; data?: HostingUploadAsset }
          if (res.statusCode >= 200 && res.statusCode < 300 && (payload.code === 0 || payload.code === 200) && payload.data?.assetId) {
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
export type StaticParkingMonths = 1 | 3 | 12
export type StaticParkingPaymentMethod = 'balance' | 'wechat' | 'alipay'
export type StaticParkingPlan = {
  id: string; name: string; parkingType: string; vehicleType: string
  months: number; packageFee: number; benefits: string[]
}
export type StaticParkingApplication = {
  id: string; updatedAt: string; storeId: string | null; ownerName: string | null
  contactPhone: string | null; vehicleName: string | null; refundStatus: string
  plan: StaticParkingPlan; months: number; totalFee: number
  feeSnapshot?: { packageFee: number; items: { feeId: string; name: string; amountCents: number }[] } | null
  status: string; paymentStatus: string; licensePlate: string | null
  store: { name: string } | null; vehicle: { id: string } | null; endAt: string | null
}
export type StaticParkingRenewal = { id: string; months: number; amount: number; status: string }
export type StaticParkingRenewalResult = StaticParkingRenewal | {
  renewal: StaticParkingRenewal; paymentNo: string; paymentParams: Record<string, unknown> | null
}

export const getStaticParkingPlans = () =>
  get<{ plans: StaticParkingPlan[] }>('/v1/hosting/static-parking/plans').then(response => response.data?.plans ?? [])

export type StaticParkingApplicationsPage = {
  applications: StaticParkingApplication[]
  pagination: { current: number; pageSize: number; total: number; pages: number }
}

export const getStaticParkingApplications = (page = 1) =>
  get<StaticParkingApplicationsPage>('/v1/hosting/static-parking/applications', { page, pageSize: 20 }).then(response => response.data)

export function getStaticParkingRenewalOptions(application: Pick<StaticParkingApplication, 'plan'>, plans: StaticParkingPlan[]) {
  return plans.filter(plan =>
    plan.parkingType === application.plan.parkingType &&
    normalizeVehicleType(plan.vehicleType) === normalizeVehicleType(application.plan.vehicleType) &&
    (plan.months === 1 || plan.months === 3 || plan.months === 12) &&
    Number.isSafeInteger(plan.packageFee) && plan.packageFee > 0
  ).sort((a, b) => a.months - b.months)
}

export interface StaticParkingAddon {
  description?: string
  descriptionContent?: unknown
  id: string
  version: number
  name: string
  priceCents: number
}

export const getStaticParkingAddons = () =>
  get<{ items: StaticParkingAddon[] }>('/v1/hosting/static-parking/addons').then(response => response.data.items)

export const renewStaticParking = (
  applicationId: string, months: StaticParkingMonths, method: StaticParkingPaymentMethod,
  confirmedAmount: number, idempotencyKey: string, authCode?: string, paymentPassword?: string,
  feeSelections: { feeId: string; version: number }[] = []
) => request<StaticParkingRenewalResult>({
  url: `/v1/hosting/static-parking/${encodeURIComponent(applicationId)}/renew`,
  method: 'POST',
  header: { 'idempotency-key': idempotencyKey },
  data: { months, method, confirmedAmount, ...(feeSelections.length ? { feeSelections } : {}), ...(authCode ? { authCode } : {}), ...(paymentPassword ? { paymentPassword } : {}) }
}).then(response => response.data)

export const submitNewCarApplication = (data: NewCarApplicationPayload) => {
  return post<HostingPurchaseApplication>('/v1/hosting/new-car/apply', data).then((response) => response.data)
}

export const getIncomeDetail = (params: IncomeDetailParams): Promise<HostingIncomeDetailPayload> => {
  return get<Record<string, unknown>>('/v1/hosting/income/detail', params).then((response) =>
    normalizeHostingIncomeDetailPayload(response.data ?? {})
  )
}

export const withdrawIncome = (data: WithdrawData): Promise<HostingWithdrawResult> => {
  return post<HostingWithdrawResult>('/v1/hosting/withdraw', buildHostingWithdrawPayload(data)).then(
    (response) => response.data
  )
}

export const getVehicleDetail = (id: number | string) => {
  return get<Record<string, unknown>>(`/v1/hosting/vehicles/${id}`).then((response) => normalizeHostingVehicleDetail(response.data ?? {}))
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
    Array.isArray(response.data) ? response.data.map((item) => normalizeHostingStore({ ...item })) : []
  )
}

export default {
  getHostingIncome,
  getHostingVehicles,
  submitOldCarApplication,
  getStaticParkingPlans,
  getStaticParkingApplications,
  renewStaticParking,
  submitNewCarApplication,
  getIncomeDetail,
  withdrawIncome,
  getVehicleDetail,
  getPopularModels,
  getModelDetail,
  submitModelBooking,
  getStoreList
}
