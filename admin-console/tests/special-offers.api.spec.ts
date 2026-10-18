import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('special offers api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-special-offer'
      })
    )
  })

  it('requests special-offer list, detail and updates with sanitized payloads', async () => {
    const { fetchAdminSpecialOfferDetail, fetchAdminSpecialOffers, updateAdminSpecialOffer } = await import('@/api/special-offers')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ offers: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'offer/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'offer/1', active: false }))

    await fetchAdminSpecialOffers({
      keyword: ' 特惠 ',
      status: ' active ',
      page: 1,
      pageSize: 20
    })
    await fetchAdminSpecialOfferDetail(' offer/1 ')
    await updateAdminSpecialOffer(' offer/1 ', {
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
      packageIncludes: [
        { name: ' 车辆租金 ', description: ' 4天3晚固定套餐 ' },
        { name: '   ', description: '   ' }
      ],
      bookingNotices: [' 套餐名额有限，以订单创建成功并锁定库存为准。', ' ', '请至少提前30分钟前往门店完成取车核验。'],
      cancellationPolicy: [
        { condition: ' 出发前72小时以上取消 ', result: ' 支持全额退款 ' },
        { condition: ' ', result: ' ' }
      ],
      active: false,
      sort: 2
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/special-offers?keyword=%E7%89%B9%E6%83%A0&status=active&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/special-offers/offer%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/special-offers/offer%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        routeKey: 'admin-contract-route-updated',
        routeFrom: '杭州',
        routeTo: '宁波',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        returnStoreId: 'store_hz_001',
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        packagePrice: 1880,
        originalPrice: 2280,
        rentalDays: 4,
        totalQuota: 8,
        announcement: '更新后的特惠套餐配置',
        active: false,
        sort: 2,
        packageIncludes: [{ name: '车辆租金', description: '4天3晚固定套餐' }],
        bookingNotices: ['套餐名额有限，以订单创建成功并锁定库存为准。', '请至少提前30分钟前往门店完成取车核验。'],
        cancellationPolicy: [{ condition: '出发前72小时以上取消', result: '支持全额退款' }]
      })
    )
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('authorization')).toBe('Bearer token-special-offer')
  })

  it('omits empty special-offer filters and rejects malformed ids before request', async () => {
    const { fetchAdminSpecialOffers, fetchAdminSpecialOfferDetail, updateAdminSpecialOffer } = await import('@/api/special-offers')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ offers: [] }))

    await fetchAdminSpecialOffers({
      keyword: '   ',
      status: 'all',
      page: 0,
      pageSize: 'bad' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/special-offers')
    expect(() => fetchAdminSpecialOfferDetail('   ')).toThrow('offerId is required')
    expect(() => updateAdminSpecialOffer('   ', {} as any)).toThrow('offerId is required')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
