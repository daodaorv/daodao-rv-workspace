import type {
  AddAdminTourImageParams,
  AdminTourBatchCalendarItem,
  AdminTourBatchRecord,
  AdminTourCancellationPolicy,
  AdminTourDetailPayload,
  AdminTourRecord,
  DeleteAdminTourImageParams,
  ReorderAdminTourImagesParams,
  UpdateAdminTourBatchParams,
  UpdateAdminTourBatchCalendarParams,
  UpdateAdminTourProfileParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>
type PermissionSet = ReadonlySet<string>

const TOUR_RESOURCE_ACTION_CODE = 'tour.resources.manage'

export const TOUR_SUPPLIER_TYPE_OPTIONS = [
  { value: 'direct', label: '直营供应' },
  { value: 'agency', label: '代理供应' },
  { value: 'partner', label: '合作供应' },
  { value: 'other', label: '其他供应商' }
] as const

export type TourResourceForm = {
  supplierType: string
  supplierName: string
  supplierContactName: string
  supplierContactPhone: string
  supplierProductName: string
  supplierProductCode: string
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

export type TourImageForm = {
  url: string
  sort: number
}

export type TourCalendarEditorForm = {
  startDate: string
  endDate: string
  rowsText: string
}

function buildForbiddenAction(actionCode: string, message: string) {
  return {
    status: 'forbidden',
    actionCode,
    message
  } as const
}

function checkActionPermission(permissionSet: PermissionSet | undefined, actionCode: string, message: string) {
  return permissionSet && !permissionSet.has(actionCode) ? buildForbiddenAction(actionCode, message) : null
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

export function normalizeSupplierType(value: unknown) {
  const normalized = normalizeString(value)
  return ['agency', 'partner', 'other'].includes(normalized) ? normalized : 'direct'
}

export function getSupplierSummaryLabel(value: unknown, name: unknown, productName: unknown) {
  const supplierName = normalizeString(name)
  const supplierProductName = normalizeString(productName)
  const typeLabel = TOUR_SUPPLIER_TYPE_OPTIONS.find((item) => item.value === normalizeSupplierType(value))?.label ?? '直营供应'
  return [typeLabel, supplierName, supplierProductName].filter(Boolean).join(' / ') || '--'
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function parseNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(normalizeString(value))
  return Number.isFinite(parsed) ? parsed : Number.NaN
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

function normalizeCalendarStatus(value: unknown): AdminTourBatchCalendarItem['status'] {
  return normalizeString(value) === 'closed' ? 'closed' : 'available'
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
    supplierType: normalizeSupplierType(source.supplierType),
    supplierName: normalizeString(source.supplierName),
    supplierContactName: normalizeString(source.supplierContactName),
    supplierContactPhone: normalizeString(source.supplierContactPhone),
    supplierProductName: normalizeString(source.supplierProductName),
    supplierProductCode: normalizeString(source.supplierProductCode),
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
    supplierType: normalizeSupplierType(detail?.supplierType),
    supplierName: detail?.supplierName ?? '',
    supplierContactName: detail?.supplierContactName ?? '',
    supplierContactPhone: detail?.supplierContactPhone ?? '',
    supplierProductName: detail?.supplierProductName ?? '',
    supplierProductCode: detail?.supplierProductCode ?? '',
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

export function createTourImageForm(): TourImageForm {
  return {
    url: '',
    sort: 0
  }
}

export function normalizeTourCalendarItemPayload(value: unknown): AdminTourBatchCalendarItem {
  const source = isRecord(value) ? value : {}

  return {
    date: normalizeString(source.date),
    adultPrice: normalizeNumber(source.adultPrice),
    childPrice: normalizeNumber(source.childPrice),
    stock: Math.max(0, Math.floor(normalizeNumber(source.stock))),
    status: normalizeCalendarStatus(source.status),
    remark: normalizeString(source.remark) || undefined
  }
}

export function normalizeTourCalendarItemsPayload(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeTourCalendarItemPayload).filter((item) => Boolean(item.date))
    : []
}

export function createTourCalendarEditorForm(items: unknown, fallback?: Partial<TourCalendarEditorForm>): TourCalendarEditorForm {
  const normalizedItems = normalizeTourCalendarItemsPayload(items)

  return {
    startDate: normalizeString(fallback?.startDate),
    endDate: normalizeString(fallback?.endDate),
    rowsText: normalizedItems
      .map((item) => [item.date, item.adultPrice, item.childPrice, item.stock, item.status, item.remark ?? ''].join('|'))
      .join('\n')
  }
}

function parseCalendarRowsText(value: unknown) {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [date, adultPrice, childPrice, stock, status, remark] = line.split('|').map((item) => item.trim())
      const parsedAdultPrice = parseNumber(adultPrice)
      const parsedChildPrice = parseNumber(childPrice)
      const parsedStock = parseNumber(stock)

      if (!date || !Number.isFinite(parsedAdultPrice) || !Number.isFinite(parsedChildPrice) || !Number.isFinite(parsedStock) || parsedStock < 0) {
        return null
      }

      return {
        date,
        adultPrice: Math.max(0, parsedAdultPrice),
        childPrice: Math.max(0, parsedChildPrice),
        stock: Math.max(0, Math.floor(parsedStock)),
        status: normalizeCalendarStatus(status),
        ...(remark ? { remark } : {})
      }
    })
    .filter((item): item is AdminTourBatchCalendarItem => Boolean(item))
}

function normalizeImageList(value: unknown) {
  return Array.isArray(value) ? value.map((item) => normalizeString(item)).filter(Boolean) : []
}

export function buildTourProfileUpdatePlan(options: {
  activeTourId: string
  tourId: unknown
  form: TourResourceForm
  permissionSet?: PermissionSet
}) {
  if (options.activeTourId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游资源管理权限')
  if (forbidden) {
    return forbidden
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
    supplierType: normalizeSupplierType(options.form.supplierType),
    supplierName: normalizeString(options.form.supplierName) || null,
    supplierContactName: normalizeString(options.form.supplierContactName) || null,
    supplierContactPhone: normalizeString(options.form.supplierContactPhone) || null,
    supplierProductName: normalizeString(options.form.supplierProductName) || null,
    supplierProductCode: normalizeString(options.form.supplierProductCode) || null,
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
  permissionSet?: PermissionSet
}) {
  if (options.activeBatchId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游资源管理权限')
  if (forbidden) {
    return forbidden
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

export function buildTourImageAddPlan(options: {
  activeImageKey: string
  tourId: unknown
  form: TourImageForm
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游图片管理权限')
  if (forbidden) {
    return forbidden
  }

  const tourId = normalizeString(options.tourId)
  const url = normalizeString(options.form.url)
  if (!tourId) {
    return { status: 'invalid', message: 'missing tour id' } as const
  }
  if (!url) {
    return { status: 'invalid', message: '请输入图片地址' } as const
  }

  const payload: AddAdminTourImageParams = {
    tourId,
    url,
    sort: Math.max(0, Math.floor(normalizeNumber(options.form.sort)))
  }

  return { status: 'ready', tourId, payload } as const
}

export function buildTourImageOrderPlan(options: {
  activeImageKey: string
  tourId: unknown
  images: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游图片排序权限')
  if (forbidden) {
    return forbidden
  }

  const tourId = normalizeString(options.tourId)
  const images = normalizeImageList(options.images)
  if (!tourId) {
    return { status: 'invalid', message: 'missing tour id' } as const
  }
  if (images.length === 0) {
    return { status: 'invalid', message: '图片列表不能为空' } as const
  }

  const payload: ReorderAdminTourImagesParams = { tourId, images }
  return { status: 'ready', tourId, payload } as const
}

export function buildTourImageDeletePlan(options: {
  activeImageKey: string
  tourId: unknown
  imageUrl: unknown
  coverImage?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游图片删除权限')
  if (forbidden) {
    return forbidden
  }

  const tourId = normalizeString(options.tourId)
  const url = normalizeString(options.imageUrl)
  if (!tourId) {
    return { status: 'invalid', message: 'missing tour id' } as const
  }
  if (!url) {
    return { status: 'invalid', message: '请选择要删除的图片' } as const
  }
  if (url === normalizeString(options.coverImage)) {
    return { status: 'invalid', message: '封面图不能直接删除，请先更换封面图' } as const
  }

  const payload: DeleteAdminTourImageParams = { tourId, url }
  return { status: 'ready', tourId, imageUrl: url, payload } as const
}

export function buildTourCalendarLoadPlan(options: {
  activeCalendarBatchId: string
  batchId: unknown
  form: Pick<TourCalendarEditorForm, 'startDate' | 'endDate'>
  permissionSet?: PermissionSet
}) {
  if (options.activeCalendarBatchId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游日历价查看权限')
  if (forbidden) {
    return forbidden
  }

  const batchId = normalizeString(options.batchId)
  if (!batchId) {
    return { status: 'invalid', message: 'missing batch id' } as const
  }

  return {
    status: 'ready',
    batchId,
    payload: {
      batchId,
      startDate: normalizeString(options.form.startDate) || undefined,
      endDate: normalizeString(options.form.endDate) || undefined
    }
  } as const
}

export function buildTourCalendarSavePlan(options: {
  activeCalendarBatchId: string
  batchId: unknown
  currentPeople: number
  form: TourCalendarEditorForm
  permissionSet?: PermissionSet
}) {
  if (options.activeCalendarBatchId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, TOUR_RESOURCE_ACTION_CODE, '暂无旅游日历价库存维护权限')
  if (forbidden) {
    return forbidden
  }

  const batchId = normalizeString(options.batchId)
  const items = parseCalendarRowsText(options.form.rowsText)
  if (!batchId) {
    return { status: 'invalid', message: 'missing batch id' } as const
  }
  if (items.length === 0) {
    return { status: 'invalid', message: '请填写日历价库存行' } as const
  }
  if (items.some((item) => item.stock < options.currentPeople)) {
    return { status: 'invalid', message: '库存不能低于当前已报名人数' } as const
  }

  const payload: UpdateAdminTourBatchCalendarParams = { batchId, items }
  return { status: 'ready', batchId, payload } as const
}
