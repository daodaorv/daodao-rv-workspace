import { describe, expect, it } from 'vitest'
import {
  buildAdminSpecialOfferUpdatePlan,
  createEditableAdminSpecialOfferDraft,
  evaluateAdminSpecialOfferLoad,
  normalizeAdminSpecialOfferListPayload,
  normalizeAdminSpecialOfferPayload,
  normalizeAdminSpecialOfferStatusFilter
} from '@/modules/special-offers/special-offer-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('special offers page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateAdminSpecialOfferLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminSpecialOfferLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeAdminSpecialOfferStatusFilter(' active ')).toBe('active')
    expect(normalizeAdminSpecialOfferStatusFilter(' all ')).toBeUndefined()
    expect(normalizeAdminSpecialOfferStatusFilter('   ')).toBeUndefined()
  })

  it('normalizes special-offer payloads and list payloads', () => {
    expect(
      normalizeAdminSpecialOfferListPayload(
        {
          offers: [
            {
              id: ' offer_001 ',
              routeKey: ' admin-contract-route ',
              route: {
                from: ' 杭州 ',
                to: ' 宁波 '
              },
              vehicle: {
                id: ' vehicle_002 ',
                name: ' 宽体房车 ',
                vehicleType: ' motorhome ',
                image: ' /vehicle.jpg ',
                images: ['/vehicle.jpg', ''],
                seats: 4,
                beds: 2,
                features: [' 露营桌椅 ', '', 1],
                specifications: [
                  {
                    label: ' 座位数 ',
                    value: ' 4 座 '
                  }
                ]
              },
              packagePrice: 1880,
              originalPrice: 2280,
              rentalDays: 4,
              availableTimeRange: {
                start: ' 2026-05-22 ',
                end: ' 2026-07-01 '
              },
              remainingQuota: 5,
              totalQuota: 8,
              announcement: ' 更新后的特惠套餐配置 ',
              pickupStore: {
                id: ' store_sh_001 ',
                name: ' 上海门店 ',
                address: ' 上海市黄浦区示例路 1 号 '
              },
              returnStore: {
                id: ' store_hz_001 ',
                name: ' 杭州门店 ',
                address: ' 杭州市西湖区示例路 2 号 '
              },
              packageIncludes: [
                { name: ' 车辆租金 ', description: ' 4天3晚固定套餐 ' },
                { name: '', description: '' }
              ],
              bookingNotices: [' 套餐名额有限，以订单创建成功并锁定库存为准。', '', '请至少提前30分钟前往门店完成取车核验。'],
              cancellationPolicy: [
                { condition: ' 出发前72小时以上取消 ', result: ' 支持全额退款 ' },
                { condition: '', result: '' }
              ],
              active: true,
              sort: 7,
              bookedCount: 2,
              createdAt: ' 2026-05-05T00:00:00.000Z ',
              updatedAt: ' 2026-05-05T01:00:00.000Z '
            },
            { id: '   ' }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        fallbackPagination
      )
    ).toEqual({
      offers: [
        {
          id: 'offer_001',
          routeKey: 'admin-contract-route',
          route: {
            from: '杭州',
            to: '宁波'
          },
          vehicle: {
            id: 'vehicle_002',
            name: '宽体房车',
        vehicleType: 'motorhome',
            image: '/vehicle.jpg',
            images: ['/vehicle.jpg'],
            seats: 4,
            beds: 2,
            features: ['露营桌椅'],
            specifications: [
              {
                label: '座位数',
                value: '4 座'
              }
            ]
          },
          packagePrice: 1880,
          originalPrice: 2280,
          rentalDays: 4,
          availableTimeRange: {
            start: '2026-05-22',
            end: '2026-07-01'
          },
          remainingQuota: 5,
          totalQuota: 8,
          announcement: '更新后的特惠套餐配置',
          pickupStore: {
            id: 'store_sh_001',
            name: '上海门店',
            address: '上海市黄浦区示例路 1 号'
          },
          returnStore: {
            id: 'store_hz_001',
            name: '杭州门店',
            address: '杭州市西湖区示例路 2 号'
          },
          packageIncludes: [
            {
              name: '车辆租金',
              description: '4天3晚固定套餐'
            }
          ],
          bookingNotices: ['套餐名额有限，以订单创建成功并锁定库存为准。', '请至少提前30分钟前往门店完成取车核验。'],
          cancellationPolicy: [
            {
              condition: '出发前72小时以上取消',
              result: '支持全额退款'
            }
          ],
          active: true,
          sort: 7,
          bookedCount: 2,
          createdAt: '2026-05-05T00:00:00.000Z',
          updatedAt: '2026-05-05T01:00:00.000Z'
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

  it('creates editable drafts from normalized special-offer records', () => {
    const normalized = normalizeAdminSpecialOfferPayload({
      id: ' offer_002 ',
      routeKey: ' admin-contract-route ',
      route: {
        from: ' 杭州 ',
        to: ' 宁波 '
      },
      vehicle: {
        id: ' vehicle_002 ',
        name: ' 宽体房车 ',
        vehicleType: ' motorhome ',
        image: ' /vehicle.jpg ',
        images: ['/vehicle.jpg'],
        seats: 4,
        beds: 2,
        features: [' 露营桌椅 '],
        specifications: [
          {
            label: ' 座位数 ',
            value: ' 4 座 '
          }
        ]
      },
      packagePrice: 1880,
      originalPrice: 2280,
      rentalDays: 4,
      availableTimeRange: {
        start: ' 2026-05-22 ',
        end: ' 2026-07-01 '
      },
      remainingQuota: 5,
      totalQuota: 8,
      announcement: ' 更新后的特惠套餐配置 ',
      pickupStore: {
        id: ' store_sh_001 ',
        name: ' 上海门店 ',
        address: ' 上海市黄浦区示例路 1 号 '
      },
      returnStore: {
        id: ' store_hz_001 ',
        name: ' 杭州门店 ',
        address: ' 杭州市西湖区示例路 2 号 '
      },
      packageIncludes: [
        { name: ' 车辆租金 ', description: ' 4天3晚固定套餐 ' },
        { name: ' 交付指引 ', description: ' 门店现场交付与使用说明 ' }
      ],
      bookingNotices: [' 套餐名额有限，以订单创建成功并锁定库存为准。', ' 请至少提前30分钟前往门店完成取车核验。 '],
      cancellationPolicy: [
        { condition: ' 出发前72小时以上取消 ', result: ' 支持全额退款 ' },
        { condition: ' 出发前72小时内取消 ', result: ' 按平台规则收取违约费用 ' }
      ],
      active: true,
      sort: 7
    })

    expect(createEditableAdminSpecialOfferDraft(normalized)).toEqual({
      routeKey: 'admin-contract-route',
      routeFrom: '杭州',
      routeTo: '宁波',
      vehicleId: 'vehicle_002',
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_hz_001',
      packagePrice: 1880,
      originalPrice: 2280,
      rentalDays: 4,
      totalQuota: 8,
      availableStartDate: '2026-05-22',
      availableEndDate: '2026-07-01',
      announcement: '更新后的特惠套餐配置',
      packageIncludesText: '车辆租金 | 4天3晚固定套餐\n交付指引 | 门店现场交付与使用说明',
      bookingNoticesText: '套餐名额有限，以订单创建成功并锁定库存为准。\n请至少提前30分钟前往门店完成取车核验。',
      cancellationPolicyText: '出发前72小时以上取消 | 支持全额退款\n出发前72小时内取消 | 按平台规则收取违约费用',
      active: true,
      sort: 7
    })
  })

  it('builds guarded special-offer update plans', () => {
    expect(
      buildAdminSpecialOfferUpdatePlan({
        activeOfferId: 'offer_001',
        offerId: 'offer_001',
        routeKey: 'admin-contract-route',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreId: 'store_hz_001',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        announcement: '更新后的特惠套餐配置',
        packageIncludesText: '车辆租金 | 4天3晚固定套餐',
        bookingNoticesText: '套餐名额有限，以订单创建成功并锁定库存为准。',
        cancellationPolicyText: '出发前72小时以上取消 | 支持全额退款',
        active: false,
        sort: 2
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildAdminSpecialOfferUpdatePlan({
        activeOfferId: '',
        offerId: '',
        routeKey: 'admin-contract-route',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreId: 'store_hz_001',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        announcement: '更新后的特惠套餐配置',
        packageIncludesText: '车辆租金 | 4天3晚固定套餐',
        bookingNoticesText: '套餐名额有限，以订单创建成功并锁定库存为准。',
        cancellationPolicyText: '出发前72小时以上取消 | 支持全额退款',
        active: false,
        sort: 2
      })
    ).toEqual({ status: 'invalid', message: 'missing special offer id' })

    expect(
      buildAdminSpecialOfferUpdatePlan({
        activeOfferId: '',
        offerId: 'offer_001',
        routeKey: '   ',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreId: 'store_hz_001',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        announcement: '更新后的特惠套餐配置',
        packageIncludesText: '车辆租金 | 4天3晚固定套餐',
        bookingNoticesText: '套餐名额有限，以订单创建成功并锁定库存为准。',
        cancellationPolicyText: '出发前72小时以上取消 | 支持全额退款',
        active: false,
        sort: 2
      })
    ).toEqual({ status: 'invalid', message: '请填写线路编码' })

    expect(
      buildAdminSpecialOfferUpdatePlan({
        activeOfferId: '',
        offerId: 'offer_001',
        routeKey: ' Admin-Contract-Route-Updated ',
        routeFrom: ' 杭州 ',
        routeTo: ' 宁波 ',
        vehicleId: ' vehicle_002 ',
        pickupStoreId: ' store_sh_001 ',
        returnStoreId: ' store_hz_001 ',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: ' 2026-05-22 ',
        availableEndDate: ' 2026-07-01 ',
        announcement: ' 更新后的特惠套餐配置 ',
        packageIncludesText: '车辆租金 | 4天3晚固定套餐\n交付指引 | 门店现场交付与使用说明',
        bookingNoticesText: '套餐名额有限，以订单创建成功并锁定库存为准。\n请至少提前30分钟前往门店完成取车核验。',
        cancellationPolicyText: '出发前72小时以上取消 | 支持全额退款',
        active: false,
        sort: 2
      })
    ).toEqual({
      status: 'ready',
      offerId: 'offer_001',
      payload: {
        routeKey: 'admin-contract-route-updated',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreId: 'store_hz_001',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        announcement: '更新后的特惠套餐配置',
        packageIncludes: [
          {
            name: '车辆租金',
            description: '4天3晚固定套餐'
          },
          {
            name: '交付指引',
            description: '门店现场交付与使用说明'
          }
        ],
        bookingNotices: ['套餐名额有限，以订单创建成功并锁定库存为准。', '请至少提前30分钟前往门店完成取车核验。'],
        cancellationPolicy: [
          {
            condition: '出发前72小时以上取消',
            result: '支持全额退款'
          }
        ],
        active: false,
        sort: 2
      }
    })
  })
})
