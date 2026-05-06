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

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/campsites')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/campsites/bookings?status=pending_payment&campsiteId=campsite_001&page=1&pageSize=20'
    )

    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-campsite')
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

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
