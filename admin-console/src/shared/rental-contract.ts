// 自动同步自 miniprogram/types/rental-contract.ts，请勿手工修改。
// 房车租赁跨端契约唯一源；管理端与后端副本由 scripts/sync-rental-contract.mjs 生成。
export const rentalLifecycleStatuses = [
  'pending', 'paid', 'confirmed', 'ready', 'in_use', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'refunded'
] as const
export type RentalLifecycleStatus = typeof rentalLifecycleStatuses[number]

export const rentalLifecycleLabels: Record<RentalLifecycleStatus, string> = {
  pending: '待支付',
  paid: '已支付，待确认',
  confirmed: '已确认',
  ready: '已确认，待取车',
  in_use: '使用中',
  suspended: '还车异常处理中',
  settled_pending_payment: '异常费用待补款',
  completed: '已完成',
  cancelled: '已取消',
  refunded: '已退款'
}

export function buildRentalLifecycleStatusPayload(status: string) {
  return {
    code: status,
    name: Object.prototype.hasOwnProperty.call(rentalLifecycleLabels, status)
      ? rentalLifecycleLabels[status as RentalLifecycleStatus]
      : '未知状态'
  }
}

export const rentalInventoryDecisionStatuses = ['pending', 'confirmed', 'rejected', 'change_review'] as const
export type RentalInventoryDecisionStatus = typeof rentalInventoryDecisionStatuses[number]

export const rentalPaymentStatuses = ['unpaid', 'paid', 'refund_pending', 'refunded'] as const
export type RentalPaymentStatus = typeof rentalPaymentStatuses[number]

export const rentalFeeGroupLabels = {
  basic_service: '门店服务',
  protection_service: '保障服务',
  value_added_service: '增值服务',
  other_service: '其他服务',
  accessory_package: '附属产品包'
} as const
export type RentalFeeGroup = keyof typeof rentalFeeGroupLabels

export interface RentalFeeSnapshot {
  feeId: string
  code: string
  name: string
  feeType: string
  version: number
  pricingUnit: string
  quantityUnit: 'item' | 'set' | null
  priceCents: number
  quantity: number
  maxQuantity: number | null
  maxDays: number | null
  billableQuantity: number
  amountCents: number
  excludeFromCommission: boolean
}
