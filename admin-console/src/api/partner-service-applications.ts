import { API_BASE_URL } from './http'
import { encodeOptionalQuery } from './params'
import type { ApiResponse } from './types/shared'
import type { BookingDisplay, VehicleDisposition } from '@/modules/cooperation/partner-service-display'

export type PartnerApplication = BookingDisplay & {
  id: string
  serviceNo: string
  externalOrderNo: string
  storeId: string
  storeName?: string
}

export type PartnerApplicationPage = {
  items: PartnerApplication[]
  total: number
}

export type PartnerApplicationOptions = {
  stores: Array<{ id: string; name: string }>
  vehicles: Array<{ id: string; name: string; licensePlate: string }>
}

export type PartnerApplicationForm = {
  storeId: string
  externalOrderNo: string
  vehicleCase: 'in_library' | 'outside_library'
  vehicleId: string
  licensePlate: string
  disposition: VehicleDisposition | ''
  services: Array<'handover' | 'parking'>
  startDate: string
  endDate: string
  contactName: string
  contactPhone: string
}

export function partnerApplicationInput(form: PartnerApplicationForm, requestId: string) {
  const { storeId, externalOrderNo, vehicleCase, vehicleId, licensePlate, disposition,
    services, startDate, endDate, contactName, contactPhone } = form
  if (!storeId || !externalOrderNo.trim() || !services.length || !startDate || !endDate || endDate < startDate) {
    throw new Error('请填写合作商订单号、执行门店、租赁起止日期和服务项目')
  }
  if (!contactName.trim() || !/^1[3-9]\d{9}$/.test(contactPhone)) {
    throw new Error('请填写租客姓名和有效手机号')
  }
  if (vehicleCase === 'in_library' && !vehicleId) throw new Error('请选择执行门店的库内车辆')
  if (vehicleCase === 'outside_library' && (!/^[\p{L}\p{N}-]{2,30}$/u.test(licensePlate.trim()) || !disposition)) {
    throw new Error('请填写有效的执行车辆牌照并选择处置方式')
  }
  return {
    requestId, storeId, externalOrderNo: externalOrderNo.trim(), services,
    expectedStartAt: startDate + 'T00:00:00+08:00',
    expectedEndAt: endDate + 'T00:00:00+08:00',
    contactName: contactName.trim(), contactPhone,
    ...(vehicleCase === 'in_library' ? { vehicleId } : { licensePlate: licensePlate.trim(), disposition }),
  }
}

export class PartnerSessionExpired extends Error {}

export async function requestPartner<T>(path: string, token: string, body?: object): Promise<T> {
  const headers = new Headers()
  if (token) headers.set('authorization', 'Bearer ' + token)
  if (body) headers.set('content-type', 'application/json')
  const response = await fetch(API_BASE_URL + path, { headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined })
  if (token && response.status === 401) throw new PartnerSessionExpired('登录状态已失效，请重新登录')
  const result = await response.json() as ApiResponse<T>
  if (token && response.status === 403 && path.startsWith('/v1/handoff-services/partner/')) throw new PartnerSessionExpired(result.message || '合作方授权已变更，请重新登录')
  if (!response.ok || result.code !== 0) throw new Error(result.message || '合作商服务申请请求失败')
  return result.data
}

const base = '/v1/cooperation/partner-applications'

export async function loginPartner(phone: string, password: string) {
  const { accessToken: token } = await requestPartner<{ accessToken: string }>('/v1/cooperation/partner-portal/login', '', { phone, password })
  const [page, options] = await Promise.all([listPartnerApplications(token, { page: '1' }), getPartnerApplicationOptions(token)])
  return { token, page, options }
}

export function listPartnerApplications(token: string, query: Record<string, string>) {
  return requestPartner<PartnerApplicationPage>(base + '?' + encodeOptionalQuery(query), token)
}

export function getPartnerApplicationOptions(token: string, query: Record<string, string> = {}) {
  return requestPartner<PartnerApplicationOptions>(base + '/options?' + encodeOptionalQuery(query), token)
}

export function getPartnerApplication(token: string, id: string) {
  return requestPartner<PartnerApplication>(base + '/' + encodeURIComponent(id), token)
}

export function submitPartnerApplication(token: string, body: ReturnType<typeof partnerApplicationInput>) {
  return requestPartner<{ id: string; serviceNo: string }>(base, token, body)
}
