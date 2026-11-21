import { describe, expect, it } from 'vitest'
import { getAdditionalChargeStatusName, getBenefitRefundStatusName, getGuaranteeLedgerTitle, getRefundReasonText, getRefundSettlementStatusName, getRefundStatusName } from '@/modules/orders/rental-refund-display'

describe('租赁退款摘要中文展示', () => {
  it('显示附加费用状态并为未知代码提供中文提示', () => {
    expect(getAdditionalChargeStatusName(' PENDING_CONFIRMATION ')).toBe('待客户确认')
    expect(getAdditionalChargeStatusName('pending_payment')).toBe('待支付')
    expect(getAdditionalChargeStatusName('paid')).toBe('已支付')
    expect(getAdditionalChargeStatusName('constructor')).toBe('费用状态待核查')
    expect(getAdditionalChargeStatusName(null)).toBe('费用状态待核查')
  })
  it('keeps unknown guarantee ledgers separate from violation deposits', () => {
    expect(getGuaranteeLedgerTitle('rental_deposit')).toBe('车辆保证金台账')
    expect(getGuaranteeLedgerTitle('violation_deposit')).toBe('违章保证金台账')
    expect(getGuaranteeLedgerTitle('__proto__')).toBe('保证金台账类型待核查')
  })
  it('区分权益已返还、无需返还与未知状态', () => {
    expect(getBenefitRefundStatusName('COMPLETED')).toBe('已返还')
    expect(getBenefitRefundStatusName('none')).toBe('无需返还')
    expect(getBenefitRefundStatusName('pending')).toBe('待返还')
    expect(getBenefitRefundStatusName('unknown')).toBe('返还状态待核查')
  })
  it('区分未退款、渠道异常和未知状态', () => {
    expect(getRefundStatusName(null)).toBe('无退款')
    expect(getRefundStatusName('ABNORMAL')).toBe('退款异常')
    expect(getRefundStatusName('__proto__')).toBe('退款状态待核查')
    expect(getRefundSettlementStatusName('COMPLETED')).toBe('已结算')
    expect(getRefundSettlementStatusName('processing')).toBe('结算处理中')
  })

  it('翻译退款来源代码并保留操作员填写的具体原因', () => {
    expect(getRefundReasonText(' contract_refusal ')).toBe('拒签租赁合同')
    expect(getRefundReasonText('用户明确拒签租赁主合同')).toBe('拒签租赁合同')
    expect(getRefundReasonText('支付成功后4小时内未确认库存，订单自动取消并原路退款')).toBe('库存确认超时')
    expect(getRefundReasonText('用户拒绝提车：已登记现场交接情况')).toBe('用户拒绝提车：已登记现场交接情况')
    expect(getRefundReasonText('库存不足，已电话联系客户')).toBe('库存不足，已电话联系客户')
    for (const reason of ['管理端取消租赁订单', 'PC 管理端取消订单', 'admin-console detail cancel']) {
      expect(getRefundReasonText(reason)).toBe('管理员取消')
    }
    for (const reason of ['new_refund_reason', 'new-refund-reason', 'unknown', 'constructor', '__proto__']) {
      expect(getRefundReasonText(reason)).toBe('退款原因待核查')
    }
    expect(getRefundReasonText('Customer changed plans')).toBe('Customer changed plans')
    expect(getRefundReasonText('')).toBe('未填写原因')
  })
})
