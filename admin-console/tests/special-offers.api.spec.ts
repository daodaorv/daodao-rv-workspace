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
    const legacy = {
      routeKey: ' Admin-Contract-Route-Updated ',
      routeFrom: ' 杭州 ',
      routeTo: ' 宁波 ',
      vehicleId: ' vehicle_002 ',
      pickupStoreId: ' store_sh_001 ',
      returnStoreIds: [' store_hz_001 ', ' store_nj_001 ', 'store_hz_001'],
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
      active: false,
      sort: 2,
      expectedUpdatedAt:'2026-12-14T00:00:00.000Z'
    }
    await updateAdminSpecialOffer(' offer/1 ', legacy)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/special-offers?keyword=%E7%89%B9%E6%83%A0&status=active&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/special-offers/offer%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/special-offers/offer%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        expectedUpdatedAt: '2026-12-14T00:00:00.000Z',
        vehicleId: 'vehicle_002',
        pickupStoreId: 'store_sh_001',
        availableStartDate: '2026-05-22',
        availableEndDate: '2026-07-01',
        returnStoreIds: ['store_hz_001', 'store_nj_001'],
        packagePrice: 1880,
        rentalDays: 4,
        totalQuota: 8,
        active: false,
        sort: 2,
      })
    )
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('authorization')).toBe('Bearer token-special-offer')
  })

  it('模板恢复以当前版本发布，历史记录不进入写入请求', async () => {
    const {saveSpecialOfferTemplate, fetchSpecialOfferSchedule, estimateSpecialOffer} = await import('@/api/special-offers')
    fetchMock.mockResolvedValue(createSuccessPayload({}))
    const template = {version:3,announcement:'欢迎',packageIncludes:[{name:'租金',description:'固定租期'}],bookingNotices:['请按时还车'],turnaroundMinutes:60}
    const response = {...template,history:[template]}
    await saveSpecialOfferTemplate(response)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual(template)
    expect(fetchMock.mock.calls[0][1]?.method).toBe('PUT')
    await fetchSpecialOfferSchedule('a/b')
    expect(fetchMock.mock.calls[1][0]).toMatch(/a%2Fb\/schedule$/)
    await estimateSpecialOffer({vehicleId:'v',pickupStoreId:'a',availableStartDate:'2028-05-01',availableEndDate:'2028-05-31',rentalDays:3})
    expect(fetchMock.mock.calls[2][0]).toMatch(/special-offers\/estimate$/)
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
