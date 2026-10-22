import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  canUseNextTourBooking,
  buildNextTourBookingPayload,
  normalizeNextTourBooking
} from '../../utils/tour-next-adapter.ts'

describe('旅游报名新后端适配', () => {
  test('只有基础报名才允许切换新后端', () => {
    assert.equal(canUseNextTourBooking({ serviceDate: '2026-11-01', amountSnapshot: 1200, idempotencyKey: 'tour-1' }), true)
    assert.equal(canUseNextTourBooking({ serviceDate: '2026-11-01', amountSnapshot: 1260, idempotencyKey: 'tour-1', insurancePlanId: '12' }), true)
    assert.equal(canUseNextTourBooking({ serviceDate: '2026-11-01', amountSnapshot: 1240, idempotencyKey: 'tour-1', additionalServices: [{ id: '18', name: '接送', quantity: 1 }] }), true)
    assert.equal(canUseNextTourBooking({ serviceDate: '2026-11-01', amountSnapshot: 1200, idempotencyKey: 'tour-1', insurancePlanId: 'i1' }), false)
  })

  test('构造后端需要的幂等、日期和费用快照字段', () => {
    assert.deepEqual(buildNextTourBookingPayload({ tourId: '12', adults: 2, children: 1, serviceDate: '2026-11-01', amountSnapshot: 1260, idempotencyKey: 'tour-1', insurancePlanId: '12', additionalServices: [{ id: '18', quantity: 1 }] }), {
      tourId: '12', adults: 2, children: 1, serviceDate: '2026-11-01', amountSnapshot: 1260, idempotencyKey: 'tour-1', insurancePlanId: '12', additionalServices: [{ id: '18', quantity: 1 }]
    })
  })

  test('兼容新后端 orderId/totalPrice 字段缺省为内部 id/totalAmount', () => {
    assert.deepEqual(normalizeNextTourBooking({ id: 9, orderNo: 'T9', totalAmount: 1200, status: 'created' }), {
      id: 9, orderId: 9, orderNo: 'T9', totalAmount: 1200, totalPrice: 1200, status: 'created'
    })
  })
})
