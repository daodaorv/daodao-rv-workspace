interface RateableOrder {
  id: string
  vehicleId?: string
  vehicleName?: string
  hasRated?: boolean
  ratingId?: string | null
}

export function getOrderRatingAction(order: RateableOrder) {
  if (order.hasRated === true && order.ratingId) {
    return {
      text: '查看评价',
      url: `/pages/business/rating/list?ratingId=${encodeURIComponent(order.ratingId)}`
    }
  }
  if (order.hasRated !== false || !order.id || !order.vehicleId) return null
  return {
    text: '去评价',
    url: `/pages/business/rating/create?orderId=${encodeURIComponent(order.id)}&type=VEHICLE&targetId=${encodeURIComponent(order.vehicleId)}&targetName=${encodeURIComponent(order.vehicleName ?? '')}`
  }
}
