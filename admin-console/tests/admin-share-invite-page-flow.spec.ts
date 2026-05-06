import { describe, expect, it } from 'vitest'
import {
  buildAdminInviteRewardRuleCreatePlan,
  buildAdminInviteRewardRuleUpdatePlan,
  buildAdminInviteRewardStatusPlan,
  buildAdminShareAchievementUpdatePlan,
  evaluateAdminShareInviteLoad,
  normalizeAdminInviteRewardListPayload,
  normalizeAdminInviteRewardPayload,
  normalizeAdminInviteRewardRuleListPayload,
  normalizeAdminInviteRewardRulePayload,
  normalizeAdminShareAchievementListPayload,
  normalizeAdminShareAchievementPayload,
  normalizeAdminShareInviteFilter,
  normalizeAdminShareInviteSummaryPayload,
  normalizeAdminShareRecordListPayload,
  normalizeAdminShareRecordPayload
} from '@/modules/share-invite/share-invite-page-logic'

describe('admin share invite page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateAdminShareInviteLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminShareInviteLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeAdminShareInviteFilter(' all ')).toBeUndefined()
    expect(normalizeAdminShareInviteFilter(' pending ')).toBe('pending')
  })

  it('normalizes summary, share records, invite rewards, and achievement payloads', () => {
    expect(
      normalizeAdminShareInviteSummaryPayload({
        totalShares: 4,
        totalViews: 12,
        totalConversions: 3,
        inviteRewardCount: 2,
        pendingRewardCount: 1,
        grantedRewardCount: 1,
        pendingRewardAmount: 5,
        grantedRewardAmount: 10
      })
    ).toEqual({
      totalShares: 4,
      totalViews: 12,
      totalConversions: 3,
      inviteRewardCount: 2,
      pendingRewardCount: 1,
      grantedRewardCount: 1,
      pendingRewardAmount: 5,
      grantedRewardAmount: 10
    })

    expect(
      normalizeAdminShareRecordListPayload(
        {
          records: [
            {
              id: ' share-1 ',
              accountId: ' account-1 ',
              scene: ' invite ',
              method: ' poster ',
              businessId: ' account-2 ',
              shareTime: ' 2026-05-05T08:01:00.000Z ',
              viewCount: 3,
              conversionCount: 1,
              account: {
                id: ' account-1 ',
                phone: ' 13800000000 ',
                nickname: ' User A '
              }
            },
            { id: '   ' }
          ],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toEqual({
      records: [
        {
          id: 'share-1',
          accountId: 'account-1',
          scene: 'invite',
          method: 'poster',
          businessId: 'account-2',
          shareTime: '2026-05-05T08:01:00.000Z',
          viewCount: 3,
          conversionCount: 1,
          account: {
            id: 'account-1',
            phone: '13800000000',
            nickname: 'User A',
            avatar: '',
            inviteCode: ''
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

    expect(
      normalizeAdminInviteRewardListPayload(
        {
          rewards: [
            {
              id: ' reward-1 ',
              inviterAccountId: ' account-1 ',
              invitedAccountId: ' account-2 ',
              rewardAmount: 5,
              rewardStatus: ' pending ',
              rewardSource: ' register ',
              createdAt: ' 2026-05-05T08:00:00.000Z ',
              inviter: { id: ' account-1 ', phone: ' 13800000000 ' },
              invited: { id: ' account-2 ', phone: ' 13600000000 ' }
            },
            { id: '   ' }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      ).rewards
    ).toEqual([
      {
        id: 'reward-1',
        inviterAccountId: 'account-1',
        invitedAccountId: 'account-2',
        rewardAmount: 5,
        rewardStatus: 'pending',
        rewardSource: 'register',
        createdAt: '2026-05-05T08:00:00.000Z',
        updatedAt: '',
        inviter: {
          id: 'account-1',
          phone: '13800000000',
          nickname: '',
          avatar: '',
          inviteCode: ''
        },
        invited: {
          id: 'account-2',
          phone: '13600000000',
          nickname: '',
          avatar: '',
          inviteCode: ''
        }
      }
    ])

    expect(
      normalizeAdminShareAchievementListPayload({
        achievements: [
          {
            id: ' achievement-1 ',
            name: ' Share Starter ',
            description: ' Complete one share ',
            icon: ' sparkles ',
            target: 1,
            sort: 90,
            createdAt: ' 2026-05-05T08:00:00.000Z ',
            updatedAt: ' 2026-05-05T09:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      achievements: [
        {
          id: 'achievement-1',
          name: 'Share Starter',
          description: 'Complete one share',
          icon: 'sparkles',
          target: 1,
          sort: 90,
          createdAt: '2026-05-05T08:00:00.000Z',
          updatedAt: '2026-05-05T09:00:00.000Z'
        }
      ]
    })
  })

  it('defaults malformed records to safe values', () => {
    expect(normalizeAdminShareRecordPayload({ id: 123, viewCount: '3' })).toMatchObject({
      id: '',
      viewCount: 0,
      account: null
    })
    expect(normalizeAdminInviteRewardPayload({ id: 123, rewardAmount: '5' })).toMatchObject({
      id: '',
      rewardAmount: 0,
      inviter: null,
      invited: null
    })
    expect(normalizeAdminShareAchievementPayload({ id: 123, target: 0, sort: '1' })).toMatchObject({
      id: '',
      target: 1,
      sort: 0
    })
    expect(normalizeAdminInviteRewardRulePayload({ id: 123, rewardAmount: '5' })).toMatchObject({
      id: '',
      rewardAmount: 0,
      rewardType: 'cash',
      triggerEvent: 'register'
    })
  })

  it('builds guarded invite reward status update plans', () => {
    const readyOptions = {
      activeRewardId: '',
      rewardId: ' reward-1 ',
      status: ' granted ',
      reason: ' verified reward '
    }

    expect(buildAdminInviteRewardStatusPlan({ ...readyOptions, activeRewardId: 'reward-1' })).toEqual({ status: 'busy' })
    expect(buildAdminInviteRewardStatusPlan({ ...readyOptions, rewardId: '' })).toEqual({
      status: 'invalid',
      message: 'missing reward id'
    })
    expect(buildAdminInviteRewardStatusPlan({ ...readyOptions, status: 'unknown' })).toEqual({
      status: 'invalid',
      message: 'invalid reward status'
    })
    expect(buildAdminInviteRewardStatusPlan({ ...readyOptions, reason: '   ' })).toEqual({
      status: 'invalid',
      message: 'reason is required'
    })
    expect(buildAdminInviteRewardStatusPlan(readyOptions)).toEqual({
      status: 'ready',
      rewardId: 'reward-1',
      payload: {
        status: 'granted',
        reason: 'verified reward'
      }
    })
  })

  it('builds guarded share achievement update plans', () => {
    const readyOptions = {
      activeAchievementId: '',
      achievementId: ' achievement-1 ',
      name: ' Share Pro ',
      description: ' Complete five shares ',
      icon: ' medal ',
      target: 5,
      sort: 10,
      reason: ' update rule '
    }

    expect(buildAdminShareAchievementUpdatePlan({ ...readyOptions, activeAchievementId: 'achievement-1' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminShareAchievementUpdatePlan({ ...readyOptions, achievementId: '' })).toEqual({
      status: 'invalid',
      message: 'missing achievement id'
    })
    expect(buildAdminShareAchievementUpdatePlan({ ...readyOptions, name: '   ' })).toEqual({
      status: 'invalid',
      message: 'name is required'
    })
    expect(buildAdminShareAchievementUpdatePlan({ ...readyOptions, target: 0 })).toEqual({
      status: 'invalid',
      message: 'target must be positive'
    })
    expect(buildAdminShareAchievementUpdatePlan({ ...readyOptions, reason: '' })).toEqual({
      status: 'invalid',
      message: 'reason is required'
    })
    expect(buildAdminShareAchievementUpdatePlan(readyOptions)).toEqual({
      status: 'ready',
      achievementId: 'achievement-1',
      payload: {
        name: 'Share Pro',
        description: 'Complete five shares',
        icon: 'medal',
        target: 5,
        sort: 10,
        reason: 'update rule'
      }
    })
  })

  it('normalizes invite reward rules and builds guarded create/update plans', () => {
    expect(
      normalizeAdminInviteRewardRuleListPayload({
        rules: [
          {
            id: ' rule-1 ',
            name: ' Register reward ',
            triggerEvent: ' register ',
            rewardType: ' cash ',
            rewardAmount: 5,
            couponId: ' coupon-1 ',
            active: true,
            limitPerInviter: 20,
            sort: 2,
            createdAt: ' 2026-05-05T08:00:00.000Z ',
            updatedAt: ' 2026-05-05T09:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      rules: [
        {
          id: 'rule-1',
          name: 'Register reward',
          triggerEvent: 'register',
          rewardType: 'cash',
          rewardAmount: 5,
          couponId: 'coupon-1',
          active: true,
          limitPerInviter: 20,
          sort: 2,
          createdAt: '2026-05-05T08:00:00.000Z',
          updatedAt: '2026-05-05T09:00:00.000Z'
        }
      ]
    })

    const createOptions = {
      activeRuleId: '',
      id: ' rule-1 ',
      name: ' First order cash ',
      triggerEvent: ' first_order_completed ',
      rewardType: ' cash ',
      rewardAmount: '15',
      couponId: '',
      active: true,
      limitPerInviter: '20',
      sort: '5',
      reason: ' launch rule '
    }

    expect(buildAdminInviteRewardRuleCreatePlan({ ...createOptions, activeRuleId: 'rule-1' })).toEqual({ status: 'busy' })
    expect(buildAdminInviteRewardRuleCreatePlan({ ...createOptions, id: '' })).toEqual({
      status: 'invalid',
      message: 'rule id is required'
    })
    expect(buildAdminInviteRewardRuleCreatePlan({ ...createOptions, triggerEvent: 'bad' })).toEqual({
      status: 'invalid',
      message: 'invalid trigger event'
    })
    expect(buildAdminInviteRewardRuleCreatePlan({ ...createOptions, rewardType: 'coupon', couponId: '' })).toEqual({
      status: 'invalid',
      message: 'coupon id is required'
    })
    expect(buildAdminInviteRewardRuleCreatePlan(createOptions)).toEqual({
      status: 'ready',
      payload: {
        id: 'rule-1',
        name: 'First order cash',
        triggerEvent: 'first_order_completed',
        rewardType: 'cash',
        rewardAmount: 15,
        active: true,
        limitPerInviter: 20,
        sort: 5,
        reason: 'launch rule'
      }
    })

    expect(buildAdminInviteRewardRuleUpdatePlan({ activeRuleId: 'rule-1', ruleId: 'rule-1', rewardAmount: 1, reason: 'ok' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminInviteRewardRuleUpdatePlan({ activeRuleId: '', ruleId: '', rewardAmount: 1, reason: 'ok' })).toEqual({
      status: 'invalid',
      message: 'rule id is required'
    })
    expect(buildAdminInviteRewardRuleUpdatePlan({ activeRuleId: '', ruleId: 'rule-1', rewardAmount: 0, reason: 'ok' })).toEqual({
      status: 'invalid',
      message: 'reward amount must be non-negative'
    })
    expect(buildAdminInviteRewardRuleUpdatePlan({ activeRuleId: '', ruleId: 'rule-1', rewardAmount: 18, active: false, reason: ' pause ' })).toEqual({
      status: 'ready',
      ruleId: 'rule-1',
      payload: {
        rewardAmount: 18,
        active: false,
        reason: 'pause'
      }
    })
  })
})
