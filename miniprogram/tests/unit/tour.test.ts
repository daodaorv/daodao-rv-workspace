import test from 'node:test'
import assert from 'node:assert/strict'

import {
  TOUR_PAYMENT_METHODS,
  buildTourOrderCache,
  getTourOrderCacheKey
} from '../../utils/tour.ts'

test('buildTourOrderCache keeps core tour order fields and tags orderType', () => {
  assert.deepEqual(
    buildTourOrderCache({
      orderId: 'tour_booking_001',
      orderNo: 'TR202604210001',
      amount: 12840,
      tourId: 'tour_001',
      tourTitle: '川西秘境房车深度游',
      batchId: 'tour_batch_001',
      batchDate: '2026-06-18',
      startDate: '2026-06-18T09:00:00.000Z',
      endDate: '2026-06-24T18:00:00.000Z'
    }),
    {
      orderType: 'tour',
      orderId: 'tour_booking_001',
      orderNo: 'TR202604210001',
      amount: 12840,
      tourId: 'tour_001',
      tourTitle: '川西秘境房车深度游',
      batchId: 'tour_batch_001',
      batchDate: '2026-06-18',
      startDate: '2026-06-18T09:00:00.000Z',
      endDate: '2026-06-24T18:00:00.000Z'
    }
  )
})

test('getTourOrderCacheKey is stable per order number', () => {
  assert.equal(getTourOrderCacheKey('TR202604210001'), 'tour_order_TR202604210001')
})

test('tour payment methods stay within MVP scope', () => {
  assert.deepEqual(TOUR_PAYMENT_METHODS, ['balance', 'wechat', 'alipay'])
  assert.equal(TOUR_PAYMENT_METHODS.includes('bank_transfer' as never), false)
})
