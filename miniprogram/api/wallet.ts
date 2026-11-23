/**
 * 钱包相关API接口
 */

import { get, post, request } from '@/utils/request'
import { logger } from '@/utils/logger'

export type WalletTransactionType = 'INCOME' | 'EXPENSE'
export type WalletTransactionStatus = 'pending' | 'success' | 'rejected' | 'failed' | (string & {})
export type WalletWithdrawalAccountType = 'wechat' | 'alipay' | 'bank'

export interface WalletSummary {
  balance: number
  principalBalance: number
  bonusBalance: number
  commissionBalance: number
  withdrawableCommission: number
  frozenAmount: number
  totalIncome: number
  totalExpense: number
}

export interface WalletTransaction {
  id: string
  type: WalletTransactionType
  source: string
  status: WalletTransactionStatus
  amount: number
  balance: number
  description: string
  relatedType?: string | null
  relatedId?: string | null
  createdAt: string
}

export interface WithdrawParams extends Record<string, unknown> {
  amount: number
  accountType: WalletWithdrawalAccountType
  accountInfo: string
  paymentPassword: string
}

export interface WalletTransactionsPayload {
  list: WalletTransaction[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

export interface WalletTransactionsQuery {
  page?: number
  pageSize?: number
  type?: WalletTransactionType
}

export interface OrderTransaction {
  id: string
  kind: 'payment' | 'refund'
  orderNo: string
  paymentNo: string
  refundNo?: string
  method: string
  amount: number
  amountCents: number
  status: string
  occurredAt: string
}

export function getWalletOrderTransactions(cursor?: string) {
  return get<{ list: OrderTransaction[]; nextCursor: string | null }>('/v1/wallet/order-transactions', {
    limit: 20,
    ...(cursor ? { cursor } : {})
  }).then(response => response.data)
}

export interface WalletWithdrawalResult {
  id: string
  withdrawalNo: string
  amount: number
  accountType: WalletWithdrawalAccountType
  accountInfo: string
  status: 'pending'
  estimatedArrival: string
  createdAt: string
}

export type WalletBalance = WalletSummary

export function getWalletSummary(): Promise<WalletSummary> {
  logger.debug('获取钱包汇总')
  return get<WalletSummary>('/v1/users/wallet').then((response) => response.data)
}

export function getWalletTransactions(params: WalletTransactionsQuery = {}) {
  const query = {
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 20,
    ...(params.type ? { type: params.type } : {})
  }

  logger.debug('获取交易记录', query)
  return get<WalletTransactionsPayload>('/v1/wallet/transactions', query).then((response) => response.data)
}

export function withdrawWallet(params: WithdrawParams): Promise<WalletWithdrawalResult> {
  logger.debug('提现申请', params)
  return post<WalletWithdrawalResult>('/v1/wallet/withdraw', params).then((response) => response.data)
}

export function getWalletTransfer(withdrawalNo: string) {
  return get<{ transferNo: string; status: string; packageInfo: string | null; appId: string; mchId: string }>(`/v1/wallet/withdrawals/${encodeURIComponent(withdrawalNo)}/transfer`).then((response) => response.data)
}

export async function requestWechatMerchantTransfer(input: { packageInfo: string; appId: string; mchId: string }) {
  const wxApi = (globalThis as typeof globalThis & {
    wx?: { requestMerchantTransfer?: (options: Record<string, unknown>) => void }
  }).wx
  if (!wxApi?.requestMerchantTransfer) {
    throw new Error('当前客户端不支持微信收款确认，请使用已发布的小程序版本')
  }
  return new Promise<void>((resolve, reject) => {
    wxApi.requestMerchantTransfer!({
      packageInfo: input.packageInfo,
      appId: input.appId,
      mchId: input.mchId,
      success: () => resolve(),
      fail: (error: unknown) => reject(error instanceof Error ? error : new Error('微信收款确认未完成'))
    })
  })
}

export interface RechargeParams {
  amount: number
  paymentMethod: 'wechat' | 'alipay' | 'bank_transfer'
  idempotencyKey?: string
  authCode?: string
}

export interface RechargeResult {
  transactionId: string
  amount: number
  balanceAfter: number
  paymentMethod: string
  paymentNo?: string
  paymentParams?: Record<string, unknown> | null
  principalAmount?: number
  bonusAmount?: number
  creditedAmount?: number
  rechargeCampaign?: Record<string, unknown> | null
}

export function rechargeWallet(params: RechargeParams): Promise<RechargeResult> {
  logger.debug('余额充值', params)
  const { idempotencyKey, ...body } = params
  return request<RechargeResult>({ url: '/v1/wallet/recharge', method: 'POST', data: body, header: idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined }).then((response) => response.data)
}

export interface RechargeStatusResult {
  paymentNo: string
  status: 'pending' | 'success' | string
  amount: number
  balance: number
  paidAt?: string | null
  principalAmount?: number
  bonusAmount?: number
}

export function getWalletRechargeStatus(paymentNo: string): Promise<RechargeStatusResult> {
  return get<RechargeStatusResult>(`/v1/wallet/recharge/${encodeURIComponent(paymentNo)}/status`).then((response) => response.data)
}

export interface WalletRechargeRefundPreview {
  paymentNo: string
  refundablePrincipal: number
  bonusToReclaim: number
  channelRefundAmount: number
  walletDeduction: number
  blockedReason: string | null
}

export function previewWalletRechargeRefund(paymentNo: string): Promise<WalletRechargeRefundPreview> {
  return get<WalletRechargeRefundPreview>(`/v1/business-payments/wallet-recharge-refund-preview/${encodeURIComponent(paymentNo)}`).then((response) => response.data)
}

export interface WalletRechargeRefundRequest {
  refundNo: string
  paymentNo: string
  amount: number
  reason: string
  status: string
}

export interface WalletRechargeRecord {
  paymentNo: string
  status: string
  amount: number
  principalAmount: number
  bonusAmount: number
  consumedPrincipal: number
  refundablePrincipal: number
  refundStatus?: string | null
  refundNo?: string | null
  paidAt?: string | null
  createdAt: string
}

export function getWalletRecharges(params: { page?: number; pageSize?: number } = {}) {
  return get<{ items: WalletRechargeRecord[]; total: number; page: number; pageSize: number; hasMore: boolean }>('/v1/wallet/recharges', { page: params.page ?? 1, pageSize: params.pageSize ?? 20 }).then((response) => response.data)
}

export function requestWalletRechargeRefund(paymentNo: string, reason: string, paymentPassword: string): Promise<WalletRechargeRefundRequest> {
  const idempotencyKey = `wallet-recharge-refund-${paymentNo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return request<WalletRechargeRefundRequest>({ url: '/v1/business-payments/refunds', method: 'POST', data: { paymentNo, reason, paymentPassword }, header: { 'idempotency-key': idempotencyKey } }).then((response) => response.data)
}

export const getWalletBalance = getWalletSummary
