import { describe, expect, it } from 'vitest'
import type { WalletWithdrawalRecord } from '@/api/types/finance'
import {
  buildWalletWithdrawalReviewPlan,
  evaluateWalletWithdrawalLoad,
  normalizeWalletWithdrawalListPayload,
  normalizeWalletWithdrawalPagination,
  normalizeWalletWithdrawalPayload,
  normalizeWalletWithdrawalStatusFilter,
  WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT,
  WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
} from '@/modules/wallet/withdrawal-review-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

function createWithdrawal(overrides: Partial<WalletWithdrawalRecord> = {}): WalletWithdrawalRecord {
  return {
    id: 'withdrawal-1',
    withdrawalNo: 'WD202604300001',
    accountId: 'wallet-account-1',
    amount: 100,
    accountType: 'wechat',
    accountInfo: 'wechat-13800000000',
    status: 'pending',
    reviewRemark: null,
    reviewedAt: null,
    transfer: null,
    createdAt: '2026-04-30T08:00:00.000Z',
    applicant: {
      id: 'user-1',
      nickname: 'wallet user',
      phone: '13800000000'
    },
    ...overrides
  }
}

describe('wallet withdrawal page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateWalletWithdrawalLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateWalletWithdrawalLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes withdrawal status filters before requests', () => {
    expect(normalizeWalletWithdrawalStatusFilter(' pending ')).toBe('pending')
    expect(normalizeWalletWithdrawalStatusFilter(' all ')).toBeUndefined()
    expect(normalizeWalletWithdrawalStatusFilter('   ')).toBeUndefined()
    expect(normalizeWalletWithdrawalStatusFilter(123)).toBeUndefined()
    expect(normalizeWalletWithdrawalStatusFilter(null)).toBeUndefined()
  })

  it('keeps valid withdrawal list payload usable for page state', () => {
    const withdrawal = createWithdrawal()

    expect(
      normalizeWalletWithdrawalListPayload(
        {
          withdrawals: [withdrawal],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 21,
            pages: 3
          }
        },
        fallbackPagination
      )
    ).toEqual({
      withdrawals: [withdrawal],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 21,
        pages: 3
      }
    })
  })

  it('defaults malformed withdrawal and pagination payload before writing page state', () => {
    expect(
      normalizeWalletWithdrawalListPayload(
        {
          withdrawals: 'not-withdrawals',
          pagination: {
            current: '2',
            pageSize: Infinity,
            total: '3',
            pages: Number.NaN
          }
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        }
      )
    ).toEqual({
      withdrawals: [],
      pagination: {
        current: 4,
        pageSize: 30,
        total: 0,
        pages: 8
      }
    })
  })

  it('normalizes malformed withdrawal items before writing page state', () => {
    expect(
      normalizeWalletWithdrawalPayload({
        id: 123,
        withdrawalNo: null,
        accountId: [],
        amount: Number.NaN,
        accountType: 'wechat',
        accountInfo: {},
        status: 'pending',
        reviewRemark: undefined,
        reviewedAt: 123,
        createdAt: '2026-04-30',
        applicant: {
          id: 123,
          nickname: 'User',
          phone: null
        }
      })
    ).toEqual({
      id: '',
      withdrawalNo: '',
      accountId: '',
      amount: 0,
      accountType: 'wechat',
      accountInfo: '',
      status: 'pending',
      reviewRemark: undefined,
      reviewedAt: undefined,
      transfer: null,
      createdAt: '2026-04-30',
      applicant: {
        id: '',
        nickname: 'User',
        phone: ''
      }
    })
  })

  it('normalizes malformed applicant to null before writing page state', () => {
    expect(
      normalizeWalletWithdrawalPayload({
        ...createWithdrawal(),
        applicant: 'bad-applicant'
      }).applicant
    ).toBeNull()
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeWalletWithdrawalPagination(
        {
          current: '2',
          pageSize: Infinity,
          total: '3',
          pages: Number.NaN
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        },
        2
      )
    ).toEqual({
      current: 4,
      pageSize: 30,
      total: 2,
      pages: 8
    })
  })

  it('returns busy before confirmation side effects when another review is active', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: 'withdrawal-active',
        activeAction: 'approve',
        withdrawal: createWithdrawal(),
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('blocks withdrawal review when the operator only has page view permission', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal(),
        action: 'approve',
        secondConfirmText: WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT,
        permissionSet: new Set(['wallet.withdrawals.view'])
      } as any)
    ).toEqual({
      status: 'forbidden',
      actionCode: 'wallet.withdrawals.review',
      message: '缺少提现审核权限'
    })
  })

  it('rejects review attempts when the withdrawal id is missing', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal({
          id: '   '
        }),
        action: 'approve',
        secondConfirmText: WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_withdrawal_id',
      message: '缺少提现申请 ID'
    })
  })

  it('rejects direct review attempts for withdrawals that are not pending', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal({
          status: 'approved'
        }),
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '当前提现申请不支持审核'
    })
  })

  it('builds a ready review plan with trimmed withdrawal identity', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal({
          id: ' withdrawal-1 ',
          withdrawalNo: ' WD202604300001 '
        }),
        action: 'approve',
        secondConfirmText: WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
      })
    ).toEqual({
      status: 'ready',
      withdrawalId: 'withdrawal-1',
      withdrawalNo: 'WD202604300001',
      action: 'approve',
      secondConfirmText: WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
    })
  })

  it('requires the fixed second confirmation text for withdrawal review actions', () => {
    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal(),
        action: 'approve',
        secondConfirmText: '确认提现'
      })
    ).toEqual({
      status: 'invalid',
      reason: 'second_confirm_mismatch',
      message: '提现审核二次确认未完成'
    })

    expect(
      buildWalletWithdrawalReviewPlan({
        activeWithdrawalId: '',
        activeAction: '',
        withdrawal: createWithdrawal(),
        action: 'reject',
        secondConfirmText: ` ${WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT} `
      })
    ).toEqual({
      status: 'ready',
      withdrawalId: 'withdrawal-1',
      withdrawalNo: 'WD202604300001',
      action: 'reject',
      secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
    })
  })
})
