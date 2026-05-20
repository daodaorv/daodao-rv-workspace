import type {
  HostingIncomeDetailPayload,
  HostingIncomeRecord,
  HostingIncomeSummary,
  HostingStoreOption,
  HostingWithdrawForm,
  HostingWithdrawRecord,
  HostingVehicleDetail,
  HostingVehicleSummary,
  HostingModelDetail,
  HostingModelIncomeInfo,
  HostingModelSpecs,
  HostingModelSummary,
  ModelBookingPayload,
  NewCarApplicationPayload,
  OldCarApplicationData,
  SelfUseApplicationData,
  SelfUseApplicationForm,
  WithdrawData,
  PurchaseMethod
} from '../types/hosting'
import { resolveVehicleImageUrl } from './image-url.ts'

type LooseRecord = Record<string, unknown>

const HOSTING_PHONE_PATTERN = /^1[3-9]\d{9}$/

const emptySpecs: HostingModelSpecs = {
  seats: 0,
  beds: 0,
  transmission: '',
  length: 0,
  width: 0,
  height: 0,
  weight: 0,
  fuelType: '',
  displacement: ''
}

const emptyIncomeInfo: HostingModelIncomeInfo = {
  minMonthlyIncome: 0,
  profitShare: 0,
  estimatedYearlyIncome: 0,
  subsidyPolicy: '',
  insurance: ''
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function coerceString(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  return trimString(value)
}

function trimOptionalString(value: unknown) {
  const trimmed = trimString(value)
  return trimmed ? trimmed : undefined
}

function pickStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : []
}

function pickNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function pickLooseRecord(value: unknown): LooseRecord {
  return value && typeof value === 'object' ? (value as LooseRecord) : {}
}

function pickBoolean(value: unknown) {
  return value === true
}

function resolveHostingVehicleImage(url: unknown) {
  return resolveVehicleImageUrl(trimString(url))
}

function composeVehicleName(input: LooseRecord) {
  const name = trimString(input.name)
  if (name) {
    return name
  }

  const brand = trimString(input.brand)
  const model = trimString(input.model)
  return [brand, model].filter(Boolean).join(' ').trim()
}

function normalizeVehicleStatus(input: unknown) {
  const status = trimString(input)

  if (['maintenance', 'maintaining'].includes(status)) {
    return {
      status: 'maintenance',
      statusText: '\u7ef4\u62a4\u4e2d'
    }
  }

  if (['idle', 'available'].includes(status)) {
    return {
      status: 'idle',
      statusText: '\u7a7a\u95f2\u4e2d'
    }
  }

  if (['operating', 'renting', 'ready', 'in_use'].includes(status)) {
    return {
      status: 'renting',
      statusText: '\u8fd0\u8425\u4e2d'
    }
  }

  return {
    status: 'idle',
    statusText: '\u7a7a\u95f2\u4e2d'
  }
}

function buildDateTimeWithTimezone(date: string, time: string) {
  const normalizedDate = trimString(date)
  const normalizedTime = trimString(time)

  if (!normalizedDate || !normalizedTime) {
    return ''
  }

  return `${normalizedDate}T${normalizedTime}:00+08:00`
}

function pickPurchaseMethod(value: unknown): PurchaseMethod | undefined {
  return value === 'full' || value === 'loan' ? value : undefined
}

export function validateHostingPhone(phone: string) {
  return HOSTING_PHONE_PATTERN.test(trimString(phone))
}

export function buildOldCarApplicationPayload(input: {
  licenseImage?: unknown
  photos?: unknown
  ownerName?: unknown
  phone?: unknown
  cityId?: unknown
  storeId?: unknown
} & LooseRecord): OldCarApplicationData {
  return {
    licenseImage: trimString(input.licenseImage),
    photos: pickStringArray(input.photos).slice(0, 9),
    ownerName: trimString(input.ownerName),
    phone: trimString(input.phone),
    cityId: trimString(input.cityId),
    storeId: trimString(input.storeId)
  }
}

export function validateOldCarApplicationForm(input: Partial<OldCarApplicationData>) {
  const payload = buildOldCarApplicationPayload(input)

  if (!payload.licenseImage) {
    return '请上传行驶证'
  }

  if (payload.photos.length < 2) {
    return '请至少上传2张车况照片'
  }

  if (!payload.ownerName) {
    return '请输入车主姓名'
  }

  if (!payload.phone) {
    return '请输入联系电话'
  }

  if (!validateHostingPhone(payload.phone)) {
    return '请输入正确的手机号码'
  }

  if (!payload.cityId) {
    return '请选择城市'
  }

  if (!payload.storeId) {
    return '请选择交车门店'
  }

  return null
}

export function buildNewCarApplicationPayload(input: {
  modelId: string
  name: string
  phone: string
  city?: string
  purchaseMethod?: PurchaseMethod | string
  budget?: number | null
  remark?: string
}): NewCarApplicationPayload {
  const payload: NewCarApplicationPayload = {
    modelId: trimString(input.modelId),
    name: trimString(input.name),
    phone: trimString(input.phone)
  }

  const city = trimOptionalString(input.city)
  const purchaseMethod = pickPurchaseMethod(input.purchaseMethod)
  const remark = trimOptionalString(input.remark)

  if (city) {
    payload.city = city
  }

  if (purchaseMethod) {
    payload.purchaseMethod = purchaseMethod
  }

  if (typeof input.budget === 'number' && Number.isFinite(input.budget) && input.budget > 0) {
    payload.budget = input.budget
  }

  if (remark) {
    payload.remark = remark
  }

  return payload
}

export function buildModelBookingPayload(input: {
  modelId: string
  name: string
  phone: string
  city?: string
  remark?: string
}): ModelBookingPayload {
  const payload: ModelBookingPayload = {
    modelId: trimString(input.modelId),
    name: trimString(input.name),
    phone: trimString(input.phone)
  }

  const city = trimOptionalString(input.city)
  const remark = trimOptionalString(input.remark)

  if (city) {
    payload.city = city
  }

  if (remark) {
    payload.remark = remark
  }

  return payload
}

export function buildSelfUseApplicationPayload(input: Partial<SelfUseApplicationForm>): SelfUseApplicationData {
  const fees = pickLooseRecord(input.fees)
  const serviceFee = pickNumber(fees.serviceFee)
  const insuranceFee = pickNumber(fees.insuranceFee)
  const crossCityFee = pickNumber(fees.crossCityFee ?? fees.returnFee)
  const totalFee = pickNumber(fees.totalFee) || serviceFee + insuranceFee + crossCityFee

  return {
    vehicleId: coerceString(input.vehicleId),
    pickupStoreId: coerceString(input.pickupStoreId),
    returnStoreId: coerceString(input.returnStoreId),
    pickupTime: buildDateTimeWithTimezone(trimString(input.pickupDate), trimString(input.pickupTime)),
    returnTime: buildDateTimeWithTimezone(trimString(input.returnDate), trimString(input.returnTime)),
    insurancePlan: trimString(input.insurancePlan),
    differentLocation: pickBoolean(input.differentLocation),
    serviceFee,
    insuranceFee,
    crossCityFee,
    totalFee
  }
}

export function validateSelfUseApplicationForm(input: Partial<SelfUseApplicationForm>): string | null {
  const payload = buildSelfUseApplicationPayload(input)

  if (!payload.pickupTime || !payload.returnTime || payload.returnTime <= payload.pickupTime) {
    return '\u8fd8\u8f66\u65f6\u95f4\u5fc5\u987b\u665a\u4e8e\u53d6\u8f66\u65f6\u95f4'
  }

  if (payload.differentLocation && !payload.returnStoreId) {
    return '\u8bf7\u9009\u62e9\u8fd8\u8f66\u95e8\u5e97'
  }

  return null
}

export function normalizeHostingModelSummary(input: LooseRecord): HostingModelSummary {
  const images = pickStringArray(input.images)
  const image = trimString(input.image) || images[0] || ''

  return {
    id: trimString(input.id),
    name: trimString(input.name),
    brand: trimString(input.brand),
    image: resolveHostingVehicleImage(image),
    price: pickNumber(input.price),
    seats: pickNumber(input.seats),
    beds: pickNumber(input.beds),
    transmission: trimString(input.transmission),
    length: pickNumber(input.length),
    features: pickStringArray(input.features)
  }
}

export function normalizeHostingModelDetail(input: LooseRecord): HostingModelDetail {
  const images = pickStringArray(input.images)
  const image = trimString(input.image) || images[0] || ''
  const specsInput = (input.specs && typeof input.specs === 'object' ? input.specs : {}) as LooseRecord
  const hostingInfoInput =
    (input.hostingInfo && typeof input.hostingInfo === 'object' ? input.hostingInfo : {}) as LooseRecord

  return {
    id: trimString(input.id),
    name: trimString(input.name),
    brand: trimString(input.brand),
    image: resolveHostingVehicleImage(image),
    images: (images.length > 0 ? images : image ? [image] : []).map((item) => resolveHostingVehicleImage(item)),
    price: pickNumber(input.price),
    description: trimString(input.description),
    specs: {
      ...emptySpecs,
      seats: pickNumber(specsInput.seats),
      beds: pickNumber(specsInput.beds),
      transmission: trimString(specsInput.transmission),
      length: pickNumber(specsInput.length),
      width: pickNumber(specsInput.width),
      height: pickNumber(specsInput.height),
      weight: pickNumber(specsInput.weight),
      fuelType: trimString(specsInput.fuelType),
      displacement: trimString(specsInput.displacement)
    },
    hostingInfo: {
      ...emptyIncomeInfo,
      minMonthlyIncome: pickNumber(hostingInfoInput.minMonthlyIncome),
      profitShare: pickNumber(hostingInfoInput.profitShare),
      estimatedYearlyIncome: pickNumber(hostingInfoInput.estimatedYearlyIncome),
      subsidyPolicy: trimString(hostingInfoInput.subsidyPolicy),
      insurance: trimString(hostingInfoInput.insurance)
    },
    detailedFeatures: pickStringArray(input.detailedFeatures)
  }
}

export function normalizeHostingVehicleSummary(input: LooseRecord): HostingVehicleSummary {
  const images = pickStringArray(input.images)
  const { status, statusText } = normalizeVehicleStatus(input.status)
  const thumbnail = trimString(input.thumbnail) || trimString(input.image) || images[0] || ''

  return {
    id: trimString(input.id),
    name: composeVehicleName(input),
    plateNumber: trimString(input.plateNumber),
    thumbnail: resolveHostingVehicleImage(thumbnail),
    status,
    statusText,
    todayIncome: pickNumber(input.todayIncome),
    monthIncome: pickNumber(input.monthIncome),
    totalIncome: pickNumber(input.totalIncome),
    location: trimString(input.location),
    defaultStoreId: trimString(input.defaultStoreId)
  }
}

export function normalizeHostingVehicleDetail(input: LooseRecord): HostingVehicleDetail {
  const images = pickStringArray(input.images)
  const { status, statusText } = normalizeVehicleStatus(input.status)
  const insurance = pickLooseRecord(input.insurance)
  const maintenance = pickLooseRecord(input.maintenance)
  const blockedRanges = Array.isArray(input.blockedRanges)
    ? input.blockedRanges
        .map((item) => pickLooseRecord(item))
        .filter((item) => trimString(item.start) && trimString(item.end))
        .map((item) => ({
          start: trimString(item.start),
          end: trimString(item.end)
        }))
    : []

  return {
    id: trimString(input.id),
    name: composeVehicleName(input),
    plate: trimString(input.plate) || trimString(input.plateNumber),
    image: resolveHostingVehicleImage(trimString(input.image) || images[0] || ''),
    status,
    statusText,
    todayIncome: pickNumber(input.todayIncome),
    monthIncome: pickNumber(input.monthIncome),
    totalIncome: pickNumber(input.totalIncome),
    location: trimString(input.location),
    insurance: trimString(insurance.expiryDate) || trimString(input.insurance),
    nextMaintenance: trimString(maintenance.nextDate) || trimString(input.nextMaintenance),
    blockedRanges,
    defaultStoreId: trimString(input.defaultStoreId)
  }
}

export function normalizeHostingIncomeSummary(input: LooseRecord): HostingIncomeSummary {
  return {
    totalIncome: pickNumber(input.totalIncome),
    todayPending: pickNumber(typeof input.todayPending === 'number' ? input.todayPending : input.todayIncome),
    monthEstimate: pickNumber(typeof input.monthEstimate === 'number' ? input.monthEstimate : input.monthIncome),
    availableBalance: pickNumber(input.availableBalance),
    frozenBalance: pickNumber(input.frozenBalance)
  }
}

export function normalizeHostingIncomeDetailPayload(input: LooseRecord): HostingIncomeDetailPayload {
  const pagination = pickLooseRecord(input.pagination)

  const incomeRecords: HostingIncomeRecord[] = Array.isArray(input.incomeRecords)
    ? input.incomeRecords.map((item) => {
        const record = pickLooseRecord(item)
        return {
          id: trimString(record.id),
          vehicleId: trimString(record.vehicleId),
          vehicleName: trimString(record.vehicleName),
          orderNo: trimString(record.orderNo),
          orderAmount: pickNumber(record.orderAmount),
          amount: pickNumber(record.amount),
          period: trimString(record.period),
          settleDate: trimString(record.settleDate),
          status: trimString(record.status),
          statusText: trimString(record.statusText)
        }
      })
    : []

  const withdrawRecords: HostingWithdrawRecord[] = Array.isArray(input.withdrawRecords)
    ? input.withdrawRecords.map((item) => {
        const record = pickLooseRecord(item)
        const accountInfo = trimString(record.accountInfo)
        const date = trimString(record.date)
        return {
          id: trimString(record.id),
          withdrawalNo: trimString(record.withdrawalNo),
          amount: pickNumber(record.amount),
          status: trimString(record.status),
          statusText: trimString(record.statusText),
          accountType: trimString(record.accountType),
          ...(accountInfo ? { accountInfo } : {}),
          createdAt: trimString(record.createdAt),
          ...(date ? { date } : {})
        }
      })
    : []

  return {
    summary: normalizeHostingIncomeSummary(pickLooseRecord(input.summary)),
    incomeRecords,
    withdrawRecords,
    pagination: {
      current: Math.max(1, pickNumber(pagination.current) || 1),
      pageSize: Math.max(1, pickNumber(pagination.pageSize) || 20),
      total: pickNumber(pagination.total),
      pages: pickNumber(pagination.pages)
    }
  }
}

export function buildHostingWithdrawPayload(input: Partial<HostingWithdrawForm>): WithdrawData {
  const parsedAmount =
    typeof input.amount === 'string' ? Number.parseFloat(trimString(input.amount)) : pickNumber(input.amount)
  const method = trimString(input.method)

  return {
    amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
    method: method === 'alipay' || method === 'bank' ? method : 'wechat',
    account: trimString(input.account),
    accountName: trimString(input.accountName)
  }
}

export function validateHostingWithdrawForm(input: {
  amount?: unknown
  availableBalance?: unknown
  minAmount?: unknown
  account?: unknown
  accountName?: unknown
}) {
  const amount =
    typeof input.amount === 'string' ? Number.parseFloat(trimString(input.amount)) : pickNumber(input.amount)
  const availableBalance = pickNumber(input.availableBalance)
  const minAmount = pickNumber(input.minAmount)
  const account = trimString(input.account)
  const accountName = trimString(input.accountName)

  if (!Number.isFinite(amount) || amount <= 0) {
    return '请输入提现金额'
  }

  if (minAmount > 0 && amount < minAmount) {
    return `单次最低提现${minAmount}元`
  }

  if (availableBalance > 0 && amount > availableBalance) {
    return '提现金额不能超过可提现余额'
  }

  if (!account) {
    return '请输入收款账号'
  }

  if (!accountName) {
    return '请输入收款人'
  }

  return null
}

export function normalizeHostingStore(input: LooseRecord): HostingStoreOption {
  return {
    id: trimString(input.id),
    cityId: trimString(input.cityId),
    cityName: trimString(input.cityName),
    name: trimString(input.name),
    address: trimString(input.address),
    phone: trimString(input.phone),
    latitude: pickNumber(input.latitude),
    longitude: pickNumber(input.longitude),
    businessHours: trimString(input.businessHours),
    vehicleCount: pickNumber(input.vehicleCount),
    rating: pickNumber(input.rating),
    images: pickStringArray(input.images),
    facilities: pickStringArray(input.facilities),
    services: pickStringArray(input.services)
  }
}

export function createEmptyHostingModelDetail(): HostingModelDetail {
  return {
    id: '',
    name: '',
    brand: '',
    image: '',
    images: [],
    price: 0,
    description: '',
    specs: { ...emptySpecs },
    hostingInfo: { ...emptyIncomeInfo },
    detailedFeatures: []
  }
}
