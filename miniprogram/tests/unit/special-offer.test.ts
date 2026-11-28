import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildSpecialOfferPickupDateTime,
  createEmptySpecialOfferDetail,
  normalizeSpecialOfferDetail,
  normalizeSpecialOfferListItem,
  sanitizeSpecialOfferListParams
} from '../../utils/special-offer.ts'

test('sanitizeSpecialOfferListParams trims filters and keeps pagination defaults', () => {
  assert.deepEqual(
    sanitizeSpecialOfferListParams({
      route: '  hangzhou  ',
      priceRange: ' 1000-1500 ',
      sortBy: ' price-asc ',
      page: 0,
      limit: -1
    }),
    {
      route: 'hangzhou',
      priceRange: '1000-1500',
      sortBy: 'price-asc',
      page: 1,
      limit: 20
    }
  )
})

test('normalizeSpecialOfferListItem filters invalid rows and normalizes nested values', () => {
  assert.equal(normalizeSpecialOfferListItem(null), null)

  assert.deepEqual(
    normalizeSpecialOfferListItem({
      id: ' offer_1 ',
      route: { from: ' 杭州 ', to: ' 千岛湖 ' },
      vehicle: {
        id: ' vehicle_1 ',
        name: ' 大通房车 ',
        image: ' https://img/cover.png ',
        features: [' 自动挡 ', '', null],
        seats: '6',
        beds: 4
      },
      packagePrice: '1280',
      originalPrice: 1680,
      rentalDays: '3',
      availableTimeRange: { start: '2026-05-01', end: '2026-05-03' },
      remainingQuota: '5',
      totalQuota: 10
    }),
    {
      id: 'offer_1',
      route: { from: '杭州', to: '千岛湖' },
      vehicle: {
        id: 'vehicle_1',
        name: '大通房车',
        type: '',
        image: 'https://img/cover.png',
        images: ['https://img/cover.png'],
        seats: 6,
        beds: 4,
        features: ['自动挡'],
        specifications: []
      },
      packagePrice: 1280,
      originalPrice: 1680,
      rentalDays: 3,
      availableTimeRange: { start: '2026-05-01', end: '2026-05-03' },
      remainingQuota: 5,
      totalQuota: 10
    }
  )
})

test('normalizeSpecialOfferListItem rewrites placeholder vehicle images', () => {
  const offer = normalizeSpecialOfferListItem({
    id: 'offer_placeholder',
    vehicle: {
      image: 'https://example.com/vehicle/2-cover.jpg',
      images: ['https://example.com/vehicle/2-cover.jpg']
    }
  })

  assert.equal(offer?.vehicle.image, '/static/default-vehicle.png')
  assert.deepEqual(offer?.vehicle.images, ['/static/default-vehicle.png'])
})

test('normalizeSpecialOfferDetail fills store, includes, policies, and fallback arrays', () => {
  const detail = normalizeSpecialOfferDetail({
    id: 'offer_2',
    route: { from: '上海', to: '舟山' },
    vehicle: {
      name: '旅行家',
      images: ['https://img/a.png'],
      specifications: [{ label: '车型', value: 'C型' }],
      features: ['独立卫浴']
    },
    packagePrice: 1880,
    originalPrice: 2180,
    rentalDays: 4,
    availableTimeRange: { start: '2026-06-01', end: '2026-06-15' },
    remainingQuota: 2,
    totalQuota: 8,
    announcement: ' 限时优惠 ',
    pickupStore: { id: '601', name: '杭州萧山店', address: '萧山机场路1号' },
    returnStores: [{ id: '602', name: '杭州西湖店', address: '西湖大道8号' }, { id: '603', name: '第二门店' }, { name: '无效门店' }],
    packageIncludes: [{ name: '车辆租金', description: '4天3晚' }],
    bookingNotices: [' 请提前到店 '],
    cancellationPolicy: [{ condition: '出发前3天', result: '全额退款' }]
  })

  assert.equal(detail?.announcement, '限时优惠')
  assert.equal(detail?.pickupStore.id, '601')
  assert.deepEqual(detail?.returnStores.map(store => store.id), ['602', '603'])
  assert.deepEqual(detail?.packageIncludes, [{ name: '车辆租金', description: '4天3晚' }])
  assert.deepEqual(detail?.bookingNotices, ['请提前到店'])
  assert.deepEqual(detail?.cancellationPolicy, [{ condition: '出发前3天', result: '全额退款' }])
})

test('createEmptySpecialOfferDetail returns safe empty structure', () => {
  const detail = createEmptySpecialOfferDetail()
  assert.equal(detail.id, '')
  assert.deepEqual(detail.vehicle.images, [])
  assert.deepEqual(detail.packageIncludes, [])
  assert.equal(detail.rentalDays, 1)
})

test('buildSpecialOfferPickupDateTime builds RFC3339 pickup timestamp', () => {
  assert.equal(buildSpecialOfferPickupDateTime('2026-05-03', '09:30'), '2026-05-03T09:30:00+08:00')
  assert.equal(buildSpecialOfferPickupDateTime('', '09:30'), '')
})
