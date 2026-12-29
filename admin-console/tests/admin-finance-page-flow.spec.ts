import { describe, expect, it } from 'vitest'
import { getFinanceWalletSourceText, getInviteRewardSourceText, getReconciliationCategoryText, getReconciliationDifferenceText, getReconciliationPostingText, getReconciliationSourceText } from '@/modules/finance/finance-page-logic'
import {
  buildFinanceGuaranteeActionPlan,
  buildFinanceGuaranteeCreatePlan,
  buildFinanceRefundCreatePlan,
  buildFinanceRefundReviewPlan,
  canQueryFinanceRefund,
  buildFinanceInviteRewardSettlementPlan,
  buildFinanceOperatingReportQueryPlan,
  buildChannelReconciliationDiffCreatePlan,
  buildChannelReconciliationAdjustmentPlan,
  CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT,
  FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT,
  FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT,
  FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT,
  FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT,
  buildChannelReconciliationDifferenceReviewPlan,
  buildReconciliationExportPlan,
  evaluateFinanceLoad,
  normalizeFinanceGuaranteeListPayload,
  normalizeFinanceInviteRewardListPayload,
  normalizeFinanceOperatingReportPayload,
  normalizeFinancePaymentDetailPayload,
  normalizeFinancePaymentListPayload,
  normalizeFinanceRefundListPayload,
  normalizeFinanceChannelReconciliationDiffPayload,
  normalizeFinanceReconciliationExportPayload,
  normalizeWalletTransactionListPayload
} from '@/modules/finance/finance-page-logic'

describe('admin finance page flow', () => {
  it('queries only processing or failed channel refunds and preserves the channel on list normalization', () => {
    const refunds = [
      { id: 'processing', provider: ' wechat ', status: 'processing' },
      { id: 'failed', provider: 'alipay', status: 'failed', canRecoverLateReceipt: true },
      { id: 'pending', provider: 'wechat', status: 'pending' },
      { id: 'done', provider: 'alipay', status: 'succeeded' },
      { id: 'wallet', provider: 'balance', status: 'failed' },
      { id: 'unknown', status: 'processing' }
    ]
    const records = normalizeFinanceRefundListPayload({ refunds }, { current: 1, pageSize: 20, total: 0, pages: 0 }).refunds
    expect(records.filter(canQueryFinanceRefund).map(row => row.id)).toEqual(['processing', 'failed'])
    expect(records.filter(row => row.canRecoverLateReceipt).map(row => row.id)).toEqual(['failed'])
  })
  it('localizes reconciliation preview identifiers without exposing unknown codes', () => {
    expect(getReconciliationCategoryText('payment')).toBe('支付单')
    expect(getReconciliationCategoryText('refund')).toBe('退款单')
    expect(getReconciliationCategoryText('constructor')).toBe('类别待核查')
    expect(getReconciliationSourceText(' wechat ')).toBe('微信支付')
    expect(getReconciliationSourceText('REFUND')).toBe('退款')
    expect(getReconciliationSourceText('ORDER_PAYMENT')).toBe('订单支付')
    expect(getFinanceWalletSourceText('INCIDENT_COMPENSATION')).toBe('异常钱包赔付')
    expect(getFinanceWalletSourceText(' REFUND ')).toBe('退款')
    expect(getFinanceWalletSourceText('__proto__')).toBe('来源待核查')
    expect(getInviteRewardSourceText('first_order_completed')).toBe('首单完成奖励')
    expect(getInviteRewardSourceText('register')).toBe('注册奖励')
    expect(getInviteRewardSourceText('future_source')).toBe('来源待核查')
    expect(getReconciliationSourceText('INCIDENT_COMPENSATION')).toBe('异常钱包赔付')
    expect(getReconciliationSourceText('new_channel')).toBe('渠道待核查')
    expect(getReconciliationSourceText('insurance_channel')).toBe('保险渠道')
    expect(getReconciliationPostingText('insurance_claim')).toBe('保险理赔')
    expect(getReconciliationPostingText('new_posting')).toBe('总账类型待核查')
    expect(getReconciliationPostingText()).toBe('—')
    expect(getReconciliationDifferenceText('amount_mismatch')).toBe('金额不一致')
    expect(getReconciliationDifferenceText('internal_missing')).toBe('内部缺少交易')
    expect(getReconciliationDifferenceText('channel_missing')).toBe('渠道缺少交易')
    expect(getReconciliationDifferenceText('duplicate_channel_transaction')).toBe('渠道交易重复')
    expect(getReconciliationDifferenceText('constructor')).toBe('差异类型待核查')
  })
  it('blocks finance button actions when the operator only has page view permission', () => {
    const permissionSet = new Set(['finance.view'])
    const pendingRefund = {
      id: 'refund-1',
      status: 'pending'
    }
    const frozenGuarantee = {
      id: 'guarantee-1',
      status: 'frozen',
      frozenAmount: 3000
    }
    const pendingReward = {
      id: 'reward-1',
      rewardStatus: 'pending',
      rewardType: 'cash',
      riskStatus: 'clear',
      rewardAmount: 15
    }

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: 'PM1',
        amount: 10,
        reason: '退款原因',
        secondConfirmText: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT,
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.refunds.create',
      message: '缺少退款创建权限'
    })
    expect(
      buildFinanceRefundReviewPlan({
        loading: false,
        refund: pendingRefund,
        action: 'approve',
        secondConfirmText: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT,
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.refunds.review',
      message: '缺少退款审核权限'
    })
    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: '冻结保证金',
        secondConfirmText: FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT,
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.guarantees.manage',
      message: '缺少保证金操作权限'
    })
    expect(
      buildFinanceGuaranteeActionPlan({
        loading: false,
        guarantee: frozenGuarantee,
        action: 'release',
        amount: 100,
        secondConfirmText: FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT,
        permissionSet
      } as any)
    ).toMatchObject({
      status: 'forbidden',
      actionCode: 'finance.guarantees.manage'
    })
    expect(
      buildFinanceInviteRewardSettlementPlan({
        loading: false,
        reward: pendingReward,
        reason: '结算奖励',
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.invite_rewards.settle',
      message: '缺少邀请奖励结算权限'
    })
    expect(
      buildReconciliationExportPlan({
        from: '2026-05-01',
        to: '2026-05-31',
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.reconciliation.export',
      message: '缺少财务对账导出权限'
    })
    expect(
      buildChannelReconciliationDiffCreatePlan({
        loading: false,
        provider: 'wechat',
        internalFileId: 'file-1',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00',
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.reconciliation.channel_diff.manage',
      message: '缺少渠道差异管理权限'
    })
    expect(
      buildChannelReconciliationDifferenceReviewPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'pending_review'
        },
        action: 'resolve',
        remark: '已处理',
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.reconciliation.channel_diff.manage',
      message: '缺少渠道差异管理权限'
    })
    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'resolved'
        },
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT,
        permissionSet
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'finance.reconciliation.adjust',
      message: '缺少渠道对账调整权限'
    })
  })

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
          refundAmount: 100,
          financialPostingCount: 1,
          postingAmount: 860
        },
        rows: [
          {
            category: ' financial_posting ',
            paymentNo: ' PM1 ',
            orderNo: ' DD1 ',
            postingNo: ' FP1 ',
            postingType: ' insurance_claim ',
            direction: ' inbound ',
            source: ' insurance_channel ',
            amount: 860,
            debitAccountCode: ' 1122 ',
            debitAccountName: ' 应收保险理赔 ',
            creditAccountCode: ' 6001 ',
            creditAccountName: ' 其他业务收入 '
          }
        ],
        csvText: 'category,paymentNo',
        file: {
          id: ' file-1 ',
          fileNo: ' FRC20260509A1 ',
          fileName: ' finance-reconciliation-2026-05-09.csv ',
          contentType: ' text/csv; charset=utf-8 ',
          byteSize: 128,
          rowCount: 1,
          downloadUrl: ' /api/admin/v1/finance/reconciliation/files/file-1/download ',
          createdAt: ' 2026-05-09T12:00:00.000Z '
        }
      })
    ).toMatchObject({
      summary: {
        financialPostingCount: 1,
        postingAmount: 860
      },
      rows: [
        {
          category: 'financial_posting',
          paymentNo: 'PM1',
          postingNo: 'FP1',
          postingType: 'insurance_claim',
          direction: 'inbound',
          debitAccountCode: '1122',
          debitAccountName: '应收保险理赔',
          creditAccountCode: '6001',
          creditAccountName: '其他业务收入'
        }
      ],
      file: {
        id: 'file-1',
        fileNo: 'FRC20260509A1',
        downloadUrl: '/api/admin/v1/finance/reconciliation/files/file-1/download'
      }
    })
  })

  it('builds guarded refund create and review plans', () => {
    expect(
      buildFinanceRefundCreatePlan({
        loading: true,
        paymentNo: 'PM1',
        amount: 10,
        reason: 'x',
        secondConfirmText: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: '',
        amount: 10,
        reason: 'x',
        secondConfirmText: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_payment_no' })

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: 'PM1',
        amount: 88,
        reason: 'customer refund',
        secondConfirmText: '确认退款'
      })
    ).toMatchObject({ status: 'invalid', reason: 'second_confirm_mismatch' })

    expect(
      buildFinanceRefundCreatePlan({
        loading: false,
        paymentNo: ' PM1 ',
        amount: 88,
        reason: ' customer refund ',
        secondConfirmText: ` ${FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT} `
      })
    ).toEqual({
      status: 'ready',
      payload: {
        paymentNo: 'PM1',
        amount: 88,
        reason: 'customer refund',
        secondConfirmText: FINANCE_REFUND_CREATE_SECOND_CONFIRM_TEXT
      }
    })

    expect(
      buildFinanceRefundReviewPlan({
        loading: false,
        refund: {
          id: ' refund-1 ',
          status: ' pending '
        },
        action: ' reject ',
        secondConfirmText: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
      } as any)
    ).toMatchObject({ status: 'invalid', reason: 'second_confirm_mismatch' })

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
        remark: ' ok ',
        secondConfirmText: ` ${FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT} `
      })
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'refund-1',
        action: 'approve',
        remark: 'ok',
        secondConfirmText: FINANCE_REFUND_APPROVE_SECOND_CONFIRM_TEXT
      }
    })

    expect(
      buildFinanceRefundReviewPlan({
        loading: false,
        refund: {
          id: ' refund-2 ',
          status: ' pending '
        },
        action: ' reject ',
        remark: ' 不予退款 ',
        secondConfirmText: ` ${FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT} `
      } as any)
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'refund-2',
        action: 'reject',
        remark: '不予退款',
        secondConfirmText: FINANCE_REFUND_REJECT_SECOND_CONFIRM_TEXT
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

  it('builds and normalizes channel reconciliation diff import payloads', () => {
    expect(
      buildChannelReconciliationDiffCreatePlan({
        loading: true,
        provider: 'wechat',
        internalFileId: 'file-1',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00'
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildChannelReconciliationDiffCreatePlan({
        loading: false,
        provider: '',
        internalFileId: 'file-1',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00'
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_provider' })

    expect(
      buildChannelReconciliationDiffCreatePlan({
        loading: false,
        provider: ' wechat ',
        internalFileId: ' file-1 ',
        channelStatementCsv: ' trade_no,amount\nPM1,1.00 ',
        channelStatementFileName: ' statement.csv '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        provider: 'wechat',
        internalFileId: 'file-1',
        channelStatementCsv: 'trade_no,amount\nPM1,1.00',
        channelStatementFileName: 'statement.csv'
      }
    })

    expect(
      normalizeFinanceChannelReconciliationDiffPayload({
        batch: {
          id: ' batch-1 ',
          batchNo: ' FRD202605280001 ',
          provider: ' wechat ',
          status: ' pending_review ',
          internalFileId: ' file-1 ',
          internalFileName: ' finance-reconciliation.csv ',
          channelStatementFileName: ' statement.csv ',
          differenceCount: 2,
          createdAt: ' 2026-05-28T12:00:00.000Z '
        },
        summary: {
          internalCount: 1,
          channelCount: 2,
          matchedCount: 0,
          amountMismatchCount: 1,
          internalMissingCount: 1,
          channelMissingCount: 0,
          duplicateChannelTransactionCount: 0,
          totalDifferenceCount: 2
        },
        differences: [
          {
            id: ' diff-1 ',
            type: ' amount_mismatch ',
            transactionId: ' PM1 ',
            internalAmount: 2400,
            channelAmount: 2399,
            internalStatus: ' success ',
            channelStatus: ' SUCCESS ',
            reviewAction: ' 核对渠道实收/实退金额、手续费和退款拆分 ',
            status: ' pending_review ',
            reviewRemark: ' 已转财务调整 ',
            reviewedById: ' admin-1 ',
            reviewedAt: ' 2026-05-28T12:30:00.000Z ',
            adjustmentPostingId: ' posting-1 ',
            adjustmentPostingNo: ' FP202605290001 ',
            adjustmentRemark: ' 生成调整凭证 ',
            adjustedById: ' finance-1 ',
            adjustedAt: ' 2026-05-29T09:30:00.000Z '
          },
          {
            type: 'missing id'
          }
        ]
      })
    ).toMatchObject({
      batch: {
        id: 'batch-1',
        provider: 'wechat',
        differenceCount: 2
      },
      summary: {
        amountMismatchCount: 1,
        internalMissingCount: 1,
        totalDifferenceCount: 2
      },
      differences: [
        {
          id: 'diff-1',
          type: 'amount_mismatch',
          transactionId: 'PM1',
          internalAmount: 2400,
          channelAmount: 2399,
          reviewAction: '核对渠道实收/实退金额、手续费和退款拆分',
          status: 'pending_review',
          reviewRemark: '已转财务调整',
          reviewedById: 'admin-1',
          reviewedAt: '2026-05-28T12:30:00.000Z',
          adjustmentPostingId: 'posting-1',
          adjustmentPostingNo: 'FP202605290001',
          adjustmentRemark: '生成调整凭证',
          adjustedById: 'finance-1',
          adjustedAt: '2026-05-29T09:30:00.000Z'
        }
      ]
    })
  })

  it('builds guarded channel reconciliation difference review plans', () => {
    expect(
      buildChannelReconciliationDifferenceReviewPlan({
        loading: true,
        difference: {
          id: 'diff-1',
          status: 'pending_review'
        },
        action: 'resolve',
        remark: '已核对'
      } as any)
    ).toEqual({ status: 'busy' })

    expect(
      buildChannelReconciliationDifferenceReviewPlan({
        loading: false,
        difference: null,
        action: 'resolve',
        remark: '已核对'
      } as any)
    ).toMatchObject({ status: 'invalid', reason: 'missing_difference_id' })

    expect(
      buildChannelReconciliationDifferenceReviewPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'resolved'
        },
        action: 'resolve',
        remark: '已核对'
      } as any)
    ).toMatchObject({ status: 'not_reviewable', reason: 'difference_not_pending' })

    expect(
      buildChannelReconciliationDifferenceReviewPlan({
        loading: false,
        difference: {
          id: ' diff-1 ',
          status: ' pending_review '
        },
        action: ' ignore ',
        remark: ' 已确认无需调整 '
      } as any)
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'diff-1',
        action: 'ignore',
        remark: '已确认无需调整'
      }
    })
  })

  it('builds guarded channel reconciliation adjustment plans', () => {
    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: true,
        difference: {
          id: 'diff-1',
          status: 'resolved'
        },
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
      } as any)
    ).toEqual({ status: 'busy' })

    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: null,
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
      } as any)
    ).toMatchObject({ status: 'invalid', reason: 'missing_difference_id' })

    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'pending_review'
        },
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
      } as any)
    ).toMatchObject({ status: 'not_adjustable', reason: 'difference_not_resolved' })

    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'resolved',
          adjustmentPostingNo: 'FP202605290001'
        },
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
      } as any)
    ).toMatchObject({ status: 'not_adjustable', reason: 'difference_already_adjusted' })

    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: {
          id: 'diff-1',
          status: 'resolved'
        },
        remark: '生成调整凭证',
        secondConfirmText: '确认生成'
      } as any)
    ).toMatchObject({ status: 'invalid', reason: 'second_confirm_mismatch' })

    expect(
      buildChannelReconciliationAdjustmentPlan({
        loading: false,
        difference: {
          id: ' diff-1 ',
          status: ' resolved '
        },
        remark: ' 生成调整凭证 ',
        secondConfirmText: ` ${CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT} `
      } as any)
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'diff-1',
        remark: '生成调整凭证',
        secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
      }
    })
  })

  it('builds operating report query and normalizes store margin payloads', () => {
    expect(
      buildFinanceOperatingReportQueryPlan({
        from: ' 2026-06-01 ',
        to: ' 2026-06-30 ',
        cityId: ' all ',
        storeId: ' store_hz_001 '
      })
    ).toEqual({
      status: 'ready',
      query: {
        from: '2026-06-01',
        to: '2026-06-30',
        storeId: 'store_hz_001'
      }
    })

    expect(
      buildFinanceOperatingReportQueryPlan({
        from: '',
        to: '2026-06-30'
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_period' })

    expect(
      normalizeFinanceOperatingReportPayload({
        period: {
          from: ' 2026-06-01 ',
          to: ' 2026-06-30 '
        },
        summary: {
          storeCount: 1,
          orderCount: 2,
          paymentCount: 2,
          refundCount: 1,
          grossRevenue: 2200,
          refundAmount: 100,
          netRevenue: 2100,
          ownerIncome: 360,
          platformGrossMargin: 1740,
          grossMarginRate: 82.86,
          channelCount: 2,
          totalOrderCount: 3,
          cancelledOrderCount: 1,
          cancellationRate: 33.33,
          incidentCount: 1,
          incidentOrderCount: 1,
          incidentRate: 33.33,
          accidentIncidentCount: 1,
          accidentOrderCount: 1,
          accidentRate: 33.33,
          taxReadiness: {
            expenseCount: 2,
            approvedExpenseCount: 2,
            expenseAmount: 420,
            expenseTaxAmount: 24,
            validTaxExpenseCount: 1,
            invalidTaxExpenseCount: 0,
            uncheckedTaxExpenseCount: 1,
            notApplicableTaxExpenseCount: 0,
            invoiceMissingCount: 1,
            vendorSettlementCount: 1,
            pendingVendorSettlementCount: 1,
            vendorSettlementPayableAmount: 240,
            vendorSettlementTaxAmount: 12,
            requiredTaxExpenseCount: 2,
            readyExpenseCount: 1,
            missingTaxValidationCount: 1,
            ready: false,
            missingItems: [' 缺少发票号费用 1 条 ', ' 待税票校验费用 1 条 ']
          }
        },
        cityRecords: [
          {
            cityId: ' city_hz ',
            cityName: ' 杭州 ',
            storeCount: 1,
            orderCount: 2,
            paymentCount: 2,
            refundCount: 1,
            grossRevenue: 2200,
            refundAmount: 100,
            netRevenue: 2100,
            ownerIncome: 360,
            platformGrossMargin: 1740,
            grossMarginRate: 82.86,
            totalOrderCount: 3,
            cancelledOrderCount: 1,
            cancellationRate: 33.33,
            incidentCount: 1,
            incidentOrderCount: 1,
            incidentRate: 33.33,
            accidentIncidentCount: 1,
            accidentOrderCount: 1,
            accidentRate: 33.33,
            taxReadiness: {
              expenseCount: 2,
              approvedExpenseCount: 2,
              expenseAmount: 420,
              expenseTaxAmount: 24,
              validTaxExpenseCount: 1,
              invalidTaxExpenseCount: 0,
              uncheckedTaxExpenseCount: 1,
              notApplicableTaxExpenseCount: 0,
              invoiceMissingCount: 1,
              vendorSettlementCount: 1,
              pendingVendorSettlementCount: 1,
              vendorSettlementPayableAmount: 240,
              vendorSettlementTaxAmount: 12,
              requiredTaxExpenseCount: 2,
              readyExpenseCount: 1,
              missingTaxValidationCount: 1,
              ready: false,
              missingItems: [' 待供应商结算 1 条 ']
            },
            channelSettlementRecords: [
              {
                channel: ' balance ',
                paymentCount: 1,
                refundCount: 0,
                grossRevenue: 1200,
                refundAmount: 0,
                netRevenue: 1200
              }
            ]
          },
          {
            cityName: 'missing id'
          }
        ],
        stores: [
          {
            storeId: ' store_hz_001 ',
            storeName: ' 杭州西湖店 ',
            cityId: ' city_hz ',
            cityName: ' 杭州 ',
            orderCount: 2,
            paymentCount: 2,
            refundCount: 1,
            grossRevenue: 2200,
            refundAmount: 100,
            netRevenue: 2100,
            ownerIncome: 360,
            platformGrossMargin: 1740,
            grossMarginRate: 82.86,
            totalOrderCount: 3,
            cancelledOrderCount: 1,
            cancellationRate: 33.33,
            incidentCount: 1,
            incidentOrderCount: 1,
            incidentRate: 33.33,
            accidentIncidentCount: 1,
            accidentOrderCount: 1,
            accidentRate: 33.33,
            taxReadiness: {
              expenseCount: 2,
              approvedExpenseCount: 2,
              expenseAmount: 420,
              expenseTaxAmount: 24,
              validTaxExpenseCount: 1,
              invalidTaxExpenseCount: 0,
              uncheckedTaxExpenseCount: 1,
              notApplicableTaxExpenseCount: 0,
              invoiceMissingCount: 1,
              vendorSettlementCount: 1,
              pendingVendorSettlementCount: 1,
              vendorSettlementPayableAmount: 240,
              vendorSettlementTaxAmount: 12,
              requiredTaxExpenseCount: 2,
              readyExpenseCount: 1,
              missingTaxValidationCount: 1,
              ready: false,
              missingItems: [' 缺少发票号费用 1 条 ']
            },
            channelSettlementRecords: [
              {
                channel: ' wechat ',
                paymentCount: 1,
                refundCount: 1,
                grossRevenue: 1000,
                refundAmount: 100,
                netRevenue: 900
              }
            ]
          },
          {
            storeName: 'missing id'
          }
        ],
        channelSettlementRecords: [
          {
            channel: ' balance ',
            paymentCount: 1,
            refundCount: 0,
            grossRevenue: 1200,
            refundAmount: 0,
            netRevenue: 1200
          },
          {
            channel: ' wechat ',
            paymentCount: 1,
            refundCount: 1,
            grossRevenue: 1000,
            refundAmount: 100,
            netRevenue: 900
          }
        ],
        incidentTypeRecords: [
          {
            reportType: ' accident ',
            incidentCount: 1,
            incidentOrderCount: 1
          },
          {
            incidentCount: 0
          }
        ],
        taxReadiness: {
          expenseCount: 2,
          approvedExpenseCount: 2,
          expenseAmount: 420,
          expenseTaxAmount: 24,
          validTaxExpenseCount: 1,
          invalidTaxExpenseCount: 0,
          uncheckedTaxExpenseCount: 1,
          notApplicableTaxExpenseCount: 0,
          invoiceMissingCount: 1,
          vendorSettlementCount: 1,
          pendingVendorSettlementCount: 1,
          vendorSettlementPayableAmount: 240,
          vendorSettlementTaxAmount: 12,
          requiredTaxExpenseCount: 2,
          readyExpenseCount: 1,
          missingTaxValidationCount: 1,
          ready: false,
          missingItems: [' 缺少发票号费用 1 条 ', ' 待税票校验费用 1 条 ', ' 待供应商结算 1 条 ']
        },
        ownerIncomeRecords: [
          {
            id: ' owner-income-1 ',
            orderNo: ' DD1 ',
            vehicleId: ' vehicle-1 ',
            vehicleName: ' 托管车 ',
            ownerAccountId: ' owner-1 ',
            ownerPhone: ' 13800000000 ',
            revenueSharePercent: 40,
            orderAmount: 1000,
            refundAmount: 100,
            netAmount: 900,
            ownerIncome: 360,
            platformIncome: 540,
            settleDate: ' 2026-06-16 '
          }
        ]
      })
    ).toMatchObject({
      period: {
        from: '2026-06-01',
        to: '2026-06-30'
      },
      summary: {
        netRevenue: 2100,
        ownerIncome: 360,
        platformGrossMargin: 1740,
        grossMarginRate: 82.86,
        channelCount: 2,
        totalOrderCount: 3,
        cancelledOrderCount: 1,
        cancellationRate: 33.33,
        incidentCount: 1,
        incidentOrderCount: 1,
        incidentRate: 33.33,
        accidentIncidentCount: 1,
        accidentOrderCount: 1,
        accidentRate: 33.33,
        taxReadiness: {
          expenseCount: 2,
          ready: false,
          missingItems: [
            '缺少发票号费用 1 条',
            '待税票校验费用 1 条'
          ]
        }
      },
      cityRecords: [
        {
          cityId: 'city_hz',
          cityName: '杭州',
          storeCount: 1,
          orderCount: 2,
          netRevenue: 2100,
          cancelledOrderCount: 1,
          cancellationRate: 33.33,
          incidentOrderCount: 1,
          incidentRate: 33.33,
          accidentOrderCount: 1,
          accidentRate: 33.33,
          taxReadiness: {
            expenseCount: 2,
            ready: false,
            missingItems: [
              '待供应商结算 1 条'
            ]
          },
          channelSettlementRecords: [
            {
              channel: 'balance',
              netRevenue: 1200
            }
          ]
        }
      ],
      stores: [
        {
          storeId: 'store_hz_001',
          storeName: '杭州西湖店',
          grossRevenue: 2200,
          ownerIncome: 360,
          cancelledOrderCount: 1,
          cancellationRate: 33.33,
          incidentOrderCount: 1,
          incidentRate: 33.33,
          accidentOrderCount: 1,
          accidentRate: 33.33,
          taxReadiness: {
            expenseCount: 2,
            ready: false,
            missingItems: [
              '缺少发票号费用 1 条'
            ]
          },
          channelSettlementRecords: [
            {
              channel: 'wechat',
              netRevenue: 900
            }
          ]
        }
      ],
      channelSettlementRecords: [
        {
          channel: 'balance',
          netRevenue: 1200
        },
        {
          channel: 'wechat',
          netRevenue: 900
        }
      ],
      incidentTypeRecords: [
        {
          reportType: 'accident',
          incidentCount: 1,
          incidentOrderCount: 1
        }
      ],
      taxReadiness: {
        expenseCount: 2,
        expenseAmount: 420,
        expenseTaxAmount: 24,
        vendorSettlementPayableAmount: 240,
        vendorSettlementTaxAmount: 12,
        ready: false,
        missingItems: [
          '缺少发票号费用 1 条',
          '待税票校验费用 1 条',
          '待供应商结算 1 条'
        ]
      },
      ownerIncomeRecords: [
        {
          id: 'owner-income-1',
          orderNo: 'DD1',
          ownerPhone: '13800000000',
          ownerIncome: 360,
          platformIncome: 540
        }
      ]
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
        reason: 'deposit',
        secondConfirmText: FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      })
    ).toEqual({ status: 'busy' })

    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: '',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit',
        secondConfirmText: FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
      })
    ).toMatchObject({ status: 'invalid', reason: 'missing_order_no' })

    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit freeze',
        secondConfirmText: '确认冻结'
      })
    ).toMatchObject({ status: 'invalid', reason: 'second_confirm_mismatch' })

    expect(
      buildFinanceGuaranteeCreatePlan({
        loading: false,
        orderNo: ' DD1 ',
        guaranteeType: ' rental_deposit ',
        amount: 3000,
        reason: ' deposit freeze ',
        secondConfirmText: ` ${FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT} `
      })
    ).toEqual({
      status: 'ready',
      payload: {
        orderNo: 'DD1',
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'deposit freeze',
        secondConfirmText: FINANCE_GUARANTEE_CREATE_SECOND_CONFIRM_TEXT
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
        remark: 'x',
        secondConfirmText: FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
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
        remark: ' ticket ',
        secondConfirmText: FINANCE_GUARANTEE_RELEASE_SECOND_CONFIRM_TEXT
      })
    ).toMatchObject({ status: 'invalid', reason: 'second_confirm_mismatch' })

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
        remark: ' ticket ',
        secondConfirmText: ` ${FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT} `
      })
    ).toEqual({
      status: 'ready',
      payload: {
        id: 'guarantee-1',
        action: 'deduct',
        amount: 100,
        remark: 'ticket',
        secondConfirmText: FINANCE_GUARANTEE_DEDUCT_SECOND_CONFIRM_TEXT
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

describe('渠道对账权限', () => {
  it.each([
    ['export', true, false, false],
    ['channel_diff.manage', false, true, false],
    ['', false, false, false],
    ['adjust', false, false, true]
  ] as const)('独立核验导出、本人批次复核与调整权限 %s', (action, canExport, canManage, canAdjust) => {
    const permissionSet = new Set(['finance.view'])
    if (action) permissionSet.add(`finance.reconciliation.${action}`)
    const common = { loading: false, permissionSet, remark: '已确认' }
    expect(buildReconciliationExportPlan(common)).toMatchObject(canExport ? { status: 'ready' } : { status: 'forbidden', message: '缺少财务对账导出权限' })
    const ownDifference = { id: 'diff', status: 'pending_review', createdBy: 'staff' }
    const write = canManage ? { status: 'ready' } : { status: 'forbidden', message: '缺少渠道差异管理权限' }
    expect(buildChannelReconciliationDiffCreatePlan({ ...common, provider: 'wechat', internalCsv: '平台账单', channelStatementCsv: '渠道账单' })).toMatchObject(write)
    for (const review of ['resolve', 'ignore']) {
      expect(buildChannelReconciliationDifferenceReviewPlan({ ...common, difference: ownDifference, action: review })).toMatchObject(write)
    }
    expect(buildChannelReconciliationAdjustmentPlan({
      ...common, difference: { id: 'diff', status: 'resolved' }, secondConfirmText: CHANNEL_RECONCILIATION_ADJUSTMENT_SECOND_CONFIRM_TEXT
    })).toMatchObject(canAdjust ? { status: 'ready' } : { status: 'forbidden', message: '缺少渠道对账调整权限' })
  })
})
