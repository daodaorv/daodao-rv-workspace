import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  buildNextCampsiteBookingPayload,
  canUseNextCampsiteBooking,
  normalizeNextCampsiteBooking
} from '../../utils/campsite-next-adapter.ts'

describe('营地预订新后端适配', () => {
  test('只有基础营地预订才允许切换新后端', () => {
    assert.equal(canUseNextCampsiteBooking({
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03',
      amountSnapshot: 600,
      idempotencyKey: 'campsite-1'
    }), true)
    assert.equal(canUseNextCampsiteBooking({
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03',
      amountSnapshot: 600,
      idempotencyKey: 'campsite-1',
      insurancePlanId: '12'
    }), true)
    assert.equal(canUseNextCampsiteBooking({
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03',
      amountSnapshot: 600,
      idempotencyKey: 'campsite-1',
      additionalServices: [{ id: '18', quantity: 1 }]
    }), true)
    assert.equal(canUseNextCampsiteBooking({
      checkInDate: '2026-11-01', checkOutDate: '2026-11-03', amountSnapshot: 600, idempotencyKey: 'campsite-1', insurancePlanId: 'i1'
    }), false)
  })

  test('构造新后端需要的日期、费用快照和幂等字段', () => {
    assert.deepEqual(buildNextCampsiteBookingPayload({
      campsiteId: 'camp-1',
      siteTypeId: 'site-1',
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03',
      guests: 2,
      contactName: '张三',
      contactPhone: '13800000000',
      remark: '基础预订',
      amountSnapshot: 600,
      idempotencyKey: 'campsite-1', insurancePlanId: '12', additionalServices: [{ id: '18', quantity: 1 }]
    }), {
      campsiteId: 'camp-1',
      siteTypeId: 'site-1',
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-03',
      guests: 2,
      contactName: '张三',
      contactPhone: '13800000000',
      remark: '基础预订',
      amountSnapshot: 600,
      idempotencyKey: 'campsite-1', insurancePlanId: '12', additionalServices: [{ id: '18', quantity: 1 }]
    })
  })

  test('兼容新后端使用 id/totalAmount 返回的订单字段', () => {
    assert.deepEqual(normalizeNextCampsiteBooking({
      id: 9,
      orderNo: 'C9',
      totalAmount: 600,
      status: 'created'
    }), {
      id: 9,
      orderId: 9,
      orderNo: 'C9',
      totalAmount: 600,
      totalPrice: 600,
      status: 'created'
    })
  })
})
