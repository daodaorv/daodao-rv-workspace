import { get, post } from '../utils/request.ts'
import { API_BASE_URL } from '../config/api.ts'

export type MallListing = {
  id: string
  listingType: 'new_stock' | 'new_preorder' | 'used'
  title: string
  storeId?: string | null
  publicSnapshot: Record<string, unknown>
  media: unknown
  quote?: { amountCents: number; depositCents?: number | null; validUntil?: string | null } | null
}

export const getMallListings = (params: { listingType?: string; storeId?: string; page?: number; pageSize?: number } = {}) =>
  get<{ items: MallListing[]; total: number; page: number; pageSize: number }>('/v1/mall/listings', params).then((response) => response.data)

export const getMallListing = (id: string) => get<MallListing>(`/v1/mall/listings/${encodeURIComponent(id)}`).then((response) => response.data)

export const submitMallLead = (data: { listingId?: string; message?: string }) => post('/v1/mall/leads', data).then((response) => response.data)
export type MallViewingSlot = { id: string; startsAt: string; endsAt: string; capacity: number; remaining: number }
export const getMallViewingSlots = (id: string) => get<{ storeId: string; timezone: string; items: MallViewingSlot[] }>(`/v1/mall/listings/${encodeURIComponent(id)}/viewing-slots`).then(response => response.data)
export const submitViewingAppointment = (data: { listingId:string; leadId?:string; slotId:string; idempotencyKey:string; storeId?:string; contact:Record<string,unknown> }) => post('/v1/mall/viewing-appointments', data).then((response) => response.data)
export const cancelViewingAppointment = (id: string) => post(`/v1/mall/me/viewing-appointments/${encodeURIComponent(id)}/cancel`, {}).then(response => response.data)
export const getMyMallProgress = () => Promise.all([get('/v1/mall/me/leads'), get('/v1/mall/me/viewing-appointments'), get('/v1/mall/me/sell-applications')]).then(([leads, appointments, applications]) => ({ leads: leads.data, appointments: appointments.data, applications: applications.data }))

export const submitSellApplication = (data: { vehicleId?: string; brandModelText?: string; contact: Record<string, unknown>; vehicleInfo: Record<string, unknown>; storeId?: string }) =>
  post<{ id: string }>('/v1/mall/sell-applications', data).then((response) => {
    if (typeof response.data?.id !== 'string' || !response.data.id.trim()) {
      throw new Error('卖车申请响应缺少申请编号')
    }
    return response.data
  })
// 上传走原生通道。失败时不向调用方传递含本地路径、请求地址或服务端正文的原始错误。
export const uploadSellApplicationImage = (id: string, filePath: string, key: string): Promise<{ assetId: string }> => new Promise((resolve, reject) => {
  const fail = () => reject(new Error('图片上传失败'))
  try {
    uni.uploadFile({
      url: `${API_BASE_URL}/v1/mall/sell-applications/${encodeURIComponent(id)}/images`,
      filePath, name: 'file', header: { 'Idempotency-Key': key, Authorization: `Bearer ${uni.getStorageSync('token')}` },
      success: response => {
        try {
          const payload = JSON.parse(response.data || '{}')
          if (response.statusCode !== 200 || payload.code !== 0 || payload.data?.applicationId !== id || typeof payload.data.assetId !== 'string' || !/^\S+$/.test(payload.data.assetId)) return fail()
          resolve({ assetId: payload.data.assetId })
        } catch { fail() }
      },
      fail
    })
  } catch { fail() }
})
