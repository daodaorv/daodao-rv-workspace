import { describe, expect, it } from 'vitest'
import {
  buildAdminMembershipGrowthAdjustmentPlan,
  buildAdminMembershipEntitlementActionPlan,
  buildAdminMembershipRefundReviewPlan,
  calculateAdminMembershipOperationStats,
  buildAdminMembershipUserEntitlementSearchPlan,
  normalizeAdminMembershipUserEntitlementsPayload
} from '@/modules/membership/membership-page-logic'

describe('admin membership entitlement page flow', () => {
  it('normalizes user entitlement ledger payloads for explainable display', () => {
    expect(
      normalizeAdminMembershipUserEntitlementsPayload({
        account: {
          id: ' user_1 ',
          phone: ' 13800000000 ',
          nickname: ' 叨叨会员 ',
          avatar: ' avatar.png ',
          status: ' active '
        },
        membership: {
          packageId: ' plus_yearly ',
          packageName: ' PLUS 年卡 ',
          tagName: ' PLUS会员 ',
          status: ' ACTIVE ',
          startDate: ' 2026-05-10T00:00:00.000Z ',
          endDate: ' 2027-05-10T00:00:00.000Z ',
          autoRenew: true
        },
        entitlements: [
          {
            id: ' entitlement_1 ',
            benefitId: ' benefit_free_service ',
            benefitName: ' 免费露营服务 ',
            benefitType: ' FREE_SERVICE ',
            benefitValue: ' 2 次 ',
            sourcePackageId: ' plus_yearly ',
            sourcePackageName: ' PLUS 年卡 ',
            sourceType: ' membership_purchase ',
            sourceId: ' MB202605100001 ',
            reason: ' 会员购买发放 ',
            status: ' active ',
            totalQuantity: 2,
            remainingQuantity: 1,
            usedQuantity: 1,
            validFrom: ' 2026-05-10T00:00:00.000Z ',
            expiresAt: ' 2026-06-09T00:00:00.000Z ',
            issuedAt: ' 2026-05-10T00:00:00.000Z ',
            events: [
              {
                id: ' event_1 ',
                action: ' consume ',
                quantity: 1,
                beforeRemaining: 2,
                afterRemaining: 1,
                reason: ' 后台核销 ',
                operatorId: ' admin_1 ',
                createdAt: ' 2026-05-11T00:00:00.000Z '
              }
            ]
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      account: {
        id: 'user_1',
        phone: '13800000000',
        nickname: '叨叨会员',
        avatar: 'avatar.png',
        status: 'active'
      },
      membership: {
        id: '',
        userId: '',
        packageId: 'plus_yearly',
        packageName: 'PLUS 年卡',
        tagName: 'PLUS会员',
        status: 'ACTIVE',
        startDate: '2026-05-10T00:00:00.000Z',
        endDate: '2027-05-10T00:00:00.000Z',
        autoRenew: true
      },
      entitlements: [
        {
          id: 'entitlement_1',
          accountId: '',
          benefitId: 'benefit_free_service',
          benefitName: '免费露营服务',
          benefitDescription: '',
          benefitType: 'FREE_SERVICE',
          benefitIcon: '',
          benefitValue: '2 次',
          createdAt: '',
          sourcePackageId: 'plus_yearly',
          sourcePackageName: 'PLUS 年卡',
          sourceType: 'membership_purchase',
          sourceId: 'MB202605100001',
          reason: '会员购买发放',
          status: 'active',
          totalQuantity: 2,
          remainingQuantity: 1,
          updatedAt: '',
          usedQuantity: 1,
          validFrom: '2026-05-10T00:00:00.000Z',
          expiresAt: '2026-06-09T00:00:00.000Z',
          issuedAt: '2026-05-10T00:00:00.000Z',
          events: [
            {
              id: 'event_1',
              action: 'consume',
              quantity: 1,
              beforeRemaining: 2,
              afterRemaining: 1,
              reason: '后台核销',
              operatorId: 'admin_1',
              createdAt: '2026-05-11T00:00:00.000Z'
            }
          ]
        }
      ]
    })
  })

  it('builds guarded entitlement search and action plans', () => {
    expect(buildAdminMembershipUserEntitlementSearchPlan({ loading: true, keyword: '13800000000' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminMembershipUserEntitlementSearchPlan({ loading: false, keyword: '   ' })).toEqual({
      status: 'invalid',
      message: '请输入用户 ID、手机号或昵称'
    })
    expect(buildAdminMembershipUserEntitlementSearchPlan({ loading: false, keyword: ' 13800000000 ' })).toEqual({
      status: 'ready',
      keyword: '13800000000'
    })

    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: 'entitlement_1',
        entitlementId: ' entitlement_1 ',
        action: 'consume',
        quantity: 1,
        reason: '核销'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: '',
        entitlementId: '',
        action: 'consume',
        quantity: 1,
        reason: '核销'
      })
    ).toEqual({ status: 'invalid', message: 'missing entitlement id' })
    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: '',
        entitlementId: ' entitlement_1 ',
        action: 'consume',
        quantity: 0,
        reason: '核销'
      })
    ).toEqual({ status: 'invalid', message: '请输入要消耗的正整数次数' })
    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: '',
        entitlementId: ' entitlement_1 ',
        action: 'freeze',
        reason: '   '
      })
    ).toEqual({ status: 'invalid', message: '请填写权益操作原因' })
    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: '',
        entitlementId: ' entitlement_1 ',
        action: 'consume',
        quantity: '1' as any,
        reason: ' 后台核销 '
      })
    ).toEqual({
      status: 'ready',
      entitlementId: 'entitlement_1',
      action: 'consume',
      payload: { quantity: 1, reason: '后台核销' }
    })
    expect(
      buildAdminMembershipEntitlementActionPlan({
        activeEntitlementId: '',
        entitlementId: ' entitlement_1 ',
        action: 'revoke',
        reason: ' 用户退款撤销 '
      })
    ).toEqual({
      status: 'ready',
      entitlementId: 'entitlement_1',
      action: 'revoke',
      payload: { reason: '用户退款撤销' }
    })
  })

  it('calculates order refund growth and entitlement operation stats', () => {
    expect(
      calculateAdminMembershipOperationStats({
        orders: [
          { id: 'order_1', amount: 19900, status: 'paid' },
          { id: 'order_2', amount: 9900, status: 'pending' }
        ],
        refunds: [
          { id: 'refund_1', status: 'pending', refundAmount: 9900 },
          { id: 'refund_2', status: 'approved', refundAmount: 19900 }
        ],
        growthLedgers: [
          { id: 'growth_1', points: 20 },
          { id: 'growth_2', points: -5 }
        ],
        entitlements: [
          { id: 'entitlement_1', remainingQuantity: 2, usedQuantity: 1 },
          { id: 'entitlement_2', remainingQuantity: 0, usedQuantity: 3 }
        ]
      })
    ).toEqual({
      orderCount: 2,
      paidOrderAmount: 19900,
      pendingRefundCount: 1,
      approvedRefundAmount: 19900,
      netGrowthPoints: 15,
      remainingEntitlementQuantity: 2,
      usedEntitlementQuantity: 4
    })
  })

  it('builds guarded refund review and growth adjustment plans', () => {
    expect(
      buildAdminMembershipRefundReviewPlan({
        activeRefundId: 'refund_1',
        refundId: ' refund_1 ',
        action: 'approve',
        remark: '同意退款'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminMembershipRefundReviewPlan({
        activeRefundId: '',
        refundId: '',
        action: 'approve',
        remark: '同意退款'
      })
    ).toEqual({ status: 'invalid', message: 'missing refund id' })
    expect(
      buildAdminMembershipRefundReviewPlan({
        activeRefundId: '',
        refundId: ' refund_1 ',
        action: 'reject',
        remark: '   '
      })
    ).toEqual({ status: 'invalid', message: '请填写退款审核备注' })
    expect(
      buildAdminMembershipRefundReviewPlan({
        activeRefundId: '',
        refundId: ' refund_1 ',
        action: 'approve',
        remark: ' 同意退款 '
      })
    ).toEqual({
      status: 'ready',
      refundId: 'refund_1',
      payload: { action: 'approve', remark: '同意退款' }
    })

    expect(
      buildAdminMembershipGrowthAdjustmentPlan({
        loading: true,
        accountId: 'user_1',
        points: 10,
        reason: '补偿成长值'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminMembershipGrowthAdjustmentPlan({
        loading: false,
        accountId: '   ',
        points: 10,
        reason: '补偿成长值'
      })
    ).toEqual({ status: 'invalid', message: '请输入会员账号 ID' })
    expect(
      buildAdminMembershipGrowthAdjustmentPlan({
        loading: false,
        accountId: 'user_1',
        points: 0,
        reason: '补偿成长值'
      })
    ).toEqual({ status: 'invalid', message: '成长值调整不能为 0' })
    expect(
      buildAdminMembershipGrowthAdjustmentPlan({
        loading: false,
        accountId: ' user_1 ',
        points: '10' as any,
        reason: ' 补偿成长值 '
      })
    ).toEqual({
      status: 'ready',
      payload: { accountId: 'user_1', points: 10, reason: '补偿成长值' }
    })
  })
})
