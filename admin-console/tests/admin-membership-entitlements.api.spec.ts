import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()
const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3201/api'

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ code: 0, message: 'success', data })
  } as Response
}

describe('admin membership entitlement api', () => {
  it('keeps the exact account, expected version and retry key together in scoped operations', async () => {
    const { consumeAdminMembershipEntitlement, freezeAdminMembershipEntitlement, revokeAdminMembershipEntitlement } = await import('@/api/membership')
    fetchMock.mockResolvedValue(createSuccessPayload({ id: 'right-1' }))
    const scoped = { accountId: ' user-1 ', expectedVersion: 0, idempotencyKey: ' retry-key ', reason: '操作原因' }
    await consumeAdminMembershipEntitlement('right-1', { ...scoped, quantity: 1 })
    await freezeAdminMembershipEntitlement('right-1', scoped)
    await revokeAdminMembershipEntitlement('right-1', scoped)
    for (const call of fetchMock.mock.calls) expect(JSON.parse(String(call[1]?.body))).toMatchObject({ accountId: 'user-1', expectedVersion: 0, idempotencyKey: 'retry-key' })
    expect(() => freezeAdminMembershipEntitlement('right-1', { reason: '操作', accountId: 'user-1' })).toThrow('required together')
  })

  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-membership-entitlements' }))
  })

  it('requests user entitlement ledger and entitlement actions with sanitized payloads', async () => {
    const {
      consumeAdminMembershipEntitlement,
      fetchAdminMembershipUserEntitlements,
      freezeAdminMembershipEntitlement,
      revokeAdminMembershipEntitlement
    } = await import('@/api/membership')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ account: {}, membership: null, entitlements: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'entitlement/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'entitlement/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'entitlement/2' }))

    await fetchAdminMembershipUserEntitlements({ keyword: ' 13800000000 ' })
    await consumeAdminMembershipEntitlement(' entitlement/1 ', {
      quantity: '1' as any,
      reason: ' 后台核销免费服务 '
    })
    await freezeAdminMembershipEntitlement(' entitlement/1 ', { reason: ' 临时冻结权益 ' })
    await revokeAdminMembershipEntitlement(' entitlement/2 ', { reason: ' 用户退款撤销权益 ' })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/user-entitlements?keyword=13800000000`
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/entitlements/entitlement%2F1/consume`
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ quantity: 1, reason: '后台核销免费服务' }))
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/entitlements/entitlement%2F1/freeze`
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ reason: '临时冻结权益' }))
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/entitlements/entitlement%2F2/revoke`
    )
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ reason: '用户退款撤销权益' }))
    expect(new Headers(fetchMock.mock.calls[3]?.[1]?.headers).get('authorization')).toBe(
      'Bearer token-membership-entitlements'
    )
  })

  it('rejects malformed entitlement query and actions before request', async () => {
    const {
      consumeAdminMembershipEntitlement,
      fetchAdminMembershipUserEntitlements,
      freezeAdminMembershipEntitlement,
      revokeAdminMembershipEntitlement
    } = await import('@/api/membership')

    expect(() => fetchAdminMembershipUserEntitlements({ keyword: '   ' })).toThrow('keyword is required')
    expect(() => consumeAdminMembershipEntitlement('   ', { quantity: 1, reason: '核销' })).toThrow(
      'entitlementId is required'
    )
    expect(() => consumeAdminMembershipEntitlement('entitlement_1', { quantity: 0, reason: '核销' })).toThrow(
      'consume quantity must be a positive integer'
    )
    expect(() => consumeAdminMembershipEntitlement('entitlement_1', { quantity: 1, reason: '   ' })).toThrow(
      'entitlement action reason is required'
    )
    expect(() => freezeAdminMembershipEntitlement('entitlement_1', { reason: '' })).toThrow(
      'entitlement action reason is required'
    )
    expect(() => revokeAdminMembershipEntitlement('entitlement_1', { reason: '' })).toThrow(
      'entitlement action reason is required'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requests membership operations endpoints with sanitized payloads', async () => {
    const {
      adjustAdminMembershipGrowth,
      createAdminMembershipRefund,
      fetchAdminMembershipGrowthLedgers,
      fetchAdminMembershipOrders,
      fetchAdminMembershipRefunds,
      reviewAdminMembershipRefund
    } = await import('@/api/membership')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ orders: [], pagination: {} }))
      .mockResolvedValueOnce(createSuccessPayload({ refunds: [], pagination: {} }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ ledgers: [], pagination: {} }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'growth/1' }))

    await fetchAdminMembershipOrders({ keyword: ' 138 ', status: ' active ', orderType: ' purchase ', page: 1, pageSize: 10 })
    await fetchAdminMembershipRefunds({ keyword: ' MRF ', status: ' pending ', page: 2, pageSize: 20 })
    await createAdminMembershipRefund({ orderNo: ' MB001 ', amount: '199' as any, reason: ' 用户退款 ' })
    await reviewAdminMembershipRefund(' refund/1 ', { action: 'approve', remark: ' 同意退款 ' })
    await fetchAdminMembershipGrowthLedgers({ accountId: ' account/1 ', eventType: ' manual_adjust ', page: 1 })
    await adjustAdminMembershipGrowth({
      accountId: ' account/1 ',
      points: '120' as any,
      reason: ' 补录成长值 ',
      sourceId: ' DDR41 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/orders?status=active&orderType=purchase&keyword=138&page=1&pageSize=10`
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/refunds?status=pending&keyword=MRF&page=2&pageSize=20`
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`${apiBase}/admin/v1/membership/refunds`)
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({ orderNo: 'MB001', amount: 199, reason: '用户退款' })
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/refunds/refund%2F1/review`
    )
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: '同意退款' }))
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/growth-ledgers?accountId=account%2F1&eventType=manual_adjust&page=1`
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe(
      `${apiBase}/admin/v1/membership/growth-ledgers/adjust`
    )
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(
      JSON.stringify({ accountId: 'account/1', points: 120, reason: '补录成长值', sourceId: 'DDR41' })
    )
  })

  it('rejects malformed membership operation params before request', async () => {
    const { adjustAdminMembershipGrowth, createAdminMembershipRefund, reviewAdminMembershipRefund } = await import(
      '@/api/membership'
    )

    expect(() => createAdminMembershipRefund({ orderNo: '', amount: 199, reason: '退款' })).toThrow(
      'orderNo is required'
    )
    expect(() => createAdminMembershipRefund({ orderNo: 'MB001', amount: 0, reason: '退款' })).toThrow(
      'refund amount must be a positive integer'
    )
    expect(() => createAdminMembershipRefund({ orderNo: 'MB001', amount: 199, reason: ' ' })).toThrow(
      'refund reason is required'
    )
    expect(() => reviewAdminMembershipRefund('refund_1', { action: 'invalid' as any })).toThrow(
      'refund review action is required'
    )
    expect(() => adjustAdminMembershipGrowth({ accountId: '', points: 1, reason: '补录' })).toThrow(
      'accountId is required'
    )
    expect(() => adjustAdminMembershipGrowth({ accountId: 'account_1', points: 0, reason: '补录' })).toThrow(
      'growth points must be a non-zero integer'
    )
    expect(() => adjustAdminMembershipGrowth({ accountId: 'account_1', points: 1, reason: ' ' })).toThrow(
      'growth adjustment reason is required'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
