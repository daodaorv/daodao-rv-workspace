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

  it('creates a tour and loads supplier lines through admin endpoints', async () => {
    const { createAdminTour, fetchAdminTourSuppliers, saveAdminTourSupplierLine } = await import('@/api/tour')
    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour_new', title: '川西深度游', batches: [] }))
      .mockResolvedValueOnce(createSuccessPayload([]))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'line_1', role: 'guide' }))

    await createAdminTour({ title: '川西深度游', destination: '川西', coverImage: 'https://media.example.com/tour.jpg', images: ['https://media.example.com/tour.jpg'], days: 5, minPeople: 2, maxPeople: 12, pricePerPerson: 3980, childPrice: 1990 })
    await fetchAdminTourSuppliers('tour_new')
    await saveAdminTourSupplierLine({ tourId: 'tour_new', supplierProductId: 'product_1', role: 'guide' })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour_new/suppliers')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour_new/suppliers')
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
              insurancePlan: {
                id: 'standard',
                name: '高原安心险',
                fee: 240
              },
              insurancePlanId: 'standard',
              insurancePlanName: '高原安心险',
              additionalServices: [
                {
                  id: 'equipment_pack',
                  name: '随车装备包',
                  quantity: 1,
                  perPerson: false,
                  price: 168,
                  totalPrice: 168
                }
              ],
              adultFee: 9960,
              childFee: 0,
              insuranceFee: 240,
              servicesFee: 168,
              couponDiscount: 0,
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
      contactName: 'tour-pending-contact',
      insurancePlan: {
        id: 'standard',
        name: '高原安心险',
        fee: 240
      },
      additionalServices: [
        {
          id: 'equipment_pack',
          name: '随车装备包',
          totalPrice: 168
        }
      ],
      insuranceFee: 240,
      servicesFee: 168
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/tours/bookings?status=pending_payment&batchStatus=recruiting&tourId=tour_001&page=1&pageSize=20'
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
            insurancePlan: {
              id: 'premium',
              name: '全程保障险',
              fee: 780
            },
            insurancePlanId: 'premium',
            insurancePlanName: '全程保障险',
            additionalServices: [
              {
                id: 'driver_service',
                name: '专业司机',
                quantity: 1,
                perPerson: false,
                price: 380,
                totalPrice: 380
              }
            ],
            adultFee: 9960,
            childFee: 2490,
            insuranceFee: 780,
            servicesFee: 380,
            couponDiscount: 0,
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
      contactName: 'tour-paid-contact',
      insurancePlan: {
        id: 'premium',
        name: '全程保障险',
        fee: 780
      },
      additionalServices: [
        {
          id: 'driver_service',
          name: '专业司机',
          totalPrice: 380
        }
      ],
      insuranceFee: 780,
      servicesFee: 380
    })
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/tours/bookings?status=paid&page=1&pageSize=20'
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
      'http://127.0.0.1:3201/api/admin/v1/tours/bookings?status=paid&batchStatus=recruiting&tourId=tour_001&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/bookings')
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
      supplierType: ' agency ',
      supplierName: ' 西南旅行代理 ',
      supplierContactName: ' 赵经理 ',
      supplierContactPhone: ' 13600000000 ',
      supplierProductName: ' 稻城暑期团 ',
      supplierProductCode: ' TOUR-DC-001 ',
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
      'http://127.0.0.1:3201/api/admin/v1/tours?status=all&keyword=%E7%A8%BB%E5%9F%8E'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour%2F1')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        supplierType: 'agency',
        supplierName: '西南旅行代理',
        supplierContactName: '赵经理',
        supplierContactPhone: '13600000000',
        supplierProductName: '稻城暑期团',
        supplierProductCode: 'TOUR-DC-001',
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
      'http://127.0.0.1:3201/api/admin/v1/tours/batches/batch%2F1'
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

  it('requests tour image, calendar and refund operations against admin endpoints', async () => {
    const {
      addAdminTourImage,
      createAdminTourBookingRefund,
      deleteAdminTourImage,
      fetchAdminTourBatchCalendar,
      reorderAdminTourImages,
      reviewAdminTourRefund,
      updateAdminTourBatchCalendar
    } = await import('@/api/tour')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'tour/1', images: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ batchId: 'batch/1', currentPeople: 6, items: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ batchId: 'batch/1', currentPeople: 6, items: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ refundNo: 'TR202605100001', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ refundNo: 'TR202605100001', status: 'rejected' }))

    await addAdminTourImage({ tourId: ' tour/1 ', url: ' https://example.com/tour.jpg ', sort: '1' as any })
    await reorderAdminTourImages({
      tourId: ' tour/1 ',
      images: [' https://example.com/cover.jpg ', '', 'https://example.com/tour.jpg']
    })
    await deleteAdminTourImage({ tourId: ' tour/1 ', url: ' https://example.com/tour.jpg ' })
    await fetchAdminTourBatchCalendar({
      batchId: ' batch/1 ',
      startDate: ' 2026-06-18 ',
      endDate: '2026-06-19'
    })
    await updateAdminTourBatchCalendar({
      batchId: ' batch/1 ',
      items: [
        { date: ' 2026-06-18 ', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' },
        { date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: ' 活动管制 ' },
        { date: '', adultPrice: 1, childPrice: 1, stock: 1, status: 'available' }
      ]
    })
    await createAdminTourBookingRefund({
      orderNo: ' TR202605100001 ',
      amount: '500.5' as any,
      reason: ' 游客行程变更 '
    })
    await reviewAdminTourRefund({
      refundNo: ' TR202605100001 ',
      action: 'reject',
      remark: ' 已过无损取消期限 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour%2F1/images')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ url: 'https://example.com/tour.jpg', sort: 1 }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour%2F1/images/order')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ images: ['https://example.com/cover.jpg', 'https://example.com/tour.jpg'] }))
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/tour%2F1/images')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('DELETE')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ url: 'https://example.com/tour.jpg' }))
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/tours/batches/batch%2F1/calendar?startDate=2026-06-18&endDate=2026-06-19'
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/batches/batch%2F1/calendar')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('PUT')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        items: [
          { date: '2026-06-18', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' },
          { date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: '活动管制' }
        ]
      })
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/bookings/TR202605100001/refunds')
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(JSON.stringify({ amount: 500.5, reason: '游客行程变更' }))
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/tours/refunds/TR202605100001/review')
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[6]?.[1]?.body).toBe(JSON.stringify({ action: 'reject', remark: '已过无损取消期限' }))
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

    const {
      addAdminTourImage,
      createAdminTourBookingRefund,
      fetchAdminTourBatchCalendar,
      reviewAdminTourRefund,
      updateAdminTourBatchCalendar
    } = await import('@/api/tour')
    await expect(Promise.resolve().then(() => addAdminTourImage({ tourId: '', url: 'https://example.com/a.jpg' }))).rejects.toThrow('tourId is required')
    await expect(Promise.resolve().then(() => addAdminTourImage({ tourId: 't1', url: ' ' }))).rejects.toThrow('image url is required')
    await expect(Promise.resolve().then(() => fetchAdminTourBatchCalendar({ batchId: '' }))).rejects.toThrow('batchId is required')
    await expect(Promise.resolve().then(() => updateAdminTourBatchCalendar({ batchId: 'b1', items: [] }))).rejects.toThrow('calendar items are required')
    await expect(Promise.resolve().then(() => createAdminTourBookingRefund({ orderNo: '', amount: 1, reason: 'r' }))).rejects.toThrow('orderNo is required')
    await expect(Promise.resolve().then(() => reviewAdminTourRefund({ refundNo: 'r1', action: 'cancel' as any }))).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
