import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildNextRentalCreatePayload, canUseNextRentalCreate, normalizeNextRentalList, normalizeNextRentalOrder, normalizeNextRentalPrice } from '../../utils/rental-next-adapter.ts'

describe('租赁新后端适配', () => {
  test('只允许带价格版本、金额和幂等键的基础订单切换', () => {
    assert.equal(canUseNextRentalCreate({ totalAmount: 1200, priceVersion: 'v1', idempotencyKey: 'k' }), true)
    assert.equal(canUseNextRentalCreate({ totalAmount: 1200, priceVersion: '', idempotencyKey: 'k' }), false)
  })
  test('归一化报价和订单字段', () => {
    assert.equal(normalizeNextRentalPrice({ subtotalAmount: 1000, totalAmount: 1200, priceVersion: 'v1' }).rentalFee, 1000)
    const order = normalizeNextRentalOrder({ id: 7, totalAmount: 1200, status: 'pending_payment' })
    assert.deepEqual({ id: order.id, orderNo: order.orderNo, totalAmount: order.totalAmount }, { id: '7', orderNo: '7', totalAmount: 1200 })
  })
  test('构造新后端订单必需字段', () => {
    assert.deepEqual(buildNextRentalCreatePayload({ vehicleId: '1' } as any, 1200, 'v1', 'k'), { vehicleId: '1', totalAmount: 1200, priceVersion: 'v1', idempotencyKey: 'k' })
  })
  test('归一化若依订单分页响应', () => {
    const page = normalizeNextRentalList({ rows: [{ id: 7, orderNo: 'R7', totalAmount: 1200 }], total: 1, pageNum: 1, pageSize: 20 })
    assert.equal(page.orders[0].orderNo, 'R7')
    assert.deepEqual(page.pagination, { current: 1, pageSize: 20, total: 1, pages: 1 })
  })
})
