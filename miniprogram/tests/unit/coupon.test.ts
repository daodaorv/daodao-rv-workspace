import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  COUPON_QUERY_PAGE_SIZE_LIMIT,
  getApplicableRentalCouponDays,
  getCouponExpiryDays,
  isCouponExpiringSoon,
  normalizeCouponListParams,
  normalizeCouponCategories,
  normalizeCouponDetailPayload,
  normalizeCouponListPayload,
  normalizeCouponStatus,
  normalizeUserCouponItem
} from '../../utils/coupon.ts'

test('daily rental coupons display only the eligible days in the current rental', () => {
  assert.equal(getApplicableRentalCouponDays(3, 7), 3)
  assert.equal(getApplicableRentalCouponDays(7, 2), 2)
  assert.equal(getApplicableRentalCouponDays(7, 0, 4), 0)
  assert.equal(getApplicableRentalCouponDays(7, null, 4), 4)
  assert.equal(getApplicableRentalCouponDays(7, -1), 0)
})

test('normalizeCouponListPayload accepts nested list payloads and coerces coupon fields', () => {
  const payload = normalizeCouponListPayload(
    {
      list: [
        {
          couponId: 'CP100',
          title: '新人券',
          amount: '88',
          thresholdAmount: '500',
          scope: '房车租赁订单',
          expiryDate: '2099-12-31',
          userLimit: '1',
          memberOnly: true,
          hot: true
        },
        null,
        'invalid'
      ],
      total: '12',
      page: '2',
      pageSize: '20'
    },
    normalizeUserCouponItem
  )

  assert.equal(payload.list.length, 1)
  assert.deepEqual(payload.list[0], {
    id: 'CP100',
    name: '新人券',
    type: 'discount',
    amount: 88,
    minAmount: 500,
    condition: '满500元可用',
    scope: '房车租赁订单',
    validity: '有效期至2099-12-31',
    validFrom: '',
    validTo: '2099-12-31',
    description: '满500元可用',
    stackRule: '以券面说明为准',
    specialLimit: '',
    price: 0,
    stock: 0,
    claimed: false,
    soldOut: true,
    isNew: false,
    isVip: true,
    isHot: true,
    badge: '',
    limitPerUser: 1,
    applicableProducts: ['vehicle'],
    couponKind: 'amount_discount',
    unit: 'amount',
    quantity: 1,
    remainingUnits: 1,
    reservedUnits: 0,
    usableDays: undefined,
    status: 'available',
    usedDate: undefined,
    orderId: undefined
  })
  assert.equal(payload.total, 12)
  assert.equal(payload.page, 2)
  assert.equal(payload.pageSize, 20)
  assert.equal(payload.hasMore, false)
})

test('normalizeCouponDetailPayload falls back across variant field names', () => {
  const coupon = normalizeCouponDetailPayload({
    data: {
      id: 'CP200',
      name: '营地折扣券',
      category: 'rate',
      faceValue: 60,
      minimumAmount: 300,
      desc: '营地下单可用',
      validityText: '领取后15天内有效',
      applicableScopes: ['campsite'],
      salePrice: 9.9,
      remainingStock: 5,
      hasClaimed: true
    }
  })

  assert.equal(coupon.id, 'CP200')
  assert.equal(coupon.type, 'rate')
  assert.equal(coupon.scope, '营地预订订单')
  assert.equal(coupon.price, 9.9)
  assert.equal(coupon.stock, 5)
  assert.equal(coupon.claimed, true)
  assert.equal(coupon.soldOut, false)
})

test('normalizeCouponCategories returns defaults when backend payload is unusable', () => {
  const categories = normalizeCouponCategories({ foo: 'bar' })

  assert.deepEqual(categories, [
    { id: 'all', name: '全部' },
    { id: 'discount', name: '满减券' },
    { id: 'rate', name: '折扣券' },
    { id: 'daily', name: '日租抵扣' },
    { id: 'service', name: '服务费减免' },
    { id: 'special', name: '特殊券种' }
  ])
})

test('normalizeCouponStatus and expiry helpers classify used and expiring coupons defensively', () => {
  const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
  const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  assert.equal(normalizeCouponStatus('redeemed', futureDate, ''), 'used')
  assert.equal(normalizeCouponStatus('available', pastDate, ''), 'expired')
  assert.equal(isCouponExpiringSoon(futureDate, 'available'), true)
  assert.equal(isCouponExpiringSoon(futureDate, 'used'), false)
  assert.ok(getCouponExpiryDays(futureDate) >= 1)
})

test('normalizeCouponListParams clamps pageSize to backend pagination contract', () => {
  assert.equal(COUPON_QUERY_PAGE_SIZE_LIMIT, 50)
  assert.deepEqual(normalizeCouponListParams({ status: 'unused', page: 0, pageSize: 100 }), {
    status: 'unused',
    page: 1,
    pageSize: 50
  })
  assert.deepEqual(normalizeCouponListParams({ page: 2, pageSize: 20 }), {
    page: 2,
    pageSize: 20
  })
  assert.equal(normalizeCouponListParams(undefined), undefined)
})


test('normalizes daily rental coupons as usable days instead of amount money', () => {
  const coupon = normalizeUserCouponItem({
    id: 'DAY1', name: '日租抵用券', couponKind: 'daily_rental_day', unit: 'day',
    quantity: 3, remainingUnits: 2, reservedUnits: 1, type: 'daily', amount: 0
  })
  assert.equal(coupon.couponKind, 'daily_rental_day')
  assert.equal(coupon.unit, 'day')
  assert.equal(coupon.usableDays, 1)
  assert.equal(coupon.remainingUnits, 2)
})

test('rental confirmation passes its duration to the daily-rental coupon picker', () => {
  const confirm = readFileSync(new URL('../../pages/order/confirm.vue', import.meta.url), 'utf8')
  const picker = readFileSync(new URL('../../pages/order/select-coupon.vue', import.meta.url), 'utf8')
  assert.match(confirm, /const productType = isSpecialOffer\.value \? 'special-offer' : 'vehicle'/)
  assert.match(confirm, /productType=\$\{productType\}&rentalDays=\$\{rentalDays\.value\}/)
  assert.match(picker, /if \(productType\.value !== 'vehicle'\) return 0/)
  assert.match(picker, /getApplicableRentalCouponDays\(orderRentalDays\.value \?\? Number\.MAX_SAFE_INTEGER, coupon\.usableDays, coupon\.remainingUnits\)/)
  assert.match(picker, /daily_rental_day.*getRentalCouponDays\(coupon\) <= 0/)
})
