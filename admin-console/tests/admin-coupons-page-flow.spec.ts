import { describe, expect, it } from 'vitest'
import {
  buildAdminCouponStatusPlan,
  evaluateAdminCouponLoad,
  normalizeAdminCouponCategoryFilter,
  normalizeAdminCouponListPayload,
  normalizeAdminCouponStatusFilter
} from '@/modules/coupons/coupons-page-logic'

describe('admin coupons page flow', () => {
  it('guards duplicate loads', () => {
    expect(evaluateAdminCouponLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminCouponLoad({ loading: false })).toEqual({ status: 'ready' })
  })

  it('normalizes filters and list payloads', () => {
    expect(normalizeAdminCouponStatusFilter(' all ')).toBeUndefined()
    expect(normalizeAdminCouponStatusFilter(' active ')).toBe('active')
    expect(normalizeAdminCouponCategoryFilter(' all ')).toBeUndefined()
    expect(normalizeAdminCouponCategoryFilter(' discount ')).toBe('discount')

    expect(
      normalizeAdminCouponListPayload(
        {
          coupons: [
            {
              id: ' coupon-1 ',
              name: ' 房车租赁满300减30 ',
              type: ' discount ',
              amount: 30,
              minAmount: 300,
              scope: ' 适用于房车租赁订单 ',
              description: ' description ',
              stackRule: ' stack ',
              specialLimit: ' limit ',
              price: 0,
              stock: 50,
              claimedCount: 1,
              availableStock: 49,
              limitPerUser: 1,
              validFrom: '2026-05-01T00:00:00.000Z',
              validTo: '2026-12-31T23:59:59.000Z',
              badge: ' 热销 ',
              isNew: true,
              isVip: false,
              isHot: true,
              categoryCode: ' discount ',
              categoryName: ' 满减券 ',
              applicableProducts: [' vehicle ', 1],
              status: ' active ',
              claimedUserCount: 1,
              createdAt: '2026-05-04T00:00:00.000Z',
              updatedAt: '2026-05-04T00:00:00.000Z'
            }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      coupons: [
        {
          id: 'coupon-1',
          name: '房车租赁满300减30',
          categoryCode: 'discount',
          categoryName: '满减券',
          status: 'active',
          applicableProducts: ['vehicle']
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('builds status action plans', () => {
    const coupon = normalizeAdminCouponListPayload(
      {
        coupons: [
          {
            id: 'coupon-1',
            name: '房车租赁满300减30',
            type: 'discount',
            amount: 30,
            minAmount: 300,
            scope: '适用于房车租赁订单',
            description: '',
            stackRule: '',
            specialLimit: '',
            price: 0,
            stock: 50,
            claimedCount: 1,
            availableStock: 49,
            limitPerUser: 1,
            validFrom: '',
            validTo: '',
            badge: '',
            isNew: false,
            isVip: false,
            isHot: false,
            categoryCode: 'discount',
            categoryName: '满减券',
            applicableProducts: ['vehicle'],
            status: 'active',
            claimedUserCount: 1,
            createdAt: '2026-05-04T00:00:00.000Z',
            updatedAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).coupons[0]

    expect(buildAdminCouponStatusPlan({ activeCouponId: '', coupon, status: 'inactive' })).toEqual({
      status: 'ready',
      couponId: 'coupon-1',
      nextStatus: 'inactive'
    })
    expect(buildAdminCouponStatusPlan({ activeCouponId: 'coupon-1', coupon, status: 'inactive' })).toEqual({
      status: 'busy'
    })
  })
})
