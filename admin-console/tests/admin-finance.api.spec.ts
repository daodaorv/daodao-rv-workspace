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

function createTextPayload(text: string, headers: Record<string, string> = {}) {
  return {
    ok: true,
    status: 200,
    headers: new Headers(headers),
    text: async () => text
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
      downloadAdminFinanceReconciliationFile,
      createAdminFinanceChannelReconciliationAdjustment,
      createAdminFinanceChannelReconciliationDiff,
      reviewAdminFinanceChannelReconciliationDifference,
      exportAdminFinanceReconciliation,
      fetchAdminFinanceOperatingReport,
      fetchAdminFinancePaymentDetail,
      fetchAdminFinanceRefunds,
      fetchAdminFinanceGuarantees
    } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ payment: { paymentNo: 'PM1' }, refunds: [], walletTransactions: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ refunds: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ summary: {}, rows: [], csvText: '' }))
      .mockResolvedValueOnce(createSuccessPayload({ guarantees: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ summary: {}, stores: [], ownerIncomeRecords: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ batch: { id: 'batch-1' }, summary: {}, differences: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ batch: { id: 'batch-1' }, difference: { id: 'diff-1', status: 'resolved' } }))
      .mockResolvedValueOnce(createSuccessPayload({ difference: { id: 'diff-1', status: 'resolved' }, posting: { id: 'posting-1', postingNo: 'FP1' } }))
      .mockResolvedValueOnce(createTextPayload('category,paymentNo\nfinancial_posting,FP1', {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="finance-reconciliation-2026-05-09.csv"'
      }))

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
    await fetchAdminFinanceOperatingReport({
      from: ' 2026-06-01 ',
      to: ' 2026-06-30 ',
      cityId: ' all ',
      storeId: ' store_hz_001 '
    } as any)
    await createAdminFinanceChannelReconciliationDiff({
      provider: ' wechat ',
      internalFileId: ' file-1 ',
      channelStatementFileName: ' statement.csv ',
      channelStatementCsv: ' trade_no,amount\nPM1,1.00 '
    } as any)
    await reviewAdminFinanceChannelReconciliationDifference({
      id: ' diff/1 ',
      action: ' resolve ',
      remark: ' 已核对手续费差异 '
    } as any)
    await createAdminFinanceChannelReconciliationAdjustment({
      id: ' diff/1 ',
      remark: ' 生成调整凭证 ',
      secondConfirmText: ' 确认生成渠道对账调整凭证 '
    } as any)
    const file = await downloadAdminFinanceReconciliationFile(' file/1 ')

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
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/operating-report?from=2026-06-01&to=2026-06-30&storeId=store_hz_001'
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/channel-diffs'
    )
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[5]?.[1]?.body as string)).toEqual({
      provider: 'wechat',
      internalFileId: 'file-1',
      channelStatementFileName: 'statement.csv',
      channelStatementCsv: 'trade_no,amount\nPM1,1.00'
    })
    expect(fetchMock.mock.calls[6]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/channel-differences/diff%2F1/review'
    )
    expect(fetchMock.mock.calls[6]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[6]?.[1]?.body as string)).toEqual({
      action: 'resolve',
      remark: '已核对手续费差异'
    })
    expect(fetchMock.mock.calls[7]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/channel-differences/diff%2F1/adjustment'
    )
    expect(fetchMock.mock.calls[7]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[7]?.[1]?.body as string)).toEqual({
      remark: '生成调整凭证',
      secondConfirmText: '确认生成渠道对账调整凭证'
    })
    expect(fetchMock.mock.calls[8]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/reconciliation/files/file%2F1/download'
    )
    expect(new Headers(fetchMock.mock.calls[8]?.[1]?.headers).get('authorization')).toBe('Bearer token-finance')
    expect(file).toEqual({
      csvText: 'category,paymentNo\nfinancial_posting,FP1',
      contentType: 'text/csv; charset=utf-8',
      fileName: 'finance-reconciliation-2026-05-09.csv'
    })
  })

  it('creates and reviews refunds with normalized json bodies', async () => {
    const { createAdminFinanceRefund, reviewAdminFinanceRefund } = await import('@/api/finance')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund-1', refundNo: 'RF1', status: 'pending' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'refund-1', action: 'approve', status: 'succeeded' }))

    await createAdminFinanceRefund({
      paymentNo: ' PM1 ',
      amount: 88,
      reason: ' customer refund ',
      secondConfirmText: ' 确认创建退款单 '
    } as any)

    await reviewAdminFinanceRefund({
      id: ' refund/1 ',
      action: ' approve ',
      remark: ' finance ok ',
      secondConfirmText: ' 确认通过退款审核 '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/finance/refunds')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      paymentNo: 'PM1',
      amount: 88,
      reason: 'customer refund',
      secondConfirmText: '确认创建退款单'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/refunds/refund%2F1/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      action: 'approve',
      remark: 'finance ok',
      secondConfirmText: '确认通过退款审核'
    })
  })

  it('rejects malformed refund params before sending a request', async () => {
    const { createAdminFinanceRefund, reviewAdminFinanceRefund } = await import('@/api/finance')

    await expect(
      createAdminFinanceRefund({
        paymentNo: '',
        amount: 10,
        reason: 'x',
        secondConfirmText: '确认创建退款单'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceRefund({
        paymentNo: 'PM1',
        amount: 0,
        reason: 'x',
        secondConfirmText: '确认创建退款单'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceRefund({
        paymentNo: 'PM1',
        amount: 10,
        reason: 'x',
        secondConfirmText: ''
      } as any)
    ).rejects.toThrow()
    await expect(reviewAdminFinanceRefund({ id: 'refund-1', action: 'hold' } as any)).rejects.toThrow()
    await expect(
      reviewAdminFinanceRefund({
        id: 'refund-1',
        action: 'approve',
        secondConfirmText: ''
      } as any)
    ).rejects.toThrow()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects malformed channel reconciliation diff params before sending a request', async () => {
    const {
      createAdminFinanceChannelReconciliationAdjustment,
      createAdminFinanceChannelReconciliationDiff,
      reviewAdminFinanceChannelReconciliationDifference
    } = await import('@/api/finance')

    await expect(
      createAdminFinanceChannelReconciliationDiff({
        provider: '',
        internalFileId: 'file-1',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceChannelReconciliationDiff({
        provider: 'wechat',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceChannelReconciliationDiff({
        provider: 'wechat',
        internalFileId: 'file-1',
        channelStatementCsv: ''
      } as any)
    ).rejects.toThrow()
    await expect(
      reviewAdminFinanceChannelReconciliationDifference({
        id: '',
        action: 'resolve',
        remark: 'ok'
      } as any)
    ).rejects.toThrow()
    await expect(
      reviewAdminFinanceChannelReconciliationDifference({
        id: 'diff-1',
        action: 'hold',
        remark: 'ok'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceChannelReconciliationAdjustment({
        id: '',
        remark: '生成调整凭证',
        secondConfirmText: '确认生成渠道对账调整凭证'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceChannelReconciliationAdjustment({
        id: 'diff-1',
        remark: '',
        secondConfirmText: '确认生成渠道对账调整凭证'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceChannelReconciliationAdjustment({
        id: 'diff-1',
        remark: '生成调整凭证',
        secondConfirmText: ''
      } as any)
    ).rejects.toThrow()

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
      reason: ' deposit freeze ',
      secondConfirmText: ' 确认冻结保证金 '
    } as any)

    await actionAdminFinanceGuarantee({
      id: ' guarantee/1 ',
      action: ' release ',
      amount: 1000,
      remark: ' release part ',
      secondConfirmText: ' 确认释放保证金 '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/finance/guarantees')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      orderNo: 'DD1',
      guaranteeType: 'rental_deposit',
      amount: 3000,
      reason: 'deposit freeze',
      secondConfirmText: '确认冻结保证金'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/finance/guarantees/guarantee%2F1/action'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      action: 'release',
      amount: 1000,
      remark: 'release part',
      secondConfirmText: '确认释放保证金'
    })
  })

  it('rejects malformed guarantee params before sending a request', async () => {
    const { actionAdminFinanceGuarantee, createAdminFinanceGuarantee } = await import('@/api/finance')

    await expect(
      createAdminFinanceGuarantee({
        orderNo: '',
        guaranteeType: 'rental_deposit',
        amount: 10,
        reason: 'x',
        secondConfirmText: '确认冻结保证金'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceGuarantee({
        orderNo: 'DD1',
        guaranteeType: 'unknown',
        amount: 10,
        reason: 'x',
        secondConfirmText: '确认冻结保证金'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceGuarantee({
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 0,
        reason: 'x',
        secondConfirmText: '确认冻结保证金'
      } as any)
    ).rejects.toThrow()
    await expect(
      createAdminFinanceGuarantee({
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 10,
        reason: 'x',
        secondConfirmText: ''
      } as any)
    ).rejects.toThrow()
    await expect(
      actionAdminFinanceGuarantee({
        id: 'guarantee-1',
        action: 'hold',
        amount: 10,
        secondConfirmText: '确认扣减保证金'
      } as any)
    ).rejects.toThrow()
    await expect(
      actionAdminFinanceGuarantee({
        id: 'guarantee-1',
        action: 'release',
        amount: 0,
        secondConfirmText: '确认释放保证金'
      } as any)
    ).rejects.toThrow()
    await expect(
      actionAdminFinanceGuarantee({
        id: 'guarantee-1',
        action: 'release',
        amount: 10,
        secondConfirmText: ''
      } as any)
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
})
