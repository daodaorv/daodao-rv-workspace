/**
 * 支付相关 API 接口
 */

import { get, post } from '@/utils/request'
import { normalizeTransferRecipient } from '@/utils/transfer-recipient'
export type { TransferRecipient } from '@/utils/transfer-recipient'

export interface CreatePaymentParams {
  authCode?: string
  orderId: string
  orderNo?: string
  paymentMethod: string
  amount: number
  retryPaymentNo?: string
  splitPayment?: Array<{ method: string; amount: number }>
  paymentPassword?: string
}

export interface CreatePaymentResult {
  paymentNo: string
  orderNo?: string
  status?: 'pending' | 'success' | 'failed' | 'cancelled'
  method?: string
  paymentMethod?: string
  amount?: number
  paidAt?: string | null
  paymentParams?: Record<string, unknown> | null
}

export interface PaymentStatusResult {
  paymentNo: string
  orderNo: string
  status: 'pending' | 'success' | 'failed' | 'cancelled'
  method?: string
  paymentMethod?: string
  amount?: number
  paidAt?: string | null
  paymentParams?: Record<string, unknown> | null
}

export interface WalletBalanceResult {
  balance: number
  frozenAmount: number
  totalIncome: number
  totalExpense: number
}

export interface TransferProofParams {
  orderNo: string
  assetIds: string[]
  remark?: string
}

export interface TransferProofResult {
  proofId: string
  paymentNo?: string
  orderNo: string
  status: 'submitted'
  assetIds?: string[]
  remark?: string
  submittedAt: string
}

export function createPayment(data: CreatePaymentParams) {
  return post<CreatePaymentResult | { balanceAmount: number; channelPayment: CreatePaymentResult }>('/v1/payments', { ...data }).then((response) => response.data)
}

export function getPaymentStatus(paymentNo: string) {
  return get<PaymentStatusResult>(`/v1/payments/${paymentNo}/status`).then((response) => response.data)
}

export function getWalletBalance() {
  return get<WalletBalanceResult>('/v1/users/wallet').then((response) => response.data)
}

export function uploadTransferProof(data: TransferProofParams) {
  return post<TransferProofResult>('/v1/payments/transfer-proof', { ...data }).then((response) => response.data)
}

export function getTransferRecipient() {
  return get<unknown>('/v1/payments/transfer-recipient').then(response => normalizeTransferRecipient(response.data))
}
