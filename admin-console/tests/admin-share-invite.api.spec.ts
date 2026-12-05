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

describe('admin share invite api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-marketing' }))
  })

  it('requests share invite resources with sanitized query and payloads', async () => {
    const {
      fetchAdminMarketingShareInviteOperationLogs,
      fetchAdminInviteRewards,
      fetchAdminShareAchievements,
      fetchAdminShareInviteSummary,
      fetchAdminShareRecords,
      updateAdminInviteRewardStatus,
      updateAdminShareAchievement
    } = await import('@/api/share-invite')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ totalShares: 0 }))
      .mockResolvedValueOnce(createSuccessPayload({ records: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ rewards: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ achievements: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ logs: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'reward/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'achievement/1' }))

    await fetchAdminShareInviteSummary()
    await fetchAdminShareRecords({
      scene: ' invite ',
      keyword: ' 13800000000 ',
      page: '1' as any,
      pageSize: '20' as any
    })
    await fetchAdminInviteRewards({
      status: ' pending ',
      source: ' register ',
      keyword: ' 13600000000 ',
      page: 2,
      pageSize: 10
    })
    await fetchAdminShareAchievements()
    await fetchAdminMarketingShareInviteOperationLogs({
      action: ' marketing.invite_reward.status.update ',
      targetType: ' invite_reward_ledger ',
      page: '1' as any,
      pageSize: '20' as any
    })
    await updateAdminInviteRewardStatus({
      rewardId: ' reward/1 ',
      status: ' approved ' as any,
      reason: ' verified reward '
    })
    await updateAdminShareAchievement(' achievement/1 ', {
      name: ' Share Pro ',
      description: ' Complete five shares ',
      icon: ' medal ',
      target: '5' as any,
      sort: '10' as any,
      reason: ' update rule '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/share-invite/summary')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/marketing/share-records?scene=invite&keyword=13800000000&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/marketing/invite-rewards?status=pending&source=register&keyword=13600000000&page=2&pageSize=10'
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/share-achievements')
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/marketing/share-invite/operation-logs?action=marketing.invite_reward.status.update&targetType=invite_reward_ledger&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[5]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/invite-rewards/reward%2F1/status')
    expect(fetchMock.mock.calls[5]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[5]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'approved',
        reason: 'verified reward'
      })
    )
    expect(fetchMock.mock.calls[6]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/share-achievements/achievement%2F1')
    expect(fetchMock.mock.calls[6]?.[1]?.body).toBe(
      JSON.stringify({
        name: 'Share Pro',
        description: 'Complete five shares',
        icon: 'medal',
        target: 5,
        sort: 10,
        reason: 'update rule'
      })
    )
    expect(new Headers(fetchMock.mock.calls[6]?.[1]?.headers).get('authorization')).toBe('Bearer token-marketing')
  })

  it('omits empty filters and rejects malformed update requests before fetch', async () => {
    const {
      fetchAdminInviteRewards,
      fetchAdminShareRecords,
      updateAdminInviteRewardStatus,
      updateAdminShareAchievement
    } = await import('@/api/share-invite')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ records: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ rewards: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))

    await fetchAdminShareRecords({
      scene: 'all',
      keyword: '   ',
      page: 0,
      pageSize: ''
    } as any)
    await fetchAdminInviteRewards({
      status: 'all',
      source: '',
      keyword: '',
      page: undefined,
      pageSize: undefined
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/share-records')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/invite-rewards')

    expect(() => updateAdminInviteRewardStatus({ rewardId: '', status: 'granted', reason: 'ok' })).toThrow('rewardId is required')
    expect(() => updateAdminInviteRewardStatus({ rewardId: 'reward-1', status: 'unknown' as any, reason: 'ok' })).toThrow(
      'status must be pending, approved, granted, revoked, or frozen'
    )
    expect(() => updateAdminInviteRewardStatus({ rewardId: 'reward-1', status: 'granted', reason: '   ' })).toThrow(
      'reason is required'
    )
    expect(() => updateAdminShareAchievement('', { name: 'Share Pro' })).toThrow('achievementId is required')
    expect(() => updateAdminShareAchievement('achievement-1', {})).toThrow('share achievement update payload is required')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('requests invite reward rules with sanitized payloads', async () => {
    const {
      createAdminInviteRewardRule,
      fetchAdminInviteRewardRules,
      updateAdminInviteRewardRule
    } = await import('@/api/share-invite')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ rules: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'invite-rule-1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'invite-rule-1' }))

    await fetchAdminInviteRewardRules()
    await createAdminInviteRewardRule({
      id: ' invite-rule-1 ',
      name: ' First order cash ',
      triggerEvent: ' first_order_completed ' as any,
      rewardType: ' cash ' as any,
      rewardAmount: '15' as any,
      startsAt: ' 2026-05-10T00:00:00.000Z ',
      endsAt: ' 2026-06-10T00:00:00.000Z ',
      audienceType: ' new_user ',
      channelParams: { scene: 'invite', campaign: 'spring' },
      active: true,
      limitPerInviter: '20' as any,
      sort: '5' as any,
      reason: ' launch rule '
    })
    await updateAdminInviteRewardRule(' invite-rule-1 ', {
      rewardAmount: '18' as any,
      active: false,
      reason: ' pause rule '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/invite-reward-rules')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/invite-reward-rules')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
      id: 'invite-rule-1',
      name: 'First order cash',
      triggerEvent: 'first_order_completed',
      rewardType: 'cash',
      rewardAmount: 15,
      rewardMode: 'fixed',
      orderRateBps: null,
      active: true,
      startsAt: '2026-05-10T00:00:00.000Z',
      endsAt: '2026-06-10T00:00:00.000Z',
      audienceType: 'new_user',
      channelParams: { scene: 'invite', campaign: 'spring' },
      limitPerInviter: 20,
      sort: 5,
      reason: 'launch rule'
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/marketing/invite-reward-rules/invite-rule-1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        rewardAmount: 18,
        active: false,
        reason: 'pause rule'
      })
    )

    expect(() => createAdminInviteRewardRule({ id: '', name: 'Rule', triggerEvent: 'register', rewardType: 'cash', rewardAmount: 1, reason: 'ok' })).toThrow(
      'rule id is required'
    )
    expect(() => createAdminInviteRewardRule({ id: 'rule', name: '', triggerEvent: 'register', rewardType: 'cash', rewardAmount: 1, reason: 'ok' })).toThrow(
      'rule name is required'
    )
    expect(() => createAdminInviteRewardRule({ id: 'rule', name: 'Rule', triggerEvent: 'unknown' as any, rewardType: 'cash', rewardAmount: 1, reason: 'ok' })).toThrow(
      'triggerEvent must be register or first_order_completed'
    )
    expect(() => createAdminInviteRewardRule({ id: 'rule', name: 'Rule', triggerEvent: 'register', rewardType: 'coupon', rewardAmount: 0, reason: 'ok' })).toThrow(
      'couponId is required for coupon rewards'
    )
    expect(() => updateAdminInviteRewardRule('', { active: true, reason: 'ok' })).toThrow('ruleId is required')
    expect(() => updateAdminInviteRewardRule('rule', { active: true, reason: '' })).toThrow('reason is required')
  })
})
