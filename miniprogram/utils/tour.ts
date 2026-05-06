export const TOUR_PAYMENT_METHODS = ['balance', 'wechat', 'alipay'] as const

export type TourPaymentMethod = (typeof TOUR_PAYMENT_METHODS)[number]

export interface TourOrderCacheInput {
  orderId: string
  orderNo: string
  amount: number
  tourId: string
  tourTitle: string
  batchId: string
  batchDate: string
  startDate: string
  endDate: string
}

export interface TourOrderCacheRecord extends TourOrderCacheInput {
  orderType: 'tour'
}

export function getTourOrderCacheKey(orderNo: string) {
  return `tour_order_${orderNo}`
}

export function buildTourOrderCache(input: TourOrderCacheInput): TourOrderCacheRecord {
  return {
    orderType: 'tour',
    orderId: input.orderId,
    orderNo: input.orderNo,
    amount: input.amount,
    tourId: input.tourId,
    tourTitle: input.tourTitle,
    batchId: input.batchId,
    batchDate: input.batchDate,
    startDate: input.startDate,
    endDate: input.endDate
  }
}
