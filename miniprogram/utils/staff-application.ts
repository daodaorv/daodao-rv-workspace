export interface StaffApplicationFormInput {
  targetUserType?: string
  roleCode?: string
  applicantName?: string
  applicantPhone?: string
  storeId?: string
  identityDocumentNo?: string
  identityDocumentFront?: string
  identityDocumentBack?: string
  businessLicenseImage?: string
  reason?: string
}

export interface StaffApplicationListQueryInput {
  status?: string
  page?: number
  pageSize?: number
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function positiveInteger(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

function keepOptionalString(target: Record<string, string>, key: string, value: unknown) {
  const normalized = text(value)
  if (normalized) {
    target[key] = normalized
  }
}

export function buildStaffApplicationListQuery(params?: StaffApplicationListQueryInput) {
  const query = new URLSearchParams()
  const status = text(params?.status)
  const page = positiveInteger(params?.page)
  const pageSize = positiveInteger(params?.pageSize)

  if (status && status !== 'all') {
    query.set('status', status)
  }
  if (page) {
    query.set('page', String(page))
  }
  if (pageSize) {
    query.set('pageSize', String(pageSize))
  }

  const queryString = query.toString()
  return queryString ? `?${queryString}` : ''
}

export function normalizeStaffApplicationForm(input: StaffApplicationFormInput) {
  const payload: Record<string, string> = {
    targetUserType: text(input.targetUserType),
    roleCode: text(input.roleCode),
    applicantName: text(input.applicantName),
    applicantPhone: text(input.applicantPhone),
    reason: text(input.reason)
  }

  keepOptionalString(payload, 'storeId', input.storeId)
  keepOptionalString(payload, 'identityDocumentNo', input.identityDocumentNo)
  keepOptionalString(payload, 'identityDocumentFront', input.identityDocumentFront)
  keepOptionalString(payload, 'identityDocumentBack', input.identityDocumentBack)
  keepOptionalString(payload, 'businessLicenseImage', input.businessLicenseImage)

  return payload
}

export function validateStaffApplicationSubmit(input: StaffApplicationFormInput) {
  if (!text(input.targetUserType)) {
    return { valid: false as const, reason: 'missing_target' as const }
  }
  if (!text(input.roleCode)) {
    return { valid: false as const, reason: 'missing_role' as const }
  }
  if (!text(input.applicantName)) {
    return { valid: false as const, reason: 'missing_name' as const }
  }
  if (!text(input.applicantPhone)) {
    return { valid: false as const, reason: 'missing_phone' as const }
  }
  if (!text(input.reason)) {
    return { valid: false as const, reason: 'missing_reason' as const }
  }
  return { valid: true as const }
}
