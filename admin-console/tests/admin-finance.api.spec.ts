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

describe('admin finance api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-finance' }))
  })

  it('requests payment and wallet ledgers with sanitized query params', async () => {
    const { fetchAdminFinancePayments, fetchAdminWalletTransactions } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ payments: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ transactions: [], pagination: { current: 2, pageSize: 10, total: 0, pages: 0 } }))

    await fetchAdminFinancePayments({
      status: ' success ',
      paymentMethod: ' balance ',
      orderNo: ' DD202605 ',
      page: 1,
      pageSize: 20
    } as any)
    await fetchAdminWalletTransactions({
      accountId: ' account-1 ',
      type: ' EXPENSE ',
      status: ' success ',
      page: 2,
      pageSize: 10
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/payments?status=success&paymentMethod=balance&orderNo=DD202605&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/wallet-transactions?type=EXPENSE&status=success&accountId=account-1&page=2&pageSize=10'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-finance')
  })

  it('requests payment detail, refunds, and reconciliation export data', async () => {
    const {
      exportAdminFinanceReconciliation,
      fetchAdminFinancePaymentDetail,
      fetchAdminFinanceRefunds,
      fetchAdminFinanceGuarantees
    } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ payment: { paymentNo: 'PM1' }, refunds: [], walletTransactions: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ refunds: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ summary: {}, rows: [], csvText: '' }))
      .mockResolvedValueOnce(createSuccessPayload({ guarantees: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchAdminFinancePaymentDetail(' PM/1 ')
    await fetchAdminFinanceRefunds({
      status: ' pending ',
      orderNo: ' DD1 ',
      paymentNo: ' PM1 ',
      accountId: ' account-1 ',
      page: 1,
      pageSize: 20
    } as any)
    await exportAdminFinanceReconciliation({
      from: ' 2026-01-01 ',
      to: ' 2026-12-31 ',
      status: ' success ',
      paymentMethod: ' balance '
    } as any)
    await fetchAdminFinanceGuarantees({
      guaranteeType: ' rental_deposit ',
      status: ' frozen ',
      orderNo: ' DD1 ',
      accountId: ' account-1 ',
      page: 1,
      pageSize: 20
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/finance/payments/PM%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/refunds?status=pending&orderNo=DD1&paymentNo=PM1&accountId=account-1&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31&status=success&paymentMethod=balance'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/guarantees?guaranteeType=rental_deposit&status=frozen&orderNo=DD1&accountId=account-1&page=1&pageSize=20'
    )
  })

  it('creates and reviews refunds with normalized json bodies', async () => {
    const { createAdminFinanceRefund, reviewAdminFinanceRefund } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund-1', refundNo: 'RF1', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund-1', action: 'approve', status: 'succeeded' }))

    await createAdminFinanceRefund({
      paymentNo: ' PM1 ',
      amount: 88,
      reason: ' customer refund '
    } as any)

    await reviewAdminFinanceRefund({
      id: ' refund/1 ',
      action: ' approve ',
      remark: ' finance ok '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/finance/refunds')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      paymentNo: 'PM1',
      amount: 88,
      reason: 'customer refund'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/refunds/refund%2F1/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      action: 'approve',
      remark: 'finance ok'
    })
  })

  it('rejects malformed refund params before sending a request', async () => {
    const { createAdminFinanceRefund, reviewAdminFinanceRefund } = await import('@/api/finance')

    await expect(createAdminFinanceRefund({ paymentNo: '', amount: 10, reason: 'x' } as any)).rejects.toThrow()
    await expect(createAdminFinanceRefund({ paymentNo: 'PM1', amount: 0, reason: 'x' } as any)).rejects.toThrow()
    await expect(reviewAdminFinanceRefund({ id: 'refund-1', action: 'hold' } as any)).rejects.toThrow()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('creates and actions guarantees with normalized json bodies', async () => {
    const { actionAdminFinanceGuarantee, createAdminFinanceGuarantee } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'guarantee-1', guaranteeNo: 'GD1', status: 'frozen' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'guarantee-1', action: 'release', status: 'released' }))

    await createAdminFinanceGuarantee({
      orderNo: ' DD1 ',
      guaranteeType: ' rental_deposit ',
      amount: 3000,
      reason: ' deposit freeze '
    } as any)

    await actionAdminFinanceGuarantee({
      id: ' guarantee/1 ',
      action: ' release ',
      amount: 1000,
      remark: ' release part '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/finance/guarantees')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      orderNo: 'DD1',
      guaranteeType: 'rental_deposit',
      amount: 3000,
      reason: 'deposit freeze'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/guarantees/guarantee%2F1/action'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      action: 'release',
      amount: 1000,
      remark: 'release part'
    })
  })

  it('rejects malformed guarantee params before sending a request', async () => {
    const { actionAdminFinanceGuarantee, createAdminFinanceGuarantee } = await import('@/api/finance')

    await expect(
      createAdminFinanceGuarantee({ orderNo: '', guaranteeType: 'rental_deposit', amount: 10, reason: 'x' } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceGuarantee({ orderNo: 'DD1', guaranteeType: 'unknown', amount: 10, reason: 'x' } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceGuarantee({ orderNo: 'DD1', guaranteeType: 'rental_deposit', amount: 0, reason: 'x' } as any)
    ).rejects.toThrow()
    await expect(
      actionAdminFinanceGuarantee({ id: 'guarantee-1', action: 'hold', amount: 10 } as any)
    ).rejects.toThrow()
    await expect(
      actionAdminFinanceGuarantee({ id: 'guarantee-1', action: 'release', amount: 0 } as any)
    ).rejects.toThrow()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests and settles finance invite rewards with sanitized params', async () => {
    const { fetchAdminFinanceInviteRewards, settleAdminFinanceInviteReward } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ rewards: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'reward-1', rewardStatus: 'granted' }))

    await fetchAdminFinanceInviteRewards({
      status: ' pending ',
      source: ' register ',
      keyword: ' 13800000000 ',
      page: 1,
      pageSize: 20
    } as any)
    await settleAdminFinanceInviteReward({
      id: ' reward/1 ',
      reason: ' finance payout '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/invite-rewards?status=pending&source=register&keyword=13800000000&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/invite-rewards/reward%2F1/settle'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      reason: 'finance payout'
    })
  })

  it('rejects malformed invite reward settlement params before sending a request', async () => {
    const { settleAdminFinanceInviteReward } = await import('@/api/finance')

    await expect(settleAdminFinanceInviteReward({ id: '', reason: 'ok' } as any)).rejects.toThrow()
    await expect(settleAdminFinanceInviteReward({ id: 'reward-1', reason: '   ' } as any)).rejects.toThrow()

    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requests channel callback jobs, verify, retry, and reconciliation file downloads', async () => {
    const {
      downloadAdminFinanceReconciliationFile,
      fetchAdminFinanceChannelCallbackJobs,
      fetchAdminFinanceReconciliationFiles,
      retryAdminFinanceChannelCallbackJob,
      verifyAdminFinanceChannelCallback
    } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ jobs: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'job-1', verification: { ok: true } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'job-1', retryCount: 2 }))
      .mockResolvedValueOnce(createSuccessPayload({ files: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ file: { id: 'file-1' }, content: 'csv' }))

    await fetchAdminFinanceChannelCallbackJobs({
      channel: ' payment ',
      businessType: ' payment_success ',
      signatureStatus: ' failed ',
      processingStatus: ' retry_scheduled ',
      page: 1,
      pageSize: 20
    } as any)
    await verifyAdminFinanceChannelCallback({
      channel: 'payment',
      businessType: ' payment_success ',
      mode: ' mock ',
      externalEventId: ' event/1 ',
      payload: { orderNo: 'DD1' },
      headers: { 'x-channel-signature': 'sig' },
      maxRetries: 3
    } as any)
    await retryAdminFinanceChannelCallbackJob({ id: ' job/1 ', reason: ' retry now ' })
    await fetchAdminFinanceReconciliationFiles({ status: ' ready ', from: ' 2026-01-01 ', page: 1, pageSize: 10 } as any)
    await downloadAdminFinanceReconciliationFile(' file/1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/channel-callback-jobs?channel=payment&businessType=payment_success&signatureStatus=failed&processingStatus=retry_scheduled&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/channel-callback-jobs/verify'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      channel: 'payment',
      businessType: 'payment_success',
      externalEventId: 'event/1',
      payload: { orderNo: 'DD1' },
      mode: 'mock',
      headers: { 'x-channel-signature': 'sig' },
      maxRetries: 3
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/channel-callback-jobs/job%2F1/retry'
    )
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string)).toEqual({ reason: 'retry now' })
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/files?status=ready&from=2026-01-01&page=1&pageSize=10'
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/files/file%2F1/download'
    )
  })

  it('rejects malformed channel callback params before sending a request', async () => {
    const { retryAdminFinanceChannelCallbackJob, verifyAdminFinanceChannelCallback } = await import('@/api/finance')

    await expect(
      verifyAdminFinanceChannelCallback({ channel: 'unknown', businessType: 'x', externalEventId: 'e1', payload: {} } as any)
    ).rejects.toThrow()
    await expect(
      verifyAdminFinanceChannelCallback({ channel: 'payment', businessType: '', externalEventId: 'e1', payload: {} } as any)
    ).rejects.toThrow()
    await expect(
      verifyAdminFinanceChannelCallback({ channel: 'payment', businessType: 'x', externalEventId: 'e1', payload: [] } as any)
    ).rejects.toThrow()
    await expect(retryAdminFinanceChannelCallbackJob({ id: '' } as any)).rejects.toThrow()

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
