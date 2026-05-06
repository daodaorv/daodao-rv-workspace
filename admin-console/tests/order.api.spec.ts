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
      'http://127.0.0.1:3001/api/v1/orders?status=paid&page=2&pageSize=50'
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
      page: ' 2 ',
      pageSize: '50',
      ignored: 'keep-out'
    } as any)
    await fetchOrders({
      status: ' all ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders?status=paid&page=2&pageSize=50')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders')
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
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders?page=1&pageSize=50')
  })

  it('requests order detail, payment review, cancel, and delete against the backend order endpoints', async () => {
    const { cancelOrder, deleteOrder, fetchOrderDetail, reviewTransferProof } = await import('@/api/order')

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
              imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/proof-1.jpg'],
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
          orderStatus: 'ready',
          reviewedAt: '2026-04-16T02:00:00.000Z',
          reviewedProofCount: 1,
          fulfillmentTaskCreated: true,
          fulfillmentTaskId: 'task-approve-1',
          fulfillmentTaskNo: 'TK202604160001',
          cancelledFulfillmentTaskCount: 0
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderNo: 'DD202604150001', status: 'cancelled' }))
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderId: 'order-1' }))

    const detail = await fetchOrderDetail('DD202604150001')
    const reviewResult = await reviewTransferProof({
      orderNo: 'DD202604150001',
      action: 'approve',
      remark: '款项已核对'
    })
    await cancelOrder('order-1', '运营取消')
    await deleteOrder('order-1')

    expect(detail.paymentSummary?.paymentNo).toBe('PM202604160001')
    expect(detail.transferProofs?.[0]?.id).toBe('proof-1')
    expect(reviewResult.paymentStatus).toBe('success')
    expect(reviewResult.orderStatus).toBe('ready')
    expect(reviewResult.fulfillmentTaskCreated).toBe(true)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/DD202604150001')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/payments/review')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/order-1/cancel')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/order-1')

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

    const deleteInit = fetchMock.mock.calls[3]?.[1]
    expect(deleteInit?.method).toBe('DELETE')
    expect(new Headers(deleteInit?.headers).get('content-type')).toBeNull()
  })

  it('normalizes order path and review body params before request', async () => {
    const { cancelOrder, deleteOrder, fetchOrderDetail, reviewTransferProof } = await import('@/api/order')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'order-1', orderNo: 'DD202604290001' }))
      .mockResolvedValueOnce(
        createSuccessPayload({
          orderNo: 'DD202604290001',
          action: 'approve',
          paymentNo: 'PM202604290001',
          paymentStatus: 'success',
          orderStatus: 'ready',
          reviewedAt: '2026-04-29T10:00:00.000Z',
          reviewedProofCount: 1
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderNo: 'DD202604290001', status: 'cancelled' }))
      .mockResolvedValueOnce(createSuccessPayload({ success: true, orderId: 'order-1' }))

    await fetchOrderDetail(' DD202604290001 ')
    await reviewTransferProof({
      orderNo: ' DD202604290001 ',
      action: ' approve ' as any,
      remark: ' 款项已核对 '
    })
    await cancelOrder(' order-1 ', '   ')
    await deleteOrder(' order-1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/DD202604290001')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/payments/review')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/order-1/cancel')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/v1/orders/order-1')

    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        orderNo: 'DD202604290001',
        action: 'approve',
        remark: '款项已核对'
      })
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({}))
  })

  it('rejects malformed order path and review params before request', async () => {
    const { cancelOrder, deleteOrder, fetchOrderDetail, reviewTransferProof } = await import('@/api/order')
    const samples = ['   ', '', null, undefined, 123]

    for (const sample of samples) {
      await expect(Promise.resolve().then(() => fetchOrderDetail(sample as any))).rejects.toThrow(
        'orderIdOrOrderNo is required'
      )
      await expect(Promise.resolve().then(() => cancelOrder(sample as any))).rejects.toThrow('orderId is required')
      await expect(Promise.resolve().then(() => deleteOrder(sample as any))).rejects.toThrow('orderId is required')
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

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
