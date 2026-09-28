import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ code: 0, message: 'success', data })
  } as Response
}

describe('admin coupons api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-coupons' }))
  })

  it('requests admin coupons with sanitized query params', async () => {
    const { fetchAdminCoupons } = await import('@/api/coupons')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        coupons: [],
        pagination: { current: 2, pageSize: 10, total: 0, pages: 0 }
      })
    )

    await fetchAdminCoupons({
      keyword: ' 房车 ',
      category: ' all ',
      status: ' inactive ',
      page: '2',
      pageSize: 10,
      ignored: 'keep-out'
    } as any)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/coupons?keyword=%E6%88%BF%E8%BD%A6&status=inactive&page=2&pageSize=10'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-coupons')
  })

  it('requests coupon detail, operation summary, preview and status updates with json bodies', async () => {
    const {
      fetchAdminCouponDetail,
      fetchAdminCouponOperationSummary,
      previewAdminCoupon,
      updateAdminCouponStatus,
      copyAdminCoupon
    } = await import('@/api/coupons')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'coupon/1', status: 'active' }))
      .mockResolvedValueOnce(createSuccessPayload({ couponId: 'coupon/1', lifecycle: { status: 'active' } }))
      .mockResolvedValueOnce(createSuccessPayload({ couponId: 'coupon/1', available: true }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'coupon/1', status: 'paused' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'coupon-copy-1', status: 'draft' }))

    await fetchAdminCouponDetail(' coupon/1 ')
    await fetchAdminCouponOperationSummary(' coupon/1 ')
    await previewAdminCoupon({
      couponId: ' coupon/1 ',
      accountId: ' account/1 ',
      orderAmount: '350' as any,
      productType: ' vehicle '
    })
    await updateAdminCouponStatus({
      couponId: ' coupon/1 ',
      status: ' paused ' as any,
      reason: ' 节假日预算暂停 '
    })
    await copyAdminCoupon({
      couponId: ' coupon/1 ',
      reason: ' 复制端午活动 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1/operations')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1/preview?accountId=account%2F1&orderAmount=350&productType=vehicle')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1/status')
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ status: 'paused', reason: '节假日预算暂停' }))
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1/copy')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(JSON.stringify({ reason: '复制端午活动' }))
  })

  it('creates a coupon draft through the admin endpoint', async () => {
    const { createAdminCoupon } = await import('@/api/coupons')
    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'coupon_new', status: 'draft' }))
    await createAdminCoupon({ name: '新券', type: 'discount', amount: 5000, scope: '房车', categoryCode: 'discount', categoryName: '满减券' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
  })

  it('rejects malformed coupon params before request', async () => {
    const { fetchAdminCouponDetail, updateAdminCouponStatus, copyAdminCoupon } = await import('@/api/coupons')

    await expect(Promise.resolve().then(() => fetchAdminCouponDetail('  '))).rejects.toThrow('couponId is required')
    await expect(Promise.resolve().then(() => copyAdminCoupon({ couponId: '  ' } as any))).rejects.toThrow('couponId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminCouponStatus({
          couponId: '',
          status: 'active'
        } as any)
      )
    ).rejects.toThrow('couponId is required')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
