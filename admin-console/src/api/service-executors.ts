import { request } from './http'

export type ServiceExecutorType = 'cleaning' | 'repair' | 'maintenance' | 'inspection'
export type ServiceExecutorSubjectType = 'account' | 'partner'

export interface ServiceExecutorDirectory {
  id: string
  executorNo: string
  name: string
  subjectType: ServiceExecutorSubjectType
  accountId: string | null
  partnerId: string | null
  account?: { id: string; phone: string; nickname: string } | null
  partner?: { id: string; partnerNo: string; name: string } | null
  status: 'active' | 'inactive'
  effectiveFrom: string | null
  effectiveTo: string | null
  remark: string
  serviceTypes: ServiceExecutorType[]
  storeIds: string[]
}

export interface ServiceExecutorInput {
  executorNo: string
  name: string
  subjectType: ServiceExecutorSubjectType
  accountId?: string | null
  partnerId?: string | null
  status: 'active' | 'inactive'
  effectiveFrom?: string | null
  effectiveTo?: string | null
  serviceTypes: ServiceExecutorType[]
  storeIds: string[]
  remark: string
}

export const listServiceExecutors = (params: { keyword?: string; status?: string } = {}) => {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.status) query.set('status', params.status)
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return request<ServiceExecutorDirectory[]>(`/admin/v1/cooperation/service-executors${suffix}`)
}

export const createServiceExecutor = (body: ServiceExecutorInput) =>
  request<ServiceExecutorDirectory>('/admin/v1/cooperation/service-executors', { method: 'POST', body: JSON.stringify(body) })

export const updateServiceExecutor = (id: string, body: ServiceExecutorInput) =>
  request<ServiceExecutorDirectory>(`/admin/v1/cooperation/service-executors/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) })
