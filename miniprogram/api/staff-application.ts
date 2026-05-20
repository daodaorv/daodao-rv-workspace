import { get, post } from '@/utils/request'
import {
  buildStaffApplicationListQuery,
  normalizeStaffApplicationForm,
  validateStaffApplicationSubmit
} from '@/utils/staff-application'

export type StaffApplicationTargetUserType = 'pc_admin' | 'mobile_admin'
export type StaffApplicationStatus = 'pending' | 'approved' | 'rejected'

export interface StaffApplicationForm {
  targetUserType: StaffApplicationTargetUserType
  roleCode: string
  applicantName: string
  applicantPhone: string
  storeId?: string
  identityDocumentNo?: string
  identityDocumentFront?: string
  identityDocumentBack?: string
  businessLicenseImage?: string
  reason: string
}

export interface StaffApplicationListQuery {
  status?: StaffApplicationStatus | 'all'
  page?: number
  pageSize?: number
}

export interface StaffApplicationRecord extends StaffApplicationForm {
  id: string
  applicationNo: string
  accountId: string
  status: StaffApplicationStatus
  reviewRemark?: string | null
  reviewedAt?: string | null
  reviewedById?: string | null
  createdAt: string
  updatedAt?: string
}

export interface StaffApplicationListPayload {
  applications: StaffApplicationRecord[]
  pagination: {
    current: number
    pageSize: number
    total: number
    pages: number
  }
}

export function submitStaffApplication(data: Partial<StaffApplicationForm>) {
  const payload = normalizeStaffApplicationForm(data)
  const validation = validateStaffApplicationSubmit(payload)
  if (!validation.valid) {
    return Promise.reject(new Error(validation.reason))
  }

  return post<StaffApplicationRecord>('/v1/users/staff-applications', payload).then((response) => response.data)
}

export {
  buildStaffApplicationListQuery,
  normalizeStaffApplicationForm,
  validateStaffApplicationSubmit
}

export function getStaffApplications(params?: StaffApplicationListQuery) {
  return get<StaffApplicationListPayload>(`/v1/users/staff-applications${buildStaffApplicationListQuery(params)}`).then(
    (response) => response.data
  )
}
