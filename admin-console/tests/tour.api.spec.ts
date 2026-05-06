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

describe('tour api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-tour'
      })
    )
  })

  it('requests tour resources and filtered booking list against admin endpoints', async () => {
    const { fetchAdminTours, fetchAdminTourBookings } = await import('@/api/tour')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload([
          {
            id: 'tour_001',
            title: 'tour-001',
            destination: 'daocheng-yading',
            minPrice: 4980
          }
        ])
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          bookings: [
            {
              id: 'tour_booking_001',
              orderNo: 'TR202604210001',
              status: 'pending_payment',
              statusText: 'Pending Payment',
              batchStatus: 'recruiting',
              batchStatusText: 'Recruiting',
              tourId: 'tour_001',
              tourTitle: 'tour-001',
              destination: 'daocheng-yading',
              batchId: 'tour_batch_001',
              batchDate: '2026-06-18',
              adults: 2,
              children: 0,
              guests: 2,
              contactName: 'tour-pending-contact',
              contactPhone: '13800000000',
              totalAmount: 12840,
              actualAmount: 12840,
              paymentStatus: 'unpaid',
              paymentMethod: '',
              createdAt: '2026-04-21T08:00:00.000Z'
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

    const tours = await fetchAdminTours()
    const bookingPayload = await fetchAdminTourBookings({
      status: 'pending_payment',
      batchStatus: 'recruiting',
      tourId: 'tour_001',
      page: 1,
      pageSize: 20
    })

    expect(tours[0]?.id).toBe('tour_001')
    expect(bookingPayload.bookings[0]).toMatchObject({
      orderNo: 'TR202604210001',
      paymentStatus: 'unpaid',
      paymentMethod: '',
      contactName: 'tour-pending-contact'
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/tours')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/tours/bookings?status=pending_payment&batchStatus=recruiting&tourId=tour_001&page=1&pageSize=20'
    )

    const headers = new Headers(fetchMock.mock.calls[1]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-tour')
  })

  it('returns tour booking list with refresh traceability fields preserved', async () => {
    const { fetchAdminTourBookings } = await import('@/api/tour')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        bookings: [
          {
            id: 'tour_booking_paid_001',
            orderNo: 'TR202604250001',
            status: 'paid',
            statusText: 'Paid',
            batchStatus: 'recruiting',
            batchStatusText: 'Recruiting',
            tourId: 'tour_001',
            tourTitle: 'tour-001',
            destination: 'daocheng-yading',
            batchId: 'tour_batch_001',
            batchDate: '2026-06-18',
            adults: 2,
            children: 1,
            guests: 3,
            contactName: 'tour-paid-contact',
            contactPhone: '13800000000',
            totalAmount: 12840,
            actualAmount: 12840,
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

    const payload = await fetchAdminTourBookings({
      status: 'paid',
      page: 1,
      pageSize: 20
    })

    expect(payload.bookings[0]).toMatchObject({
      orderNo: 'TR202604250001',
      statusText: 'Paid',
      batchStatusText: 'Recruiting',
      paymentStatus: 'success',
      paymentMethod: 'balance',
      contactName: 'tour-paid-contact'
    })
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/tours/bookings?status=paid&page=1&pageSize=20'
    )
  })

  it('normalizes tour booking list query params before request', async () => {
    const { fetchAdminTourBookings } = await import('@/api/tour')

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

    await fetchAdminTourBookings({
      status: ' paid ',
      batchStatus: ' recruiting ',
      tourId: ' tour_001 ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchAdminTourBookings({
      status: ' all ',
      batchStatus: ' all ',
      tourId: '   ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/tours/bookings?status=paid&batchStatus=recruiting&tourId=tour_001&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/tours/bookings')
  })

  it('requests tour resource filters, details and profile updates', async () => {
    const {
      fetchAdminTourDetail,
      fetchAdminTours,
      updateAdminTourProfile
    } = await import('@/api/tour')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload([]))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour/1', pricePerPerson: 5199 }))

    await fetchAdminTours({
      status: ' all ',
      keyword: ' 稻城 '
    })
    await fetchAdminTourDetail(' tour/1 ')
    await updateAdminTourProfile({
      tourId: ' tour/1 ',
      pricePerPerson: 5199,
      childPrice: 2599,
      minPeople: 4,
      maxPeople: 11,
      isHot: false,
      status: 'inactive',
      announcement: ' Updated ',
      tags: [' 摄影 ', '', 1 as any],
      priceIncludes: [' 领队 '],
      priceExcludes: [' 大交通 '],
      bookingNotices: [' 携带身份证 '],
      cancellationPolicy: [{ condition: ' 出发前 24 小时 ', result: ' 人工审核退款 ' }]
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/tours?status=all&keyword=%E7%A8%BB%E5%9F%8E'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/tours/tour%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/tours/tour%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Updated',
        tags: ['摄影'],
        priceIncludes: ['领队'],
        priceExcludes: ['大交通'],
        bookingNotices: ['携带身份证'],
        cancellationPolicy: [{ condition: '出发前 24 小时', result: '人工审核退款' }]
      })
    )
  })

  it('requests tour batch updates with sanitized bodies', async () => {
    const { updateAdminTourBatch } = await import('@/api/tour')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'tour_001' }))

    await updateAdminTourBatch({
      batchId: ' batch/1 ',
      departureDate: '2026-06-19',
      status: 'confirmed',
      maxPeople: 13
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/tours/batches/batch%2F1'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        departureDate: '2026-06-19',
        status: 'confirmed',
        maxPeople: 13
      })
    )
  })

  it('rejects malformed tour resource path params before request', async () => {
    const {
      fetchAdminTourDetail,
      updateAdminTourBatch,
      updateAdminTourProfile
    } = await import('@/api/tour')

    await expect(Promise.resolve().then(() => fetchAdminTourDetail('  '))).rejects.toThrow('tourId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminTourProfile({
          tourId: ''
        } as any)
      )
    ).rejects.toThrow('tourId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminTourBatch({
          batchId: ''
        } as any)
      )
    ).rejects.toThrow('batchId is required')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
