import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CAMPSITE_PAYMENT_METHODS,
  buildCampsiteOrderCache,
  getCampsiteOrderCacheKey
} from '../../utils/campsite.ts'

test('buildCampsiteOrderCache keeps core campsite order fields and tags orderType', () => {
  assert.deepEqual(
    buildCampsiteOrderCache({
      orderId: 'booking_001',
      orderNo: 'CS202604200001',
      amount: 588,
      campsiteId: 'campsite_001',
      campsiteName: '千岛湖房车营地',
      siteTypeId: 'site_001',
      siteTypeName: '湖景营位',
      checkInDate: '2026-05-10',
      checkOutDate: '2026-05-12'
    }),
    {
      orderType: 'campsite',
      orderId: 'booking_001',
      orderNo: 'CS202604200001',
      amount: 588,
      campsiteId: 'campsite_001',
      campsiteName: '千岛湖房车营地',
      siteTypeId: 'site_001',
      siteTypeName: '湖景营位',
      checkInDate: '2026-05-10',
      checkOutDate: '2026-05-12'
    }
  )
})

test('getCampsiteOrderCacheKey is stable per order number', () => {
  assert.equal(getCampsiteOrderCacheKey('CS202604200001'), 'campsite_order_CS202604200001')
})

test('campsite payment methods stay within MVP scope', () => {
  assert.deepEqual(CAMPSITE_PAYMENT_METHODS, ['balance', 'wechat', 'alipay'])
  assert.equal(CAMPSITE_PAYMENT_METHODS.includes('bank_transfer' as never), false)
})
