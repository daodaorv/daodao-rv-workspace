import type {
  AdminCampsiteCancellationPolicy,
  AdminCampsiteDetailPayload,
  AdminCampsiteFacility,
  AdminCampsiteRecord,
  AdminCampsiteSiteCalendarItem,
  AdminCampsiteSiteTypeRecord,
  AddAdminCampsiteImageParams,
  DeleteAdminCampsiteImageParams,
  ReorderAdminCampsiteImagesParams,
  UpdateAdminCampsiteSiteCalendarParams,
  UpdateAdminCampsiteProfileParams,
  UpdateAdminCampsiteSiteTypeParams
} from '@/api/types'

type UnsafeRecord = Record<string, unknown>
type PermissionSet = ReadonlySet<string>

const CAMPSITE_RESOURCE_ACTION_CODE = 'campsite.resources.manage'

export const RESOURCE_SUPPLIER_TYPE_OPTIONS = [
  { value: 'direct', label: '直营供应' },
  { value: 'agency', label: '代理供应' },
  { value: 'partner', label: '合作供应' },
  { value: 'other', label: '其他供应商' }
] as const

export type CampsiteResourceForm = {
  supplierType: string
  supplierName: string
  supplierContactName: string
  supplierContactPhone: string
  supplierProductName: string
  supplierProductCode: string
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

export type CampsiteImageForm = {
  url: string
  sort: number
}

export type CampsiteCalendarEditorForm = {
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

export function normalizeSupplierType(value: unknown) {
  const normalized = normalizeString(value)
  return ['agency', 'partner', 'other'].includes(normalized) ? normalized : 'direct'
}

export function getSupplierSummaryLabel(value: unknown, name: unknown, productName: unknown) {
  const supplierName = normalizeString(name)
  const supplierProductName = normalizeString(productName)
  const typeLabel = RESOURCE_SUPPLIER_TYPE_OPTIONS.find((item) => item.value === normalizeSupplierType(value))?.label ?? '直营供应'
  return [typeLabel, supplierName, supplierProductName].filter(Boolean).join(' / ') || '--'
}

function normalizeNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function parseNumber(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(normalizeString(value))
  return Number.isFinite(parsed) ? parsed : Number.NaN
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

function normalizeCalendarStatus(value: unknown): AdminCampsiteSiteCalendarItem['status'] {
  return normalizeString(value) === 'closed' ? 'closed' : 'available'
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
    supplierType: normalizeSupplierType(source.supplierType),
    supplierName: normalizeString(source.supplierName),
    supplierContactName: normalizeString(source.supplierContactName),
    supplierContactPhone: normalizeString(source.supplierContactPhone),
    supplierProductName: normalizeString(source.supplierProductName),
    supplierProductCode: normalizeString(source.supplierProductCode),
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
    supplierType: normalizeSupplierType(detail?.supplierType),
    supplierName: detail?.supplierName ?? '',
    supplierContactName: detail?.supplierContactName ?? '',
    supplierContactPhone: detail?.supplierContactPhone ?? '',
    supplierProductName: detail?.supplierProductName ?? '',
    supplierProductCode: detail?.supplierProductCode ?? '',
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

export function createCampsiteImageForm(): CampsiteImageForm {
  return {
    url: '',
    sort: 0
  }
}

export function normalizeCampsiteCalendarItemPayload(value: unknown): AdminCampsiteSiteCalendarItem {
  const source = isRecord(value) ? value : {}

  return {
    date: normalizeString(source.date),
    price: normalizeNumber(source.price),
    stock: Math.max(0, Math.floor(normalizeNumber(source.stock))),
    status: normalizeCalendarStatus(source.status),
    remark: normalizeString(source.remark) || undefined
  }
}

export function normalizeCampsiteCalendarItemsPayload(value: unknown) {
  return Array.isArray(value)
    ? value.map(normalizeCampsiteCalendarItemPayload).filter((item) => Boolean(item.date))
    : []
}

export function createCampsiteCalendarEditorForm(items: unknown, fallback?: Partial<CampsiteCalendarEditorForm>): CampsiteCalendarEditorForm {
  const normalizedItems = normalizeCampsiteCalendarItemsPayload(items)

  return {
    startDate: normalizeString(fallback?.startDate),
    endDate: normalizeString(fallback?.endDate),
    rowsText: normalizedItems
      .map((item) => [item.date, item.price, item.stock, item.status, item.remark ?? ''].join('|'))
      .join('\n')
  }
}

function parseCalendarRowsText(value: unknown) {
  return normalizeString(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [date, price, stock, status, remark] = line.split('|').map((item) => item.trim())
      const parsedPrice = parseNumber(price)
      const parsedStock = parseNumber(stock)

      if (!date || !Number.isFinite(parsedPrice) || !Number.isFinite(parsedStock) || parsedStock < 0) {
        return null
      }

      return {
        date,
        price: Math.max(0, parsedPrice),
        stock: Math.max(0, Math.floor(parsedStock)),
        status: normalizeCalendarStatus(status),
        ...(remark ? { remark } : {})
      }
    })
    .filter((item): item is AdminCampsiteSiteCalendarItem => Boolean(item))
}

function normalizeImageList(value: unknown) {
  return Array.isArray(value) ? value.map((item) => normalizeString(item)).filter(Boolean) : []
}

export function buildCampsiteProfileUpdatePlan(options: {
  activeCampsiteId: string
  campsiteId: unknown
  form: CampsiteResourceForm
  permissionSet?: PermissionSet
}) {
  if (options.activeCampsiteId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地资源管理权限')
  if (forbidden) {
    return forbidden
  }

  const campsiteId = normalizeString(options.campsiteId)
  if (!campsiteId) {
    return { status: 'invalid', message: 'missing campsite id' } as const
  }

  const payload: UpdateAdminCampsiteProfileParams = {
    campsiteId,
    supplierType: normalizeSupplierType(options.form.supplierType),
    supplierName: normalizeString(options.form.supplierName) || null,
    supplierContactName: normalizeString(options.form.supplierContactName) || null,
    supplierContactPhone: normalizeString(options.form.supplierContactPhone) || null,
    supplierProductName: normalizeString(options.form.supplierProductName) || null,
    supplierProductCode: normalizeString(options.form.supplierProductCode) || null,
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
  permissionSet?: PermissionSet
}) {
  if (options.activeSiteTypeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地资源管理权限')
  if (forbidden) {
    return forbidden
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

export function buildCampsiteImageAddPlan(options: {
  activeImageKey: string
  campsiteId: unknown
  form: CampsiteImageForm
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地图片管理权限')
  if (forbidden) {
    return forbidden
  }

  const campsiteId = normalizeString(options.campsiteId)
  const url = normalizeString(options.form.url)
  if (!campsiteId) {
    return { status: 'invalid', message: 'missing campsite id' } as const
  }
  if (!url) {
    return { status: 'invalid', message: '请输入图片地址' } as const
  }

  const payload: AddAdminCampsiteImageParams = {
    campsiteId,
    url,
    sort: Math.max(0, Math.floor(normalizeNumber(options.form.sort)))
  }

  return { status: 'ready', campsiteId, payload } as const
}

export function buildCampsiteImageOrderPlan(options: {
  activeImageKey: string
  campsiteId: unknown
  images: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地图片排序权限')
  if (forbidden) {
    return forbidden
  }

  const campsiteId = normalizeString(options.campsiteId)
  const images = normalizeImageList(options.images)
  if (!campsiteId) {
    return { status: 'invalid', message: 'missing campsite id' } as const
  }
  if (images.length === 0) {
    return { status: 'invalid', message: '图片列表不能为空' } as const
  }

  const payload: ReorderAdminCampsiteImagesParams = { campsiteId, images }
  return { status: 'ready', campsiteId, payload } as const
}

export function buildCampsiteImageDeletePlan(options: {
  activeImageKey: string
  campsiteId: unknown
  imageUrl: unknown
  coverImage?: unknown
  permissionSet?: PermissionSet
}) {
  if (options.activeImageKey) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地图片删除权限')
  if (forbidden) {
    return forbidden
  }

  const campsiteId = normalizeString(options.campsiteId)
  const url = normalizeString(options.imageUrl)
  if (!campsiteId) {
    return { status: 'invalid', message: 'missing campsite id' } as const
  }
  if (!url) {
    return { status: 'invalid', message: '请选择要删除的图片' } as const
  }
  if (url === normalizeString(options.coverImage)) {
    return { status: 'invalid', message: '封面图不能直接删除，请先更换封面图' } as const
  }

  const payload: DeleteAdminCampsiteImageParams = { campsiteId, url }
  return { status: 'ready', campsiteId, imageUrl: url, payload } as const
}

export function buildCampsiteCalendarLoadPlan(options: {
  activeCalendarSiteTypeId: string
  siteTypeId: unknown
  form: Pick<CampsiteCalendarEditorForm, 'startDate' | 'endDate'>
  permissionSet?: PermissionSet
}) {
  if (options.activeCalendarSiteTypeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地日历价查看权限')
  if (forbidden) {
    return forbidden
  }

  const siteTypeId = normalizeString(options.siteTypeId)
  if (!siteTypeId) {
    return { status: 'invalid', message: 'missing site type id' } as const
  }

  return {
    status: 'ready',
    siteTypeId,
    payload: {
      siteTypeId,
      startDate: normalizeString(options.form.startDate) || undefined,
      endDate: normalizeString(options.form.endDate) || undefined
    }
  } as const
}

export function buildCampsiteCalendarSavePlan(options: {
  activeCalendarSiteTypeId: string
  siteTypeId: unknown
  form: CampsiteCalendarEditorForm
  permissionSet?: PermissionSet
}) {
  if (options.activeCalendarSiteTypeId) {
    return { status: 'busy' } as const
  }

  const forbidden = checkActionPermission(options.permissionSet, CAMPSITE_RESOURCE_ACTION_CODE, '暂无营地日历价库存维护权限')
  if (forbidden) {
    return forbidden
  }

  const siteTypeId = normalizeString(options.siteTypeId)
  const items = parseCalendarRowsText(options.form.rowsText)
  if (!siteTypeId) {
    return { status: 'invalid', message: 'missing site type id' } as const
  }
  if (items.length === 0) {
    return { status: 'invalid', message: '请填写日历价库存行' } as const
  }

  const payload: UpdateAdminCampsiteSiteCalendarParams = { siteTypeId, items }
  return { status: 'ready', siteTypeId, payload } as const
}
