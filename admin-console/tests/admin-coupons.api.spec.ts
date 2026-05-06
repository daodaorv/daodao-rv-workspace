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

  it('requests coupon detail and status updates with json bodies', async () => {
    const { fetchAdminCouponDetail, updateAdminCouponStatus } = await import('@/api/coupons')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'coupon/1', status: 'active' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'coupon/1', status: 'inactive' }))

    await fetchAdminCouponDetail(' coupon/1 ')
    await updateAdminCouponStatus({
      couponId: ' coupon/1 ',
      status: ' inactive ' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/coupons/coupon%2F1/status')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ status: 'inactive' }))
  })

  it('rejects malformed coupon params before request', async () => {
    const { fetchAdminCouponDetail, updateAdminCouponStatus } = await import('@/api/coupons')

    await expect(Promise.resolve().then(() => fetchAdminCouponDetail('  '))).rejects.toThrow('couponId is required')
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
