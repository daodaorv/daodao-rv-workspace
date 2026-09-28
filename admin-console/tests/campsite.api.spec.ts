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

describe('campsite api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-campsite'
      })
    )
  })

  it('requests campsite resources and booking list against admin endpoints', async () => {
    const { fetchAdminCampsites, fetchAdminCampsiteBookings } = await import('@/api/campsite')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload([
          {
            id: 'campsite_001',
            name: '千岛湖房车营地',
            minPrice: 368
          }
        ])
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          bookings: [
            {
              id: 'booking_001',
              orderNo: 'CS202604200001',
              status: 'pending_payment',
              campsiteId: 'campsite_001',
              campsiteName: '千岛湖房车营地',
              siteTypeName: '湖景营位',
              contactName: '营地用户',
              contactPhone: '13800000000',
              insurancePlan: {
                id: 'basic',
                name: '基础意外险',
                fee: 40
              },
              insurancePlanId: 'basic',
              insurancePlanName: '基础意外险',
              additionalServices: [
                {
                  id: 'bbq',
                  name: '营地BBQ套餐',
                  quantity: 1,
                  perPerson: false,
                  price: 188,
                  totalPrice: 188
                }
              ],
              siteFee: 310,
              cleaningFee: 50,
              insuranceFee: 40,
              servicesFee: 188,
              couponDiscount: 0,
              totalAmount: 588,
              actualAmount: 588,
              createdAt: '2026-04-20T08:00:00.000Z'
            }
          ],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 1,
            pages: 1
          }
        })
      )

    const campsites = await fetchAdminCampsites()
    const bookingPayload = await fetchAdminCampsiteBookings({
      status: 'pending_payment',
      campsiteId: 'campsite_001',
      page: 1,
      pageSize: 20
    })

    expect(campsites[0]?.id).toBe('campsite_001')
    expect(bookingPayload.bookings[0]?.orderNo).toBe('CS202604200001')
    expect(bookingPayload.bookings[0]).toMatchObject({
      insurancePlan: {
        id: 'basic',
        name: '基础意外险',
        fee: 40
      },
      insurancePlanId: 'basic',
      additionalServices: [
        {
          id: 'bbq',
          name: '营地BBQ套餐',
          totalPrice: 188
        }
      ],
      insuranceFee: 40,
      servicesFee: 188
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/bookings?status=pending_payment&campsiteId=campsite_001&page=1&pageSize=20'
    )

    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-campsite')
  })

  it('creates a campsite with coordinates and core resource fields', async () => {
    const { createAdminCampsite } = await import('@/api/campsite')
    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'campsite_new' }))
    await createAdminCampsite({ name: '新营地', type: '房车营地', address: '杭州', latitude: 30.2, longitude: 120.1, coverImage: 'https://example.com/camp.jpg', minPrice: 288, description: '营地说明' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
  })

  it('returns campsite booking list with status traceability fields', async () => {
    const { fetchAdminCampsiteBookings } = await import('@/api/campsite')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        bookings: [
          {
            id: 'booking_paid_001',
            orderNo: 'CS202604250001',
            status: 'paid',
            statusText: '已支付',
            campsiteId: 'campsite_001',
            campsiteName: '千岛湖房车营地',
            siteTypeId: 'site_type_001',
            siteTypeName: '湖景营位',
            checkInDate: '2026-05-10T14:00:00.000Z',
            checkOutDate: '2026-05-11T12:00:00.000Z',
            guests: 2,
            contactName: 'pw-camp paid',
            contactPhone: '13800000000',
            insurancePlan: {
              id: 'plus',
              name: '露营升级险',
              fee: 60
            },
            insurancePlanId: 'plus',
            insurancePlanName: '露营升级险',
            additionalServices: [
              {
                id: 'firewood',
                name: '营火木柴',
                quantity: 2,
                perPerson: false,
                price: 30,
                totalPrice: 60
              }
            ],
            siteFee: 478,
            cleaningFee: 50,
            insuranceFee: 60,
            servicesFee: 60,
            couponDiscount: 0,
            totalAmount: 588,
            actualAmount: 588,
            paymentStatus: 'success',
            paymentMethod: 'balance',
            createdAt: '2026-04-25T08:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchAdminCampsiteBookings({
      status: 'paid',
      page: 1,
      pageSize: 20
    })

    expect(payload.bookings[0]?.orderNo).toBe('CS202604250001')
    expect(payload.bookings[0]?.statusText).toBe('已支付')
    expect(payload.bookings[0]?.paymentStatus).toBe('success')
    expect(payload.bookings[0]?.paymentMethod).toBe('balance')
    expect(payload.bookings[0]).toMatchObject({
      insurancePlan: {
        id: 'plus',
        name: '露营升级险',
        fee: 60
      },
      insurancePlanId: 'plus',
      additionalServices: [
        {
          id: 'firewood',
          name: '营火木柴',
          quantity: 2,
          totalPrice: 60
        }
      ],
      insuranceFee: 60,
      servicesFee: 60
    })
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/bookings?status=paid&page=1&pageSize=20'
    )
  })

  it('normalizes campsite booking list query params before request', async () => {
    const { fetchAdminCampsiteBookings } = await import('@/api/campsite')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        bookings: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchAdminCampsiteBookings({
      status: ' paid ',
      campsiteId: ' campsite_001 ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchAdminCampsiteBookings({
      status: ' all ',
      campsiteId: '   ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/bookings?status=paid&campsiteId=campsite_001&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/bookings')
  })

  it('requests campsite resource filters, details and profile updates', async () => {
    const {
      fetchAdminCampsiteDetail,
      fetchAdminCampsites,
      updateAdminCampsiteProfile
    } = await import('@/api/campsite')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload([]))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'campsite/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'campsite/1', minPrice: 299 }))

    await fetchAdminCampsites({
      status: ' all ',
      keyword: ' 千岛湖 '
    })
    await fetchAdminCampsiteDetail(' campsite/1 ')
    await updateAdminCampsiteProfile({
      campsiteId: ' campsite/1 ',
      supplierType: ' partner ',
      supplierName: ' 营地合作商 ',
      supplierContactName: ' 王经理 ',
      supplierContactPhone: ' 13800000000 ',
      supplierProductName: ' 湖景露营位 ',
      supplierProductCode: ' CAMP-LAKE-001 ',
      minPrice: 299,
      isHot: false,
      status: 'inactive',
      announcement: ' Updated ',
      tags: [' 湖景 ', '', 1 as any],
      features: [' 轻露营 '],
      facilities: [{ name: ' 补给站 ', icon: ' shop ' }, { name: '' }],
      checkInNotices: [' 14:00 后入住 '],
      cancellationPolicy: [{ condition: ' 入住前 24 小时取消 ', result: ' 人工审核退款 ' }]
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites?status=all&keyword=%E5%8D%83%E5%B2%9B%E6%B9%96'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/campsite%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/campsite%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        supplierType: 'partner',
        supplierName: '营地合作商',
        supplierContactName: '王经理',
        supplierContactPhone: '13800000000',
        supplierProductName: '湖景露营位',
        supplierProductCode: 'CAMP-LAKE-001',
        minPrice: 299,
        isHot: false,
        status: 'inactive',
        announcement: 'Updated',
        tags: ['湖景'],
        features: ['轻露营'],
        checkInNotices: ['14:00 后入住'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      })
    )
  })

  it('requests campsite site type updates with sanitized bodies', async () => {
    const { updateAdminCampsiteSiteType } = await import('@/api/campsite')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'campsite_001' }))

    await updateAdminCampsiteSiteType({
      siteTypeId: ' site/type-1 ',
      price: 360,
      totalStock: 9,
      status: 'active'
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/site-types/site%2Ftype-1'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        price: 360,
        totalStock: 9,
        status: 'active'
      })
    )
  })

  it('requests campsite image, calendar and refund operations against admin endpoints', async () => {
    const {
      addAdminCampsiteImage,
      createAdminCampsiteBookingRefund,
      deleteAdminCampsiteImage,
      fetchAdminCampsiteSiteCalendar,
      reorderAdminCampsiteImages,
      reviewAdminCampsiteRefund,
      updateAdminCampsiteSiteCalendar
    } = await import('@/api/campsite')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'campsite/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'campsite/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'campsite/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ siteTypeId: 'site/type-1', items: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ siteTypeId: 'site/type-1', items: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ refundNo: 'CR202605100001', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ refundNo: 'CR202605100001', status: 'succeeded' }))

    await addAdminCampsiteImage({ campsiteId: ' campsite/1 ', url: ' https://example.com/camp.jpg ', sort: '1' as any })
    await reorderAdminCampsiteImages({
      campsiteId: ' campsite/1 ',
      images: [' https://example.com/cover.jpg ', '', 'https://example.com/camp.jpg']
    })
    await deleteAdminCampsiteImage({ campsiteId: ' campsite/1 ', url: ' https://example.com/camp.jpg ' })
    await fetchAdminCampsiteSiteCalendar({
      siteTypeId: ' site/type-1 ',
      startDate: ' 2026-06-01 ',
      endDate: '2026-06-02'
    })
    await updateAdminCampsiteSiteCalendar({
      siteTypeId: ' site/type-1 ',
      items: [
        { date: ' 2026-06-01 ', price: 399, stock: 5, status: 'available' },
        { date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: ' 包场维护 ' },
        { date: '', price: 999, stock: 1, status: 'available' }
      ]
    })
    await createAdminCampsiteBookingRefund({
      orderNo: ' CS202605100001 ',
      amount: '120.5' as any,
      reason: ' 用户申请取消 '
    })
    await reviewAdminCampsiteRefund({
      refundNo: ' CR202605100001 ',
      action: 'approve',
      remark: ' 审核通过 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/campsite%2F1/images')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ url: 'https://example.com/camp.jpg', sort: 1 }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/campsite%2F1/images/order')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ images: ['https://example.com/cover.jpg', 'https://example.com/camp.jpg'] }))
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/campsite%2F1/images')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('DELETE')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ url: 'https://example.com/camp.jpg' }))
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/site-types/site%2Ftype-1/calendar?startDate=2026-06-01&endDate=2026-06-02'
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/site-types/site%2Ftype-1/calendar')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('PUT')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        items: [
          { date: '2026-06-01', price: 399, stock: 5, status: 'available' },
          { date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '包场维护' }
        ]
      })
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/bookings/CS202605100001/refunds')
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(JSON.stringify({ amount: 120.5, reason: '用户申请取消' }))
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites/refunds/CR202605100001/review')
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[6]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: '审核通过' }))
  })

  it('rejects malformed campsite resource path params before request', async () => {
    const {
      fetchAdminCampsiteDetail,
      updateAdminCampsiteProfile,
      updateAdminCampsiteSiteType
    } = await import('@/api/campsite')

    await expect(Promise.resolve().then(() => fetchAdminCampsiteDetail('  '))).rejects.toThrow('campsiteId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminCampsiteProfile({
          campsiteId: ''
        } as any)
      )
    ).rejects.toThrow('campsiteId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminCampsiteSiteType({
          siteTypeId: ''
        } as any)
      )
    ).rejects.toThrow('siteTypeId is required')

    const {
      addAdminCampsiteImage,
      createAdminCampsiteBookingRefund,
      fetchAdminCampsiteSiteCalendar,
      reviewAdminCampsiteRefund,
      updateAdminCampsiteSiteCalendar
    } = await import('@/api/campsite')
    await expect(Promise.resolve().then(() => addAdminCampsiteImage({ campsiteId: '', url: 'https://example.com/a.jpg' }))).rejects.toThrow('campsiteId is required')
    await expect(Promise.resolve().then(() => addAdminCampsiteImage({ campsiteId: 'c1', url: ' ' }))).rejects.toThrow('image url is required')
    await expect(Promise.resolve().then(() => fetchAdminCampsiteSiteCalendar({ siteTypeId: '' }))).rejects.toThrow('siteTypeId is required')
    await expect(Promise.resolve().then(() => updateAdminCampsiteSiteCalendar({ siteTypeId: 's1', items: [] }))).rejects.toThrow('calendar items are required')
    await expect(Promise.resolve().then(() => createAdminCampsiteBookingRefund({ orderNo: '', amount: 1, reason: 'r' }))).rejects.toThrow('orderNo is required')
    await expect(Promise.resolve().then(() => reviewAdminCampsiteRefund({ refundNo: 'r1', action: 'cancel' as any }))).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
