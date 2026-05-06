/**
 * 托管中心相关类型定义
 */

export type PurchaseMethod = 'full' | 'loan'

export type HostingApplicationSource = 'new_car_apply' | 'model_booking'

export type HostingApplicationStatus = 'pending' | 'approved' | 'verify_pending' | 'verified' | 'rejected'

export interface VehicleInfo {
  brand: string
  model: string
  licensePlate: string
  purchaseDate: string
  mileage: number
  photos: string[]
}

export interface OwnerInfo {
  name: string
  idCard: string
  phone: string
  address: string
}

export interface DocumentInfo {
  type: 'driving_license' | 'vehicle_license' | 'insurance' | 'other'
  name: string
  url: string
}

export interface OldCarApplicationData extends Record<string, unknown> {
  licenseImage: string
  photos: string[]
  ownerName: string
  phone: string
  cityId: string
  storeId: string
}

export interface HostingCityOption {
  id: string
  name: string
  storeCount: number
}

export interface HostingStoreOption {
  id: string
  cityId: string
  cityName: string
  name: string
  address: string
  phone: string
  latitude: number
  longitude: number
  businessHours: string
  vehicleCount: number
  rating: number
  images: string[]
  facilities: string[]
  services: string[]
}

export interface HostingApplicantInfo {
  id: string
  nickname: string
  phone: string
}

export interface HostingOwnerCarApplication {
  id: string
  applicationNo: string
  ownerName: string
  phone: string
  cityId: string
  cityName: string
  storeId: string
  storeName: string
  licenseImage: string
  photos: string[]
  status: HostingApplicationStatus
  reviewRemark: string | null
  reviewedAt: string | null
  createdAt: string
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
  fulfillmentTaskStatus?: string | null
  applicant: HostingApplicantInfo | null
  success?: boolean
  message?: string
}

export interface ContactInfo {
  name: string
  phone: string
  email?: string
}

export interface SelfUseApplicationData extends Record<string, unknown> {
  vehicleId: string
  pickupStoreId: string
  returnStoreId: string
  pickupTime: string
  returnTime: string
  insurancePlan: string
  differentLocation: boolean
  serviceFee: number
  insuranceFee: number
  crossCityFee: number
  totalFee: number
}

export interface SelfUseApplicationFees {
  serviceFee: number
  insuranceFee: number
  returnFee?: number
  crossCityFee?: number
  totalFee?: number
}

export interface SelfUseApplicationForm extends Record<string, unknown> {
  vehicleId: string | number
  pickupStoreId: string | number
  returnStoreId: string | number
  pickupDate: string
  pickupTime: string
  returnDate: string
  returnTime: string
  insurancePlan: string
  differentLocation: boolean
  fees: SelfUseApplicationFees
}

export interface IncomeDetailParams extends Record<string, unknown> {
  vehicleId?: string
  startDate?: string
  endDate?: string
  page?: number
  pageSize?: number
}

export interface HostingIncomeRecord {
  id: string
  vehicleId: string
  vehicleName: string
  orderNo: string
  orderAmount: number
  amount: number
  period: string
  settleDate: string
  status: string
  statusText: string
}

export interface HostingWithdrawRecord {
  id: string
  withdrawalNo: string
  amount: number
  status: string
  statusText: string
  accountType: 'wechat' | 'alipay' | 'bank' | (string & {})
  accountInfo?: string
  createdAt: string
  date?: string
}

export interface HostingIncomeDetailPagination {
  current: number
  pageSize: number
  total: number
  pages: number
}

export interface HostingIncomeDetailPayload {
  summary: HostingIncomeSummary
  incomeRecords: HostingIncomeRecord[]
  withdrawRecords: HostingWithdrawRecord[]
  pagination: HostingIncomeDetailPagination
}

export interface HostingIncomeSummary {
  totalIncome: number
  todayPending: number
  monthEstimate: number
  availableBalance: number
  frozenBalance: number
}

export interface HostingBlockedRange {
  start: string
  end: string
}

export interface HostingVehicleSummary {
  id: string
  name: string
  plateNumber: string
  thumbnail: string
  status: string
  statusText: string
  todayIncome: number
  monthIncome: number
  totalIncome: number
  location: string
  defaultStoreId: string
}

export interface HostingVehicleDetail {
  id: string
  name: string
  plate: string
  image: string
  status: string
  statusText: string
  todayIncome: number
  monthIncome: number
  totalIncome: number
  location: string
  insurance: string
  nextMaintenance: string
  blockedRanges: HostingBlockedRange[]
  defaultStoreId: string
}

export interface WithdrawData extends Record<string, unknown> {
  amount: number
  method: 'wechat' | 'alipay' | 'bank'
  account: string
  accountName: string
}

export interface HostingWithdrawForm extends Record<string, unknown> {
  amount: number | string | null
  method: 'wechat' | 'alipay' | 'bank'
  account: string
  accountName: string
}

export interface HostingWithdrawResult {
  id: string
  withdrawalNo: string
  amount: number
  accountType: 'wechat' | 'alipay' | 'bank' | (string & {})
  accountInfo: string
  status: string
  createdAt: string
}

export interface HostingModelSummary {
  id: string
  name: string
  brand: string
  image: string
  price: number
  seats: number
  beds: number
  transmission: string
  length: number
  features: string[]
}

export interface HostingModelSpecs {
  seats: number
  beds: number
  transmission: string
  length: number
  width: number
  height: number
  weight: number
  fuelType: string
  displacement: string
}

export interface HostingModelIncomeInfo {
  minMonthlyIncome: number
  profitShare: number
  estimatedYearlyIncome: number
  subsidyPolicy: string
  insurance: string
}

export interface HostingModelDetail {
  id: string
  name: string
  brand: string
  image: string
  images: string[]
  price: number
  description: string
  specs: HostingModelSpecs
  hostingInfo: HostingModelIncomeInfo
  detailedFeatures: string[]
}

export interface HostingPurchaseApplication {
  id: string
  applicationNo: string
  source: HostingApplicationSource
  status: HostingApplicationStatus
  modelId: string
  modelName: string
  modelBrand: string
  modelImage: string
  contactName: string
  contactPhone: string
  city: string | null
  purchaseMethod: PurchaseMethod | null
  budget: number
  remark: string | null
  reviewRemark: string | null
  reviewedAt: string | null
  createdAt: string
  applicant: HostingApplicantInfo | null
  success?: boolean
  message?: string
}

export interface NewCarApplicationPayload {
  modelId: string
  name: string
  phone: string
  city?: string
  purchaseMethod?: PurchaseMethod
  budget?: number
  remark?: string
}

export interface ModelBookingPayload {
  modelId: string
  name: string
  phone: string
  city?: string
  remark?: string
}
