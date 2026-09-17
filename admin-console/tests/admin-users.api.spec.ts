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

describe('admin users api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-users' }))
  })

  it('requests the admin user list with sanitized query params', async () => {
    const { exportAdminUsers, fetchAdminUsers } = await import('@/api/users')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        users: [],
        pagination: { current: 2, pageSize: 10, total: 0, pages: 0 }
      })
    ).mockResolvedValueOnce(
      createSuccessPayload({
        rows: [],
        csvText: '',
        summary: { total: 0 }
      })
    )

    await fetchAdminUsers({
      keyword: ' 13800000000 ',
      userType: ' customer ',
      status: ' all ',
      page: '2',
      pageSize: 10,
      ignored: 'keep-out'
    } as any)
    await exportAdminUsers({
      keyword: ' 13800000000 ',
      userType: ' customer ',
      status: ' active ',
      riskLevel: ' watch ',
      page: 0,
      pageSize: 100
    } as any)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users?keyword=13800000000&userType=customer&page=2&pageSize=10'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-users')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/export?keyword=13800000000&userType=customer&status=active&riskLevel=watch&pageSize=100'
    )
  })

  it('requests user detail, driver-license review, account status and risk updates', async () => {
    const {
      createAdminUserWalletFreeze,
      deductAdminUserWalletFreeze,
      fetchAdminUserDetail,
      releaseAdminUserWalletFreeze,
      reviewAdminUserDriverLicense,
      updateAdminUserInviteRelation,
      updateAdminUserRisk,
      updateAdminUserStatus
    } = await import('@/api/users')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'user/1', phone: '13800000000' }))
      .mockResolvedValueOnce(
        createSuccessPayload({
          accountId: 'user/1',
          action: 'approve',
          driverLicense: { status: 'approved' }
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ id: 'user/1', status: 'frozen' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'user/1', riskLevel: 'blocked' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'freeze/1', status: 'active' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'freeze/1', status: 'released' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'freeze/2', status: 'deducted' }))
      .mockResolvedValueOnce(createSuccessPayload({ accountId: 'user/1', status: 'frozen' }))
      .mockResolvedValueOnce(createSuccessPayload({ accountId: 'user/1', status: 'active' }))

    await fetchAdminUserDetail(' user/1 ')
    await reviewAdminUserDriverLicense({
      accountId: ' user/1 ',
      action: ' approve ' as any,
      remark: ' verified '
    })
    await updateAdminUserStatus({
      accountId: ' user/1 ',
      status: ' frozen ' as any,
      reason: ' risk '
    })
    await updateAdminUserRisk({
      accountId: ' user/1 ',
      riskLevel: ' blocked ' as any,
      riskTags: [' late_return ', 'deposit_issue', 'late_return', ''],
      riskRemark: ' Needs deposit pre-check ',
      reason: ' manual risk review ',
      secondConfirmText: ' 确认阻断用户下单 '
    })
    await createAdminUserWalletFreeze({
      accountId: ' user/1 ',
      amount: ' 120.5 ' as any,
      freezeType: ' risk_review ',
      relatedType: ' order ',
      relatedId: ' order/1 ',
      reason: ' deposit dispute hold '
    })
    await releaseAdminUserWalletFreeze({
      accountId: ' user/1 ',
      freezeId: ' freeze/1 ',
      reason: ' manual review cleared '
    })
    await deductAdminUserWalletFreeze({
      accountId: ' user/1 ',
      freezeId: ' freeze/2 ',
      reason: ' incident compensation confirmed '
    })
    await updateAdminUserInviteRelation({
      accountId: ' user/1 ',
      action: ' freeze ' as any,
      reason: ' abnormal invitation review '
    })
    await updateAdminUserInviteRelation({
      accountId: ' user/1 ',
      action: ' rebind ' as any,
      inviteCode: ' DDCOMM01 ',
      referrerAccountId: '',
      reason: ' manual referrer correction '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/users/user%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/user%2F1/driver-license/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ action: 'approve', remark: 'verified' }))
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/users/user%2F1/status')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(JSON.stringify({ status: 'frozen', reason: 'risk' }))
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/users/user%2F1/risk')
    expect(fetchMock.mock.calls[3]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({
        riskLevel: 'blocked',
        riskTags: ['late_return', 'deposit_issue'],
        riskRemark: 'Needs deposit pre-check',
        reason: 'manual risk review',
        secondConfirmText: '确认阻断用户下单'
      })
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/users/user%2F1/wallet-freezes')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        amount: 120.5,
        freezeType: 'risk_review',
        relatedType: 'order',
        relatedId: 'order/1',
        reason: 'deposit dispute hold'
      })
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/user%2F1/wallet-freezes/freeze%2F1/release'
    )
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(JSON.stringify({ reason: 'manual review cleared' }))
    expect(fetchMock.mock.calls[6]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/user%2F1/wallet-freezes/freeze%2F2/deduct'
    )
    expect(fetchMock.mock.calls[6]?.[1]?.body).toBe(JSON.stringify({ reason: 'incident compensation confirmed' }))
    expect(fetchMock.mock.calls[7]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/user%2F1/invite-relation'
    )
    expect(fetchMock.mock.calls[7]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[7]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'freeze',
        reason: 'abnormal invitation review'
      })
    )
    expect(fetchMock.mock.calls[8]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/users/user%2F1/invite-relation'
    )
    expect(fetchMock.mock.calls[8]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'rebind',
        inviteCode: 'DDCOMM01',
        reason: 'manual referrer correction'
      })
    )
  })

  it('rejects malformed user action params before request', async () => {
    const {
      createAdminUserWalletFreeze,
      deductAdminUserWalletFreeze,
      fetchAdminUserDetail,
      releaseAdminUserWalletFreeze,
      reviewAdminUserDriverLicense,
      updateAdminUserInviteRelation,
      updateAdminUserRisk,
      updateAdminUserStatus
    } = await import('@/api/users')

    await expect(Promise.resolve().then(() => fetchAdminUserDetail('  '))).rejects.toThrow('accountId is required')
    await expect(
      Promise.resolve().then(() =>
        reviewAdminUserDriverLicense({
          accountId: 'user-1',
          action: 'pause'
        } as any)
      )
    ).rejects.toThrow('action must be approve or reject')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserStatus({
          accountId: '',
          status: 'active'
        } as any)
      )
    ).rejects.toThrow('accountId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserRisk({
          accountId: 'user-1',
          riskLevel: 'danger',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('riskLevel must be normal, watch, restricted or blocked')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserRisk({
          accountId: 'user-1',
          riskLevel: 'watch',
          reason: ' '
        } as any)
      )
    ).rejects.toThrow('reason is required')
    await expect(
      Promise.resolve().then(() =>
        createAdminUserWalletFreeze({
          accountId: 'user-1',
          amount: 0,
          freezeType: 'risk_review',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('amount must be positive')
    await expect(
      Promise.resolve().then(() =>
        createAdminUserWalletFreeze({
          accountId: 'user-1',
          amount: 10,
          freezeType: ' ',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('freezeType is required')
    await expect(
      Promise.resolve().then(() =>
        releaseAdminUserWalletFreeze({
          accountId: 'user-1',
          freezeId: '',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('freezeId is required')
    await expect(
      Promise.resolve().then(() =>
        deductAdminUserWalletFreeze({
          accountId: 'user-1',
          freezeId: 'freeze-1',
          reason: ' '
        } as any)
      )
    ).rejects.toThrow('reason is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserInviteRelation({
          accountId: '',
          action: 'freeze',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('accountId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserInviteRelation({
          accountId: 'user-1',
          action: 'pause',
          reason: 'x'
        } as any)
      )
    ).rejects.toThrow('action must be freeze, clear, restore or rebind')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserInviteRelation({
          accountId: 'user-1',
          action: 'freeze',
          reason: ' '
        } as any)
      )
    ).rejects.toThrow('reason is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminUserInviteRelation({
          accountId: 'user-1',
          action: 'rebind',
          reason: 'manual correction'
        } as any)
      )
    ).rejects.toThrow('rebind requires referrerAccountId or inviteCode')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
