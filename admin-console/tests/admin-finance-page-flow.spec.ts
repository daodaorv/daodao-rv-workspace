import { describe, expect, it } from 'vitest'
import {
  buildFinanceGuaranteeActionPlan,
  buildFinanceGuaranteeCreatePlan,
  buildFinanceRefundCreatePlan,
  buildFinanceRefundReviewPlan,
  buildFinanceInviteRewardSettlementPlan,
  buildReconciliationExportPlan,
  evaluateFinanceLoad,
  normalizeFinanceGuaranteeListPayload,
  normalizeFinanceInviteRewardListPayload,
  normalizeFinancePaymentDetailPayload,
  normalizeFinancePaymentListPayload,
  normalizeFinanceRefundListPayload,
  normalizeFinanceReconciliationExportPayload,
  normalizeWalletTransactionListPayload
} from '@/modules/finance/finance-page-logic'

describe('admin finance page flow', () => {
  it('guards duplicate loads and normalizes ledgers', () => {
    expect(evaluateFinanceLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateFinanceLoad({ loading: false })).toEqual({ status: 'ready' })

    expect(
      normalizeFinancePaymentListPayload(
        {
          payments: [
            {
              id: ' payment-1 ',
              paymentNo: ' PM1 ',
              orderId: ' order-1 ',
              orderNo: ' DD1 ',
              paymentMethod: ' balance ',
              status: ' success ',
              amount: 2400,
              customer: {},
              order: {},
              createdAt: '2026-05-04T00:00:00.000Z'
            }
          ]
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      ).payments[0]
    ).toMatchObject({
      paymentNo: 'PM1',
      status: 'success'
    })

    expect(
      normalizeWalletTransactionListPayload(
        {
          transactions: [
            {
              id: ' txn-1 ',
              accountId: ' account-1 ',
              type: ' EXPENSE ',
              source: ' ORDER_PAYMENT ',
              status: ' success ',
              amount: 2400,
              balanceAfter: 2600,
              description: ' order payment ',
              account: {},
              createdAt: '2026-05-04T00:00:00.000Z'
            }
          ]
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      ).transactions[0]
    ).toMatchObject({
      id: 'txn-1',
      type: 'EXPENSE'
    })
  })

  it('normalizes payment detail, refunds, and reconciliation export payloads', () => {
    expect(
      normalizeFinancePaymentDetailPayload({
        payment: {
          id: ' payment-1 ',
          paymentNo: ' PM1 ',
          orderNo: ' DD1 ',
          status: ' success ',
          amount: 2400
        },
        customer: {
          phone: ' 13800000000 '
        },
        refunds: [
          {
            id: ' refund-1 ',
            refundNo: ' RF1 ',
            paymentNo: ' PM1 ',
            orderNo: ' DD1 ',
            amount: 100,
            status: ' pending ',
            reason: ' user reason '
          }
        ],
        walletTransactions: []
      }).refunds[0]
    ).toMatchObject({
      id: 'refund-1',
      status: 'pending',
      reason: 'user reason'
    })

    expect(
      normalizeFinanceRefundListPayload(
        {
          refunds: [
            {
              id: ' refund-1 ',
              refundNo: ' RF1 ',
              paymentNo: ' PM1 ',
              orderNo: ' DD1 ',
              amount: 100,
              status: ' pending ',
              reason: ' user reason '
            }
          ]
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      ).refunds[0]
    ).toMatchObject({
      refundNo: 'RF1',
      paymentNo: 'PM1'
    })

    expect(
      normalizeFinanceReconciliationExportPayload({
        summary: {
          paymentCount: 1,
          paymentAmount: 2400,
          refundCount: 1,
          refundAmount: 100
        },
        rows: [
          {
            category: ' payment ',
            paymentNo: ' PM1 ',
            orderNo: ' DD1 ',
            amount: 2400
          }
        ],
        csvText: 'category,paymentNo'
      }).rows[0]
    ).toMatchObject({
      category: 'payment',
      paymentNo: 'PM1'
    })
  })

  it('builds guarded refund create and review plans', () => {
    expect(
      buildFinanceRefundCreatePlan({
        loading: true,
        paymentNo: 'PM1',
        amount: 10,
        reason: 'x'
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: '',
        amount: 10,
        reason: 'x'
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_payment_no' })

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: ' PM1 ',
        amount: 88,
        reason: ' customer refund '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        paymentNo: 'PM1',
        amount: 88,
        reason: 'customer refund'
      }
    })

    expect(
      buildFinanceRefundReviewPlan({
        loading: false,
        refund: {
          id: ' refund-1 ',
          refundNo: ' RF1 ',
          paymentNo: 'PM1',
          orderNo: 'DD1',
          amount: 88,
          status: ' pending ',
          reason: 'x',
          createdAt: ''
        },
        action: ' approve ',
        remark: ' ok '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'refund-1',
        action: 'approve',
        remark: 'ok'
      }
    })
  })

  it('builds a sanitized reconciliation export plan', () => {
    expect(
      buildReconciliationExportPlan({
        from: ' 2026-01-01 ',
        to: ' 2026-12-31 ',
        status: ' all ',
        paymentMethod: ' balance '
      })
    ).toEqual({
      status: 'ready',
      query: {
        from: '2026-01-01',
        to: '2026-12-31',
        paymentMethod: 'balance'
      }
    })
  })

  it('normalizes guarantee list payloads', () => {
    expect(
      normalizeFinanceGuaranteeListPayload(
        {
          guarantees: [
            {
              id: ' guarantee-1 ',
              guaranteeNo: ' GD1 ',
              orderId: ' order-1 ',
              orderNo: ' DD1 ',
              accountId: ' account-1 ',
              guaranteeType: ' rental_deposit ',
              status: ' frozen ',
              amount: 3000,
              frozenAmount: 3000,
              deductedAmount: 0,
              releasedAmount: 0,
              reason: ' deposit ',
              customer: {
                phone: ' 13800000000 '
              },
              order: {
                orderNo: ' DD1 '
              },
              createdAt: '2026-05-06T00:00:00.000Z'
            },
            {
              guaranteeNo: 'MISSING_ID'
            }
          ]
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      guarantees: [
        {
          id: 'guarantee-1',
          guaranteeNo: 'GD1',
          guaranteeType: 'rental_deposit',
          status: 'frozen',
          amount: 3000,
          frozenAmount: 3000,
          customer: {
            phone: ' 13800000000 '
          }
        }
      ],
      pagination: {
        current: 1,
        pageSize: 20,
        total: 1
      }
    })
  })

  it('builds guarded guarantee create and action plans', () => {
    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: true,
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit'
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: '',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit'
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_order_no' })

    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: ' DD1 ',
        guaranteeType: ' rental_deposit ',
        amount: 3000,
        reason: ' deposit freeze '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit freeze'
      }
    })

    expect(
      buildFinanceGuaranteeActionPlan({
        loading: false,
        guarantee: {
          id: ' guarantee-1 ',
          status: ' released ',
          frozenAmount: 0
        },
        action: 'release',
        amount: 10,
        remark: 'x'
      })
    ).toMatchObject({ status: 'not_actionable', reason: 'guarantee_closed' })

    expect(
      buildFinanceGuaranteeActionPlan({
        loading: false,
        guarantee: {
          id: ' guarantee-1 ',
          status: ' frozen ',
          frozenAmount: 3000
        },
        action: ' deduct ',
        amount: 100,
        remark: ' ticket '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'guarantee-1',
        action: 'deduct',
        amount: 100,
        remark: 'ticket'
      }
    })
  })

  it('normalizes invite rewards and builds guarded settlement plans', () => {
    const normalized = normalizeFinanceInviteRewardListPayload(
      {
        rewards: [
          {
            id: ' reward-1 ',
            inviterAccountId: ' inviter-1 ',
            invitedAccountId: ' invited-1 ',
            rewardAmount: 15,
            rewardStatus: ' pending ',
            rewardSource: ' register ',
            rewardType: ' cash ',
            riskStatus: ' clear ',
            inviter: {
              phone: ' 13800000000 '
            },
            invited: {
              phone: ' 13600000000 '
            },
            walletTransaction: {
              id: ' txn-1 ',
              source: ' INVITE_REWARD '
            },
            createdAt: '2026-05-06T00:00:00.000Z'
          },
          {
            rewardStatus: 'pending'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(normalized).toMatchObject({
      rewards: [
        {
          id: 'reward-1',
          rewardAmount: 15,
          rewardStatus: 'pending',
          rewardType: 'cash',
          riskStatus: 'clear',
          walletTransaction: {
            id: ' txn-1 ',
            source: ' INVITE_REWARD '
          }
        }
      ],
      pagination: {
        total: 1
      }
    })

    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: true,
        reward: normalized.rewards[0],
        reason: 'settle'
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: false,
        reward: {
          ...normalized.rewards[0],
          rewardStatus: 'granted'
        },
        reason: 'settle'
      })
    ).toMatchObject({ status: 'not_settleable', reason: 'reward_not_pending' })

    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: false,
        reward: {
          ...normalized.rewards[0],
          rewardType: 'coupon'
        },
        reason: 'settle'
      })
    ).toMatchObject({ status: 'not_settleable', reason: 'reward_not_cash' })

    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: false,
        reward: {
          ...normalized.rewards[0],
          riskStatus: 'limit_exceeded'
        },
        reason: 'settle'
      })
    ).toMatchObject({ status: 'not_settleable', reason: 'reward_risk_not_clear' })

    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: false,
        reward: normalized.rewards[0],
        reason: ' finance payout '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'reward-1',
        reason: 'finance payout'
      }
    })
  })
})
