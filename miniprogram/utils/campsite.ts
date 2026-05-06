export const CAMPSITE_PAYMENT_METHODS = ['balance', 'wechat', 'alipay'] as const

export type CampsitePaymentMethod = (typeof CAMPSITE_PAYMENT_METHODS)[number]

export interface CampsiteOrderCacheInput {
  orderId: string
  orderNo: string
  amount: number
  campsiteId: string
  campsiteName: string
  siteTypeId: string
  siteTypeName: string
  checkInDate: string
  checkOutDate: string
}

export interface CampsiteOrderCacheRecord extends CampsiteOrderCacheInput {
  orderType: 'campsite'
}

export function getCampsiteOrderCacheKey(orderNo: string) {
  return `campsite_order_${orderNo}`
}

export function buildCampsiteOrderCache(input: CampsiteOrderCacheInput): CampsiteOrderCacheRecord {
  return {
    orderType: 'campsite',
    orderId: input.orderId,
    orderNo: input.orderNo,
    amount: input.amount,
    campsiteId: input.campsiteId,
    campsiteName: input.campsiteName,
    siteTypeId: input.siteTypeId,
    siteTypeName: input.siteTypeName,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate
  }
}
