import { describe, expect, it } from 'vitest'
import {
  buildSystemAccountRoleUpdatePlan,
  buildSystemAccountStatusUpdatePlan,
  evaluateSystemAccountsLoad,
  normalizeSystemAccountListPayload
} from '@/modules/system/system-accounts-page-logic'

describe('system accounts page flow', () => {
  it('guards duplicate loads and normalizes account payloads', () => {
    expect(evaluateSystemAccountsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateSystemAccountsLoad({ loading: false })).toEqual({ status: 'ready' })

    expect(
      normalizeSystemAccountListPayload(
        {
          accounts: [
            {
              id: ' account-1 ',
              phone: ' 13900000000 ',
              nickname: ' 平台管理员 ',
              userType: ' pc_admin ',
              status: ' active ',
              roles: [{ id: 2, code: ' pc_admin ', name: ' PC管理员 ', type: ' admin ' }],
              sessionSummary: {
                activeSessionCount: 2,
                lastLoginAt: '2026-05-05T00:00:00.000Z'
              },
              createdAt: '2026-05-01T00:00:00.000Z',
              updatedAt: '2026-05-05T00:00:00.000Z'
            }
          ],
          pagination: { current: 2, pageSize: 10, total: 1, pages: 1 }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      accounts: [
        {
          id: 'account-1',
          phone: '13900000000',
          userType: 'pc_admin',
          status: 'active',
          roles: [{ code: 'pc_admin' }],
          sessionSummary: {
            activeSessionCount: 2
          }
        }
      ],
      pagination: { current: 2, pageSize: 10, total: 1, pages: 1 }
    })
  })

  it('builds guarded account status and role update plans', () => {
    const account = normalizeSystemAccountListPayload(
      {
        accounts: [
          {
            id: 'account-1',
            phone: '13900000000',
            nickname: '平台管理员',
            userType: 'pc_admin',
            status: 'active',
            roles: [{ id: 2, code: 'pc_admin', name: 'PC管理员', type: 'admin' }],
            sessionSummary: {},
            createdAt: '',
            updatedAt: ''
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).accounts[0]

    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: 'account-1', account, status: 'frozen', reason: 'x' })).toEqual({
      status: 'busy'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'active', reason: 'x' })).toEqual({
      status: 'invalid',
      reason: 'same_status'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'frozen', reason: ' ' })).toEqual({
      status: 'invalid',
      reason: 'missing_reason'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'frozen', reason: ' risk ' })).toEqual({
      status: 'ready',
      payload: {
        accountId: 'account-1',
        status: 'frozen',
        reason: 'risk'
      }
    })

    expect(
      buildSystemAccountRoleUpdatePlan({
        activeAccountId: '',
        account,
        roles: [
          { id: '5', code: ' store_operator ', name: ' 门店运营 ', type: ' admin ' },
          { id: 0, code: ' ', name: 'empty', type: 'admin' }
        ],
        reason: ' role sync '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'account-1',
        roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }],
        reason: 'role sync'
      }
    })
  })
})
