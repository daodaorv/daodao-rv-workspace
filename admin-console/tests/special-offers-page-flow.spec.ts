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
              returnStores: [{
                id: ' store_hz_001 ',
                name: ' 杭州门店 ',
                address: ' 杭州市西湖区示例路 2 号 '
              }],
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
          saleReason: '',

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
          returnStores: [{
            id: 'store_hz_001',
            name: '杭州门店',
            address: '杭州市西湖区示例路 2 号'
          }],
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
      returnStores: [
        { id: ' store_hz_001 ', name: ' 杭州门店 ', address: ' 杭州市西湖区示例路 2 号 ' },
        { id: ' store_nj_001 ', name: ' 南京门店 ', address: ' 南京市 ' }
      ],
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
      vehicleId: 'vehicle_002',
      pickupStoreId: 'store_sh_001',
      returnStoreIds: ['store_hz_001', 'store_nj_001'],
      packagePrice: 1880,
      rentalDays: 4,
      totalQuota: 8,
      availableStartDate: '2026-05-22',
      availableEndDate: '2026-07-01',
      active: true,
      sort: 7
    })
  })

  it('只提交可维护的销售字段，名额不得低于占用量或以零名额发布', () => {
    const draft = {
      vehicleId: 'v', pickupStoreId: 'a', returnStoreIds: ['b', 'b', ' c '], packagePrice: 1880,
      rentalDays: 4, totalQuota: 8, availableStartDate: '2028-01-01', availableEndDate: '2028-01-31',
      active: true, sort: 1
    }
    const input = { ...draft, activeOfferId: '', offerId: 'offer', bookedCount: 3 }
    expect(buildAdminSpecialOfferUpdatePlan(input)).toEqual({status:'ready',offerId:'offer',payload:{...draft,returnStoreIds:['b','c']}})
    expect(buildAdminSpecialOfferUpdatePlan({...input,activeOfferId:'offer'}).status).toBe('busy')
    expect(buildAdminSpecialOfferUpdatePlan({...input,offerId:''}).status).toBe('invalid')
    for (const change of [{totalQuota:2},{totalQuota:0,bookedCount:0},{vehicleId:''},{returnStoreIds:[]},{rentalDays:31},{availableEndDate:'2027-01-01'}]) {
      expect(buildAdminSpecialOfferUpdatePlan({...input,...change}).status).toBe('invalid')
    }
    expect(buildAdminSpecialOfferUpdatePlan({...input, offerId:'',allowCreate:true,bookedCount:0, totalQuota:0,active:false}).status).toBe('ready')
  })
})
