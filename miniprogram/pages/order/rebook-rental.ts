import { getSpecialOfferDetail } from '@/api/special-offer'
import { specialOfferBlockReason } from '@/utils/special-offer'

export async function rebookRental(order: { vehicleId?: string; isSpecialOffer?: boolean; specialOfferId?: string }) {
  if (order.isSpecialOffer || order.specialOfferId) {
    let reason = '原套餐已下架或活动已结束'
    if (order.specialOfferId) {
      try {
        const offer = await getSpecialOfferDetail(order.specialOfferId)
        reason = specialOfferBlockReason(offer)
        if (!reason) {
          uni.navigateTo({ url: '/pages/business/special-offer/detail?id=' + encodeURIComponent(offer.id) })
          return
        }
      } catch (error) {
        if ((error as { statusCode?: number }).statusCode !== 404) {
          uni.showToast({ title: '暂时无法查询套餐，请稍后重试', icon: 'none' })
          return
        }
      }
    }
    const result = await uni.showModal({
      title: '原套餐暂不可订',
      content: reason + '。普通租车价格和规则与特惠套餐不同，是否查看普通租车？',
      confirmText: '查看普通租车',
      cancelText: '取消'
    })
    if (!result.confirm) return
  }
  if (!order.vehicleId) {
    uni.showToast({ title: '车辆信息缺失', icon: 'none' })
    return
  }
  uni.navigateTo({ url: '/pages/vehicle/detail?id=' + encodeURIComponent(order.vehicleId) })
}
