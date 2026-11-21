import test from 'node:test'
import assert from 'node:assert/strict'
import { getRentalRefundSummaryCard } from '../../pages/order/refund-summary.ts'

test('shows an entitlement-only rental settlement without a cash refund order', () => {
  const summary = { totalAmount: 0, succeededAmount: 0, processingAmount: 0, latestStatus: null, items: [] }
  assert.equal(getRentalRefundSummaryCard(summary), null)
  const card = getRentalRefundSummaryCard({ ...summary, settlement: {
    depositAmount: 0, rateRefundableFeeAmount: 0, cashRefundAmount: 0, benefitRefundAmount: 50,
    benefitRefundStatus: 'COMPLETED', cashRefundStatus: 'completed', settlementStatus: 'completed'
  } })
  assert.equal(card?.statusText, '已结算')
  assert.equal(card?.hasRefundOrders, false)
  assert.equal(card?.settlement?.benefitStatusText, '已返还')
})

test('uses the channel refund status when a refund order exists and flags unknown codes', () => {
  const item = { refundNo: 'R1', amount: 12, status: 'abnormal', reason: '', createdAt: '', succeededAt: null }
  const summary = { totalAmount: 12, succeededAmount: 0, processingAmount: 0, latestStatus: ' ABNORMAL ', items: [item] }
  assert.equal(getRentalRefundSummaryCard(summary)?.statusText, '退款异常')
  const card = getRentalRefundSummaryCard({ ...summary, settlement: {
    depositAmount: 12, rateRefundableFeeAmount: 0, cashRefundAmount: 12, benefitRefundAmount: 0,
    benefitRefundStatus: 'none', cashRefundStatus: 'pending', settlementStatus: 'pending'
  } })
  assert.equal(card?.hasRefundOrders, true)
  assert.equal(card?.statusText, '退款异常')
  assert.equal(card?.settlement?.statusText, '待结算')
  assert.equal(getRentalRefundSummaryCard({ ...summary, latestStatus: '__proto__' })?.statusText, '退款状态待核查')
  assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason: 'timeout' }] })?.reasonText, '支付超时')
  assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason: '支付成功后4小时内未确认库存，订单自动取消并原路退款' }] })?.reasonText, '库存确认超时')
  assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason: '内部人工备注' }] })?.reasonText, '')
  for (const reason of ['new_refund_reason', 'new-refund-reason', 'unknown', 'constructor', '__proto__']) {
    assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason }] })?.reasonText, '退款原因待核查')
  }
  for (const reason of ['管理端取消租赁订单', 'PC 管理端取消订单', 'admin-console detail cancel']) {
    assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason }] })?.reasonText, '管理员取消')
  }
  assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason: '订单改价退款：内部人工备注' }] })?.reasonText, '订单改价退款')
  assert.equal(getRentalRefundSummaryCard({ ...summary, items: [{ ...item, reason: '用户拒绝提车：内部交接记录' }] })?.reasonText, '拒绝取车')
})
