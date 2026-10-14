import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('小程序 API 不暴露已无当前调用方的孤儿查询封装', async () => {
  const [coupon, membership, rating, tour] = await Promise.all([
    readFile(new URL('../../api/coupon.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../api/membership.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../api/rating.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../api/tour.ts', import.meta.url), 'utf8')
  ])

  assert.doesNotMatch(coupon, /export function getAvailableCoupons/)
  assert.doesNotMatch(membership, /export const getMembershipBenefits/)
  assert.doesNotMatch(rating, /export const getRatingDetail/)
  assert.doesNotMatch(tour, /export const getHotTours/)
  assert.doesNotMatch(tour, /export const getRecommendedTours/)
})
