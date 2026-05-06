import type {
  AdminCampsiteCancellationPolicy,
  AdminCampsiteDetailPayload,
  AdminCampsiteFacility,
  AdminCampsiteRecord,
  AdminCampsiteSiteTypeRecord,
  UpdateAdminCampsiteProfileParams,
  UpdateAdminCampsiteSiteTypeParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

export type CampsiteResourceForm = {
  minPrice: number
  isHot: boolean
  status: 'active' | 'inactive'
  announcement: string
  tagsText: string
  featuresText: string
  facilitiesText: string
  checkInNoticesText: string
  cancellationPolicyText: string
}

export type CampsiteSiteTypeForm = {
  price: number
  totalStock: number
  status: 'active' | 'inactive'
}

export function evaluateCampsiteResourcesLoad(state: { loading: boolean }) {
  return {
    status: state.loading ? 'busy' : 'ready'
  } as const
}

function isRecord(value: unknown): value is UnsafeRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : false
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => normalizeString(item)).filter(Boolean)
    : []
}

function splitTextList(value: unknown) {
  const normalized = normalizeString(value)
  return normalized
    ? normalized
        .split(/[\n,，;；]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : []
}

function normalizeStatus(value: unknown): 'active' | 'inactive' {
  return normalizeString(value) === 'inactive' ? 'inactive' : 'active'
}

function normalizeFacilities(value: unknown): AdminCampsiteFacility[] {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => ({
          name: normalizeString(item.name),
          icon: normalizeString(item.icon)
        }))
        .filter((item) => item.name)
    : []
}

function normalizeCancellationPolicy(value: unknown): AdminCampsiteCancellationPolicy[] {
  return Array.isArray(value)
    ? value
        .filter(isRecord)
        .map((item) => ({
          condition: normalizeString(item.condition),
          result: normalizeString(item.result)
        }))
        .filter((item) => item.condition && item.result)
    : []
}

function parseFacilitiesText(value: unknown): AdminCampsiteFacility[] {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, icon] = line.split('|').map((item) => item.trim())
      return { name, icon: icon ?? '' }
    })
    .filter((item) => item.name)
}

function parseCancellationPolicyText(value: unknown): AdminCampsiteCancellationPolicy[] {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [condition, result] = line.split('|').map((item) => item.trim())
      return { condition, result: result ?? '' }
    })
    .filter((item) => item.condition && item.result)
}

export function normalizeCampsiteResourceFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeCampsiteResourcePayload(value: unknown): AdminCampsiteRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    cityId: normalizeString(source.cityId),
    cityName: normalizeString(source.cityName),
    name: normalizeString(source.name),
    type: normalizeString(source.type),
    minPrice: normalizeNumber(source.minPrice),
    isHot: normalizeBoolean(source.isHot),
    address: normalizeString(source.address),
    rating: normalizeNumber(source.rating),
    reviewCount: normalizeNumber(source.reviewCount),
    siteTypeCount: normalizeNumber(source.siteTypeCount),
    totalStock: normalizeNumber(source.totalStock),
    bookingCount: normalizeNumber(source.bookingCount),
    status: normalizeString(source.status)
  }
}

export function normalizeCampsiteSiteTypePayload(value: unknown): AdminCampsiteSiteTypeRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    campsiteId: normalizeString(source.campsiteId),
    name: normalizeString(source.name),
    description: normalizeString(source.description),
    area: normalizeNumber(source.area),
    capacity: normalizeNumber(source.capacity),
    price: normalizeNumber(source.price),
    totalStock: normalizeNumber(source.totalStock),
    sort: normalizeNumber(source.sort),
    status: normalizeString(source.status)
  }
}

export function normalizeCampsiteDetailPayload(value: unknown): AdminCampsiteDetailPayload {
  const source = isRecord(value) ? value : {}
  const base = normalizeCampsiteResourcePayload(source)

  return {
    ...base,
    coverImage: normalizeString(source.coverImage),
    images: normalizeStringArray(source.images),
    tags: normalizeStringArray(source.tags),
    latitude: normalizeNumber(source.latitude),
    longitude: normalizeNumber(source.longitude),
    announcement: normalizeString(source.announcement),
    description: normalizeString(source.description),
    descriptionHtml: normalizeString(source.descriptionHtml),
    features: normalizeStringArray(source.features),
    facilities: normalizeFacilities(source.facilities),
    checkInNotices: normalizeStringArray(source.checkInNotices),
    cancellationPolicy: normalizeCancellationPolicy(source.cancellationPolicy),
    siteTypes: Array.isArray(source.siteTypes)
      ? source.siteTypes.map(normalizeCampsiteSiteTypePayload).filter((siteType) => Boolean(siteType.id))
      : [],
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeCampsiteResourceListPayload(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeCampsiteResourcePayload).filter((item) => Boolean(item.id))
    : []
}

export function createCampsiteResourceForm(campsite: AdminCampsiteDetailPayload | null | undefined): CampsiteResourceForm {
  const detail = campsite ? normalizeCampsiteDetailPayload(campsite) : null

  return {
    minPrice: detail?.minPrice ?? 0,
    isHot: detail?.isHot ?? false,
    status: normalizeStatus(detail?.status),
    announcement: detail?.announcement ?? '',
    tagsText: detail?.tags.join('\n') ?? '',
    featuresText: detail?.features.join('\n') ?? '',
    facilitiesText: detail?.facilities.map((item) => `${item.name}|${item.icon ?? ''}`).join('\n') ?? '',
    checkInNoticesText: detail?.checkInNotices.join('\n') ?? '',
    cancellationPolicyText: detail?.cancellationPolicy.map((item) => `${item.condition}|${item.result}`).join('\n') ?? ''
  }
}

export function createCampsiteSiteTypeForm(siteType: AdminCampsiteSiteTypeRecord | null | undefined): CampsiteSiteTypeForm {
  const normalized = siteType ? normalizeCampsiteSiteTypePayload(siteType) : null

  return {
    price: normalized?.price ?? 0,
    totalStock: normalized?.totalStock ?? 0,
    status: normalizeStatus(normalized?.status)
  }
}

export function buildCampsiteProfileUpdatePlan(options: {
  activeCampsiteId: string
  campsiteId: unknown
  form: CampsiteResourceForm
}) {
  if (options.activeCampsiteId) {
    return { status: 'busy' } as const
  }

  const campsiteId = normalizeString(options.campsiteId)
  if (!campsiteId) {
    return { status: 'invalid', message: 'missing campsite id' } as const
  }

  const payload: UpdateAdminCampsiteProfileParams = {
    campsiteId,
    minPrice: normalizeNumber(options.form.minPrice),
    isHot: Boolean(options.form.isHot),
    status: normalizeStatus(options.form.status),
    announcement: normalizeString(options.form.announcement) || null,
    tags: splitTextList(options.form.tagsText),
    features: splitTextList(options.form.featuresText),
    facilities: parseFacilitiesText(options.form.facilitiesText),
    checkInNotices: splitTextList(options.form.checkInNoticesText),
    cancellationPolicy: parseCancellationPolicyText(options.form.cancellationPolicyText)
  }

  return {
    status: 'ready',
    campsiteId,
    payload
  } as const
}

export function buildCampsiteSiteTypeUpdatePlan(options: {
  activeSiteTypeId: string
  siteTypeId: unknown
  form: CampsiteSiteTypeForm
}) {
  if (options.activeSiteTypeId) {
    return { status: 'busy' } as const
  }

  const siteTypeId = normalizeString(options.siteTypeId)
  if (!siteTypeId) {
    return { status: 'invalid', message: 'missing site type id' } as const
  }

  const payload: UpdateAdminCampsiteSiteTypeParams = {
    siteTypeId,
    price: normalizeNumber(options.form.price),
    totalStock: Math.max(0, Math.floor(normalizeNumber(options.form.totalStock))),
    status: normalizeStatus(options.form.status)
  }

  return {
    status: 'ready',
    siteTypeId,
    payload
  } as const
}
