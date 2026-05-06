import type {
  AdminTourBatchRecord,
  AdminTourCancellationPolicy,
  AdminTourDetailPayload,
  AdminTourRecord,
  UpdateAdminTourBatchParams,
  UpdateAdminTourProfileParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>

export type TourResourceForm = {
  pricePerPerson: number
  childPrice: number
  minPeople: number
  maxPeople: number
  isHot: boolean
  status: 'active' | 'inactive'
  announcement: string
  tagsText: string
  priceIncludesText: string
  priceExcludesText: string
  bookingNoticesText: string
  cancellationPolicyText: string
}

export type TourBatchForm = {
  departureDate: string
  maxPeople: number
  status: 'recruiting' | 'confirmed' | 'departed' | 'completed' | 'cancelled'
}

export function evaluateTourResourcesLoad(state: { loading: boolean }) {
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

function normalizePositiveInteger(value: unknown, fallback = 1) {
  const valueAsNumber = normalizeNumber(value)
  return Number.isInteger(valueAsNumber) && valueAsNumber >= 1 ? valueAsNumber : fallback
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

function normalizeTourStatus(value: unknown): 'active' | 'inactive' {
  return normalizeString(value) === 'inactive' ? 'inactive' : 'active'
}

function normalizeBatchStatus(value: unknown): TourBatchForm['status'] {
  const normalized = normalizeString(value)
  return ['confirmed', 'departed', 'completed', 'cancelled'].includes(normalized)
    ? normalized as TourBatchForm['status']
    : 'recruiting'
}

function normalizeDateOnly(value: unknown) {
  const normalized = normalizeString(value)
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : ''
}

function normalizeCancellationPolicy(value: unknown): AdminTourCancellationPolicy[] {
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

function parseCancellationPolicyText(value: unknown): AdminTourCancellationPolicy[] {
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

export function normalizeTourResourceFilter(value: unknown) {
  const normalized = normalizeString(value)
  return normalized || undefined
}

export function normalizeTourResourcePayload(value: unknown): AdminTourRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    title: normalizeString(source.title),
    destination: normalizeString(source.destination),
    days: normalizeNumber(source.days),
    minPeople: normalizeNumber(source.minPeople),
    maxPeople: normalizeNumber(source.maxPeople),
    minPrice: normalizeNumber(source.minPrice),
    childPrice: normalizeNumber(source.childPrice),
    isHot: normalizeBoolean(source.isHot),
    status: normalizeString(source.status),
    batchCount: normalizeNumber(source.batchCount),
    activeBatchCount: normalizeNumber(source.activeBatchCount),
    bookingCount: normalizeNumber(source.bookingCount),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeTourBatchPayload(value: unknown): AdminTourBatchRecord {
  const source = isRecord(value) ? value : {}

  return {
    id: normalizeString(source.id),
    tourId: normalizeString(source.tourId),
    departureDate: normalizeDateOnly(source.departureDate),
    status: normalizeBatchStatus(source.status),
    currentPeople: normalizeNumber(source.currentPeople),
    maxPeople: normalizeNumber(source.maxPeople),
    createdAt: normalizeString(source.createdAt),
    updatedAt: normalizeString(source.updatedAt)
  }
}

export function normalizeTourDetailPayload(value: unknown): AdminTourDetailPayload {
  const source = isRecord(value) ? value : {}
  const base = normalizeTourResourcePayload(source)

  return {
    ...base,
    coverImage: normalizeString(source.coverImage),
    images: normalizeStringArray(source.images),
    tags: normalizeStringArray(source.tags),
    pricePerPerson: normalizeNumber(source.pricePerPerson || source.minPrice),
    announcement: normalizeString(source.announcement),
    itinerary: Array.isArray(source.itinerary)
      ? source.itinerary.filter(isRecord).map((item) => ({
          title: normalizeString(item.title),
          content: normalizeString(item.content),
          highlights: normalizeStringArray(item.highlights)
        }))
      : [],
    priceIncludes: normalizeStringArray(source.priceIncludes),
    priceExcludes: normalizeStringArray(source.priceExcludes),
    bookingNotices: normalizeStringArray(source.bookingNotices),
    cancellationPolicy: normalizeCancellationPolicy(source.cancellationPolicy),
    batches: Array.isArray(source.batches)
      ? source.batches.map(normalizeTourBatchPayload).filter((batch) => Boolean(batch.id))
      : []
  }
}

export function normalizeTourResourceListPayload(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeTourResourcePayload).filter((item) => Boolean(item.id))
    : []
}

export function createTourResourceForm(tour: AdminTourDetailPayload | null | undefined): TourResourceForm {
  const detail = tour ? normalizeTourDetailPayload(tour) : null

  return {
    pricePerPerson: detail?.pricePerPerson ?? detail?.minPrice ?? 0,
    childPrice: detail?.childPrice ?? 0,
    minPeople: detail?.minPeople ?? 1,
    maxPeople: detail?.maxPeople ?? 1,
    isHot: detail?.isHot ?? false,
    status: normalizeTourStatus(detail?.status),
    announcement: detail?.announcement ?? '',
    tagsText: detail?.tags.join('\n') ?? '',
    priceIncludesText: detail?.priceIncludes.join('\n') ?? '',
    priceExcludesText: detail?.priceExcludes.join('\n') ?? '',
    bookingNoticesText: detail?.bookingNotices.join('\n') ?? '',
    cancellationPolicyText: detail?.cancellationPolicy.map((item) => `${item.condition}|${item.result}`).join('\n') ?? ''
  }
}

export function createTourBatchForm(batch: AdminTourBatchRecord | null | undefined): TourBatchForm {
  const normalized = batch ? normalizeTourBatchPayload(batch) : null

  return {
    departureDate: normalized?.departureDate ?? '',
    maxPeople: normalized?.maxPeople ?? 1,
    status: normalizeBatchStatus(normalized?.status)
  }
}

export function buildTourProfileUpdatePlan(options: {
  activeTourId: string
  tourId: unknown
  form: TourResourceForm
}) {
  if (options.activeTourId) {
    return { status: 'busy' } as const
  }

  const tourId = normalizeString(options.tourId)
  if (!tourId) {
    return { status: 'invalid', message: 'missing tour id' } as const
  }

  const minPeople = normalizePositiveInteger(options.form.minPeople)
  const maxPeople = normalizePositiveInteger(options.form.maxPeople)
  if (maxPeople < minPeople) {
    return { status: 'invalid', message: 'max people must be greater than or equal to min people' } as const
  }

  const payload: UpdateAdminTourProfileParams = {
    tourId,
    pricePerPerson: Math.max(0, normalizeNumber(options.form.pricePerPerson)),
    childPrice: Math.max(0, normalizeNumber(options.form.childPrice)),
    minPeople,
    maxPeople,
    isHot: Boolean(options.form.isHot),
    status: normalizeTourStatus(options.form.status),
    announcement: normalizeString(options.form.announcement) || null,
    tags: splitTextList(options.form.tagsText),
    priceIncludes: splitTextList(options.form.priceIncludesText),
    priceExcludes: splitTextList(options.form.priceExcludesText),
    bookingNotices: splitTextList(options.form.bookingNoticesText),
    cancellationPolicy: parseCancellationPolicyText(options.form.cancellationPolicyText)
  }

  return {
    status: 'ready',
    tourId,
    payload
  } as const
}

export function buildTourBatchUpdatePlan(options: {
  activeBatchId: string
  batchId: unknown
  currentPeople: unknown
  form: TourBatchForm
}) {
  if (options.activeBatchId) {
    return { status: 'busy' } as const
  }

  const batchId = normalizeString(options.batchId)
  if (!batchId) {
    return { status: 'invalid', message: 'missing batch id' } as const
  }

  const departureDate = normalizeDateOnly(options.form.departureDate)
  if (!departureDate) {
    return { status: 'invalid', message: 'missing departure date' } as const
  }

  const currentPeople = Math.max(0, Math.floor(normalizeNumber(options.currentPeople)))
  const maxPeople = normalizePositiveInteger(options.form.maxPeople)
  if (maxPeople < currentPeople) {
    return { status: 'invalid', message: 'max people cannot be lower than current people' } as const
  }

  const payload: UpdateAdminTourBatchParams = {
    batchId,
    departureDate,
    maxPeople,
    status: normalizeBatchStatus(options.form.status)
  }

  return {
    status: 'ready',
    batchId,
    payload
  } as const
}
