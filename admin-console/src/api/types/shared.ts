export interface ApiResponse<T> {
  code: number
  message: string
  data: T
}

export interface PaginationPayload {
  current: number
  pageSize: number
  total: number
  pages: number
}

export interface AdminUploadAssetPayload {
  assetId?: string | null
  url: string
  publicPath?: string
}

export interface AdminProductionChannelSignatureFields {
  timestamp: string
  nonce: string
  signature: string
}

export interface AdminChannelCallbackStatus {
  jobId: string
  processingStatus: string
  signatureStatus: string
  retryCount?: number
  maxRetryCount?: number
  nextRetryAt?: string | null
  errorMessage?: string | null
  channel?: string | null
  channelTransactionNo?: string | null
  idempotentReplay?: boolean
}

export interface AdminBookingInsurancePlan {
  id: string
  name: string
  fee: number
}

export interface AdminBookingAdditionalService {
  id: string
  name: string
  quantity: number
  perPerson: boolean
  price: number
  totalPrice: number
}
