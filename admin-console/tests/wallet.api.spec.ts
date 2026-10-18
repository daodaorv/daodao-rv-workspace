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

describe('wallet api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-wallet'
      })
    )
  })

  it('requests the withdrawal review list with auth header and query params', async () => {
    const { fetchWalletWithdrawals } = await import('@/api/wallet')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        withdrawals: [],
        pagination: {
          current: 2,
          pageSize: 10,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchWalletWithdrawals({
      status: 'pending',
      page: 2,
      pageSize: 10
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals?status=pending&page=2&pageSize=10'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-wallet')
    expect(headers.get('content-type')).toBeNull()
  })

  it('normalizes withdrawal list query params before request', async () => {
    const { fetchWalletWithdrawals } = await import('@/api/wallet')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        withdrawals: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchWalletWithdrawals({
      status: ' pending ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchWalletWithdrawals({
      status: ' all ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals?status=pending&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals')
  })

  it('returns withdrawal list with review traceability fields', async () => {
    const { fetchWalletWithdrawals } = await import('@/api/wallet')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        withdrawals: [
          {
            id: 'withdrawal-approved-1',
            withdrawalNo: 'WD202604240001',
            accountId: 'account-wallet-1',
            amount: 100,
            accountType: 'wechat',
            accountInfo: 'wechat-13800000000',
            status: 'approved',
            reviewRemark: 'wallet approve review',
            reviewedAt: '2026-04-24T10:00:00.000Z',
            createdAt: '2026-04-24T09:00:00.000Z',
            applicant: {
              id: 'user-wallet-1',
              nickname: 'wallet customer',
              phone: '13800000000'
            }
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

    const payload = await fetchWalletWithdrawals({
      status: 'approved',
      page: 1,
      pageSize: 20
    })

    expect(payload.withdrawals[0]?.withdrawalNo).toBe('WD202604240001')
    expect(payload.withdrawals[0]?.status).toBe('approved')
    expect(payload.withdrawals[0]?.reviewRemark).toBe('wallet approve review')
    expect(payload.withdrawals[0]?.reviewedAt).toBe('2026-04-24T10:00:00.000Z')
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals?status=approved&page=1&pageSize=20'
    )
  })

  it('reviews a wallet withdrawal with json body', async () => {
    const { reviewWalletWithdrawal } = await import('@/api/wallet')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'withdrawal-1',
        withdrawalNo: 'WD202604190001',
        action: 'reject',
        status: 'rejected',
        reviewRemark: 'wallet reject review',
        reviewedAt: '2026-04-19T09:00:00.000Z',
        restoredAmount: 100
      })
    )

    const payload = await reviewWalletWithdrawal({
      id: 'withdrawal-1',
      action: 'reject',
      remark: 'wallet reject review',
      secondConfirmText: '确认驳回提现审核'
    })

    expect(payload.status).toBe('rejected')
    expect(payload.restoredAmount).toBe(100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals/withdrawal-1/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'reject',
        secondConfirmText: '确认驳回提现审核',
        remark: 'wallet reject review'
      })
    )
  })

  it('normalizes wallet withdrawal review path and body params before request', async () => {
    const { reviewWalletWithdrawal } = await import('@/api/wallet')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'withdrawal/1',
        withdrawalNo: 'WD202604290001',
        action: 'approve',
        status: 'approved',
        reviewedAt: '2026-04-29T10:00:00.000Z'
      })
    )

    await reviewWalletWithdrawal({
      id: ' withdrawal/1 ',
      action: ' approve ' as any,
      remark: '   ',
      secondConfirmText: ' 确认通过提现审核 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/wallet/withdrawals/withdrawal%2F1/review'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        secondConfirmText: '确认通过提现审核'
      })
    )
  })

  it('rejects malformed wallet withdrawal review params before request', async () => {
    const { reviewWalletWithdrawal } = await import('@/api/wallet')
    const samples = ['   ', '', null, undefined, 123]

    for (const sample of samples) {
      await expect(
        Promise.resolve().then(() =>
          reviewWalletWithdrawal({
            id: sample,
            action: 'approve',
            secondConfirmText: '确认通过提现审核'
          } as any)
        )
      ).rejects.toThrow('id is required')
      await expect(
        Promise.resolve().then(() =>
          reviewWalletWithdrawal({
            id: 'withdrawal-1',
            action: sample,
            secondConfirmText: '确认通过提现审核'
          } as any)
        )
      ).rejects.toThrow('action is required')
      await expect(
        Promise.resolve().then(() =>
          reviewWalletWithdrawal({
            id: 'withdrawal-1',
            action: 'approve',
            secondConfirmText: sample
          } as any)
        )
      ).rejects.toThrow('secondConfirmText is required')
    }

    await expect(
      Promise.resolve().then(() =>
        reviewWalletWithdrawal({
          id: 'withdrawal-1',
          action: ' pause ',
          secondConfirmText: '确认通过提现审核'
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
