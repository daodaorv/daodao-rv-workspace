import { describe, expect, it } from 'vitest'
import {
  buildAdminUserExportPlan,
  buildAdminUserRiskUpdatePlan,
  buildAdminUserStatusPlan,
  buildAdminUserWalletFreezeCreatePlan,
  buildAdminUserWalletFreezeDeductPlan,
  buildAdminUserWalletFreezeReleasePlan,
  buildAdminUserInviteRelationPlan,
  buildDriverLicenseReviewPlan,
  buildUserDetailSections,
  evaluateAdminUserLoad,
  normalizeAdminUserDetailPayload,
  normalizeAdminUserListPayload,
  normalizeAdminUserStatusFilter,
  USER_RISK_BLOCK_SECOND_CONFIRM_TEXT
} from '@/modules/users/admin-users-page-logic'

describe('admin users page flow', () => {
  it('guards duplicate loads', () => {
    expect(evaluateAdminUserLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminUserLoad({ loading: false })).toEqual({ status: 'ready' })
  })

  it('normalizes filters and list payloads', () => {
    expect(normalizeAdminUserStatusFilter(' all ')).toBeUndefined()
    expect(normalizeAdminUserStatusFilter(' frozen ')).toBe('frozen')
    expect(
      normalizeAdminUserListPayload(
        {
          users: [
            {
              id: ' user-1 ',
              phone: ' 13800000000 ',
              nickname: ' Customer ',
              userType: ' customer ',
              status: ' active ',
              riskLevel: ' watch ',
              riskTags: [' late_return ', '', 'late_return', 'deposit_issue'],
              riskRemark: ' Needs deposit pre-check ',
              balance: 100,
              driverLicense: {
                status: ' pending ',
                licenseNo: ' DL-****-001 ',
                frontImage: ' 已隐藏 ',
                sensitiveMasked: true
              },
              summary: {
                orderCount: 1,
                couponCount: 2,
                contactCount: 3,
                walletTransactionCount: 4
              },
              createdAt: '2026-05-04T00:00:00.000Z'
            }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      users: [
        {
          id: 'user-1',
          phone: '13800000000',
          status: 'active',
          riskLevel: 'watch',
          riskTags: ['late_return', 'deposit_issue'],
          riskRemark: 'Needs deposit pre-check',
          driverLicense: {
            status: 'pending',
            licenseNo: 'DL-****-001',
            frontImage: '已隐藏',
            sensitiveMasked: true
          }
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('builds review and status action plans', () => {
    const user = normalizeAdminUserListPayload(
      {
        users: [
          {
            id: 'user-1',
            phone: '13800000000',
            nickname: 'Customer',
            userType: 'customer',
            status: 'active',
            balance: 100,
            driverLicense: { status: 'pending' },
            summary: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).users[0]

    expect(buildDriverLicenseReviewPlan({ activeUserId: '', user, action: 'approve' })).toEqual({
      status: 'ready',
      accountId: 'user-1',
      action: 'approve'
    })
    expect(buildAdminUserStatusPlan({ activeUserId: '', user, status: 'frozen' })).toEqual({
      status: 'ready',
      accountId: 'user-1',
      nextStatus: 'frozen'
    })
    expect(
      buildAdminUserRiskUpdatePlan({
        activeUserId: '',
        user,
        form: {
          riskLevel: ' restricted ',
          riskTags: ' late_return, deposit_issue, late_return ',
          riskRemark: ' Needs deposit pre-check ',
          reason: ' manual risk review '
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        riskLevel: 'restricted',
        riskTags: ['late_return', 'deposit_issue'],
        riskRemark: 'Needs deposit pre-check',
        reason: 'manual risk review'
      }
    })
    expect(buildDriverLicenseReviewPlan({ activeUserId: 'user-1', user, action: 'reject' })).toEqual({ status: 'busy' })
    expect(
      buildAdminUserRiskUpdatePlan({
        activeUserId: '',
        user,
        form: {
          riskLevel: 'blocked',
          riskTags: 'fraud_risk',
          riskRemark: 'Order creation should be blocked',
          reason: 'manual block review',
          secondConfirmText: USER_RISK_BLOCK_SECOND_CONFIRM_TEXT
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        riskLevel: 'blocked',
        riskTags: ['fraud_risk'],
        riskRemark: 'Order creation should be blocked',
        reason: 'manual block review',
        secondConfirmText: USER_RISK_BLOCK_SECOND_CONFIRM_TEXT
      }
    })
    expect(
      buildAdminUserRiskUpdatePlan({
        activeUserId: '',
        user,
        form: {
          riskLevel: 'blocked',
          riskTags: 'fraud_risk',
          riskRemark: 'Order creation should be blocked',
          reason: 'manual block review',
          secondConfirmText: '确认拉黑'
        }
      })
    ).toEqual({ status: 'invalid', reason: 'missing_second_confirm' })
    expect(
      buildAdminUserRiskUpdatePlan({
        activeUserId: '',
        user: { ...user, riskLevel: 'blocked' },
        form: {
          riskLevel: 'blocked',
          riskTags: 'fraud_risk, manual_review',
          riskRemark: 'Keep order creation blocked',
          reason: 'update block remark'
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        riskLevel: 'blocked',
        riskTags: ['fraud_risk', 'manual_review'],
        riskRemark: 'Keep order creation blocked',
        reason: 'update block remark'
      }
    })
    expect(
      buildAdminUserRiskUpdatePlan({
        activeUserId: '',
        user,
        form: {
          riskLevel: 'danger',
          riskTags: [],
          riskRemark: '',
          reason: 'manual risk review'
        }
      })
    ).toEqual({ status: 'invalid', reason: 'invalid_risk_level' })
  })

  it('builds user export plans from current filters', () => {
    expect(
      buildAdminUserExportPlan({
        exporting: false,
        filters: {
          keyword: ' 13800000000 ',
          userType: ' customer ',
          status: ' all ',
          riskLevel: ' watch ',
          pageSize: '100'
        }
      })
    ).toEqual({
      status: 'ready',
      query: {
        keyword: '13800000000',
        userType: 'customer',
        riskLevel: 'watch',
        pageSize: 100
      }
    })
    expect(buildAdminUserExportPlan({ exporting: true, filters: {} })).toEqual({ status: 'busy' })
  })

  it('normalizes user asset detail sections', () => {
    const detail = normalizeAdminUserDetailPayload({
      id: ' user-1 ',
      phone: ' 13800000000 ',
      nickname: ' Customer ',
      userType: ' customer ',
      status: ' active ',
      riskLevel: ' watch ',
      balance: 100,
      summary: {},
      createdAt: '2026-05-04T00:00:00.000Z',
      assetOverview: {
        walletTransactionCount: 2,
        inviteRewardLedgerCount: 1,
        ratingReviewCount: 3,
        shareRecordCount: 4,
        shareViewCount: 8,
        shareConversionCount: 2,
        ratingRewardPoints: 20
      },
      walletTransactions: [
        {
          id: ' tx-1 ',
          type: ' INCOME ',
          source: ' RECHARGE ',
          amount: 12.3,
          balanceAfter: 100.5,
          description: ' recharge ',
          createdAt: '2026-05-04T01:00:00.000Z'
        }
      ],
      wallet: {
        balance: 100,
        frozenAmount: 30,
        manualFrozenAmount: 20,
        availableBalance: 70,
        totalIncome: 200,
        totalExpense: 100
      },
      walletFreezeLedgers: [
        {
          id: ' freeze-1 ',
          freezeNo: ' WF202605060001 ',
          freezeType: ' risk_review ',
          status: ' active ',
          amount: 20,
          remainingAmount: 20,
          reason: ' deposit dispute hold ',
          operatedAt: '2026-05-04T02:00:00.000Z'
        }
      ],
      invite: {
        relation: {
          accountId: ' user-1 ',
          status: ' frozen ',
          referredById: ' referrer-1 ',
          referredAt: ' 2026-05-04T03:00:00.000Z ',
          remark: ' abnormal invitation review ',
          updatedAt: ' 2026-05-04T04:00:00.000Z ',
          updatedById: ' admin-1 '
        },
        referrer: {
          id: ' referrer-1 ',
          phone: ' 13600000000 ',
          nickname: ' Referrer ',
          inviteCode: ' DDCOMM01 '
        },
        invitedAccounts: [
          {
            id: ' invited-1 ',
            phone: ' 13600000000 ',
            nickname: ' Friend ',
            inviteRelationStatus: ' active '
          }
        ]
      },
      inviteRewardLedgers: [
        {
          id: ' reward-1 ',
          invitedAccountId: ' invited-1 ',
          rewardAmount: 8.8,
          rewardStatus: ' pending ',
          rewardType: ' cash '
        }
      ],
      ratingReviews: [
        {
          id: ' rating-1 ',
          type: ' vehicle ',
          targetName: ' V90 ',
          rating: 5,
          rewardPoints: 20
        }
      ],
      shareRecords: [
        {
          id: ' share-1 ',
          scene: ' vehicle ',
          method: ' wechat ',
          businessId: ' vehicle_001 ',
          viewCount: 8,
          conversionCount: 2
        }
      ]
    })

    expect(detail).toMatchObject({
      id: 'user-1',
      assetOverview: {
        walletTransactionCount: 2,
        shareConversionCount: 2
      },
      walletTransactions: [
        {
          id: 'tx-1',
          type: 'INCOME',
          amount: 12.3
        }
      ],
      wallet: {
        balance: 100,
        frozenAmount: 30,
        manualFrozenAmount: 20,
        availableBalance: 70
      },
      walletFreezeLedgers: [
        {
          id: 'freeze-1',
          freezeNo: 'WF202605060001',
          status: 'active',
          remainingAmount: 20
        }
      ],
      invite: {
        relation: {
          accountId: 'user-1',
          status: 'frozen',
          referredById: 'referrer-1',
          remark: 'abnormal invitation review'
        },
        referrer: {
          id: 'referrer-1',
          inviteCode: 'DDCOMM01'
        },
        invitedAccounts: [
          {
            id: 'invited-1',
            phone: '13600000000',
            inviteRelationStatus: 'active'
          }
        ]
      }
    })
    expect(buildUserDetailSections(detail).map((section) => section.key)).toEqual([
      'overview',
      'walletFreezes',
      'wallet',
      'invite',
      'ratings',
      'shares'
    ])
  })

  it('builds invite relation governance plans', () => {
    const detail = normalizeAdminUserDetailPayload({
      id: ' user-1 ',
      phone: ' 13800000000 ',
      nickname: ' Customer ',
      userType: ' customer ',
      status: ' active ',
      balance: 100,
      summary: {},
      createdAt: '2026-05-04T00:00:00.000Z',
      invite: {
        relation: {
          status: ' active ',
          referredById: ' referrer-1 '
        },
        referrer: {
          id: ' referrer-1 ',
          phone: ' 13600000000 ',
          nickname: ' Referrer ',
          inviteCode: ' DDCOMM01 '
        },
        invitedAccounts: []
      }
    })

    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: '',
        detail,
        form: {
          action: ' freeze ',
          reason: ' abnormal invitation review '
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        action: 'freeze',
        reason: 'abnormal invitation review'
      }
    })

    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: '',
        detail,
        form: {
          action: ' rebind ',
          inviteCode: ' DDCOMM01 ',
          referrerAccountId: '',
          reason: ' manual referrer correction '
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        action: 'rebind',
        inviteCode: 'DDCOMM01',
        reason: 'manual referrer correction'
      }
    })

    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: 'user-1',
        detail,
        form: {
          action: 'freeze',
          reason: 'x'
        }
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: '',
        detail,
        form: {
          action: 'pause',
          reason: 'x'
        }
      })
    ).toEqual({ status: 'invalid', reason: 'invalid_action' })
    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: '',
        detail,
        form: {
          action: 'clear',
          reason: ''
        }
      })
    ).toEqual({ status: 'invalid', reason: 'missing_reason' })
    expect(
      buildAdminUserInviteRelationPlan({
        activeUserId: '',
        detail,
        form: {
          action: 'rebind',
          reason: 'manual correction'
        }
      })
    ).toEqual({ status: 'invalid', reason: 'missing_referrer' })
  })

  it('builds wallet freeze action plans', () => {
    const detail = normalizeAdminUserDetailPayload({
      id: ' user-1 ',
      phone: ' 13800000000 ',
      nickname: ' Customer ',
      userType: ' customer ',
      status: ' active ',
      balance: 100,
      summary: {},
      createdAt: '2026-05-04T00:00:00.000Z',
      wallet: {
        balance: 100,
        availableBalance: 70,
        frozenAmount: 30,
        manualFrozenAmount: 30,
        totalIncome: 100,
        totalExpense: 0
      },
      walletFreezeLedgers: [
        {
          id: ' freeze-1 ',
          status: ' active ',
          amount: 30,
          remainingAmount: 30
        },
        {
          id: ' freeze-2 ',
          status: ' released ',
          amount: 20,
          remainingAmount: 0
        }
      ]
    })

    expect(
      buildAdminUserWalletFreezeCreatePlan({
        activeUserId: '',
        detail,
        form: {
          amount: ' 50.5 ',
          freezeType: ' risk_review ',
          relatedType: ' order ',
          relatedId: ' order-1 ',
          reason: ' deposit dispute hold '
        }
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        amount: 50.5,
        freezeType: 'risk_review',
        relatedType: 'order',
        relatedId: 'order-1',
        reason: 'deposit dispute hold'
      }
    })
    expect(
      buildAdminUserWalletFreezeCreatePlan({
        activeUserId: '',
        detail,
        form: {
          amount: ' 80 ',
          freezeType: 'risk_review',
          reason: 'deposit dispute hold'
        }
      })
    ).toEqual({ status: 'invalid', reason: 'amount_exceeds_available_balance' })
    expect(
      buildAdminUserWalletFreezeReleasePlan({
        activeUserId: '',
        accountId: detail.id,
        freeze: detail.walletFreezeLedgers[0],
        reason: ' manual review cleared '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        freezeId: 'freeze-1',
        reason: 'manual review cleared'
      }
    })
    expect(
      buildAdminUserWalletFreezeDeductPlan({
        activeUserId: '',
        accountId: detail.id,
        freeze: detail.walletFreezeLedgers[0],
        reason: ' incident compensation confirmed '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'user-1',
        freezeId: 'freeze-1',
        reason: 'incident compensation confirmed'
      }
    })
    expect(
      buildAdminUserWalletFreezeReleasePlan({
        activeUserId: '',
        accountId: detail.id,
        freeze: detail.walletFreezeLedgers[1],
        reason: 'manual review cleared'
      })
    ).toEqual({ status: 'invalid', reason: 'freeze_not_active' })
  })
})
