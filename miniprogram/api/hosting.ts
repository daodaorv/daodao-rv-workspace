import { get, post, request } from '@/utils/request'
import { API_BASE_URL } from '@/config/api'
import { NEXT_API_BASE_URL } from '@/config/api'
import { nextApiGet, nextApiPost } from '@/utils/next-api-routing'
import { normalizeNextStaticParkingApplications, normalizeNextStaticParkingPlans } from '@/utils/static-parking-next-adapter'
import { normalizeVehicleType } from '@/types/vehicle-types'
import { buildNextHostingStructuredApplicationPayload, normalizeNextHostingApplication, normalizeNextHostingVehicle } from '@/utils/hosting-next-adapter'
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
  if (NEXT_API_BASE_URL) {
    return { sessionId: `next-hosting-${purpose}`, expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(), status: 'active' }
  }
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

    const uploadUrl = NEXT_API_BASE_URL
      ? `${NEXT_API_BASE_URL}/api/v1/hosting/media`
      : `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`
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
      url: NEXT_API_BASE_URL
        ? `${NEXT_API_BASE_URL}/api/v1/hosting/media/${encodeURIComponent(assetId)}`
        : `${API_BASE_URL}/v1/media-assets/${encodeURIComponent(assetId)}/content`,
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
  id: string; plan: StaticParkingPlan; months: number; totalFee: number
  status: string; paymentStatus: string; licensePlate: string | null
  store: { name: string } | null; vehicle: { id: string } | null; endAt: string | null
}
export type StaticParkingRenewal = { id: string; months: number; amount: number; status: string }
export type StaticParkingRenewalResult = StaticParkingRenewal | {
  renewal: StaticParkingRenewal; paymentNo: string; paymentParams: Record<string, unknown> | null
}

export const getStaticParkingPlans = () =>
  (NEXT_API_BASE_URL
    ? nextApiGet<{ plans: Array<Record<string, unknown>> }>('/v1/hosting/static-parking/plans').then(response => normalizeNextStaticParkingPlans(response.data?.plans))
    : get<{ plans: StaticParkingPlan[] }>('/v1/hosting/static-parking/plans').then(response => response.data?.plans ?? []))

export type StaticParkingApplicationsPage = {
  applications: StaticParkingApplication[]
  pagination: { current: number; pageSize: number; total: number; pages: number }
}

export const getStaticParkingApplications = (page = 1) =>
  (NEXT_API_BASE_URL
    ? nextApiGet<{ applications: Array<Record<string, unknown>> }>('/v1/hosting/static-parking/applications', { page, pageSize: 20 }).then(response => normalizeNextStaticParkingApplications(response.data?.applications))
    : get<StaticParkingApplicationsPage>('/v1/hosting/static-parking/applications', { page, pageSize: 20 }).then(response => response.data))

export type StaticParkingRenewalQuote = {
  applicationId: string
  startDate: string
  endDate: string
  amountSnapshot: number
  status: 'quote'
  paymentStatus: 'unpaid'
}
export type StaticParkingRenewalIntent = StaticParkingRenewalQuote & { id: string; status: 'created'; paymentStatus: 'unpaid' }

/** 新后端续费金额校验；仅返回意向报价，不创建支付或扣款记录。 */
export const getNextStaticParkingRenewalQuote = (
  applicationId: string,
  endDate: string,
  amountSnapshot: number
) => nextApiPost<StaticParkingRenewalQuote>(
  `/v1/hosting/static-parking/applications/${encodeURIComponent(applicationId)}/renewal-quote`,
  { endDate, amountSnapshot }
).then(response => response.data)

export const createNextStaticParkingRenewalIntent = (
  applicationId: string,
  endDate: string,
  amountSnapshot: number,
  idempotencyKey: string
) => nextApiPost<StaticParkingRenewalIntent>(
  `/v1/hosting/static-parking/applications/${encodeURIComponent(applicationId)}/renewal-intent`,
  { endDate, amountSnapshot },
  { 'idempotency-key': idempotencyKey }
).then(response => response.data)

/** 新后端结构化托管申请读取；媒体上传迁移完成前不自动替换旧车申请提交入口。 */
export const getNextHostingApplications = () => nextApiGet<unknown[]>('/v1/hosting/applications').then(response =>
  Array.isArray(response.data) ? response.data.map(normalizeNextHostingApplication) : [])

export const getNextHostingApplication = (applicationId: string) => nextApiGet<unknown>(
  `/v1/hosting/applications/${encodeURIComponent(applicationId)}`
).then(response => normalizeNextHostingApplication(response.data))

export const getNextHostingApplicationVehicles = (applicationId: string) => nextApiGet<unknown[]>(
  `/v1/hosting/applications/${encodeURIComponent(applicationId)}/vehicles`
).then(response => Array.isArray(response.data) ? response.data.map(normalizeNextHostingVehicle) : [])

export const createNextStructuredHostingApplication = (input: Parameters<typeof buildNextHostingStructuredApplicationPayload>[0]) =>
  nextApiPost<unknown>('/v1/hosting/applications/structured', buildNextHostingStructuredApplicationPayload(input))
    .then(response => normalizeNextHostingApplication(response.data))

export function getStaticParkingRenewalOptions(application: Pick<StaticParkingApplication, 'plan'>, plans: StaticParkingPlan[]) {
  return plans.filter(plan =>
    plan.parkingType === application.plan.parkingType &&
    normalizeVehicleType(plan.vehicleType) === normalizeVehicleType(application.plan.vehicleType) &&
    (plan.months === 1 || plan.months === 3 || plan.months === 12) &&
    Number.isSafeInteger(plan.packageFee) && plan.packageFee > 0
  ).sort((a, b) => a.months - b.months)
}

export const renewStaticParking = (
  applicationId: string, months: StaticParkingMonths, method: StaticParkingPaymentMethod,
  confirmedAmount: number, idempotencyKey: string, authCode?: string
) => request<StaticParkingRenewalResult>({
  url: `/v1/hosting/static-parking/${encodeURIComponent(applicationId)}/renew`,
  method: 'POST',
  header: { 'idempotency-key': idempotencyKey },
  data: { months, method, confirmedAmount, ...(authCode ? { authCode } : {}) }
}).then(response => response.data)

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
  getStaticParkingPlans,
  getStaticParkingApplications,
  getNextHostingApplications,
  getNextHostingApplication,
  getNextHostingApplicationVehicles,
  createNextStructuredHostingApplication,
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
