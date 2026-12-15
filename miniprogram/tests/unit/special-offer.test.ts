import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildSpecialOfferPickupDateTime,
  specialPickupWindow, nextSpecialPickup, specialReturnMoment, specialOrderIdentity, matchesSpecialBooking, specialOfferBlockReason,
  createEmptySpecialOfferDetail,
  normalizeSpecialOfferDetail,
  normalizeSpecialOfferListItem,
  sanitizeSpecialOfferListParams,
  specialOfferSavings
} from '../../utils/special-offer.ts'

test('套餐优惠按分计算，无有效优惠时返回零', () => {
  assert.equal(specialOfferSavings({ originalPrice: 9000.12, packagePrice: 5999.03 }), 3001.09)
  assert.equal(specialOfferSavings({ originalPrice: 0, packagePrice: 5999 }), 0)
  assert.equal(specialOfferSavings({ originalPrice: 5000, packagePrice: 5999 }), 0)
})

test('sanitizeSpecialOfferListParams trims filters and keeps pagination defaults', () => {
  assert.deepEqual(
    sanitizeSpecialOfferListParams({
      cityId: '  city_5  ',
      priceRange: ' 1000-1500 ',
      sortBy: ' price-asc ',
      page: 0,
      limit: -1
    }),
    {
      cityId: 'city_5',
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

test('当天只选未来时刻、取还门店营业交集、末日过点不能预订', () => {
  const now = Date.parse('2028-05-20T09:30:15+08:00')
  const range = { start: '2028-05-19', end: '2028-05-21' }
  const hours = ['08:00-18:00', '09:00-17:30']
  assert.deepEqual(specialPickupWindow('2028-05-20', hours, now), { start: '09:31', end: '17:30' })
  assert.deepEqual(nextSpecialPickup(range, hours, now), { date: '2028-05-20', time: '09:31' })
  const closed = Date.parse('2028-05-20T17:30:00+08:00')
  assert.deepEqual(nextSpecialPickup(range, hours, closed), { date: '2028-05-21', time: '09:00' })
  assert.equal(nextSpecialPickup({ ...range, end: '2028-05-20' }, hours, closed), null)
  assert.equal(nextSpecialPickup(range, ['08:00-10:00', '15:00-18:00'], now), null)
  assert.equal(specialPickupWindow('2028-05-19', hours, now), null)
  assert.deepEqual(specialReturnMoment('2028-02-28', '09:30', 2), { date: '2028-03-01', time: '09:30' })
})

test('售罄、过期、无候选店禁止预订或复购', () => {
  const now = Date.parse('2028-05-20T10:00:00+08:00')
  const offer = normalizeSpecialOfferDetail({ id: 'offer', remainingQuota: 1, pickupStore: { id: 'a', businessHours: '09:00-18:00' }, returnStores: [{ id: 'b' }], availableTimeRange: { start: '2028-05-19', end: '2028-05-21' } })!
  assert.equal(offer.pickupStore.businessHours, '09:00-18:00')
  assert.equal(specialOfferBlockReason(offer, now), '')
  assert.match(specialOfferBlockReason({ ...offer, remainingQuota: 0 }, now), /售罄/)
  assert.match(specialOfferBlockReason({ ...offer, returnStores: [] }, now), /门店/)
  assert.match(specialOfferBlockReason(offer, now + 2 * 86400000), /有效|结束/)
})

test('保留特惠身份，提交超时只匹配同套餐、车辆、还车店及取车时间的有效订单', () => {
  assert.deepEqual(specialOrderIdentity({ specialOfferId: 'off1' }), { specialOfferId: 'off1', isSpecialOffer: true })
  assert.equal(specialOrderIdentity({ isSpecialOffer: true }).isSpecialOffer, true)
  assert.equal(specialOrderIdentity({}).isSpecialOffer, false)
  const query = { offerId: 'off1', vehicleId: 'v1', returnStoreId: 'b', pickupTime: '2028-05-20T09:30:00+08:00' }
  const order = { specialOfferId: 'off1', status: 'pending', vehicle: { id: 'v1' }, returnStore: { id: 'b' }, pickupTime: '2028-05-20T01:30:00Z' }
  assert.equal(matchesSpecialBooking(order, query), true)
  for (const changed of [{status:'cancelled'}, {specialOfferId:'off2'}, {vehicle:{id:'v2'}}, {returnStore:{id:'c'}}, {pickupTime:'2028-05-20T02:30:00Z'}]) {
    assert.equal(matchesSpecialBooking({ ...order, ...changed }, query), false)
  }
})
