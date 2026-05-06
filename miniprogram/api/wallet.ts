/**
 * 钱包相关API接口
 */

import { get, post } from '@/utils/request'
import { logger } from '@/utils/logger'

export type WalletTransactionType = 'INCOME' | 'EXPENSE'
export type WalletTransactionStatus = 'pending' | 'success' | 'rejected' | 'failed' | (string & {})
export type WalletWithdrawalAccountType = 'wechat' | 'alipay' | 'bank'

export interface WalletSummary {
  balance: number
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

export interface RechargeParams {
  amount: number
  paymentMethod: 'wechat' | 'alipay' | 'bank_transfer'
}

export interface RechargeResult {
  transactionId: string
  amount: number
  balanceAfter: number
  paymentMethod: string
}

export function rechargeWallet(params: RechargeParams): Promise<RechargeResult> {
  logger.debug('余额充值', params)
  return post<RechargeResult>('/v1/wallet/recharge', params).then((response) => response.data)
}

export const getWalletBalance = getWalletSummary
