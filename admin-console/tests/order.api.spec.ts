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

describe('order api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-1'
      })
    )
  })

  it('requests the order list with query params and auth header', async () => {
    const { fetchOrders } = await import('@/api/order')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        orders: [],
        pagination: {
          current: 2,
          pageSize: 50,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchOrders({
      status: 'paid',
      page: 2,
      pageSize: 50
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/orders?status=paid&page=2&pageSize=50'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-1')
    expect(headers.get('content-type')).toBeNull()
  })

  it('normalizes order list query params before request', async () => {
    const { fetchOrders } = await import('@/api/order')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        orders: [],
        pagination: {
          current: 1,
          pageSize: 50,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchOrders({
      status: ' paid ',
      keyword: ' 张 三 ',
      page: ' 2 ',
      pageSize: '50',
      ignored: 'keep-out'
    } as any)
    await fetchOrders({
      status: ' all ',
      keyword: '   ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/orders?status=paid&keyword=%E5%BC%A0+%E4%B8%89&page=2&pageSize=50'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders')
  })

  it('returns backend full-match summary fields without deriving them from the page rows', async () => {
    const { fetchOrders } = await import('@/api/order')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        orders: [],
        summary: {
          evaluatedAt: '2026-07-15T00:00:00.000Z',
          statusCounts: {
            all: 12,
            pending: 3,
            paid: 2,
            pickup: 4,
            return: 1,
            completed: 2,
            aftersale: 1
          },
          operationCounts: {
            payment_review: 3,
            order_confirm: 2,
            pickup_handover: 4,
            return_handover: 1,
            aftersale: 1,
            overdue: 2
          },
          riskQueue: [
            {
              kind: 'return_overdue',
              orderNo: 'DD-RISK-001',
              vehicleName: '房车 A',
              dueAt: '2026-07-01T08:00:00.000Z',
            }
          ]
        },
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    const payload = await fetchOrders({ keyword: ' DD-RISK ' })

    expect(payload.summary.statusCounts.all).toBe(12)
    expect(payload.summary.operationCounts.order_confirm).toBe(2)
    expect(payload.summary.riskQueue[0]?.kind).toBe('return_overdue')
    expect(payload.summary.riskQueue[0]?.orderNo).toBe('DD-RISK-001')
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/orders?keyword=DD-RISK'
    )
  })

  it('serializes order source alongside active, archived, and all archive filters', async () => {
    const { fetchOrders } = await import('@/api/order')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        orders: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchOrders({ archiveStatus: 'active', rentalSource: 'special-offer' })
    await fetchOrders({ archiveStatus: ' archived ' } as any)
    await fetchOrders({ archiveStatus: 'all' })

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'http://127.0.0.1:3201/api/admin/v1/orders?archiveStatus=active&rentalSource=special-offer',
      'http://127.0.0.1:3201/api/admin/v1/orders?archiveStatus=archived',
      'http://127.0.0.1:3201/api/admin/v1/orders?archiveStatus=all'
    ])
  })

  it('records a special-offer wrong return and confirms transfer completion', async () => {
    const { recordWrongSpecialOfferReturn, completeWrongSpecialOfferTransfer } = await import('@/api/order')
    fetchMock.mockResolvedValue(createSuccessPayload({}))
    const body = { actualReturnStoreId: 'store_2', actualReturnedAt: '2026-11-24T08:00:00.000Z', transportCents: 50000, transportEvidenceAssetIds: ['asset_1'], note: '现场已接车' }

    await recordWrongSpecialOfferReturn(' offer/order ', body)
    await completeWrongSpecialOfferTransfer(' offer/order ', ' 已运回指定门店 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/offer%2Forder/special-offer/wrong-return')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify(body) })
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/offer%2Forder/special-offer/transfer-complete')
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ note: '已运回指定门店' }) })
  })

  it('returns order list items with payment review traceability fields', async () => {
    const { fetchOrders } = await import('@/api/order')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        orders: [
          {
            id: 'order-reviewed-1',
            orderNo: 'DD202604240001',
            status: {
              code: 'pending',
              name: '待支付'
            },
            totalAmount: 1460,
            actualAmount: 1460,
            paymentSummary: {
              paymentNo: 'PM202604240001',
              paymentMethod: 'bank_transfer',
              paymentStatus: 'failed',
              amount: 1460,
              reviewStatus: 'rejected',
              reviewRemark: '到账金额不匹配'
            },
            latestTransferProofReviewStatus: 'rejected',
            latestTransferProofReviewRemark: '到账金额不匹配',
            transferProofCount: 1,
            latestTransferProofSubmittedAt: '2026-04-24T09:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 50,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchOrders({
      page: 1,
      pageSize: 50
    })

    expect(payload.orders[0]?.orderNo).toBe('DD202604240001')
    expect(payload.orders[0]?.paymentSummary?.paymentStatus).toBe('failed')
    expect(payload.orders[0]?.paymentSummary?.reviewStatus).toBe('rejected')
    expect(payload.orders[0]?.paymentSummary?.reviewRemark).toBe('到账金额不匹配')
    expect(payload.orders[0]?.latestTransferProofReviewStatus).toBe('rejected')
    expect(payload.orders[0]?.latestTransferProofReviewRemark).toBe('到账金额不匹配')
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders?page=1&pageSize=50')
  })

  it('requests order detail, payment review, cancel, archive, and unarchive against the backend order endpoints', async () => {
    const orderApi = await import('@/api/order')
    const { archiveOrder, cancelOrder, fetchOrderDetail, reviewTransferProof, unarchiveOrder } = orderApi

    expect(orderApi).not.toHaveProperty('deleteOrder')
    expect(typeof archiveOrder).toBe('function')
    expect(typeof unarchiveOrder).toBe('function')
    if (typeof archiveOrder !== 'function' || typeof unarchiveOrder !== 'function') {
      return
    }

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'order-1',
          orderNo: 'DD202604150001',
          paymentSummary: {
            paymentNo: 'PM202604160001',
            paymentMethod: 'wechat',
            paymentStatus: 'pending',
            amount: 1460
          },
          transferProofs: [
            {
              id: 'proof-1',
              orderNo: 'DD202604150001',
              assetIds: ['asset-1'],
              createdAt: '2026-04-16T01:00:00.000Z'
            }
          ]
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          orderNo: 'DD202604150001',
          action: 'approve',
          paymentNo: 'PM202604160002',
          paymentStatus: 'success',
          orderStatus: 'paid',
          reviewedAt: '2026-04-16T02:00:00.000Z',
          reviewedProofCount: 1,
          fulfillmentTaskCreated: false,
          fulfillmentTaskId: null,
          fulfillmentTaskNo: null,
          cancelledFulfillmentTaskCount: 0
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderNo: 'DD202604150001', status: 'cancelled' }))
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'order-1',
          orderNo: 'DD202604150001',
          status: 'cancelled',
          archivedAt: '2026-04-16T03:00:00.000Z',
          archivedById: 'admin-1',
          archiveReason: '订单已取消，转入历史记录'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'order-1',
          orderNo: 'DD202604150001',
          status: 'cancelled',
          archivedAt: null,
          archivedById: null,
          archiveReason: null
        })
      )

    const detail = await fetchOrderDetail('DD202604150001')
    const reviewResult = await reviewTransferProof({
      orderNo: 'DD202604150001',
      action: 'approve',
      remark: '款项已核对'
    })
    await cancelOrder('order-1', '运营取消')
    const archiveResult = await archiveOrder({ id: 'order-1', reason: '订单已取消，转入历史记录' })
    await unarchiveOrder('order-1')

    expect(detail.paymentSummary?.paymentNo).toBe('PM202604160001')
    expect(detail.transferProofs?.[0]?.id).toBe('proof-1')
    expect(reviewResult.paymentStatus).toBe('success')
    expect(reviewResult.orderStatus).toBe('paid')
    expect(reviewResult.fulfillmentTaskCreated).toBe(false)
    expect(archiveResult.archivedById).toBe('admin-1')
    expect(archiveResult.archiveReason).toBe('订单已取消，转入历史记录')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/DD202604150001')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/payments/review')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/cancel')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/archive')
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/unarchive')

    const reviewInit = fetchMock.mock.calls[1]?.[1]
    expect(reviewInit?.method).toBe('POST')
    expect(new Headers(reviewInit?.headers).get('content-type')).toBe('application/json')
    expect(reviewInit?.body).toBe(
      JSON.stringify({
        orderNo: 'DD202604150001',
        action: 'approve',
        remark: '款项已核对'
      })
    )

    const cancelInit = fetchMock.mock.calls[2]?.[1]
    expect(cancelInit?.method).toBe('POST')
    expect(new Headers(cancelInit?.headers).get('content-type')).toBe('application/json')
    expect(cancelInit?.body).toBe(JSON.stringify({ reason: '运营取消' }))

    const archiveInit = fetchMock.mock.calls[3]?.[1]
    expect(archiveInit?.method).toBe('POST')
    expect(new Headers(archiveInit?.headers).get('content-type')).toBe('application/json')
    expect(archiveInit?.body).toBe(JSON.stringify({ reason: '订单已取消，转入历史记录' }))

    const unarchiveInit = fetchMock.mock.calls[4]?.[1]
    expect(unarchiveInit?.method).toBe('POST')
    expect(new Headers(unarchiveInit?.headers).get('content-type')).toBeNull()
  })

  it('normalizes order path, archive reason, and review body params before request', async () => {
    const { archiveOrder, cancelOrder, fetchOrderDetail, reviewTransferProof, unarchiveOrder } = await import('@/api/order')

    expect(typeof archiveOrder).toBe('function')
    expect(typeof unarchiveOrder).toBe('function')
    if (typeof archiveOrder !== 'function' || typeof unarchiveOrder !== 'function') {
      return
    }

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'order-1', orderNo: 'DD202604290001' }))
      .mockResolvedValueOnce(
        createSuccessPayload({
          orderNo: 'DD202604290001',
          action: 'approve',
          paymentNo: 'PM202604290001',
          paymentStatus: 'success',
          orderStatus: 'paid',
          reviewedAt: '2026-04-29T10:00:00.000Z',
          reviewedProofCount: 1
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderNo: 'DD202604290001', status: 'cancelled' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'order-1', archivedAt: '2026-04-29T12:00:00.000Z' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'order-1', archivedAt: null }))

    await fetchOrderDetail(' DD202604290001 ')
    await reviewTransferProof({
      orderNo: ' DD202604290001 ',
      action: ' approve ' as any,
      remark: ' 款项已核对 '
    })
    await cancelOrder(' order-1 ', '   ')
    await archiveOrder({ id: ' order-1 ', reason: '  历史订单定期归档  ' })
    await unarchiveOrder(' order-1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/DD202604290001')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/payments/review')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/cancel')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/archive')
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/order-1/unarchive')

    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        orderNo: 'DD202604290001',
        action: 'approve',
        remark: '款项已核对'
      })
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({}))
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ reason: '历史订单定期归档' }))
  })

  it('changes the fulfillment vehicle through the admin order endpoint', async () => {
    const { previewOrderFulfillmentVehicle, changeOrderFulfillmentVehicle } = await import('@/api/order')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ quoteVersion: 'quoted-price', oldAmount: 100, newAmount: 150, topUpAmount: 50 }))
    const quote = await previewOrderFulfillmentVehicle('DD202606040001', 'vehicle-2')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/orders/DD202606040001/fulfillment-vehicle/quote')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ vehicleId: 'vehicle-2' }) })
    fetchMock.mockClear()

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'order-1',
        orderNo: 'DD202606040001',
        status: 'confirmed',
        vehicleId: 'vehicle-2',
        vehicleName: '大通 RV80',
        fulfillmentTaskId: 'task-1',
        fulfillmentTaskNo: 'TK202606040001',
        dueAt: '2026-06-05T10:00:00.000Z'
      })
    )

    await changeOrderFulfillmentVehicle({
      orderIdOrOrderNo: ' DD202606040001 ',
      vehicleId: ' vehicle-2 ',
      quoteVersion: quote.quoteVersion,
      reason: ' 门店确认车辆可交付 '
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/orders/DD202606040001/fulfillment-vehicle'
    )
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'PUT'
    })
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        vehicleId: 'vehicle-2',
        quoteVersion: 'quoted-price',
        reason: '门店确认车辆可交付'
      })
    )
  })

  it('rejects malformed order path and review params before request', async () => {
    const orderApi = await import('@/api/order')
    const { archiveOrder, cancelOrder, fetchOrderDetail, reviewTransferProof, unarchiveOrder } = orderApi
    const samples = ['   ', '', null, undefined, 123]

    expect(orderApi).not.toHaveProperty('deleteOrder')
    expect(typeof archiveOrder).toBe('function')
    expect(typeof unarchiveOrder).toBe('function')
    if (typeof archiveOrder !== 'function' || typeof unarchiveOrder !== 'function') {
      return
    }

    for (const sample of samples) {
      await expect(Promise.resolve().then(() => fetchOrderDetail(sample as any))).rejects.toThrow(
        'orderIdOrOrderNo is required'
      )
      await expect(Promise.resolve().then(() => cancelOrder(sample as any))).rejects.toThrow('orderId is required')
      await expect(
        Promise.resolve().then(() => archiveOrder({ id: sample, reason: '归档原因' } as any))
      ).rejects.toThrow('orderId is required')
      await expect(Promise.resolve().then(() => unarchiveOrder(sample as any))).rejects.toThrow('orderId is required')
      await expect(
        Promise.resolve().then(() =>
          reviewTransferProof({
            orderNo: sample,
            action: 'approve'
          } as any)
        )
      ).rejects.toThrow('orderNo is required')
      await expect(
        Promise.resolve().then(() =>
          reviewTransferProof({
            orderNo: 'DD202604290001',
            action: sample
          } as any)
        )
      ).rejects.toThrow('action is required')
    }

    await expect(
      Promise.resolve().then(() =>
        reviewTransferProof({
          orderNo: 'DD202604290001',
          action: ' pause '
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')

    await expect(
      Promise.resolve().then(() => archiveOrder({ id: 'order-1', reason: '   ' }))
    ).rejects.toThrow('reason is required')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
