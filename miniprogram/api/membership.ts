/**
 * 会员服务API
 * 提供PLUS会员相关的接口服务
 */

import { request } from '@/utils/request'

/**
 * 会员信息接口响应
 * 注意: PLUS会员现在通过用户标签系统管理,此接口主要用于会员订阅信息
 */
export interface MembershipInfo {
  id: string
  userId: string
  tagName: string  // 标签名称,如 'PLUS会员'
  startDate: string
  endDate: string
  autoRenew: boolean
  status: 'ACTIVE' | 'EXPIRED' | 'CANCELLED'
  benefits: MemberBenefit[]
}

/**
 * 会员权益
 */
export interface MemberBenefit {
  id: string
  name: string
  description: string
  icon: string
  type: 'DISCOUNT' | 'SERVICE' | 'PRIVILEGE'
  value?: string
}

/**
 * 会员套餐
 */
export interface MembershipPackage {
  id: string
  name: string
  price: number
  originalPrice: number
  duration: number // 月数
  benefits: MemberBenefit[]
  isRecommended: boolean
}

/**
 * 购买会员请求参数
 */
export interface PurchaseMembershipParams extends Record<string, unknown> {
  packageId: string
  autoRenew: boolean
  paymentMethod: 'wechat' | 'alipay' | 'balance'
}

/**
 * 微信支付参数
 */
export interface WechatPaymentParams extends Record<string, unknown> {
  appId: string
  timeStamp: string
  nonceStr: string
  package: string
  signType: string
  paySign: string
}

/**
 * 购买会员响应
 */
export interface PurchaseMembershipResponse {
  orderId: string
  orderNo: string
  amount: number
  paymentParams?: WechatPaymentParams
}

/**
 * 获取会员信息
 */
export const getMembershipInfo = () => {
  return request<MembershipInfo>({
    url: '/v1/membership/info',
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 获取会员套餐列表
 */
export const getMembershipPackages = () => {
  return request<MembershipPackage[]>({
    url: '/v1/membership/packages',
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 获取会员权益列表
 */
export const getMembershipBenefits = () => {
  return request<MemberBenefit[]>({
    url: '/v1/membership/benefits',
    method: 'GET'
  }).then((response) => response.data)
}

/**
 * 购买会员
 */
export const purchaseMembership = (data: PurchaseMembershipParams) => {
  return request<PurchaseMembershipResponse>({
    url: '/v1/membership/purchase',
    method: 'POST',
    data
  }).then((response) => response.data)
}

/**
 * 续费会员
 */
export const renewMembership = (data: PurchaseMembershipParams) => {
  return request<PurchaseMembershipResponse>({
    url: '/v1/membership/renew',
    method: 'POST',
    data
  }).then((response) => response.data)
}

/**
 * 取消自动续费
 */
export const cancelAutoRenew = () => {
  return request<{ autoRenew: boolean }>({
    url: '/v1/membership/cancel-auto-renew',
    method: 'POST'
  }).then((response) => response.data)
}

/**
 * 开启自动续费
 */
export const enableAutoRenew = () => {
  return request<{ autoRenew: boolean }>({
    url: '/v1/membership/enable-auto-renew',
    method: 'POST'
  }).then((response) => response.data)
}

