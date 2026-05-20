import test from 'node:test'
import assert from 'node:assert/strict'

import {
  TOUR_PAYMENT_METHODS,
  buildTourOrderCache,
  getTourOrderCacheKey,
  normalizeTourDetail,
  normalizeTourListResponse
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

test('tour normalizers rewrite placeholder images and null lists before render', () => {
  assert.deepEqual(
    normalizeTourListResponse({
      list: [
        {
          id: 'tour-placeholder',
          title: '占位线路',
          image: 'https://example.com/tour/cover.jpg',
          images: ['https://example.com/tour/gallery.jpg'],
          tags: null,
          status: ''
        }
      ],
      total: 1,
      page: 1,
      pageSize: 10,
      hasMore: null
    }).list[0],
    {
      id: 'tour-placeholder',
      title: '占位线路',
      image: '/static/images/tour-1.jpg',
      images: ['/static/images/tour-1.jpg'],
      tags: [],
      days: 0,
      minPeople: 0,
      maxPeople: 0,
      currentPeople: 0,
      price: 0,
      childPrice: 0,
      status: 'recruiting',
      isHot: false,
      available: 0
    }
  )

  assert.deepEqual(normalizeTourListResponse({ list: null }).list, [])

  const detail = normalizeTourDetail({
    id: 'tour-placeholder',
    images: ['https://example.com/tour/detail.jpg'],
    tags: null,
    batches: null,
    itinerary: null,
    priceIncludes: null,
    priceExcludes: null,
    bookingNotices: null,
    cancellationPolicy: null
  })
  assert.deepEqual(detail.images, ['/static/images/tour-1.jpg'])
  assert.deepEqual(detail.tags, [])
  assert.deepEqual(detail.batches, [])
  assert.deepEqual(detail.itinerary, [])
  assert.deepEqual(detail.priceIncludes, [])
  assert.deepEqual(detail.priceExcludes, [])
  assert.deepEqual(detail.bookingNotices, [])
  assert.deepEqual(detail.cancellationPolicy, [])
})
