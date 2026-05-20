import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CAMPSITE_PAYMENT_METHODS,
  buildCampsiteOrderCache,
  getCampsiteOrderCacheKey,
  normalizeCampsiteDetail,
  normalizeCampsiteListResponse,
  normalizeCampsiteReviewsResponse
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

test('campsite normalizers rewrite placeholder images and null lists before render', () => {
  assert.deepEqual(
    normalizeCampsiteListResponse({
      list: [
        {
          id: 'campsite-placeholder',
          name: '占位营地',
          image: 'https://example.com/campsite/cover.jpg',
          images: ['https://example.com/campsite/gallery.jpg'],
          tags: null
        }
      ],
      total: 1,
      page: 1,
      pageSize: 10,
      hasMore: null
    }).list[0],
    {
      id: 'campsite-placeholder',
      name: '占位营地',
      image: '/static/images/campsite-1.jpg',
      images: ['/static/images/campsite-1.jpg'],
      tags: [],
      rating: 0,
      reviewCount: 0,
      distance: 0,
      price: 0,
      availableSites: 0,
      isHot: false,
      address: ''
    }
  )

  assert.deepEqual(normalizeCampsiteListResponse({ list: null }).list, [])

  const detail = normalizeCampsiteDetail({
    id: 'campsite-placeholder',
    images: ['https://example.com/campsite/detail.jpg'],
    features: null,
    facilities: null,
    siteTypes: null,
    checkInNotices: null,
    cancellationPolicy: null,
    reviews: [
      {
        id: 'review-placeholder',
        userAvatar: 'https://example.com/avatar/reviewer.jpg',
        images: ['https://example.com/campsite/review.jpg']
      }
    ]
  })
  assert.deepEqual(detail.images, ['/static/images/campsite-1.jpg'])
  assert.deepEqual(detail.features, [])
  assert.deepEqual(detail.facilities, [])
  assert.deepEqual(detail.siteTypes, [])
  assert.deepEqual(detail.checkInNotices, [])
  assert.deepEqual(detail.cancellationPolicy, [])
  assert.equal(detail.reviews[0].userAvatar, '/static/default-avatar.png')
  assert.deepEqual(detail.reviews[0].images, ['/static/images/campsite-1.jpg'])

  assert.deepEqual(normalizeCampsiteReviewsResponse({ list: null }).list, [])
})
